import { NextRequest, NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Attendance } from "@/models/Attendance";
import { getSessionUser } from "@/lib/auth";
import {
  calculateHoursWorked,
  getCurrentTimeHHMM,
  getTodayDateKey,
  syncAutoLeaveForDate,
} from "@/lib/attendance";

// GET /api/employee/attendance - Fetch employee's attendance history + today's record
export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await connectToDatabase();

    const today = getTodayDateKey();
    // Sync auto-leave for yesterday so missed check-ins appear as Leave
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
    if (statusFilter && ["Present", "Leave", "Absent"].includes(statusFilter)) {
      filter.status = statusFilter;
    }

    const [records, todayRecord] = await Promise.all([
      Attendance.find(filter).sort({ date: -1 }).limit(60).lean(),
      Attendance.findOne({ employee: user.userId, date: today }).lean(),
    ]);

    return NextResponse.json({
      today,
      todayRecord: todayRecord
        ? {
            id: String(todayRecord._id),
            date: todayRecord.date,
            checkInTime: todayRecord.checkInTime,
            checkOutTime: todayRecord.checkOutTime,
            status: todayRecord.status,
            hoursWorked: todayRecord.hoursWorked,
            note: todayRecord.note || "",
          }
        : null,
      records: records.map((r) => ({
        id: String(r._id),
        date: r.date,
        checkInTime: r.checkInTime,
        checkOutTime: r.checkOutTime,
        status: r.status,
        hoursWorked: r.hoursWorked,
        note: r.note || "",
      })),
    });
  } catch (error) {
    console.error("Error fetching attendance:", error);
    return NextResponse.json(
      { error: "Failed to fetch attendance records" },
      { status: 500 }
    );
  }
}

// POST /api/employee/attendance - Perform checkin, checkout, or mark leave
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
    const nowTime = getCurrentTimeHHMM();

    if (!["checkin", "checkout", "leave"].includes(action)) {
      return NextResponse.json(
        { error: "Invalid action. Must be checkin, checkout, or leave." },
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
          note: note || "Checked in",
        });
      } else {
        if (!record.checkInTime) {
          record.checkInTime = nowTime;
        }
        record.status = "Present";
        if (note) record.note = note;
        await record.save();
      }

      return NextResponse.json({
        success: true,
        message: `Checked in at ${record.checkInTime}`,
        record,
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

      record.checkOutTime = nowTime;
      record.hoursWorked = calculateHoursWorked(record.checkInTime, nowTime);
      record.status = "Present";
      if (note) record.note = note;
      await record.save();

      return NextResponse.json({
        success: true,
        message: `Checked out at ${nowTime} (${record.hoursWorked}h worked)`,
        record,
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
          note: note || "Marked as Leave",
        },
      },
      { new: true, upsert: true }
    );

    return NextResponse.json({
      success: true,
      message: `Marked as Leave for ${targetDate}`,
      record,
    });
  } catch (error) {
    console.error("Error updating attendance:", error);
    return NextResponse.json(
      { error: "Failed to update attendance" },
      { status: 500 }
    );
  }
}
