import { NextRequest, NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Project } from "@/models/Project";
import { Issue } from "@/models/Issue";
import { Sprint } from "@/models/Sprint";
import { User } from "@/models/User";
import { getSessionUser } from "@/lib/auth";
import { serializeProject, serializeSprint } from "@/lib/serialize";
import { statusCategory } from "@/lib/workflow";

// GET /api/projects - Projects the caller can see
export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    await connectToDatabase();

    const filter = user.role === "ADMIN" ? {} : { "members.user": user.userId };
    const projects = await Project.find(filter)
      .populate("members.user", "name email")
      .sort({ createdAt: 1 })
      .lean();

    const [statusCounts, sprints] = await Promise.all([
      Issue.aggregate([{ $group: { _id: { project: "$project", status: "$status" }, count: { $sum: 1 } } }]),
      Sprint.find({ project: { $in: projects.map((p) => p._id) }, status: "active" }).lean(),
    ]);

    const activeByProject = new Map(sprints.map((s) => [String(s.project), s]));

    const result = projects.map((project) => {
      const rows = statusCounts.filter((r) => String(r._id.project) === String(project._id));
      const total = rows.reduce((sum, r) => sum + r.count, 0);
      const open = rows
        .filter((r) => statusCategory(project.workflow, r._id.status) !== "done")
        .reduce((sum, r) => sum + r.count, 0);
      const sprint = activeByProject.get(String(project._id));

      return {
        ...serializeProject(project),
        totalIssues: total,
        openIssues: open,
        activeSprint: sprint ? serializeSprint(sprint) : null,
      };
    });

    return NextResponse.json({ projects: result });
  } catch (error: any) {
    console.error("List projects error:", error);
    return NextResponse.json({ error: error.message || "Failed to load projects" }, { status: 500 });
  }
}

// POST /api/projects - Create a project (admins only)
export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (user.role !== "ADMIN") {
      return NextResponse.json({ error: "Only admins can create projects" }, { status: 403 });
    }

    const { name, key, description = "", memberIds = [] } = await req.json();
    if (!name || !key) {
      return NextResponse.json({ error: "Project name and key are required" }, { status: 400 });
    }

    await connectToDatabase();

    const normalizedKey = String(key).trim().toUpperCase();
    if (!/^[A-Z][A-Z0-9]{1,9}$/.test(normalizedKey)) {
      return NextResponse.json(
        { error: "Key must be 2-10 uppercase letters or digits, starting with a letter" },
        { status: 400 }
      );
    }

    const exists = await Project.findOne({ key: normalizedKey }).lean();
    if (exists) {
      return NextResponse.json({ error: `Project key ${normalizedKey} is already in use` }, { status: 409 });
    }

    const requestedIds = Array.isArray(memberIds)
      ? memberIds.map((id: any) => String(id)).filter((id) => id !== user.userId)
      : [];

    const selectedEmployees = requestedIds.length
      ? await User.find({ _id: { $in: requestedIds }, isActive: true })
          .select("_id")
          .lean()
      : [];

    const project = await Project.create({
      name: String(name).trim(),
      key: normalizedKey,
      description: String(description).trim(),
      lead: user.userId,
      members: [
        { user: user.userId, role: "ADMIN" },
        ...selectedEmployees.map((e) => ({ user: e._id, role: "MEMBER" as const })),
      ],
    });

    const populated = await Project.findById(project._id)
      .populate("members.user", "name email")
      .lean();

    return NextResponse.json(
      { success: true, project: serializeProject(populated) },
      { status: 201 }
    );
  } catch (error: any) {
    console.error("Create project error:", error);
    return NextResponse.json({ error: error.message || "Failed to create project" }, { status: 500 });
  }
}
