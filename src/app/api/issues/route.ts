import { NextRequest, NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Issue } from "@/models/Issue";
import { Sprint } from "@/models/Sprint";
import { getSessionUser } from "@/lib/auth";
import { accessibleProjectIds, requireProjectAccess } from "@/lib/permissions";
import { nextIssueKey } from "@/lib/keys";
import { logActivity } from "@/lib/activity";
import { firstStatus, isDoneStatus } from "@/lib/workflow";
import { serializeIssue } from "@/lib/serialize";

const POPULATE = [
  { path: "project", select: "key name" },
  { path: "assignedTo", select: "name email" },
  { path: "reporter", select: "name email" },
  { path: "parent", select: "key title status" },
  { path: "sprint", select: "name status" },
];

// GET /api/issues - Filtered issue list (board, backlog, search results)
export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    await connectToDatabase();

    const { searchParams } = new URL(req.url);
    const projectKey = searchParams.get("project");
    const sprint = searchParams.get("sprint");
    const assignee = searchParams.get("assignee");
    const status = searchParams.get("status");
    const type = searchParams.get("type");
    const priority = searchParams.get("priority");
    const label = searchParams.get("label");
    const q = searchParams.get("q");
    const limit = Math.min(Number(searchParams.get("limit")) || 200, 500);

    const query: any = {};

    if (projectKey && projectKey !== "all") {
      const access = await requireProjectAccess(user, projectKey, "VIEWER");
      if (!access) return NextResponse.json({ error: "Project not found" }, { status: 404 });
      query.project = access.project._id;
    } else {
      const { all, ids } = await accessibleProjectIds(user);
      if (!all) query.project = { $in: ids };
    }

    if (sprint === "backlog") query.sprint = null;
    else if (sprint === "active") {
      const active = await Sprint.findOne({ project: query.project, status: "active" }).lean();
      query.sprint = active ? active._id : null;
    } else if (sprint && sprint !== "all") {
      query.sprint = sprint;
    }

    if (assignee === "me") query.assignedTo = user.userId;
    else if (assignee === "unassigned") query.assignedTo = null;
    else if (assignee && assignee !== "all") query.assignedTo = assignee;

    if (status && status !== "all") query.status = status;
    if (type && type !== "all") query.type = type;
    if (priority && priority !== "all") query.priority = priority;
    if (label && label !== "all") query.labels = label;

    if (q && q.trim()) {
      const regex = new RegExp(q.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      query.$or = [{ title: regex }, { description: regex }, { key: regex }, { labels: regex }];
    }

    const issues = await Issue.find(query)
      .populate(POPULATE)
      .sort({ updatedAt: -1 })
      .limit(limit)
      .lean();

    return NextResponse.json({ issues: issues.map(serializeIssue) });
  } catch (error: any) {
    console.error("List issues error:", error);
    return NextResponse.json({ error: error.message || "Failed to load issues" }, { status: 500 });
  }
}

// POST /api/issues - Create an issue
export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = await req.json();
    const {
      projectKey,
      type = "Task",
      title,
      description = "",
      assignedTo = null,
      priority = "Medium",
      status,
      dueDate = null,
      storyPoints = null,
      labels = [],
      parentKey = null,
      sprintId = null,
    } = body;

    if (!projectKey) {
      return NextResponse.json({ error: "projectKey is required" }, { status: 400 });
    }
    if (!title || !String(title).trim()) {
      return NextResponse.json({ error: "Title is required" }, { status: 400 });
    }

    await connectToDatabase();

    const access = await requireProjectAccess(user, projectKey, "MEMBER");
    if (!access) {
      return NextResponse.json({ error: "You need member access to create issues" }, { status: 403 });
    }

    const project = access.project;
    const { key, keyNum } = await nextIssueKey(project._id);
    const initialStatus = status || firstStatus(project.workflow);

    if (!project.workflow.some((s) => s.name === initialStatus)) {
      return NextResponse.json({ error: "Invalid status for this project" }, { status: 400 });
    }

    let sprint: string | null = null;
    if (sprintId === "active") {
      const active = await Sprint.findOne({ project: project._id, status: "active" }).lean();
      sprint = active ? String(active._id) : null;
    } else if (sprintId) {
      sprint = String(sprintId);
    }

    let parent: string | null = null;
    if (parentKey) {
      const parentIssue = await Issue.findOne({
        key: String(parentKey).toUpperCase(),
        project: project._id,
      }).lean();
      if (parentIssue) parent = String(parentIssue._id);
    }

    const issue = await Issue.create({
      key,
      keyNum,
      project: project._id,
      type,
      title: String(title).trim(),
      description: String(description || "").trim(),
      status: initialStatus,
      priority,
      assignedTo: assignedTo || null,
      assignedBy: user.userId,
      reporter: user.userId,
      assignedDate: new Date(),
      dueDate: dueDate ? new Date(dueDate) : null,
      labels: Array.isArray(labels) ? labels.filter(Boolean) : [],
      storyPoints:
        storyPoints === null || storyPoints === "" || storyPoints === undefined
          ? null
          : Number(storyPoints),
      sprint,
      parent,
      watchers: [user.userId],
      completedAt: isDoneStatus(project.workflow, initialStatus) ? new Date() : null,
    });

    await logActivity({
      project: project._id,
      issue: issue._id,
      actor: user,
      action: "created",
      message: `created ${key}`,
      meta: { title: issue.title },
    });

    const populated: any = await Issue.findById(issue._id).populate(POPULATE).lean();
    return NextResponse.json({ success: true, issue: serializeIssue(populated) }, { status: 201 });
  } catch (error: any) {
    console.error("Create issue error:", error);
    return NextResponse.json({ error: error.message || "Failed to create issue" }, { status: 500 });
  }
}
