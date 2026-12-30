import { NextRequest, NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Issue } from "@/models/Issue";
import { Project } from "@/models/Project";
import { getSessionUser } from "@/lib/auth";
import { logActivity } from "@/lib/activity";
import { notifyAdmins } from "@/lib/notifications";
import { isDoneStatus } from "@/lib/workflow";
import { serializeIssue } from "@/lib/serialize";

interface RouteParams {
  params: Promise<{ id: string }>;
}

// GET /api/employee/task-detail/:id - Fetch a single issue assigned to the caller
export async function GET(req: NextRequest, { params }: RouteParams) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;

    await connectToDatabase();

    const issue = await Issue.findOne({ _id: id, assignedTo: user.userId })
      .populate("assignedBy", "name email")
      .populate("assignedTo", "name email")
      .populate("project", "key name")
      .lean();

    if (!issue) {
      return NextResponse.json(
        { error: "Task not found or not assigned to you" },
        { status: 404 }
      );
    }

    const data = serializeIssue(issue);
    return NextResponse.json({
      task: { ...data, assignedBy: data.reporter?.name || "Admin" },
    });
  } catch (error: any) {
    console.error("Get task error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to fetch task" },
      { status: 500 }
    );
  }
}

// PATCH /api/employee/task-detail/:id - Move the issue through the project workflow
export async function PATCH(req: NextRequest, { params }: RouteParams) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const { status, comment } = await req.json();

    await connectToDatabase();

    const issue = await Issue.findOne({ _id: id, assignedTo: user.userId });
    if (!issue) {
      return NextResponse.json(
        { error: "Task not found or not assigned to you" },
        { status: 404 }
      );
    }

    const project = await Project.findById(issue.project).lean();
    const previousStatus = issue.status;

    if (status) {
      const allowed = project?.workflow?.map((s) => s.name) || [];
      if (allowed.length && !allowed.includes(status)) {
        return NextResponse.json({ error: "Invalid status value" }, { status: 400 });
      }
      issue.status = status;
      issue.completedAt = isDoneStatus(project?.workflow, status) ? new Date() : null;
    }

    if (typeof comment === "string") {
      issue.comment = comment.trim();
    }

    await issue.save();

    if (status && status !== previousStatus) {
      await logActivity({
        project: issue.project,
        issue: issue._id,
        actor: user,
        action: "status_changed",
        field: "status",
        from: previousStatus,
        to: status,
        message: `moved this issue from ${previousStatus} to ${status}`,
      });
      if (issue.comment) {
        await logActivity({
          project: issue.project,
          issue: issue._id,
          actor: user,
          action: "updated",
          field: "comment",
          message: "left a progress note",
        });
      }
      if (status === "Blocked") {
        await notifyAdmins({
          type: "BLOCKER",
          title: `Task Blocked: ${issue.key}`,
          message: `${user.name} marked "${issue.title}" as Blocked.${issue.comment ? ` Note: ${issue.comment}` : ""}`,
          link: "/admin/dashboard",
        });
      }
    }

    return NextResponse.json({
      success: true,
      task: {
        id: String(issue._id),
        key: issue.key,
        title: issue.title,
        status: issue.status,
        comment: issue.comment,
        updatedAt: issue.updatedAt,
      },
    });
  } catch (error: any) {
    console.error("Update task status error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to update task" },
      { status: 500 }
    );
  }
}

export const dynamic = "force-dynamic";
