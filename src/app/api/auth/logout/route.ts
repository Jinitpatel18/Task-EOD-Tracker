import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { getSessionUser, SESSION_COOKIE_NAME } from "@/lib/auth";
import { recordCheckOutOnLogout } from "@/lib/attendance";
import { User } from "@/models/User";

export async function POST() {
  try {
    const user = await getSessionUser();
    if (user) {
      await connectToDatabase();
      await User.updateOne(
        { _id: user.userId },
        { $set: { presenceStatus: "Offline", presenceUpdatedAt: new Date() } }
      );
      if (user.role === "EMPLOYEE") {
        await recordCheckOutOnLogout(user.userId);
      }
    }
  } catch (err) {
    console.error("Auto check-out error during logout:", err);
  }

  const response = NextResponse.json({
    success: true,
    message: "Logged out successfully",
  });
  response.cookies.delete(SESSION_COOKIE_NAME);
  return response;
}
