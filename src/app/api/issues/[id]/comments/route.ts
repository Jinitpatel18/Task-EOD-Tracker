import { NextRequest, NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Issue } from "@/models/Issue";
import { Project } from "@/models/Project";
import { Comment } from "@/models/Comment";
import { User } from "@/models/User";
import { getSessionUser } from "@/lib/auth";
import { accessLevelFor } from "@/lib/permissions";
import { findIssue } from "@/lib/keys";
import { logActivity } from "@/lib/activity";
import { serializeComment } from "@/lib/serialize";
import { extractIssueKeys } from "@/lib/workflow";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/** Resolves "@alice", "@alice@company.com" or "@Alice Smith" to real users. */
async function resolveMentions(body: string) {
  const tokens = Array.from(body.matchAll(/@([\w.+-]+(?:@[\w.-]+\.\w+)?)/g)).map((m) =>
    m[1].toLowerCase().replace(/[.,;!?]+$/, "")
  );
  if (tokens.length === 0) return { mentions: [], users: [] };

  const users = await User.find({ isActive: true }).select("name email").lean();
  const matched: { id: string; name: string }[] = [];

  for (const user of users) {
    const email = user.email.toLowerCase();
    const name = user.name.toLowerCase();
    const first = name.split(" ")[0];
    const localPart = email.split("@")[0];
    const hit = tokens.some(
      (t) => t === email || t === localPart || t === name || t === first
    );
    if (hit) matched.push({ id: String(user._id), name: user.name });
  }

  return { mentions: matched.map((m) => m.id), users: matched };
}

// GET /api/issues/[id]/comments
export async function GET(req: NextRequest, { params }: RouteParams) {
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

    const comments = await Comment.find({ issue: issue._id })
      .populate("author", "name email")
      .populate("mentions", "name email")
      .sort({ createdAt: 1 })
      .lean();

    return NextResponse.json({ comments: comments.map(serializeComment) });
  } catch (error: any) {
    console.error("List comments error:", error);
    return NextResponse.json({ error: error.message || "Failed to load comments" }, { status: 500 });
  }
}

// POST /api/issues/[id]/comments
export async function POST(req: NextRequest, { params }: RouteParams) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await params;
    const { body } = await req.json();

    if (!body || !String(body).trim()) {
      return NextResponse.json({ error: "Comment cannot be empty" }, { status: 400 });
    }

    await connectToDatabase();

    const issue = await findIssue(id);
    if (!issue) return NextResponse.json({ error: "Issue not found" }, { status: 404 });

    const project = await Project.findById(issue.project).lean();
    const level = project ? accessLevelFor(user, project) : null;
    if (!project || !level) return NextResponse.json({ error: "Issue not found" }, { status: 404 });
    if (level === "VIEWER") {
      return NextResponse.json({ error: "Viewers cannot comment" }, { status: 403 });
    }

    const { mentions, users } = await resolveMentions(String(body));

    const comment = await Comment.create({
      issue: issue._id,
      author: user.userId,
      body: String(body).trim(),
      mentions,
    });

    // Mentioned users and issue keys inside the comment are kept in the loop.
    for (const mentioned of users) {
      if (!issue.watchers.some((w) => String(w) === mentioned.id)) {
        issue.watchers.push(mentioned.id as any);
      }
    }
    const referencedKeys = extractIssueKeys(String(body)).filter((k) => k !== issue.key);
    if (referencedKeys.length > 0) {
      issue.comment = String(body).trim();
    }
    await issue.save();

    await logActivity({
      project: project._id,
      issue: issue._id,
      actor: user,
      action: "commented",
      message: "added a comment",
      meta: { preview: String(body).trim().slice(0, 140), issueKeys: referencedKeys },
    });

    for (const mentioned of users) {
      await logActivity({
        project: project._id,
        issue: issue._id,
        actor: user,
        action: "mentioned",
        message: `mentioned ${mentioned.name}`,
        meta: { mentionedUserId: mentioned.id },
      });
    }

    const populated = await Comment.findById(comment._id)
      .populate("author", "name email")
      .populate("mentions", "name email")
      .lean();

    return NextResponse.json({ success: true, comment: serializeComment(populated) }, { status: 201 });
  } catch (error: any) {
    console.error("Create comment error:", error);
    return NextResponse.json({ error: error.message || "Failed to add comment" }, { status: 500 });
  }
}
