import { NextRequest, NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Sprint } from "@/models/Sprint";
import { Issue } from "@/models/Issue";
import { Project } from "@/models/Project";
import { getSessionUser } from "@/lib/auth";
import { accessLevelFor } from "@/lib/permissions";
import { serializeSprint } from "@/lib/serialize";
import { statusCategory } from "@/lib/workflow";

interface RouteParams {
  params: Promise<{ id: string }>;
}

async function loadSprint(id: string) {
  const sprint = await Sprint.findById(id);
  if (!sprint) return null;
  const project = await Project.findById(sprint.project);
  if (!project) return null;
  return { sprint, project };
}

// PATCH /api/sprints/[id] - start | complete | update | add-issues | remove-issues
export async function PATCH(req: NextRequest, { params }: RouteParams) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await params;
    const body = await req.json();
    await connectToDatabase();

    const loaded = await loadSprint(id);
    if (!loaded) return NextResponse.json({ error: "Sprint not found" }, { status: 404 });

    const { sprint, project } = loaded;
    if (!accessLevelFor(user, project) || accessLevelFor(user, project) === "VIEWER") {
      return NextResponse.json({ error: "You need member access to change sprints" }, { status: 403 });
    }

    const action = body.action || "update";

    if (action === "start") {
      const alreadyActive = await Sprint.findOne({
        project: project._id,
        status: "active",
        _id: { $ne: sprint._id },
      }).lean();
      if (alreadyActive) {
        return NextResponse.json(
          { error: `Sprint "${alreadyActive.name}" is already active. Complete it first.` },
          { status: 400 }
        );
      }
      sprint.status = "active";
      sprint.startDate = body.startDate ? new Date(body.startDate) : sprint.startDate || new Date();
      if (body.endDate) sprint.endDate = new Date(body.endDate);
      if (!sprint.endDate) {
        const end = new Date(sprint.startDate as Date);
        end.setDate(end.getDate() + 13);
        sprint.endDate = end;
      }
    } else if (action === "complete") {
      sprint.status = "completed";
      sprint.completedAt = new Date();
      if (!sprint.endDate) sprint.endDate = new Date();

      // Unfinished work returns to the backlog.
      const openIssues = await Issue.find({ sprint: sprint._id })
        .select("status key")
        .lean();
      const carryOver = openIssues
        .filter((issue) => statusCategory(project.workflow, issue.status) !== "done")
        .map((issue) => issue._id);
      if (carryOver.length > 0) {
        await Issue.updateMany({ _id: { $in: carryOver } }, { $set: { sprint: null } });
      }
    } else if (action === "add-issues") {
      const issueIds = Array.isArray(body.issueIds) ? body.issueIds : [];
      if (issueIds.length > 0) {
        await Issue.updateMany(
          { _id: { $in: issueIds }, project: project._id },
          { $set: { sprint: sprint._id } }
        );
      }
    } else if (action === "remove-issues") {
      const issueIds = Array.isArray(body.issueIds) ? body.issueIds : [];
      if (issueIds.length > 0) {
        await Issue.updateMany(
          { _id: { $in: issueIds }, project: project._id, sprint: sprint._id },
          { $set: { sprint: null } }
        );
      }
    } else {
      if (typeof body.name === "string" && body.name.trim()) sprint.name = body.name.trim();
      if (typeof body.goal === "string") sprint.goal = body.goal.trim();
      if (body.startDate !== undefined) {
        sprint.startDate = body.startDate ? new Date(body.startDate) : null;
      }
      if (body.endDate !== undefined) {
        sprint.endDate = body.endDate ? new Date(body.endDate) : null;
      }
    }

    await sprint.save();
    return NextResponse.json({ success: true, sprint: serializeSprint(sprint) });
  } catch (error: any) {
    console.error("Update sprint error:", error);
    return NextResponse.json({ error: error.message || "Failed to update sprint" }, { status: 500 });
  }
}

// DELETE /api/sprints/[id]
export async function DELETE(req: NextRequest, { params }: RouteParams) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await params;
    await connectToDatabase();

    const loaded = await loadSprint(id);
    if (!loaded) return NextResponse.json({ error: "Sprint not found" }, { status: 404 });

    const { sprint, project } = loaded;
    if (accessLevelFor(user, project) !== "ADMIN") {
      return NextResponse.json({ error: "Project admin access required" }, { status: 403 });
    }

    await Issue.updateMany({ sprint: sprint._id }, { $set: { sprint: null } });
    await Sprint.deleteOne({ _id: sprint._id });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("Delete sprint error:", error);
    return NextResponse.json({ error: error.message || "Failed to delete sprint" }, { status: 500 });
  }
}
