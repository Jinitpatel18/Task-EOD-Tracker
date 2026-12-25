import { NextRequest, NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Issue } from "@/models/Issue";
import { Sprint } from "@/models/Sprint";
import { getSessionUser } from "@/lib/auth";
import { requireProjectAccess } from "@/lib/permissions";
import { serializeSprint } from "@/lib/serialize";
import { statusCategory } from "@/lib/workflow";

const DAY = 24 * 60 * 60 * 1000;

function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

// GET /api/reports?project=KEY&sprint=<id>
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
    const [issues, sprints] = await Promise.all([
      Issue.find({ project: project._id })
        .populate("assignedTo", "name email")
        .select(
          "key title status storyPoints sprint assignedTo completedAt createdAt updatedAt dueDate labels"
        )
        .lean(),
      Sprint.find({ project: project._id }).sort({ createdAt: 1 }).lean(),
    ]);

    const isDone = (issue: any) =>
      Boolean(issue.completedAt) || statusCategory(project.workflow, issue.status) === "done";
    const points = (issue: any) => Number(issue.storyPoints) || 0;

    // ---- Velocity per sprint (planned sprints are excluded) ----
    const velocity = sprints
      .filter((s) => s.status !== "planned")
      .map((sprint) => {
        const sprintIssues = issues.filter((i) => String(i.sprint) === String(sprint._id));
        const done = sprintIssues.filter(isDone);
        return {
          id: String(sprint._id),
          name: sprint.name,
          status: sprint.status,
          plannedPoints: sprintIssues.reduce((sum, i) => sum + points(i), 0),
          completedPoints: done.reduce((sum, i) => sum + points(i), 0),
          completedIssues: done.length,
          totalIssues: sprintIssues.length,
          endDate: sprint.endDate ? new Date(sprint.endDate).toISOString() : null,
        };
      });

    // ---- Burndown for the selected (or active) sprint ----
    const requestedSprintId = searchParams.get("sprint");
    const activeSprint = sprints.find((s) => s.status === "active");
    const selectedSprint =
      sprints.find((s) => String(s._id) === requestedSprintId) || activeSprint || null;

    let current = null as null | {
      sprint: ReturnType<typeof serializeSprint>;
      totalPoints: number;
      completedPoints: number;
      remainingPoints: number;
      totalIssues: number;
      completedIssues: number;
      burndown: { date: string; ideal: number; remaining: number }[];
      byAssignee: { id: string; name: string; points: number; issues: number }[];
    };

    if (selectedSprint) {
      const sprintIssues = issues.filter((i) => String(i.sprint) === String(selectedSprint._id));
      const totalPoints = sprintIssues.reduce((sum, i) => sum + points(i), 0);
      const done = sprintIssues.filter(isDone);

      const start = selectedSprint.startDate
        ? new Date(selectedSprint.startDate)
        : new Date(selectedSprint.createdAt);
      start.setHours(0, 0, 0, 0);
      const plannedEnd = selectedSprint.endDate ? new Date(selectedSprint.endDate) : null;
      const lastTracked = new Date();
      lastTracked.setHours(23, 59, 59, 999);

      const end =
        plannedEnd && plannedEnd < lastTracked ? plannedEnd : lastTracked;

      const days: Date[] = [];
      for (let d = new Date(start); d <= end && days.length < 120; d = new Date(d.getTime() + DAY)) {
        days.push(new Date(d));
      }
      if (days.length === 0) days.push(new Date(start));

      const burndown = days.map((day, index) => {
        const cutoff = new Date(day);
        cutoff.setHours(23, 59, 59, 999);
        const burned = sprintIssues
          .filter((i) => i.completedAt && new Date(i.completedAt) <= cutoff)
          .reduce((sum, i) => sum + points(i), 0);
        const ideal =
          days.length === 1 ? 0 : totalPoints * (1 - index / (days.length - 1));
        return {
          date: dayKey(day),
          ideal: Math.max(0, Math.round(ideal * 10) / 10),
          remaining: Math.max(0, totalPoints - burned),
        };
      });

      const assigneeMap = new Map<string, { id: string; name: string; points: number; issues: number }>();
      for (const issue of sprintIssues) {
        const person = issue.assignedTo as any;
        const id = person?._id ? String(person._id) : "unassigned";
        const name = person?._id ? person.name : "Unassigned";
        const entry = assigneeMap.get(id) || { id, name, points: 0, issues: 0 };
        entry.points += points(issue);
        entry.issues += 1;
        assigneeMap.set(id, entry);
      }

      current = {
        sprint: serializeSprint(selectedSprint),
        totalPoints,
        completedPoints: done.reduce((sum, i) => sum + points(i), 0),
        remainingPoints: totalPoints - done.reduce((sum, i) => sum + points(i), 0),
        totalIssues: sprintIssues.length,
        completedIssues: done.length,
        burndown,
        byAssignee: Array.from(assigneeMap.values()).sort((a, b) => b.points - a.points),
      };
    }

    // ---- Workload: open work per assignee ----
    const workloadMap = new Map<
      string,
      { id: string; name: string; openIssues: number; openPoints: number; overdue: number }
    >();
    const today = new Date();
    for (const issue of issues.filter((i) => !isDone(i))) {
      const person = issue.assignedTo as any;
      const id = person?._id ? String(person._id) : "unassigned";
      const name = person?._id ? person.name : "Unassigned";
      const entry =
        workloadMap.get(id) || { id, name, openIssues: 0, openPoints: 0, overdue: 0 };
      entry.openIssues += 1;
      entry.openPoints += points(issue);
      if (issue.dueDate && new Date(issue.dueDate) < today) {
        entry.overdue += 1;
      }
      workloadMap.set(id, entry);
    }

    // ---- Cycle time & throughput ----
    const completed = issues.filter((i) => i.completedAt);
    const cycleDays =
      completed.length === 0
        ? 0
        : completed.reduce(
            (sum, i) =>
              sum + (new Date(i.completedAt as Date).getTime() - new Date(i.createdAt).getTime()) / DAY,
            0
          ) / completed.length;

    const weeks: { week: string; created: number; resolved: number }[] = [];
    const weekStart = (date: Date) => {
      const d = new Date(date);
      const day = d.getDay();
      const diff = (day + 6) % 7; // Monday start
      d.setDate(d.getDate() - diff);
      d.setHours(0, 0, 0, 0);
      return d;
    };
    for (let i = 7; i >= 0; i--) {
      const start = weekStart(new Date(Date.now() - i * 7 * DAY));
      const end = new Date(start.getTime() + 7 * DAY);
      weeks.push({
        week: dayKey(start),
        created: issues.filter((issue) => {
          const d = new Date(issue.createdAt);
          return d >= start && d < end;
        }).length,
        resolved: issues.filter((issue) => {
          if (!issue.completedAt) return false;
          const d = new Date(issue.completedAt as Date);
          return d >= start && d < end;
        }).length,
      });
    }

    const labelCounts = new Map<string, number>();
    for (const issue of issues) {
      for (const label of issue.labels || []) {
        labelCounts.set(label, (labelCounts.get(label) || 0) + 1);
      }
    }

    return NextResponse.json({
      velocity,
      current,
      workload: Array.from(workloadMap.values()).sort((a, b) => b.openPoints - a.openPoints),
      cycleTime: {
        avgDays: Math.round(cycleDays * 10) / 10,
        completedCount: completed.length,
      },
      throughput: weeks,
      totals: {
        totalIssues: issues.length,
        openIssues: issues.filter((i) => !isDone(i)).length,
        doneIssues: issues.filter(isDone).length,
        totalPoints: issues.reduce((sum, i) => sum + points(i), 0),
      },
      labels: Array.from(labelCounts.entries())
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 12),
    });
  } catch (error: any) {
    console.error("Reports error:", error);
    return NextResponse.json({ error: error.message || "Failed to load reports" }, { status: 500 });
  }
}
