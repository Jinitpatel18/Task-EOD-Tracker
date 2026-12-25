import { NextRequest, NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Issue } from "@/models/Issue";
import { Project } from "@/models/Project";
import { getSessionUser } from "@/lib/auth";
import { accessLevelFor } from "@/lib/permissions";
import { findIssue } from "@/lib/keys";
import { logActivity } from "@/lib/activity";

interface RouteParams {
  params: Promise<{ id: string }>;
}

// POST /api/issues/[id]/watch - Toggle the caller as a watcher
export async function POST(req: NextRequest, { params }: RouteParams) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await params;
    await connectToDatabase();

    const issue = await findIssue(id);
    if (!issue) return NextResponse.json({ error: "Issue not found" }, { status: 404 });

    const project = await Project.findById(issue.project).lean();
    if (!project || !accessLevelFor(user, project)) {
      return NextResponse.json({ error: "Issue not found" }, { status: 404 });
    }

    const isWatching = issue.watchers.some((w) => String(w) === user.userId);
    issue.watchers = (isWatching
      ? issue.watchers.filter((w) => String(w) !== user.userId)
      : [...issue.watchers, user.userId as any]) as any;
    await issue.save();

    await logActivity({
      project: project._id,
      issue: issue._id,
      actor: user,
      action: "watched",
      message: isWatching ? "stopped watching this issue" : "started watching this issue",
    });

    return NextResponse.json({ success: true, watching: !isWatching });
  } catch (error: any) {
    console.error("Toggle watch error:", error);
    return NextResponse.json({ error: error.message || "Failed to update watch" }, { status: 500 });
  }
}
