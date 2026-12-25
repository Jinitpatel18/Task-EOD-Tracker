import { NextRequest, NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Issue } from "@/models/Issue";
import { Sprint } from "@/models/Sprint";
import { Project } from "@/models/Project";
import { getSessionUser } from "@/lib/auth";
import { requireProjectAccess } from "@/lib/permissions";
import { serializeIssue, serializeProject, serializeSprint } from "@/lib/serialize";

// GET /api/board?project=KEY&sprint=active|backlog|all|<sprintId>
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

    const project = access.project;
    const [sprints, populatedProject] = await Promise.all([
      Sprint.find({ project: project._id }).sort({ createdAt: 1 }).lean(),
      Project.findById(project._id).populate("members.user", "name email").lean(),
    ]);

    const activeSprint = sprints.find((s) => s.status === "active") || null;
    const requested = searchParams.get("sprint") || "active";

    const query: any = { project: project._id };
    let sprintId: string | null = activeSprint ? String(activeSprint._id) : null;

    if (requested === "backlog") {
      query.sprint = null;
      sprintId = null;
    } else if (requested === "all") {
      sprintId = null;
    } else if (requested === "active") {
      if (activeSprint) {
        query.sprint = activeSprint._id;
      } else {
        query.sprint = null;
        sprintId = null;
      }
    } else {
      query.sprint = requested;
      sprintId = requested;
    }

    const issues = await Issue.find(query)
      .populate("assignedTo", "name email")
      .populate("reporter", "name email")
      .populate("parent", "key title status")
      .populate("sprint", "name status")
      .sort({ keyNum: 1 })
      .limit(500)
      .lean();

    return NextResponse.json({
      project: serializeProject(populatedProject),
      accessLevel: access.level,
      sprints: sprints.map(serializeSprint),
      currentSprintId: sprintId,
      activeSprintId: activeSprint ? String(activeSprint._id) : null,
      issues: issues.map(serializeIssue),
    });
  } catch (error: any) {
    console.error("Board error:", error);
    return NextResponse.json({ error: error.message || "Failed to load board" }, { status: 500 });
  }
}
