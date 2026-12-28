import { NextRequest, NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Attendance } from "@/models/Attendance";
import { User } from "@/models/User";
import { getSessionUser } from "@/lib/auth";
import {
  calculateHoursWorked,
  getTodayDateKey,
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

    // Auto-mark Leave for past dates (< today) where active employees never checked in
    if (selectedDate < today) {
      await syncAutoLeaveForDate(selectedDate);
    }

    // Also sync yesterday so recent logs are accurate
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    await syncAutoLeaveForDate(getTodayDateKey(yesterday));

    const employees = await User.find({ role: "EMPLOYEE", isActive: true })
      .select("_id name email createdAt")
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
            date: selectedDate,
            checkInTime: rec.checkInTime,
            checkOutTime: rec.checkOutTime,
            hoursWorked: rec.hoursWorked ?? 0,
            status: rec.status as "Present" | "Leave" | "Absent",
            note: rec.note || "",
          };
        }

        return {
          employeeId: empId,
          name: emp.name,
          email: emp.email,
          date: selectedDate,
          checkInTime: null,
          checkOutTime: null,
          hoursWorked: 0,
          status: (selectedDate < today ? "Leave" : "Not Checked In") as
            | "Leave"
            | "Not Checked In",
          note:
            selectedDate < today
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
    let leaveCount = 0;
    let absentCount = 0;
    let notCheckedInCount = 0;
    let totalHours = 0;

    for (const emp of employees) {
      const rec = recordByEmployee.get(String(emp._id));
      if (rec) {
        if (rec.status === "Present") presentCount++;
        else if (rec.status === "Leave") leaveCount++;
        else if (rec.status === "Absent") absentCount++;
        totalHours += rec.hoursWorked || 0;
      } else if (selectedDate < today) {
        leaveCount++;
      } else {
        notCheckedInCount++;
      }
    }

    // Recent logs across employees (for quick HR history view)
    const logFilter: Record<string, any> = {};
    if (employeeFilter !== "all") {
      logFilter.employee = employeeFilter;
    }
    if (
      statusFilter !== "all" &&
      ["Present", "Leave", "Absent"].includes(statusFilter)
    ) {
      logFilter.status = statusFilter;
    }

    const recentLogs = await Attendance.find(logFilter)
      .populate("employee", "name email")
      .sort({ date: -1, updatedAt: -1 })
      .limit(50)
      .lean();

    return NextResponse.json({
      today,
      selectedDate,
      summary: {
        totalEmployees: employees.length,
        presentCount,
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

    const { employeeId, date, status, checkInTime, checkOutTime, note } =
      await req.json();

    if (!employeeId || !date || !["Present", "Leave", "Absent"].includes(status)) {
      return NextResponse.json(
        { error: "Valid employeeId, date, and status are required" },
        { status: 400 }
      );
    }

    const finalCheckIn = status === "Present" ? checkInTime || null : null;
    const finalCheckOut = status === "Present" ? checkOutTime || null : null;
    const hoursWorked =
      status === "Present"
        ? calculateHoursWorked(finalCheckIn, finalCheckOut)
        : 0;

    const updated = await Attendance.findOneAndUpdate(
      { employee: employeeId, date },
      {
        $set: {
          status,
          checkInTime: finalCheckIn,
          checkOutTime: finalCheckOut,
          hoursWorked,
          note: note ?? (status === "Leave" ? "Marked Leave by HR/Admin" : ""),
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
