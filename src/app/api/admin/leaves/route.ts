import { NextRequest, NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { LeaveRequest } from "@/models/LeaveRequest";
import { Attendance } from "@/models/Attendance";
import { getSessionUser } from "@/lib/auth";
import { getWorkingDateKeysInRange } from "@/lib/attendance";
import { createNotification } from "@/lib/notifications";

// GET /api/admin/leaves - View all employee leave requests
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
    const statusFilter = searchParams.get("status") || "all";
    const employeeFilter = searchParams.get("employeeId") || "all";

    const filter: Record<string, any> = {};
    if (
      statusFilter !== "all" &&
      ["Pending", "Approved", "Rejected"].includes(statusFilter)
    ) {
      filter.status = statusFilter;
    }
    if (employeeFilter !== "all") {
      filter.employee = employeeFilter;
    }

    const [requests, pendingCount] = await Promise.all([
      LeaveRequest.find(filter)
        .populate("employee", "name email")
        .populate("reviewedBy", "name")
        .sort({ status: 1, createdAt: -1 })
        .limit(100)
        .lean(),
      LeaveRequest.countDocuments({ status: "Pending" }),
    ]);

    return NextResponse.json({
      pendingCount,
      requests: requests.map((r: any) => ({
        id: String(r._id),
        employeeId: r.employee?._id ? String(r.employee._id) : "",
        employeeName: r.employee?.name || "Unknown",
        employeeEmail: r.employee?.email || "",
        leaveType: r.leaveType,
        startDate: r.startDate,
        endDate: r.endDate,
        totalDays: r.totalDays,
        reason: r.reason,
        status: r.status,
        adminComment: r.adminComment || "",
        reviewedBy: r.reviewedBy?.name || null,
        reviewedAt: r.reviewedAt,
        createdAt: r.createdAt,
      })),
    });
  } catch (error) {
    console.error("Admin leaves fetch error:", error);
    return NextResponse.json(
      { error: "Failed to load leave requests" },
      { status: 500 }
    );
  }
}

// PATCH /api/admin/leaves - Approve or reject a leave request (and sync Attendance on approval)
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

    const { id, action, adminComment = "" } = await req.json();
    if (!id || !["approve", "reject"].includes(action)) {
      return NextResponse.json(
        { error: "Valid leave request ID and action (approve/reject) are required" },
        { status: 400 }
      );
    }

    await connectToDatabase();

    const leaveReq = await LeaveRequest.findById(id);
    if (!leaveReq) {
      return NextResponse.json(
        { error: "Leave request not found" },
        { status: 404 }
      );
    }

    leaveReq.status = action === "approve" ? "Approved" : "Rejected";
    leaveReq.reviewedBy = user.userId as any;
    leaveReq.reviewedAt = new Date();
    leaveReq.adminComment = String(adminComment || "").trim();
    await leaveReq.save();

    await createNotification({
      recipientId: String(leaveReq.employee),
      type: "LEAVE_UPDATE",
      title: `Leave Request ${leaveReq.status}`,
      message: `Your ${leaveReq.leaveType} Leave (${leaveReq.startDate} to ${leaveReq.endDate}) was ${leaveReq.status.toLowerCase()}.`,
      link: "/employee/attendance",
    });

    // Sync approved leave days directly into Attendance collection
    if (action === "approve") {
      const workingDays = getWorkingDateKeysInRange(
        leaveReq.startDate,
        leaveReq.endDate
      );
      if (workingDays.length > 0) {
        const ops = workingDays.map((dateKey) => ({
          updateOne: {
            filter: { employee: leaveReq.employee, date: dateKey },
            update: {
              $set: {
                status: "Leave" as const,
                checkInTime: null,
                checkOutTime: null,
                hoursWorked: 0,
                breakMinutes: 0,
                activeBreakStartAt: null,
                autoCheckedOut: false,
                note: `Approved ${leaveReq.leaveType} Leave: ${leaveReq.reason}`,
              },
            },
            upsert: true,
          },
        }));
        await Attendance.bulkWrite(ops);
      }
    }

    return NextResponse.json({
      success: true,
      message: `Leave request ${
        action === "approve" ? "approved and synced to attendance" : "rejected"
      }`,
      request: leaveReq,
    });
  } catch (error) {
    console.error("Admin leave review error:", error);
    return NextResponse.json(
      { error: "Failed to review leave request" },
      { status: 500 }
    );
  }
}
