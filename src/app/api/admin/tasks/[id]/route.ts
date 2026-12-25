import { NextRequest, NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Issue } from "@/models/Issue";
import { Project } from "@/models/Project";
import { EodReportItem } from "@/models/EodReportItem";
import { Comment } from "@/models/Comment";
import { Activity } from "@/models/Activity";
import { getSessionUser } from "@/lib/auth";
import { logActivity } from "@/lib/activity";
import { isDoneStatus } from "@/lib/workflow";
import { serializeIssue } from "@/lib/serialize";

interface RouteParams {
  params: Promise<{ id: string }>;
}

// PUT /api/admin/tasks/[id] - Update issue
export async function PUT(req: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params;
    const body = await req.json();

    await connectToDatabase();

    const issue = await Issue.findById(id);
    if (!issue) {
      return NextResponse.json({ error: "Task not found" }, { status: 404 });
    }

    const project = await Project.findById(issue.project).lean();
    const previousStatus = issue.status;

    if (body.title) issue.title = body.title.trim();
    if (typeof body.description === "string") issue.description = body.description.trim();
    if (body.priority) issue.priority = body.priority;
    if (body.status && body.status !== previousStatus) {
      const allowed = project?.workflow?.map((s) => s.name) || [];
      if (allowed.length && !allowed.includes(body.status)) {
        return NextResponse.json({ error: "Invalid status for this project" }, { status: 400 });
      }
      issue.status = body.status;
      issue.completedAt = isDoneStatus(project?.workflow, body.status) ? new Date() : null;
    }
    if (body.assignedTo) issue.assignedTo = body.assignedTo;
    if (body.assignedDate) issue.assignedDate = new Date(body.assignedDate);
    if (body.dueDate) issue.dueDate = new Date(body.dueDate);
    if (typeof body.comment === "string") issue.comment = body.comment;
    if (Array.isArray(body.labels)) issue.labels = body.labels;
    if (body.storyPoints !== undefined) {
      issue.storyPoints =
        body.storyPoints === null || body.storyPoints === "" ? null : Number(body.storyPoints);
    }

    await issue.save();

    const user = await getSessionUser();
    if (user && issue.status !== previousStatus) {
      await logActivity({
        project: issue.project,
        issue: issue._id,
        actor: user,
        action: "status_changed",
        field: "status",
        from: previousStatus,
        to: issue.status,
        message: `moved this issue from ${previousStatus} to ${issue.status}`,
      });
    }

    const populated: any = await Issue.findById(id)
      .populate("assignedTo", "name email")
      .populate("assignedBy", "name email")
      .populate("project", "key name")
      .lean();

    return NextResponse.json({ success: true, task: serializeIssue(populated) });
  } catch (error: any) {
    console.error("Update task error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to update task" },
      { status: 500 }
    );
  }
}

// DELETE /api/admin/tasks/[id] - Delete issue and its history
export async function DELETE(req: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params;
    await connectToDatabase();

    const issue = await Issue.findById(id);
    if (!issue) {
      return NextResponse.json({ error: "Task not found" }, { status: 404 });
    }

    await Promise.all([
      EodReportItem.deleteMany({ task: id }),
      Comment.deleteMany({ issue: id }),
      Activity.deleteMany({ issue: id }),
      Issue.deleteOne({ _id: id }),
    ]);

    return NextResponse.json({
      success: true,
      message: "Task and related report items deleted successfully",
    });
  } catch (error: any) {
    console.error("Delete task error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to delete task" },
      { status: 500 }
    );
  }
}
