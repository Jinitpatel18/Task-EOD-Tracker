import { NextRequest, NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Attendance } from "@/models/Attendance";
import { User } from "@/models/User";
import { getSessionUser } from "@/lib/auth";
import {
  calculateNetHoursWorked,
  finalizeStaleSessions,
  getTodayDateKey,
  isWeekendDateKey,
  syncAutoLeaveForDate,
} from "@/lib/attendance";

// GET /api/admin/attendance - HR & Attendance view for Admins
export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (user.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: Admin access required" },
        { status: 403 }
      );
    }

    await connectToDatabase();

    const { searchParams } = new URL(req.url);
    const today = getTodayDateKey();
    const selectedDate = searchParams.get("date") || today;
    const employeeFilter = searchParams.get("employeeId") || "all";
    const statusFilter = searchParams.get("status") || "all";

    // Auto-close any stale sessions from previous days before summarizing
    await finalizeStaleSessions();

    // Auto-mark Leave for past working days (< today, skipping weekends)
    if (selectedDate < today) {
      await syncAutoLeaveForDate(selectedDate);
    }

    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    await syncAutoLeaveForDate(getTodayDateKey(yesterday));

    const isWeekend = isWeekendDateKey(selectedDate);

    const employees = await User.find({ role: "EMPLOYEE", isActive: true })
      .select("_id name email createdAt presenceStatus presenceNote")
      .sort({ name: 1 })
      .lean();

    const dayRecords = await Attendance.find({ date: selectedDate }).lean();
    const recordByEmployee = new Map(
      dayRecords.map((r) => [String(r.employee), r])
    );

    const dailySheet = employees
      .map((emp) => {
        const empId = String(emp._id);
        const rec = recordByEmployee.get(empId);

        if (rec) {
          return {
            employeeId: empId,
            name: emp.name,
            email: emp.email,
            presenceStatus: emp.presenceStatus || "Offline",
            presenceNote: emp.presenceNote || "",
            date: selectedDate,
            checkInTime: rec.checkInTime,
            checkOutTime: rec.checkOutTime,
            breakMinutes: rec.breakMinutes ?? 0,
            isOnBreak: Boolean(rec.activeBreakStartAt),
            autoCheckedOut: Boolean(rec.autoCheckedOut),
            hoursWorked: rec.hoursWorked ?? 0,
            status: rec.status as "Present" | "Half Day" | "Leave" | "Absent",
            note: rec.note || "",
          };
        }

        const fallbackStatus = isWeekend
          ? "Weekend"
          : selectedDate < today
          ? "Leave"
          : "Not Checked In";

        return {
          employeeId: empId,
          name: emp.name,
          email: emp.email,
          presenceStatus: emp.presenceStatus || "Offline",
          presenceNote: emp.presenceNote || "",
          date: selectedDate,
          checkInTime: null,
          checkOutTime: null,
          breakMinutes: 0,
          isOnBreak: false,
          autoCheckedOut: false,
          hoursWorked: 0,
          status: fallbackStatus as
            | "Leave"
            | "Not Checked In"
            | "Weekend",
          note: isWeekend
            ? "Weekend (Non-working day)"
            : selectedDate < today
            ? "Auto-marked Leave (No check-in)"
            : "Has not checked in yet today",
        };
      })
      .filter((row) => {
        if (employeeFilter !== "all" && row.employeeId !== employeeFilter) {
          return false;
        }
        if (statusFilter !== "all" && row.status !== statusFilter) {
          return false;
        }
        return true;
      });

    // Summary counts for the selected date (across all active employees)
    let presentCount = 0;
    let halfDayCount = 0;
    let leaveCount = 0;
    let absentCount = 0;
    let notCheckedInCount = 0;
    let totalHours = 0;

    for (const emp of employees) {
      const rec = recordByEmployee.get(String(emp._id));
      if (rec) {
        if (rec.status === "Present") presentCount++;
        else if (rec.status === "Half Day") halfDayCount++;
        else if (rec.status === "Leave") leaveCount++;
        else if (rec.status === "Absent") absentCount++;
        totalHours += rec.hoursWorked || 0;
      } else if (!isWeekend && selectedDate < today) {
        leaveCount++;
      } else if (!isWeekend) {
        notCheckedInCount++;
      }
    }

    const logFilter: Record<string, any> = {};
    if (employeeFilter !== "all") {
      logFilter.employee = employeeFilter;
    }
    if (
      statusFilter !== "all" &&
      ["Present", "Half Day", "Leave", "Absent"].includes(statusFilter)
    ) {
      logFilter.status = statusFilter;
    }

    const recentLogs = await Attendance.find(logFilter)
      .populate("employee", "name email")
      .sort({ date: -1, updatedAt: -1 })
      .limit(100)
      .lean();

    return NextResponse.json({
      today,
      selectedDate,
      isWeekend,
      summary: {
        totalEmployees: employees.length,
        presentCount,
        halfDayCount,
        leaveCount,
        absentCount,
        notCheckedInCount,
        totalHours: Math.round(totalHours * 100) / 100,
      },
      employees: employees.map((e) => ({
        id: String(e._id),
        name: e.name,
        email: e.email,
      })),
      dailySheet,
      recentLogs: recentLogs.map((r: any) => ({
        id: String(r._id),
        employeeId: r.employee?._id ? String(r.employee._id) : "",
        employeeName: r.employee?.name || "Unknown",
        employeeEmail: r.employee?.email || "",
        date: r.date,
        checkInTime: r.checkInTime,
        checkOutTime: r.checkOutTime,
        breakMinutes: r.breakMinutes ?? 0,
        isOnBreak: Boolean(r.activeBreakStartAt),
        autoCheckedOut: Boolean(r.autoCheckedOut),
        hoursWorked: r.hoursWorked ?? 0,
        status: r.status,
        note: r.note || "",
      })),
    });
  } catch (error) {
    console.error("Admin attendance fetch error:", error);
    return NextResponse.json(
      { error: "Failed to load attendance data" },
      { status: 500 }
    );
  }
}

// PATCH /api/admin/attendance - Admin/HR manual attendance or leave update
export async function PATCH(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (user.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Forbidden: Admin access required" },
        { status: 403 }
      );
    }

    await connectToDatabase();

    const {
      employeeId,
      date,
      status,
      checkInTime,
      checkOutTime,
      breakMinutes = 0,
      note,
    } = await req.json();

    if (
      !employeeId ||
      !date ||
      !["Present", "Half Day", "Leave", "Absent"].includes(status)
    ) {
      return NextResponse.json(
        { error: "Valid employeeId, date, and status are required" },
        { status: 400 }
      );
    }

    const isWorkStatus = status === "Present" || status === "Half Day";
    const finalCheckIn = isWorkStatus ? checkInTime || null : null;
    const finalCheckOut = isWorkStatus ? checkOutTime || null : null;
    const finalBreak = isWorkStatus ? Math.max(0, Number(breakMinutes) || 0) : 0;
    const hoursWorked = isWorkStatus
      ? calculateNetHoursWorked(finalCheckIn, finalCheckOut, finalBreak)
      : 0;

    const updated = await Attendance.findOneAndUpdate(
      { employee: employeeId, date },
      {
        $set: {
          status,
          checkInTime: finalCheckIn,
          checkOutTime: finalCheckOut,
          breakMinutes: finalBreak,
          activeBreakStartAt: null,
          autoCheckedOut: false,
          hoursWorked,
          note: note ?? `Marked ${status} by Admin/HR`,
        },
      },
      { new: true, upsert: true }
    );

    return NextResponse.json({
      success: true,
      message: `Attendance updated to ${status}`,
      record: updated,
    });
  } catch (error) {
    console.error("Admin attendance update error:", error);
    return NextResponse.json(
      { error: "Failed to update attendance" },
      { status: 500 }
    );
  }
}
