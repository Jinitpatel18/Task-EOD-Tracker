import { NextRequest, NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Attendance } from "@/models/Attendance";
import { User } from "@/models/User";
import { getSessionUser } from "@/lib/auth";
import {
  calculateNetHoursWorked,
  finalizeStaleSessions,
  getCurrentTimeHHMM,
  getTodayDateKey,
  resolveWorkStatus,
  syncAutoLeaveForDate,
} from "@/lib/attendance";

function serializeAttendance(r: any) {
  return {
    id: String(r._id),
    date: r.date,
    checkInTime: r.checkInTime,
    checkOutTime: r.checkOutTime,
    status: r.status,
    hoursWorked: r.hoursWorked ?? 0,
    breakMinutes: r.breakMinutes ?? 0,
    isOnBreak: Boolean(r.activeBreakStartAt),
    autoCheckedOut: Boolean(r.autoCheckedOut),
    note: r.note || "",
  };
}

// GET /api/employee/attendance - Fetch employee's attendance history + today's record
export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await connectToDatabase();

    const today = getTodayDateKey();
    await finalizeStaleSessions(user.userId);

    // Sync auto-leave for yesterday (skips weekends automatically)
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    await syncAutoLeaveForDate(getTodayDateKey(yesterday));

    const { searchParams } = new URL(req.url);
    const dateParam = searchParams.get("date");
    const statusFilter = searchParams.get("status");

    const filter: Record<string, any> = { employee: user.userId };
    if (dateParam) {
      filter.date = dateParam;
    }
    if (
      statusFilter &&
      ["Present", "Half Day", "Leave", "Absent"].includes(statusFilter)
    ) {
      filter.status = statusFilter;
    }

    const [records, todayRecord] = await Promise.all([
      Attendance.find(filter).sort({ date: -1 }).limit(60).lean(),
      Attendance.findOne({ employee: user.userId, date: today }).lean(),
    ]);

    return NextResponse.json({
      today,
      todayRecord: todayRecord ? serializeAttendance(todayRecord) : null,
      records: records.map(serializeAttendance),
    });
  } catch (error) {
    console.error("Error fetching attendance:", error);
    return NextResponse.json(
      { error: "Failed to fetch attendance records" },
      { status: 500 }
    );
  }
}

// POST /api/employee/attendance - checkin, checkout, start_break, end_break, or leave
export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await connectToDatabase();

    const body = await req.json();
    const { action, note = "", date } = body;
    const targetDate = date || getTodayDateKey();
    const now = new Date();
    const nowTime = getCurrentTimeHHMM(now);

    if (
      !["checkin", "checkout", "start_break", "end_break", "leave"].includes(
        action
      )
    ) {
      return NextResponse.json(
        { error: "Invalid action." },
        { status: 400 }
      );
    }

    if (action === "checkin") {
      let record = await Attendance.findOne({
        employee: user.userId,
        date: targetDate,
      });

      if (!record) {
        record = await Attendance.create({
          employee: user.userId,
          date: targetDate,
          checkInTime: nowTime,
          checkOutTime: null,
          status: "Present",
          hoursWorked: 0,
          breakMinutes: 0,
          activeBreakStartAt: null,
          lastActiveAt: now,
          autoCheckedOut: false,
          note: note || "Checked in",
        });
      } else {
        if (!record.checkInTime) {
          record.checkInTime = nowTime;
        }
        record.status = "Present";
        record.lastActiveAt = now;
        if (note) record.note = note;
        await record.save();
      }

      await User.updateOne(
        { _id: user.userId },
        { $set: { presenceStatus: "Available", presenceUpdatedAt: now } }
      );

      return NextResponse.json({
        success: true,
        message: `Checked in at ${record.checkInTime}`,
        record: serializeAttendance(record),
      });
    }

    if (action === "start_break") {
      const record = await Attendance.findOne({
        employee: user.userId,
        date: targetDate,
      });

      if (!record || !record.checkInTime || record.checkOutTime) {
        return NextResponse.json(
          { error: "You must be actively checked in to start a break." },
          { status: 400 }
        );
      }

      if (record.activeBreakStartAt) {
        return NextResponse.json(
          { error: "Break is already active." },
          { status: 400 }
        );
      }

      record.activeBreakStartAt = now;
      record.lastActiveAt = now;
      await record.save();
      await User.updateOne(
        { _id: user.userId },
        { $set: { presenceStatus: "On Break", presenceUpdatedAt: now } }
      );

      return NextResponse.json({
        success: true,
        message: `Break started at ${nowTime}`,
        record: serializeAttendance(record),
      });
    }

    if (action === "end_break") {
      const record = await Attendance.findOne({
        employee: user.userId,
        date: targetDate,
      });

      if (!record || !record.activeBreakStartAt) {
        return NextResponse.json(
          { error: "No active break found." },
          { status: 400 }
        );
      }

      const breakMins = Math.max(
        1,
        Math.round((now.getTime() - record.activeBreakStartAt.getTime()) / 60000)
      );
      record.breakMinutes = (record.breakMinutes || 0) + breakMins;
      record.activeBreakStartAt = null;
      record.lastActiveAt = now;
      await record.save();
      await User.updateOne(
        { _id: user.userId },
        { $set: { presenceStatus: "Available", presenceUpdatedAt: now } }
      );

      return NextResponse.json({
        success: true,
        message: `Break ended (+${breakMins}m, total ${record.breakMinutes}m)`,
        record: serializeAttendance(record),
      });
    }

    if (action === "checkout") {
      const record = await Attendance.findOne({
        employee: user.userId,
        date: targetDate,
      });

      if (!record || !record.checkInTime) {
        return NextResponse.json(
          { error: "No check-in record found for today. Please check in first." },
          { status: 400 }
        );
      }

      if (record.activeBreakStartAt) {
        const breakMins = Math.max(
          0,
          Math.round(
            (now.getTime() - record.activeBreakStartAt.getTime()) / 60000
          )
        );
        record.breakMinutes = (record.breakMinutes || 0) + breakMins;
        record.activeBreakStartAt = null;
      }

      record.checkOutTime = nowTime;
      record.lastActiveAt = now;
      record.autoCheckedOut = false;
      record.hoursWorked = calculateNetHoursWorked(
        record.checkInTime,
        nowTime,
        record.breakMinutes || 0
      );
      record.status = resolveWorkStatus(record.hoursWorked);
      if (note) record.note = note;
      await record.save();
      await User.updateOne(
        { _id: user.userId },
        { $set: { presenceStatus: "Offline", presenceUpdatedAt: now } }
      );

      return NextResponse.json({
        success: true,
        message: `Checked out at ${nowTime} (${record.hoursWorked}h net worked — ${record.status})`,
        record: serializeAttendance(record),
      });
    }

    // action === "leave"
    const record = await Attendance.findOneAndUpdate(
      { employee: user.userId, date: targetDate },
      {
        $set: {
          status: "Leave",
          checkInTime: null,
          checkOutTime: null,
          hoursWorked: 0,
          breakMinutes: 0,
          activeBreakStartAt: null,
          autoCheckedOut: false,
          note: note || "Marked as Leave",
        },
      },
      { new: true, upsert: true }
    );

    return NextResponse.json({
      success: true,
      message: `Marked as Leave for ${targetDate}`,
      record: serializeAttendance(record),
    });
  } catch (error) {
    console.error("Error updating attendance:", error);
    return NextResponse.json(
      { error: "Failed to update attendance" },
      { status: 500 }
    );
  }
}
