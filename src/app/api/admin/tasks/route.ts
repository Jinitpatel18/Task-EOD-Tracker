import { NextRequest, NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Issue } from "@/models/Issue";
import { Project } from "@/models/Project";
import { User } from "@/models/User";
import { getSessionUser } from "@/lib/auth";
import { nextIssueKey } from "@/lib/keys";
import { logActivity } from "@/lib/activity";
import { isDoneStatus } from "@/lib/workflow";
import { serializeIssue } from "@/lib/serialize";
import { createNotification } from "@/lib/notifications";

/** Legacy admin endpoints can create issues without a project — fall back to the first project. */
async function resolveProject(projectKey?: string) {
  if (projectKey) {
    const byKey = await Project.findOne({ key: projectKey.toUpperCase() });
    if (byKey) return byKey;
  }
  const existing = await Project.findOne({}).sort({ createdAt: 1 });
  if (existing) return existing;

  const employees = await User.find({ role: "EMPLOYEE" }).select("_id").lean();
  return Project.create({
    name: "General",
    key: "GEN",
    description: "Default project for tasks created from the classic task screen.",
    members: employees.map((e) => ({ user: e._id, role: "MEMBER" })),
  });
}

// GET /api/admin/tasks - List all issues with filters & search
export async function GET(req: NextRequest) {
  try {
    await connectToDatabase();

    const { searchParams } = new URL(req.url);
    const employeeId = searchParams.get("employeeId");
    const status = searchParams.get("status");
    const priority = searchParams.get("priority");
    const search = searchParams.get("search");
    const startDate = searchParams.get("startDate");
    const endDate = searchParams.get("endDate");
    const projectKey = searchParams.get("project");

    const query: any = {};

    if (projectKey && projectKey !== "all") {
      const project = await Project.findOne({ key: projectKey.toUpperCase() }).lean();
      if (project) query.project = project._id;
    }

    if (employeeId && employeeId !== "all") {
      query.assignedTo = employeeId;
    }

    if (status && status !== "all") {
      query.status = status;
    }

    if (priority && priority !== "all") {
      query.priority = priority;
    }

    if (search && search.trim()) {
      const regex = new RegExp(search.trim(), "i");
      query.$or = [{ title: regex }, { description: regex }, { key: regex }];
    }

    if (startDate || endDate) {
      query.assignedDate = {};
      if (startDate) {
        query.assignedDate.$gte = new Date(startDate);
      }
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        query.assignedDate.$lte = end;
      }
    }

    const issues = await Issue.find(query)
      .populate("assignedTo", "name email role isActive")
      .populate("assignedBy", "name email")
      .populate("project", "key name")
      .sort({ createdAt: -1 })
      .lean();

    return NextResponse.json({
      tasks: issues.map((issue) => ({
        ...serializeIssue(issue),
        assignedTo: issue.assignedTo
          ? {
              id: String((issue.assignedTo as any)._id),
              name: (issue.assignedTo as any).name,
              email: (issue.assignedTo as any).email,
              isActive: (issue.assignedTo as any).isActive,
            }
          : null,
      })),
    });
  } catch (error: any) {
    console.error("Fetch tasks error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to fetch tasks" },
      { status: 500 }
    );
  }
}

// POST /api/admin/tasks - Create issue
export async function POST(req: NextRequest) {
  try {
    const admin = await getSessionUser();
    if (!admin || admin.role !== "ADMIN") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const {
      title,
      description = "",
      assignedTo,
      priority = "Medium",
      assignedDate,
      dueDate,
      status,
      projectKey,
      type = "Task",
      labels = [],
      storyPoints = null,
      sprintId = null,
      parentKey = null,
    } = await req.json();

    if (!title || !assignedTo || !assignedDate || !dueDate) {
      return NextResponse.json(
        { error: "Title, assigned employee, assignment date, and due date are required" },
        { status: 400 }
      );
    }

    await connectToDatabase();

    const project = await resolveProject(projectKey);
    const { key, keyNum } = await nextIssueKey(project._id);
    const workflow = project.workflow;
    const initialStatus =
      status || (workflow.length ? workflow[0].name : "Pending");

    const issue = await Issue.create({
      key,
      keyNum,
      project: project._id,
      type,
      title: String(title).trim(),
      description: String(description).trim(),
      priority,
      status: initialStatus,
      assignedTo,
      assignedBy: admin.userId,
      reporter: admin.userId,
      assignedDate: new Date(assignedDate),
      dueDate: new Date(dueDate),
      labels: Array.isArray(labels) ? labels : [],
      storyPoints: storyPoints === null || storyPoints === "" ? null : Number(storyPoints),
      sprint: sprintId || null,
      parent: null,
      comment: "",
      completedAt: isDoneStatus(workflow, initialStatus) ? new Date() : null,
    });

    await logActivity({
      project: project._id,
      issue: issue._id,
      actor: admin,
      action: "created",
      message: `created ${issue.key}`,
      meta: { key, title: issue.title },
    });

    await createNotification({
      recipientId: String(assignedTo),
      type: "TASK_ASSIGNED",
      title: `New Task Assigned: ${issue.key}`,
      message: `${admin.name} assigned "${issue.title}" (${priority} priority).`,
      link: "/employee/tasks",
    });

    if (parentKey) {
      const parent = await Issue.findOne({ key: String(parentKey).toUpperCase() });
      if (parent) {
        issue.parent = parent._id;
        await issue.save();
      }
    }

    const populated: any = await Issue.findById(issue._id)
      .populate("assignedTo", "name email")
      .populate("assignedBy", "name email")
      .populate("project", "key name")
      .lean();

    return NextResponse.json({ success: true, task: serializeIssue(populated) }, { status: 201 });
  } catch (error: any) {
    console.error("Create task error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to create task" },
      { status: 500 }
    );
  }
}
