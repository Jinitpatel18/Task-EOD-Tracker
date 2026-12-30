import { NextRequest, NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Notification } from "@/models/Notification";
import { getSessionUser } from "@/lib/auth";
import { checkAndCreateEodReminder } from "@/lib/notifications";

// GET /api/notifications - Fetch latest notifications + unread count for current user
export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await connectToDatabase();

    // Auto-trigger evening EOD reminder if applicable (idempotent)
    await checkAndCreateEodReminder(user.userId, user.role);

    const [items, unreadCount] = await Promise.all([
      Notification.find({ recipient: user.userId })
        .sort({ createdAt: -1 })
        .limit(25)
        .lean(),
      Notification.countDocuments({ recipient: user.userId, isRead: false }),
    ]);

    return NextResponse.json({
      unreadCount,
      notifications: items.map((n: any) => ({
        id: String(n._id),
        type: n.type,
        title: n.title,
        message: n.message,
        link: n.link,
        isRead: Boolean(n.isRead),
        createdAt: n.createdAt,
      })),
    });
  } catch (error) {
    console.error("Fetch notifications error:", error);
    return NextResponse.json(
      { error: "Failed to load notifications" },
      { status: 500 }
    );
  }
}

// PATCH /api/notifications - Mark one or all notifications as read
export async function PATCH(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id, markAll } = await req.json();
    await connectToDatabase();

    if (markAll) {
      await Notification.updateMany(
        { recipient: user.userId, isRead: false },
        { $set: { isRead: true } }
      );
    } else if (id) {
      await Notification.updateOne(
        { _id: id, recipient: user.userId },
        { $set: { isRead: true } }
      );
    }

    const unreadCount = await Notification.countDocuments({
      recipient: user.userId,
      isRead: false,
    });

    return NextResponse.json({ success: true, unreadCount });
  } catch (error) {
    console.error("Update notifications error:", error);
    return NextResponse.json(
      { error: "Failed to update notifications" },
      { status: 500 }
    );
  }
}
