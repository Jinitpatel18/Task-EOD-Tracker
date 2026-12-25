import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { User } from "@/models/User";
import { getSessionUser } from "@/lib/auth";

// GET /api/users - Active users, used by assignee pickers and @mention autocomplete
export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    await connectToDatabase();

    const users = await User.find({ isActive: true })
      .select("name email role")
      .sort({ name: 1 })
      .lean();

    return NextResponse.json({
      users: users.map((u) => ({
        id: String(u._id),
        name: u.name,
        email: u.email,
        role: u.role,
      })),
    });
  } catch (error: any) {
    console.error("List users error:", error);
    return NextResponse.json({ error: error.message || "Failed to load users" }, { status: 500 });
  }
}
