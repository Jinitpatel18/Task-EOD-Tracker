import { Attendance } from "@/models/Attendance";
import { User } from "@/models/User";

const TIMEZONE = "Asia/Kolkata";

/** Returns today's date string in YYYY-MM-DD (IST) */
export function getTodayDateKey(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** Returns current time string in HH:MM 24-hour format (IST) */
export function getCurrentTimeHHMM(now = new Date()): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(now);
}

/** Calculates hours worked between two HH:MM strings */
export function calculateHoursWorked(
  checkInTime: string | null | undefined,
  checkOutTime: string | null | undefined
): number {
  if (!checkInTime || !checkOutTime) return 0;

  const [inH, inM] = checkInTime.split(":").map(Number);
  const [outH, outM] = checkOutTime.split(":").map(Number);
  if (
    Number.isNaN(inH) ||
    Number.isNaN(inM) ||
    Number.isNaN(outH) ||
    Number.isNaN(outM)
  ) {
    return 0;
  }

  const inMinutes = inH * 60 + inM;
  const outMinutes = outH * 60 + outM;
  const diffMinutes = outMinutes - inMinutes;
  if (diffMinutes <= 0) return 0;

  return Math.round((diffMinutes / 60) * 100) / 100;
}

/** Records check-in on login (preserves original check-in time if already checked in today) */
export async function recordCheckInOnLogin(userId: string) {
  const today = getTodayDateKey();
  const nowTime = getCurrentTimeHHMM();

  const existing = await Attendance.findOne({ employee: userId, date: today });
  if (!existing) {
    await Attendance.create({
      employee: userId,
      date: today,
      checkInTime: nowTime,
      checkOutTime: null,
      status: "Present",
      hoursWorked: 0,
      note: "Auto check-in on login",
    });
    return;
  }

  if (!existing.checkInTime) {
    existing.checkInTime = nowTime;
    existing.status = "Present";
    await existing.save();
  }
}

/** Records check-out on logout and computes hours worked */
export async function recordCheckOutOnLogout(userId: string) {
  const today = getTodayDateKey();
  const nowTime = getCurrentTimeHHMM();

  const existing = await Attendance.findOne({ employee: userId, date: today });
  if (!existing || !existing.checkInTime) return;

  existing.checkOutTime = nowTime;
  existing.hoursWorked = calculateHoursWorked(existing.checkInTime, nowTime);
  existing.status = "Present";
  await existing.save();
}

/**
 * Ensures any active employee who did not check in on a past date (< today)
 * has their attendance automatically marked as "Leave" for that date.
 */
export async function syncAutoLeaveForDate(dateKey: string) {
  const today = getTodayDateKey();
  if (dateKey >= today) return;

  const employees = await User.find({ role: "EMPLOYEE", isActive: true })
    .select("_id createdAt")
    .lean();

  if (employees.length === 0) return;

  const existing = await Attendance.find({ date: dateKey })
    .select("employee")
    .lean();
  const existingSet = new Set(existing.map((r) => String(r.employee)));

  const missingOps = employees
    .filter((emp) => {
      if (existingSet.has(String(emp._id))) return false;
      const joinedKey = getTodayDateKey(new Date(emp.createdAt));
      return dateKey >= joinedKey;
    })
    .map((emp) => ({
      updateOne: {
        filter: { employee: emp._id, date: dateKey },
        update: {
          $setOnInsert: {
            employee: emp._id,
            date: dateKey,
            checkInTime: null,
            checkOutTime: null,
            status: "Leave" as const,
            hoursWorked: 0,
            note: "Auto-marked Leave (No check-in)",
          },
        },
        upsert: true,
      },
    }));

  if (missingOps.length > 0) {
    await Attendance.bulkWrite(missingOps);
  }
}
