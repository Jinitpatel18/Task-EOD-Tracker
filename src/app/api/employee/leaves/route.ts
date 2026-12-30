import { NextRequest, NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { LeaveRequest } from "@/models/LeaveRequest";
import { getSessionUser } from "@/lib/auth";
import {
  ANNUAL_LEAVE_QUOTA,
  getTodayDateKey,
  getWorkingDateKeysInRange,
} from "@/lib/attendance";
import { notifyAdmins } from "@/lib/notifications";

// GET /api/employee/leaves - Employee's leave requests + annual leave balances
export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await connectToDatabase();

    const requests = await LeaveRequest.find({ employee: user.userId })
      .populate("reviewedBy", "name")
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

    const currentYearPrefix = getTodayDateKey().slice(0, 4);
    const used = { Casual: 0, Sick: 0, Earned: 0, Unpaid: 0 };

    for (const r of requests) {
      if (
        r.status === "Approved" &&
        r.startDate.startsWith(currentYearPrefix) &&
        r.leaveType in used
      ) {
        used[r.leaveType as keyof typeof used] += r.totalDays;
      }
    }

    const balances = {
      Casual: {
        quota: ANNUAL_LEAVE_QUOTA.Casual,
        used: used.Casual,
        remaining: Math.max(0, ANNUAL_LEAVE_QUOTA.Casual - used.Casual),
      },
      Sick: {
        quota: ANNUAL_LEAVE_QUOTA.Sick,
        used: used.Sick,
        remaining: Math.max(0, ANNUAL_LEAVE_QUOTA.Sick - used.Sick),
      },
      Earned: {
        quota: ANNUAL_LEAVE_QUOTA.Earned,
        used: used.Earned,
        remaining: Math.max(0, ANNUAL_LEAVE_QUOTA.Earned - used.Earned),
      },
      UnpaidUsed: used.Unpaid,
    };

    return NextResponse.json({
      balances,
      requests: requests.map((r: any) => ({
        id: String(r._id),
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
    console.error("Fetch employee leaves error:", error);
    return NextResponse.json(
      { error: "Failed to load leave requests" },
      { status: 500 }
    );
  }
}

// POST /api/employee/leaves - Submit a new leave request
export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { leaveType, startDate, endDate, reason } = await req.json();

    if (
      !["Casual", "Sick", "Earned", "Unpaid"].includes(leaveType) ||
      !startDate ||
      !endDate ||
      !reason?.trim()
    ) {
      return NextResponse.json(
        { error: "Leave type, start date, end date, and reason are required" },
        { status: 400 }
      );
    }

    if (endDate < startDate) {
      return NextResponse.json(
        { error: "End date cannot be before start date" },
        { status: 400 }
      );
    }

    const workingDays = getWorkingDateKeysInRange(startDate, endDate);
    if (workingDays.length === 0) {
      return NextResponse.json(
        {
          error:
            "Selected range contains only weekends (Sat/Sun). No working days to request leave for.",
        },
        { status: 400 }
      );
    }

    await connectToDatabase();

    // Prevent overlapping Pending/Approved requests
    const overlap = await LeaveRequest.findOne({
      employee: user.userId,
      status: { $in: ["Pending", "Approved"] },
      startDate: { $lte: endDate },
      endDate: { $gte: startDate },
    }).lean();

    if (overlap) {
      return NextResponse.json(
        {
          error: `You already have a ${overlap.status.toLowerCase()} leave request overlapping ${overlap.startDate} to ${overlap.endDate}`,
        },
        { status: 409 }
      );
    }

    const created = await LeaveRequest.create({
      employee: user.userId,
      leaveType,
      startDate,
      endDate,
      totalDays: workingDays.length,
      reason: reason.trim(),
      status: "Pending",
    });

    await notifyAdmins({
      type: "LEAVE_UPDATE",
      title: `New Leave Request (${user.name})`,
      message: `${user.name} requested ${workingDays.length}d ${leaveType} Leave (${startDate} to ${endDate}).`,
      link: "/admin/attendance",
    });

    return NextResponse.json({
      success: true,
      message: `Leave request submitted (${workingDays.length} working day${
        workingDays.length > 1 ? "s" : ""
      })`,
      request: created,
    });
  } catch (error) {
    console.error("Create leave request error:", error);
    return NextResponse.json(
      { error: "Failed to submit leave request" },
      { status: 500 }
    );
  }
}

// DELETE /api/employee/leaves?id=... - Cancel a pending leave request
export async function DELETE(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "Leave request ID required" }, { status: 400 });
    }

    await connectToDatabase();

    const deleted = await LeaveRequest.findOneAndDelete({
      _id: id,
      employee: user.userId,
      status: "Pending",
    });

    if (!deleted) {
      return NextResponse.json(
        { error: "Pending leave request not found" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Leave request cancelled",
    });
  } catch (error) {
    console.error("Cancel leave request error:", error);
    return NextResponse.json(
      { error: "Failed to cancel leave request" },
      { status: 500 }
    );
  }
}
