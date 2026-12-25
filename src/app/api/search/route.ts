import { NextRequest, NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Issue } from "@/models/Issue";
import { Project } from "@/models/Project";
import { getSessionUser } from "@/lib/auth";
import { accessibleProjectIds } from "@/lib/permissions";
import { serializeIssue } from "@/lib/serialize";

// GET /api/search?q=SHOP-12 or free text - global issue search
export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const q = (searchParams.get("q") || "").trim();
    if (!q) return NextResponse.json({ issues: [], projects: [] });

    await connectToDatabase();

    const { all, ids } = await accessibleProjectIds(user);
    const projectFilter = all ? {} : { _id: { $in: ids } };

    const safe = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(safe, "i");

    const [issues, projects] = await Promise.all([
      Issue.find({
        ...projectFilter,
        $or: [{ key: regex }, { title: regex }, { description: regex }, { labels: regex }],
      })
        .populate("project", "key name")
        .populate("assignedTo", "name email")
        .populate("reporter", "name email")
        .sort({ updatedAt: -1 })
        .limit(20)
        .lean(),
      Project.find({ ...projectFilter, $or: [{ name: regex }, { key: regex }] })
        .limit(5)
        .lean(),
    ]);

    return NextResponse.json({
      issues: issues.map(serializeIssue),
      projects: projects.map((p) => ({ id: String(p._id), key: p.key, name: p.name })),
    });
  } catch (error: any) {
    console.error("Search error:", error);
    return NextResponse.json({ error: error.message || "Search failed" }, { status: 500 });
  }
}
