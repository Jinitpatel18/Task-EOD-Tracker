"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Loader2, TrendingUp, Clock, Layers, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import type { ProjectDTO, SprintDTO } from "@/lib/types";
import { BurndownChart, Sparkline, VelocityChart } from "@/components/workspace/Charts";
import { Avatar } from "@/components/workspace/IssueBadges";

interface ReportsResponse {
  velocity: {
    id: string;
    name: string;
    status: string;
    plannedPoints: number;
    completedPoints: number;
    completedIssues: number;
    totalIssues: number;
    endDate: string | null;
  }[];
  current: {
    sprint: SprintDTO;
    totalPoints: number;
    completedPoints: number;
    remainingPoints: number;
    totalIssues: number;
    completedIssues: number;
    burndown: { date: string; ideal: number; remaining: number }[];
    byAssignee: { id: string; name: string; points: number; issues: number }[];
  } | null;
  workload: { id: string; name: string; openIssues: number; openPoints: number; overdue: number }[];
  cycleTime: { avgDays: number; completedCount: number };
  throughput: { week: string; created: number; resolved: number }[];
  totals: { totalIssues: number; openIssues: number; doneIssues: number; totalPoints: number };
  labels: { name: string; count: number }[];
}

export default function ReportsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Loading reports…</div>}>
      <ReportsInner />
    </Suspense>
  );
}

function ReportsInner() {
  const searchParams = useSearchParams();
  const [projects, setProjects] = useState<ProjectDTO[]>([]);
  const [projectKey, setProjectKey] = useState(searchParams.get("project") || "");
  const [sprints, setSprints] = useState<SprintDTO[]>([]);
  const [sprintId, setSprintId] = useState("");
  const [data, setData] = useState<ReportsResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/projects");
        const payload = await res.json();
        setProjects(payload.projects || []);
        if (!projectKey && payload.projects?.length) setProjectKey(payload.projects[0].key);
      } catch {
        toast.error("Failed to load projects");
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const load = useCallback(async () => {
    if (!projectKey) return;
    setLoading(true);
    try {
      const [reportRes, sprintRes] = await Promise.all([
        fetch(
          `/api/reports?project=${encodeURIComponent(projectKey)}${
            sprintId ? `&sprint=${sprintId}` : ""
          }`
        ),
        fetch(`/api/sprints?project=${encodeURIComponent(projectKey)}`),
      ]);
      const reportData = await reportRes.json();
      if (!reportRes.ok) throw new Error(reportData.error || "Failed to load reports");
      setData(reportData);
      if (sprintRes.ok) {
        const sprintData = await sprintRes.json();
        setSprints(sprintData.sprints || []);
      }
      window.history.replaceState(
        null,
        "",
        `/reports?project=${encodeURIComponent(projectKey)}${sprintId ? `&sprint=${sprintId}` : ""}`
      );
    } catch (error: any) {
      toast.error(error.message || "Failed to load reports");
    } finally {
      setLoading(false);
    }
  }, [projectKey, sprintId]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading && !data) {
    return (
      <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading reports…
      </div>
    );
  }

  if (!data) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        No report data.{" "}
        <Link href="/projects" className="font-semibold text-indigo-600">
          Pick a project →
        </Link>
      </div>
    );
  }

  const progress =
    data.current && data.current.totalPoints > 0
      ? Math.round((data.current.completedPoints / data.current.totalPoints) * 100)
      : 0;

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Reports</h1>
          <p className="text-sm text-slate-500">
            Sprint health, velocity, workload and cycle time for the selected project.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={projectKey}
            onChange={(e) => {
              setProjectKey(e.target.value);
              setSprintId("");
            }}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-bold text-slate-900 outline-none focus:border-indigo-500"
          >
            {projects.map((project) => (
              <option key={project.key} value={project.key}>
                {project.name} ({project.key})
              </option>
            ))}
          </select>
          <select
            value={sprintId}
            onChange={(e) => setSprintId(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-indigo-500"
          >
            <option value="">Current sprint</option>
            {sprints.map((sprint) => (
              <option key={sprint.id} value={sprint.id}>
                {sprint.name} ({sprint.status})
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon={Layers}
          label="Open issues"
          value={data.totals.openIssues}
          hint={`${data.totals.totalIssues} total · ${data.totals.doneIssues} done`}
        />
        <StatCard
          icon={TrendingUp}
          label="Total points"
          value={data.totals.totalPoints}
          hint={`${data.velocity.length} sprint(s) tracked`}
        />
        <StatCard
          icon={Clock}
          label="Avg cycle time"
          value={`${data.cycleTime.avgDays}d`}
          hint={`${data.cycleTime.completedCount} completed issue(s)`}
        />
        <StatCard
          icon={AlertTriangle}
          label="Overdue open work"
          value={data.workload.reduce((sum, w) => sum + w.overdue, 0)}
          hint="Issues past their due date"
        />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Sprint burndown</h2>
                <p className="text-xs text-slate-500">
                  {data.current
                    ? `${data.current.sprint.name} · ${data.current.completedIssues}/${data.current.totalIssues} issues · ${data.current.remainingPoints} pts left`
                    : "No sprint selected"}
                </p>
              </div>
              {data.current && (
                <div className="text-right">
                  <p className="text-2xl font-bold text-indigo-700">{progress}%</p>
                  <p className="text-[10px] uppercase tracking-wide text-slate-400">completed</p>
                </div>
              )}
            </div>

            {data.current && (
              <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-indigo-500" style={{ width: `${progress}%` }} />
              </div>
            )}

            <div className="mt-4">
              <BurndownChart data={data.current?.burndown || []} />
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-sm font-bold text-slate-900">Velocity</h2>
            <p className="text-xs text-slate-500">
              Completed points per sprint (grey = planned, indigo = completed)
            </p>
            <VelocityChart data={data.velocity} />
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-sm font-bold text-slate-900">Created vs resolved</h2>
            <p className="text-xs text-slate-500">Last 8 weeks</p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[420px] text-left text-xs">
                <thead>
                  <tr className="text-[10px] uppercase tracking-wide text-slate-400">
                    <th className="py-1 font-semibold">Week of</th>
                    <th className="py-1 font-semibold">Created</th>
                    <th className="py-1 font-semibold">Resolved</th>
                    <th className="py-1 font-semibold">Trend</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.throughput.map((week) => (
                    <tr key={week.week}>
                      <td className="py-1.5 font-mono text-[11px] text-slate-600">{week.week}</td>
                      <td className="py-1.5">{week.created}</td>
                      <td className="py-1.5">
                        <span className={week.resolved >= week.created ? "text-emerald-600" : "text-rose-600"}>
                          {week.resolved}
                        </span>
                      </td>
                      <td className="w-24 py-1.5">
                        <Sparkline values={data.throughput.map((w) => w.resolved)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-sm font-bold text-slate-900">Workload</h2>
            <p className="text-xs text-slate-500">Open issues and points per person</p>

            <div className="mt-3 space-y-3">
              {data.workload.map((person) => {
                const max = Math.max(1, ...data.workload.map((w) => w.openPoints));
                return (
                  <div key={person.id}>
                    <div className="flex items-center gap-2">
                      <Avatar name={person.name} size="xs" />
                      <span className="min-w-0 flex-1 truncate text-xs font-medium text-slate-700">
                        {person.name}
                      </span>
                      <span className="text-[11px] font-semibold text-slate-600">
                        {person.openIssues} · {person.openPoints}p
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full ${
                          person.overdue > 0 ? "bg-rose-400" : "bg-indigo-400"
                        }`}
                        style={{ width: `${Math.max(4, (person.openPoints / max) * 100)}%` }}
                      />
                    </div>
                    {person.overdue > 0 && (
                      <p className="mt-0.5 text-[10px] font-medium text-rose-600">
                        {person.overdue} overdue
                      </p>
                    )}
                  </div>
                );
              })}
              {data.workload.length === 0 && (
                <p className="text-xs text-slate-400">No open work right now.</p>
              )}
            </div>
          </div>

          {data.current && data.current.byAssignee.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="text-sm font-bold text-slate-900">Sprint distribution</h2>
              <div className="mt-2 space-y-1.5">
                {data.current.byAssignee.map((person) => (
                  <div key={person.id} className="flex items-center justify-between text-xs">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <Avatar name={person.name} size="xs" />
                      <span className="truncate text-slate-700">{person.name}</span>
                    </span>
                    <span className="shrink-0 text-slate-500">
                      {person.issues} issue(s) · {person.points} pts
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {data.labels.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="text-sm font-bold text-slate-900">Top labels</h2>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {data.labels.map((label) => (
                  <span
                    key={label.name}
                    className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                  >
                    {label.name}
                    <span className="rounded bg-white px-1 text-[10px] font-bold text-slate-500">
                      {label.count}
                    </span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: any;
  label: string;
  value: string | number;
  hint: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
        <Icon className="h-3.5 w-3.5" /> {label}
      </div>
      <p className="mt-1.5 text-2xl font-bold text-slate-900">{value}</p>
      <p className="text-[11px] text-slate-500">{hint}</p>
    </div>
  );
}
