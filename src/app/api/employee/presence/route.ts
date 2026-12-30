import { NextRequest, NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { User, PresenceStatus } from "@/models/User";
import { getSessionUser } from "@/lib/auth";

const VALID_STATUSES: PresenceStatus[] = [
  "Available",
  "In Focus",
  "In a Meeting",
  "On Break",
  "Offline",
];

// GET /api/employee/presence - Get current user's live presence status
export async function GET() {
  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await connectToDatabase();
    const user = await User.findById(session.userId)
      .select("presenceStatus presenceNote presenceUpdatedAt")
      .lean();

    return NextResponse.json({
      presenceStatus: user?.presenceStatus || "Available",
      presenceNote: user?.presenceNote || "",
      presenceUpdatedAt: user?.presenceUpdatedAt || null,
    });
  } catch (error) {
    console.error("Presence fetch error:", error);
    return NextResponse.json(
      { error: "Failed to fetch presence" },
      { status: 500 }
    );
  }
}

// PATCH /api/employee/presence - Update live presence status & optional note
export async function PATCH(req: NextRequest) {
  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { presenceStatus, presenceNote } = await req.json();

    if (!VALID_STATUSES.includes(presenceStatus)) {
      return NextResponse.json(
        { error: "Invalid presence status" },
        { status: 400 }
      );
    }

    await connectToDatabase();

    const updateFields: Record<string, any> = {
      presenceStatus,
      presenceUpdatedAt: new Date(),
    };
    if (typeof presenceNote === "string") {
      updateFields.presenceNote = presenceNote.trim().slice(0, 100);
    }

    const updated = await User.findByIdAndUpdate(
      session.userId,
      { $set: updateFields },
      { new: true }
    )
      .select("presenceStatus presenceNote presenceUpdatedAt")
      .lean();

    return NextResponse.json({
      success: true,
      presenceStatus: updated?.presenceStatus || presenceStatus,
      presenceNote: updated?.presenceNote || "",
      presenceUpdatedAt: updated?.presenceUpdatedAt || null,
    });
  } catch (error) {
    console.error("Presence update error:", error);
    return NextResponse.json(
      { error: "Failed to update presence" },
      { status: 500 }
    );
  }
}
