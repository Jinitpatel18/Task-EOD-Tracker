import { Notification, NotificationType } from "@/models/Notification";
import { User } from "@/models/User";
import { Attendance } from "@/models/Attendance";
import { EodReport } from "@/models/EodReport";
import { getTodayDateKey } from "@/lib/attendance";

interface CreateNotificationParams {
  recipientId: string;
  type: NotificationType;
  title: string;
  message: string;
  link?: string;
  dedupeKey?: string;
}

/** Creates a notification; idempotent when dedupeKey is provided */
export async function createNotification({
  recipientId,
  type,
  title,
  message,
  link = "/",
  dedupeKey,
}: CreateNotificationParams) {
  if (dedupeKey) {
    await Notification.updateOne(
      { recipient: recipientId, dedupeKey },
      {
        $setOnInsert: {
          recipient: recipientId,
          type,
          title,
          message,
          link,
          isRead: false,
          dedupeKey,
        },
      },
      { upsert: true }
    );
    return;
  }

  await Notification.create({
    recipient: recipientId,
    type,
    title,
    message,
    link,
    isRead: false,
    dedupeKey: null,
  });
}

/** Sends a notification to all active ADMIN users */
export async function notifyAdmins({
  type,
  title,
  message,
  link = "/admin/dashboard",
  dedupeKey,
}: Omit<CreateNotificationParams, "recipientId">) {
  const admins = await User.find({ role: "ADMIN", isActive: true })
    .select("_id")
    .lean();

  await Promise.all(
    admins.map((admin) =>
      createNotification({
        recipientId: String(admin._id),
        type,
        title,
        message,
        link,
        dedupeKey,
      })
    )
  );
}

/**
 * Checks if an active EMPLOYEE checked in today, hasn't submitted EOD yet,
 * and it's past 18:00 IST. Creates at most one EOD_REMINDER per day.
 */
export async function checkAndCreateEodReminder(
  userId: string,
  role: "ADMIN" | "EMPLOYEE"
) {
  if (role !== "EMPLOYEE") return;

  const now = new Date();
  const istHour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      hour12: false,
    }).format(now)
  );

  if (Number.isNaN(istHour) || istHour < 18) return;

  const today = getTodayDateKey(now);

  const [att, eod] = await Promise.all([
    Attendance.findOne({ employee: userId, date: today, checkInTime: { $ne: null } })
      .select("_id")
      .lean(),
    EodReport.findOne({ employee: userId, reportDate: today })
      .select("_id")
      .lean(),
  ]);

  if (!att || eod) return;

  await createNotification({
    recipientId: userId,
    type: "EOD_REMINDER",
    title: "EOD Report Reminder",
    message: `You checked in today (${today}) and haven't submitted your End-of-Day report yet.`,
    link: "/employee/eod",
    dedupeKey: `eod_reminder:${today}`,
  });
}
