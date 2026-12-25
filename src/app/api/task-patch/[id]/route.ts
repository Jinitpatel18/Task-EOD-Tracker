import { NextRequest, NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Issue } from "@/models/Issue";
import { Project } from "@/models/Project";
import { getSessionUser } from "@/lib/auth";

interface RouteParams {
  params: Promise<{ id: string }>;
}

// PATCH /api/task-patch/:id - Update task status and comment
export async function PATCH(req: NextRequest, { params }: RouteParams) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const { status, comment } = await req.json();

    await connectToDatabase();

    const task = await Issue.findOne({ _id: id, assignedTo: user.userId });
    if (!task) {
      return NextResponse.json(
        { error: "Issue not found or not assigned to you" },
        { status: 404 }
      );
    }

    if (status) {
      // Validate status against the project's workflow statuses
      const project = await Project.findById(task.project).lean();
      const validStatuses = project?.workflow?.map((s) => s.name) || ["Pending", "In Progress", "Completed", "Blocked"];
      if (!validStatuses.includes(status)) {
        return NextResponse.json({ error: "Invalid status value" }, { status: 400 });
      }
      task.status = status;
    }

    if (typeof comment === "string") {
      task.comment = comment.trim();
    }

    await task.save();

    return NextResponse.json({
      success: true,
      task: {
        id: String(task._id),
        title: task.title,
        status: task.status,
        comment: task.comment,
        updatedAt: task.updatedAt,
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
