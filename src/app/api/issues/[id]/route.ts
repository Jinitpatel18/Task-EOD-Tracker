import { NextRequest, NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Issue } from "@/models/Issue";
import { Project } from "@/models/Project";
import { Sprint } from "@/models/Sprint";
import { Comment } from "@/models/Comment";
import { Activity } from "@/models/Activity";
import { getSessionUser } from "@/lib/auth";
import { accessLevelFor } from "@/lib/permissions";
import { findIssue } from "@/lib/keys";
import { logActivity } from "@/lib/activity";
import { isDoneStatus } from "@/lib/workflow";
import {
  idOrNull,
  serializeActivity,
  serializeComment,
  serializeIssue,
} from "@/lib/serialize";

interface RouteParams {
  params: Promise<{ id: string }>;
}

const POPULATE = [
  { path: "project", select: "key name" },
  { path: "assignedTo", select: "name email" },
  { path: "reporter", select: "name email" },
  { path: "parent", select: "key title status" },
  { path: "sprint", select: "name status" },
];

async function loadIssue(idOrKey: string) {
  const issue = await findIssue(idOrKey);
  if (!issue) return null;
  return issue;
}

// GET /api/issues/[id|KEY] - Issue detail with comments, activity and sub-tasks
export async function GET(req: NextRequest, { params }: RouteParams) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await params;
    await connectToDatabase();

    const issue = await loadIssue(id);
    if (!issue) return NextResponse.json({ error: "Issue not found" }, { status: 404 });

    const project = await Project.findById(issue.project).lean();
    if (!project || !accessLevelFor(user, project)) {
      return NextResponse.json({ error: "Issue not found" }, { status: 404 });
    }

    await issue.populate(POPULATE);
    const [comments, activity, subTasks] = await Promise.all([
      Comment.find({ issue: issue._id }).populate("author", "name email").sort({ createdAt: 1 }).lean(),
      Activity.find({ issue: issue._id }).populate("actor", "name email").sort({ createdAt: -1 }).limit(100).lean(),
      Issue.find({ parent: issue._id }).select("key title status type assignedTo").lean(),
    ]);

    return NextResponse.json({
      issue: {
        ...serializeIssue(issue),
        watching: (issue.watchers || []).some((w) => String(w) === user.userId),
        commentCount: comments.length,
        subTasks: subTasks.map((s: any) => ({
          id: String(s._id),
          key: s.key,
          title: s.title,
          status: s.status,
        })),
      },
      comments: comments.map(serializeComment),
      activity: activity.map(serializeActivity),
      project: { key: project.key, name: project.name, workflow: project.workflow },
    });
  } catch (error: any) {
    console.error("Get issue error:", error);
    return NextResponse.json({ error: error.message || "Failed to load issue" }, { status: 500 });
  }
}

// PATCH /api/issues/[id|KEY] - Update fields, transition status, edit links/attachments
export async function PATCH(req: NextRequest, { params }: RouteParams) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await params;
    const body = await req.json();
    await connectToDatabase();

    const issue = await loadIssue(id);
    if (!issue) return NextResponse.json({ error: "Issue not found" }, { status: 404 });

    const project = await Project.findById(issue.project).lean();
    const level = project ? accessLevelFor(user, project) : null;
    if (!project || !level) return NextResponse.json({ error: "Issue not found" }, { status: 404 });
    if (level === "VIEWER") {
      return NextResponse.json({ error: "Viewers cannot edit issues" }, { status: 403 });
    }

    const changes: { field: string; from: string; to: string; message: string }[] = [];
    const prev = {
      status: issue.status,
      assignedTo: issue.assignedTo ? String(issue.assignedTo) : "",
      priority: issue.priority,
      dueDate: issue.dueDate ? new Date(issue.dueDate).toISOString().slice(0, 10) : "",
      title: issue.title,
      sprint: issue.sprint ? String(issue.sprint) : "",
      storyPoints: issue.storyPoints ?? null,
    };

    if (typeof body.title === "string" && body.title.trim() && body.title.trim() !== issue.title) {
      const nextTitle = body.title.trim();
      changes.push({ field: "title", from: prev.title, to: nextTitle, message: `renamed this issue to "${nextTitle}"` });
      issue.title = nextTitle;
    }

    if (typeof body.description === "string" && body.description !== issue.description) {
      issue.description = body.description;
      changes.push({ field: "description", from: "", to: "", message: "updated the description" });
    }

    if (body.type && ["Task", "Bug", "Story", "Sub-task", "Epic"].includes(body.type)) {
      issue.type = body.type;
    }

    if (body.status && body.status !== issue.status) {
      if (!project.workflow.some((s) => s.name === body.status)) {
        return NextResponse.json({ error: "Invalid status for this project" }, { status: 400 });
      }
      issue.status = body.status;
      issue.completedAt = isDoneStatus(project.workflow, body.status) ? new Date() : null;
      changes.push({
        field: "status",
        from: prev.status,
        to: body.status,
        message: `moved this issue from ${prev.status} to ${body.status}`,
      });
    }

    if (body.priority && ["Low", "Medium", "High"].includes(body.priority) && body.priority !== issue.priority) {
      issue.priority = body.priority;
      changes.push({
        field: "priority",
        from: prev.priority,
        to: body.priority,
        message: `changed priority from ${prev.priority} to ${body.priority}`,
      });
    }

    if (body.assignedTo !== undefined) {
      const nextAssignee = body.assignedTo ? String(body.assignedTo) : "";
      if (nextAssignee !== prev.assignedTo) {
        issue.assignedTo = idOrNull(nextAssignee);
        if (issue.assignedTo) {
          const watcherExists = issue.watchers.some((w) => String(w) === String(issue.assignedTo));
          if (!watcherExists) issue.watchers.push(issue.assignedTo);
        }
        changes.push({
          field: "assignedTo",
          from: prev.assignedTo,
          to: nextAssignee,
          message: nextAssignee ? "changed the assignee" : "unassigned this issue",
        });
      }
    }

    if (body.dueDate !== undefined) {
      const nextDue = body.dueDate ? new Date(body.dueDate).toISOString().slice(0, 10) : "";
      if (nextDue !== prev.dueDate) {
        issue.dueDate = nextDue ? new Date(nextDue) : null;
        changes.push({
          field: "dueDate",
          from: prev.dueDate,
          to: nextDue,
          message: nextDue ? `set the due date to ${nextDue}` : "removed the due date",
        });
      }
    }

    if (body.storyPoints !== undefined) {
      const nextPoints =
        body.storyPoints === null || body.storyPoints === "" ? null : Number(body.storyPoints);
      if (nextPoints !== prev.storyPoints) {
        issue.storyPoints = nextPoints;
        changes.push({
          field: "storyPoints",
          from: String(prev.storyPoints ?? ""),
          to: String(nextPoints ?? ""),
          message: nextPoints === null ? "cleared the estimate" : `estimated this issue at ${nextPoints} points`,
        });
      }
    }

    if (Array.isArray(body.labels)) {
      issue.labels = body.labels.filter((l: unknown) => typeof l === "string" && l.trim());
    }

    if (body.sprintId !== undefined) {
      const nextSprintId = body.sprintId ? String(body.sprintId) : "";
      if (nextSprintId !== prev.sprint) {
        if (!nextSprintId) {
          issue.sprint = null;
          changes.push({ field: "sprint", from: prev.sprint, to: "", message: "moved this issue to the backlog" });
        } else {
          const sprint = await Sprint.findOne({ _id: nextSprintId, project: project._id }).lean();
          if (!sprint) {
            return NextResponse.json({ error: "Sprint not found in this project" }, { status: 400 });
          }
          issue.sprint = sprint._id;
          changes.push({
            field: "sprint",
            from: prev.sprint,
            to: nextSprintId,
            message: `moved this issue to ${sprint.name}`,
          });
        }
      }
    }

    if (Array.isArray(body.links)) {
      const resolved: { type: any; issue: any }[] = [];
      for (const link of body.links) {
        if (!link || !link.key) continue;
        const target = await Issue.findOne({ key: String(link.key).toUpperCase() }).lean();
        if (target && String(target._id) !== String(issue._id)) {
          resolved.push({
            type: ["blocks", "is blocked by", "relates to", "duplicates"].includes(link.type)
              ? link.type
              : "relates to",
            issue: target._id,
          });
        }
      }
      issue.links = resolved as any;
      changes.push({ field: "links", from: "", to: "", message: "updated linked issues" });
    }

    if (Array.isArray(body.attachments)) {
      issue.attachments = body.attachments
        .filter((a: any) => a && a.name && a.url)
        .map((a: any) => ({ name: String(a.name).slice(0, 120), url: String(a.url) }));
      changes.push({ field: "attachments", from: "", to: "", message: "updated attachments" });
    }

    await issue.save();

    for (const change of changes) {
      await logActivity({
        project: project._id,
        issue: issue._id,
        actor: user,
        action: change.field === "status" ? "status_changed" : change.field === "sprint" ? "sprint_changed" : change.field === "links" ? "linked" : change.field === "assignedTo" ? "assigned" : "updated",
        field: change.field,
        from: change.from,
        to: change.to,
        message: change.message,
      });
    }

    const populated: any = await Issue.findById(issue._id).populate(POPULATE).lean();
    return NextResponse.json({ success: true, issue: serializeIssue(populated) });
  } catch (error: any) {
    console.error("Update issue error:", error);
    return NextResponse.json({ error: error.message || "Failed to update issue" }, { status: 500 });
  }
}

// DELETE /api/issues/[id|KEY] - Project admins only
export async function DELETE(req: NextRequest, { params }: RouteParams) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await params;
    await connectToDatabase();

    const issue = await loadIssue(id);
    if (!issue) return NextResponse.json({ error: "Issue not found" }, { status: 404 });

    const project = await Project.findById(issue.project).lean();
    const level = project ? accessLevelFor(user, project) : null;
    if (!project || level !== "ADMIN") {
      return NextResponse.json({ error: "Project admin access required" }, { status: 403 });
    }

    await Promise.all([
      Comment.deleteMany({ issue: issue._id }),
      Activity.deleteMany({ issue: issue._id }),
      Issue.updateMany({ parent: issue._id }, { $set: { parent: null } }),
      Issue.updateMany({ "links.issue": issue._id }, { $pull: { links: { issue: issue._id } } }),
      Issue.deleteOne({ _id: issue._id }),
    ]);

    return NextResponse.json({ success: true, message: `Deleted ${issue.key}` });
  } catch (error: any) {
    console.error("Delete issue error:", error);
    return NextResponse.json({ error: error.message || "Failed to delete issue" }, { status: 500 });
  }
}
