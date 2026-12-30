import { Attendance, AttendanceStatus } from "@/models/Attendance";
import { User } from "@/models/User";

const TIMEZONE = "Asia/Kolkata";
export const HALF_DAY_THRESHOLD_HOURS = 4;

/** Returns date string in YYYY-MM-DD (IST) */
export function getTodayDateKey(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** Returns time string in HH:MM 24-hour format (IST) */
export function getCurrentTimeHHMM(now = new Date()): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(now);
}

/** Returns true if YYYY-MM-DD falls on Saturday (6) or Sunday (0) */
export function isWeekendDateKey(dateKey: string): boolean {
  const [y, m, d] = dateKey.split("-").map(Number);
  if (!y || !m || !d) return false;
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const day = dt.getUTCDay();
  return day === 0 || day === 6;
}

/** Returns all weekday YYYY-MM-DD keys (inclusive) between startDate and endDate */
export function getWorkingDateKeysInRange(
  startDate: string,
  endDate: string
): string[] {
  const [sy, sm, sd] = startDate.split("-").map(Number);
  const [ey, em, ed] = endDate.split("-").map(Number);
  if (!sy || !sm || !sd || !ey || !em || !ed) return [];

  const cur = new Date(Date.UTC(sy, sm - 1, sd, 12, 0, 0));
  const end = new Date(Date.UTC(ey, em - 1, ed, 12, 0, 0));
  const result: string[] = [];

  while (cur <= end && result.length < 90) {
    const key = cur.toISOString().split("T")[0];
    if (!isWeekendDateKey(key)) {
      result.push(key);
    }
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return result;
}

export const ANNUAL_LEAVE_QUOTA = {
  Casual: 12,
  Sick: 6,
  Earned: 12,
} as const;

/** Calculates net hours worked between checkIn & checkOut minus breakMinutes */
export function calculateNetHoursWorked(
  checkInTime: string | null | undefined,
  checkOutTime: string | null | undefined,
  breakMinutes = 0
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
  const grossMinutes = outMinutes - inMinutes;
  if (grossMinutes <= 0) return 0;

  const netMinutes = Math.max(0, grossMinutes - Math.max(0, breakMinutes));
  return Math.round((netMinutes / 60) * 100) / 100;
}

/** Resolves Present vs Half Day based on net hours worked */
export function resolveWorkStatus(hoursWorked: number): AttendanceStatus {
  if (hoursWorked > 0 && hoursWorked < HALF_DAY_THRESHOLD_HOURS) {
    return "Half Day";
  }
  return "Present";
}

/** Records check-in on login (preserves original check-in time if already checked in today) */
export async function recordCheckInOnLogin(userId: string) {
  const today = getTodayDateKey();
  const now = new Date();
  const nowTime = getCurrentTimeHHMM(now);

  const existing = await Attendance.findOne({ employee: userId, date: today });
  if (!existing) {
    await Attendance.create({
      employee: userId,
      date: today,
      checkInTime: nowTime,
      checkOutTime: null,
      status: "Present",
      hoursWorked: 0,
      breakMinutes: 0,
      activeBreakStartAt: null,
      lastActiveAt: now,
      autoCheckedOut: false,
      note: "Auto check-in on login",
    });
    return;
  }

  if (!existing.checkInTime) {
    existing.checkInTime = nowTime;
    existing.status = "Present";
  }
  existing.lastActiveAt = now;
  await existing.save();
}

/** Records check-out on logout and computes net hours worked */
export async function recordCheckOutOnLogout(userId: string) {
  const today = getTodayDateKey();
  const now = new Date();
  const nowTime = getCurrentTimeHHMM(now);

  const existing = await Attendance.findOne({ employee: userId, date: today });
  if (!existing || !existing.checkInTime) return;

  // Close open break if user logs out while on break
  if (existing.activeBreakStartAt) {
    const breakMins = Math.max(
      0,
      Math.round((now.getTime() - existing.activeBreakStartAt.getTime()) / 60000)
    );
    existing.breakMinutes = (existing.breakMinutes || 0) + breakMins;
    existing.activeBreakStartAt = null;
  }

  existing.checkOutTime = nowTime;
  existing.lastActiveAt = now;
  existing.autoCheckedOut = false;
  existing.hoursWorked = calculateNetHoursWorked(
    existing.checkInTime,
    nowTime,
    existing.breakMinutes || 0
  );
  existing.status = resolveWorkStatus(existing.hoursWorked);
  await existing.save();
}

/** Updates lastActiveAt heartbeat for today's active shift */
export async function recordHeartbeat(userId: string) {
  const today = getTodayDateKey();
  const now = new Date();
  await Attendance.updateOne(
    {
      employee: userId,
      date: today,
      checkInTime: { $ne: null },
      checkOutTime: null,
    },
    { $set: { lastActiveAt: now } }
  );
}

/**
 * Auto-closes any stale past-day shifts (< today) where an employee checked in
 * but forgot to log out / check out, using their lastActiveAt timestamp.
 */
export async function finalizeStaleSessions(employeeId?: string) {
  const today = getTodayDateKey();
  const query: Record<string, any> = {
    date: { $lt: today },
    checkInTime: { $ne: null },
    checkOutTime: null,
    status: { $in: ["Present", "Half Day"] },
  };
  if (employeeId) {
    query.employee = employeeId;
  }

  const staleRecords = await Attendance.find(query);
  if (staleRecords.length === 0) return;

  for (const rec of staleRecords) {
    const fallbackEnd = rec.lastActiveAt
      ? getCurrentTimeHHMM(rec.lastActiveAt)
      : rec.checkInTime!;

    if (rec.activeBreakStartAt && rec.lastActiveAt) {
      const extraBreak = Math.max(
        0,
        Math.round(
          (rec.lastActiveAt.getTime() - rec.activeBreakStartAt.getTime()) / 60000
        )
      );
      rec.breakMinutes = (rec.breakMinutes || 0) + extraBreak;
      rec.activeBreakStartAt = null;
    } else {
      rec.activeBreakStartAt = null;
    }

    rec.checkOutTime = fallbackEnd;
    rec.hoursWorked = calculateNetHoursWorked(
      rec.checkInTime,
      fallbackEnd,
      rec.breakMinutes || 0
    );
    rec.status = resolveWorkStatus(rec.hoursWorked);
    rec.autoCheckedOut = true;
    rec.note = rec.note
      ? `${rec.note} • Auto check-out (last active)`
      : "Auto check-out (last active)";
    await rec.save();
  }
}

/**
 * Ensures any active employee who did not check in on a past working day (< today,
 * excluding weekends) has their attendance automatically marked as "Leave".
 */
export async function syncAutoLeaveForDate(dateKey: string) {
  const today = getTodayDateKey();
  if (dateKey >= today || isWeekendDateKey(dateKey)) return;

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
            breakMinutes: 0,
            activeBreakStartAt: null,
            lastActiveAt: null,
            autoCheckedOut: false,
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
