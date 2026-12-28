import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { getSessionUser, SESSION_COOKIE_NAME } from "@/lib/auth";
import { recordCheckOutOnLogout } from "@/lib/attendance";

export async function POST() {
  try {
    const user = await getSessionUser();
    if (user && user.role === "EMPLOYEE") {
      await connectToDatabase();
      await recordCheckOutOnLogout(user.userId);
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
