import { NextRequest, NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Sprint } from "@/models/Sprint";
import { Issue } from "@/models/Issue";
import { getSessionUser } from "@/lib/auth";
import { requireProjectAccess } from "@/lib/permissions";
import { serializeSprint } from "@/lib/serialize";

// GET /api/sprints?project=KEY
export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const projectKey = searchParams.get("project");
    if (!projectKey) return NextResponse.json({ error: "project is required" }, { status: 400 });

    await connectToDatabase();

    const access = await requireProjectAccess(user, projectKey, "VIEWER");
    if (!access) return NextResponse.json({ error: "Project not found" }, { status: 404 });

    const sprints = await Sprint.find({ project: access.project._id })
      .sort({ createdAt: -1 })
      .lean();

    const counts = await Issue.aggregate([
      { $match: { project: access.project._id, sprint: { $ne: null } } },
      { $group: { _id: "$sprint", count: { $sum: 1 }, points: { $sum: { $ifNull: ["$storyPoints", 0] } } } },
    ]);
    const countMap = new Map(counts.map((c) => [String(c._id), c]));

    return NextResponse.json({
      sprints: sprints.map((s) => ({
        ...serializeSprint(s),
        issueCount: countMap.get(String(s._id))?.count || 0,
        totalPoints: countMap.get(String(s._id))?.points || 0,
      })),
    });
  } catch (error: any) {
    console.error("List sprints error:", error);
    return NextResponse.json({ error: error.message || "Failed to load sprints" }, { status: 500 });
  }
}

// POST /api/sprints - Create a planned sprint
export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { projectKey, name, goal = "", startDate = null, endDate = null } = await req.json();
    if (!projectKey || !name || !String(name).trim()) {
      return NextResponse.json({ error: "Project and sprint name are required" }, { status: 400 });
    }

    await connectToDatabase();

    const access = await requireProjectAccess(user, projectKey, "MEMBER");
    if (!access) {
      return NextResponse.json({ error: "You need member access to create sprints" }, { status: 403 });
    }

    const sprint = await Sprint.create({
      project: access.project._id,
      name: String(name).trim(),
      goal: String(goal).trim(),
      status: "planned",
      startDate: startDate ? new Date(startDate) : null,
      endDate: endDate ? new Date(endDate) : null,
    });

    return NextResponse.json({ success: true, sprint: serializeSprint(sprint) }, { status: 201 });
  } catch (error: any) {
    console.error("Create sprint error:", error);
    return NextResponse.json({ error: error.message || "Failed to create sprint" }, { status: 500 });
  }
}
