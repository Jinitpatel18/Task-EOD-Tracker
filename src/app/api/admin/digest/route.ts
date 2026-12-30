import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { User } from "@/models/User";
import { Attendance } from "@/models/Attendance";
import { EodReport } from "@/models/EodReport";
import { Issue } from "@/models/Issue";
import { LeaveRequest } from "@/models/LeaveRequest";
import { getSessionUser } from "@/lib/auth";
import { getTodayDateKey } from "@/lib/attendance";
import { createNotification } from "@/lib/notifications";

// GET /api/admin/digest - Executive WFH Daily Digest & Blocker SLA summary
export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (user.role !== "ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    await connectToDatabase();

    const today = getTodayDateKey();
    const now = new Date();

    const [
      employees,
      todayAttendance,
      todayEods,
      blockedIssues,
      pendingLeaveCount,
    ] = await Promise.all([
      User.find({ role: "EMPLOYEE", isActive: true })
        .select("_id name email presenceStatus")
        .sort({ name: 1 })
        .lean(),
      Attendance.find({ date: today }).lean(),
      EodReport.find({ reportDate: today }).select("employee").lean(),
      Issue.find({ status: "Blocked" })
        .populate("assignedTo", "name email")
        .sort({ updatedAt: 1 })
        .limit(20)
        .lean(),
      LeaveRequest.countDocuments({ status: "Pending" }),
    ]);

    const attByEmp = new Map(todayAttendance.map((a) => [String(a.employee), a]));
    const eodEmpSet = new Set(todayEods.map((e) => String(e.employee)));

    let checkedInCount = 0;
    let onBreakCount = 0;
    let onLeaveCount = 0;
    const eodPendingEmployees: Array<{ id: string; name: string; email: string }> = [];

    for (const emp of employees) {
      const empId = String(emp._id);
      const att = attByEmp.get(empId);
      if (att?.checkInTime) {
        checkedInCount++;
        if (att.activeBreakStartAt) onBreakCount++;
        if (!eodEmpSet.has(empId)) {
          eodPendingEmployees.push({
            id: empId,
            name: emp.name,
            email: emp.email,
          });
        }
      } else if (att?.status === "Leave") {
        onLeaveCount++;
      }
    }

    const blockers = blockedIssues.map((b: any) => {
      const updated = new Date(b.updatedAt || b.createdAt || now);
      const blockedHours = Math.max(
        1,
        Math.round((now.getTime() - updated.getTime()) / (1000 * 60 * 60))
      );
      return {
        id: String(b._id),
        key: b.key || "",
        title: b.title,
        priority: b.priority,
        assigneeName: b.assignedTo?.name || "Unassigned",
        blockedHours,
        comment: b.comment || "",
      };
    });

    return NextResponse.json({
      date: today,
      totalEmployees: employees.length,
      checkedInCount,
      onBreakCount,
      onLeaveCount,
      eodSubmittedCount: todayEods.length,
      eodPendingEmployees,
      pendingLeaveCount,
      blockers,
    });
  } catch (error) {
    console.error("Admin digest error:", error);
    return NextResponse.json(
      { error: "Failed to load daily digest" },
      { status: 500 }
    );
  }
}

// POST /api/admin/digest - Nudge employees who checked in today but haven't submitted EOD
export async function POST() {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (user.role !== "ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    await connectToDatabase();
    const today = getTodayDateKey();

    const [todayAttendance, todayEods] = await Promise.all([
      Attendance.find({ date: today, checkInTime: { $ne: null } })
        .select("employee")
        .lean(),
      EodReport.find({ reportDate: today }).select("employee").lean(),
    ]);

    const eodSet = new Set(todayEods.map((e) => String(e.employee)));
    const pendingEmpIds = todayAttendance
      .map((a) => String(a.employee))
      .filter((id) => !eodSet.has(id));

    await Promise.all(
      pendingEmpIds.map((empId) =>
        createNotification({
          recipientId: empId,
          type: "EOD_REMINDER",
          title: "EOD Submission Requested",
          message: `Admin reminded you to submit today's (${today}) End-of-Day report.`,
          link: "/employee/eod",
          dedupeKey: `admin_eod_nudge:${today}`,
        })
      )
    );

    return NextResponse.json({
      success: true,
      nudgedCount: pendingEmpIds.length,
      message:
        pendingEmpIds.length > 0
          ? `Sent EOD reminder to ${pendingEmpIds.length} employee(s)`
          : "All checked-in employees have already submitted today's EOD!",
    });
  } catch (error) {
    console.error("EOD nudge error:", error);
    return NextResponse.json(
      { error: "Failed to send EOD reminders" },
      { status: 500 }
    );
  }
}
