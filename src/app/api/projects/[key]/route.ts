import { NextRequest, NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Project } from "@/models/Project";
import { Sprint } from "@/models/Sprint";
import { Issue } from "@/models/Issue";
import { Comment } from "@/models/Comment";
import { Activity } from "@/models/Activity";
import { User } from "@/models/User";
import { getSessionUser } from "@/lib/auth";
import { requireProjectAccess } from "@/lib/permissions";
import { serializeProject, serializeSprint } from "@/lib/serialize";
import type { StatusCategory } from "@/lib/types";

interface RouteParams {
  params: Promise<{ key: string }>;
}

// GET /api/projects/[key] - Project detail with sprints and member options
export async function GET(req: NextRequest, { params }: RouteParams) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { key } = await params;
    await connectToDatabase();

    const access = await requireProjectAccess(user, key, "VIEWER");
    if (!access) return NextResponse.json({ error: "Project not found" }, { status: 404 });

    const [sprints, users, issueCount] = await Promise.all([
      Sprint.find({ project: access.project._id }).sort({ createdAt: -1 }).lean(),
      User.find({ isActive: true }).select("name email role").sort({ name: 1 }).lean(),
      Issue.countDocuments({ project: access.project._id }),
    ]);

    const populated = await Project.findById(access.project._id)
      .populate("members.user", "name email")
      .lean();

    return NextResponse.json({
      project: { ...serializeProject(populated), totalIssues: issueCount },
      sprints: sprints.map(serializeSprint),
      users: users.map((u) => ({ id: String(u._id), name: u.name, email: u.email, role: u.role })),
      accessLevel: access.level,
    });
  } catch (error: any) {
    console.error("Get project error:", error);
    return NextResponse.json({ error: error.message || "Failed to load project" }, { status: 500 });
  }
}

// PATCH /api/projects/[key] - Update settings, workflow or membership
export async function PATCH(req: NextRequest, { params }: RouteParams) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { key } = await params;
    await connectToDatabase();

    const access = await requireProjectAccess(user, key, "ADMIN");
    if (!access) {
      return NextResponse.json({ error: "Project admin access required" }, { status: 403 });
    }

    const body = await req.json();
    const project = access.project;

    if (typeof body.name === "string" && body.name.trim()) project.name = body.name.trim();
    if (typeof body.description === "string") project.description = body.description.trim();

    if (Array.isArray(body.workflow)) {
      const workflow = body.workflow
        .filter((s: any) => s && typeof s.name === "string" && s.name.trim())
        .map((s: any) => ({
          name: s.name.trim(),
          category: (["todo", "active", "done"].includes(s.category) ? s.category : "todo") as StatusCategory,
        }));
      if (workflow.length === 0) {
        return NextResponse.json({ error: "A project needs at least one status" }, { status: 400 });
      }
      project.workflow = workflow;
    }

    if (body.addMember?.userId) {
      const already = project.members.some((m) => String(m.user) === String(body.addMember.userId));
      if (!already) {
        project.members.push({
          user: body.addMember.userId,
          role: ["ADMIN", "MEMBER", "VIEWER"].includes(body.addMember.role)
            ? body.addMember.role
            : "MEMBER",
        });
      }
    }

    if (body.updateMember?.userId) {
      const member = project.members.find((m) => String(m.user) === String(body.updateMember.userId));
      if (member && ["ADMIN", "MEMBER", "VIEWER"].includes(body.updateMember.role)) {
        member.role = body.updateMember.role;
      }
    }

    if (body.removeMemberId) {
      project.members = project.members.filter(
        (m) => String(m.user) !== String(body.removeMemberId)
      );
    }

    if (Array.isArray(body.memberIds)) {
      const requestedSet = new Set(body.memberIds.map((id: any) => String(id)));
      const validUsers = await User.find({
        _id: { $in: Array.from(requestedSet) },
        isActive: true,
      })
        .select("_id")
        .lean();

      const existingRoles = new Map(
        project.members
          .filter((m) => m.user != null)
          .map((m) => [String(m.user), m.role])
      );

      // Preserve existing ADMIN members (including caller) so admins aren't locked out
      const adminMembers = project.members.filter(
        (m) => m.user != null && (m.role === "ADMIN" || String(m.user) === user.userId)
      );
      const adminIds = new Set(adminMembers.map((m) => String(m.user)));

      const selectedMembers = validUsers
        .filter((u) => !adminIds.has(String(u._id)))
        .map((u) => ({
          user: u._id,
          role: existingRoles.get(String(u._id)) || ("MEMBER" as const),
        }));

      project.members = [...adminMembers, ...selectedMembers];
    }

    await project.save();

    const populated = await Project.findById(project._id)
      .populate("members.user", "name email")
      .lean();

    return NextResponse.json({ success: true, project: serializeProject(populated) });
  } catch (error: any) {
    console.error("Update project error:", error);
    return NextResponse.json({ error: error.message || "Failed to update project" }, { status: 500 });
  }
}

// DELETE /api/projects/[key] - Permanently delete a project and its sprints/issues/comments/activity (Admin only)
export async function DELETE(_req: NextRequest, { params }: RouteParams) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (user.role !== "ADMIN") {
      return NextResponse.json({ error: "Only admins can delete projects" }, { status: 403 });
    }

    const { key } = await params;
    await connectToDatabase();

    const access = await requireProjectAccess(user, key, "ADMIN");
    if (!access) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    const projectId = access.project._id;
    const issues = await Issue.find({ project: projectId }).select("_id").lean();
    const issueIds = issues.map((i) => i._id);

    await Promise.all([
      issueIds.length ? Comment.deleteMany({ issue: { $in: issueIds } }) : Promise.resolve(),
      Activity.deleteMany({ project: projectId }),
      Issue.deleteMany({ project: projectId }),
      Sprint.deleteMany({ project: projectId }),
      Project.deleteOne({ _id: projectId }),
    ]);

    return NextResponse.json({
      success: true,
      message: `Deleted project ${access.project.key}`,
    });
  } catch (error: any) {
    console.error("Delete project error:", error);
    return NextResponse.json({ error: error.message || "Failed to delete project" }, { status: 500 });
  }
}
