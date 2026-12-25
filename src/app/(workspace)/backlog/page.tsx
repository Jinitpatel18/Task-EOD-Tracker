"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2, Plus, Play, CheckCircle2, CalendarDays, X } from "lucide-react";
import { toast } from "sonner";
import type { IssueDTO, ProjectDTO, SprintDTO } from "@/lib/types";
import { Avatar, PriorityBadge, StatusPill, TypeIcon } from "@/components/workspace/IssueBadges";
import { statusCategory } from "@/lib/workflow";

interface BoardResponse {
  project: ProjectDTO;
  accessLevel: string;
  sprints: SprintDTO[];
  issues: IssueDTO[];
}

export default function BacklogPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Loading backlog…</div>}>
      <BacklogInner />
    </Suspense>
  );
}

function BacklogInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [projects, setProjects] = useState<ProjectDTO[]>([]);
  const [projectKey, setProjectKey] = useState(searchParams.get("project") || "");
  const [data, setData] = useState<BoardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sprintModal, setSprintModal] = useState(false);
  const [sprintName, setSprintName] = useState("");
  const [sprintGoal, setSprintGoal] = useState("");
  const [sprintStart, setSprintStart] = useState("");
  const [sprintEnd, setSprintEnd] = useState("");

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
      const res = await fetch(`/api/board?project=${encodeURIComponent(projectKey)}&sprint=all`);
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || "Failed to load backlog");
      setData(payload);
      window.history.replaceState(null, "", `/backlog?project=${payload.project.key}`);
    } catch (error: any) {
      toast.error(error.message || "Failed to load backlog");
    } finally {
      setLoading(false);
    }
  }, [projectKey]);

  useEffect(() => {
    load();
  }, [load]);

  const sprints = useMemo(() => {
    if (!data) return [];
    return [...data.sprints].sort((a, b) => {
      const rank = { active: 0, planned: 1, completed: 2 } as Record<string, number>;
      return rank[a.status] - rank[b.status];
    });
  }, [data]);

  const activeSprints = sprints.filter((s) => s.status !== "completed");

  const assignToSprint = async (issue: IssueDTO, sprintId: string | null) => {
    const previous = data;
    if (data) {
      setData({
        ...data,
        issues: data.issues.map((i) =>
          i.id === issue.id
            ? { ...i, sprint: sprintId ? { id: sprintId, name: "", status: "planned" } : null }
            : i
        ),
      });
    }
    try {
      const res = await fetch(`/api/issues/${issue.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sprintId }),
      });
      if (!res.ok) {
        const payload = await res.json();
        throw new Error(payload.error || "Failed to move issue");
      }
      await load();
    } catch (error: any) {
      setData(previous);
      toast.error(error.message || "Failed to move issue");
    }
  };

  const sprintAction = async (sprint: SprintDTO, action: "start" | "complete") => {
    setBusy(true);
    try {
      const res = await fetch(`/api/sprints/${sprint.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || "Failed to update sprint");
      toast.success(action === "start" ? `${sprint.name} started` : `${sprint.name} completed`);
      await load();
    } catch (error: any) {
      toast.error(error.message || "Failed to update sprint");
    } finally {
      setBusy(false);
    }
  };

  const createSprint = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!sprintName.trim()) {
      toast.error("Sprint name is required");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/sprints", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectKey,
          name: sprintName,
          goal: sprintGoal,
          startDate: sprintStart || null,
          endDate: sprintEnd || null,
        }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || "Failed to create sprint");
      toast.success("Sprint created");
      setSprintModal(false);
      setSprintName("");
      setSprintGoal("");
      setSprintStart("");
      setSprintEnd("");
      await load();
    } catch (error: any) {
      toast.error(error.message || "Failed to create sprint");
    } finally {
      setBusy(false);
    }
  };

  const Section = ({
    id,
    title,
    subtitle,
    issues,
    sprint,
  }: {
    id: string;
    title: string;
    subtitle: string;
    issues: IssueDTO[];
    sprint: SprintDTO | null;
  }) => {
    const points = issues.reduce((sum, i) => sum + (i.storyPoints || 0), 0);
    const isOver = dragOver === id;

    return (
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragOver(id);
        }}
        onDragLeave={() => setDragOver((current) => (current === id ? null : current))}
        onDrop={(event) => {
          event.preventDefault();
          setDragOver(null);
          const issueId = event.dataTransfer.getData("text/plain");
          const issue = data?.issues.find((i) => i.id === issueId);
          if (issue) assignToSprint(issue, sprint ? sprint.id : null);
        }}
        className={`rounded-2xl border bg-white transition ${
          isOver ? "border-indigo-400 bg-indigo-50/40" : "border-slate-200"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">{title}</h3>
            <p className="text-[11px] text-slate-500">
              {subtitle} · {issues.length} issue(s) · {points} pts
            </p>
          </div>
          <div className="flex items-center gap-2">
            {sprint?.status === "planned" && (
              <button
                disabled={busy}
                onClick={() => sprintAction(sprint, "start")}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <Play className="h-3 w-3" /> Start sprint
              </button>
            )}
            {sprint?.status === "active" && (
              <button
                disabled={busy}
                onClick={() => sprintAction(sprint, "complete")}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <CheckCircle2 className="h-3 w-3" /> Complete sprint
              </button>
            )}
            {sprint?.startDate && (
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                <CalendarDays className="h-3 w-3" />
                {new Date(sprint.startDate).toLocaleDateString()} →{" "}
                {sprint.endDate ? new Date(sprint.endDate).toLocaleDateString() : "—"}
              </span>
            )}
          </div>
        </div>

        <div className="divide-y divide-slate-100">
          {issues.length === 0 && (
            <p className="px-4 py-6 text-center text-xs text-slate-400">
              Drop issues here to plan this {sprint ? "sprint" : "backlog"}.
            </p>
          )}
          {issues.map((issue) => (
            <div
              key={issue.id}
              draggable
              onDragStart={(event) => event.dataTransfer.setData("text/plain", issue.id)}
              className="flex cursor-grab items-center gap-3 px-4 py-2.5 hover:bg-slate-50"
              onClick={() => router.push(`/issues/${issue.key}`)}
            >
              <TypeIcon type={issue.type} />
              <span className="w-16 shrink-0 font-mono text-[11px] font-semibold text-indigo-600">
                {issue.key}
              </span>
              <span className="min-w-0 flex-1 truncate text-sm text-slate-800">{issue.title}</span>
              <div className="hidden items-center gap-2 sm:flex">
                {issue.labels.slice(0, 2).map((label) => (
                  <span key={label} className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                    {label}
                  </span>
                ))}
                <PriorityBadge priority={issue.priority} />
                <StatusPill
                  status={issue.status}
                  category={statusCategory(data?.project.workflow, issue.status)}
                />
                {typeof issue.storyPoints === "number" && (
                  <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {issue.storyPoints}
                  </span>
                )}
                <Avatar name={issue.assignee?.name} size="sm" title={issue.assignee?.name || "Unassigned"} />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  if (!loading && projects.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
        No projects available. <Link href="/projects" className="font-semibold text-indigo-600">Create one →</Link>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Backlog</h1>
          <p className="text-sm text-slate-500">Plan sprints by dragging issues between sections.</p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={projectKey}
            onChange={(e) => setProjectKey(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-bold text-slate-900 outline-none focus:border-indigo-500"
          >
            {projects.map((p) => (
              <option key={p.key} value={p.key}>
                {p.name} ({p.key})
              </option>
            ))}
          </select>
          <button
            onClick={() => setSprintModal(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-3.5 w-3.5" /> New sprint
          </button>
        </div>
      </div>

      {loading && !data ? (
        <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading backlog…
        </div>
      ) : (
        <div className="space-y-4">
          {activeSprints.map((sprint) => (
            <Section
              key={sprint.id}
              id={sprint.id}
              title={`${sprint.name}${sprint.status === "active" ? " · active" : ""}`}
              subtitle={sprint.goal || "No sprint goal"}
              sprint={sprint}
              issues={(data?.issues || []).filter((i) => i.sprint?.id === sprint.id)}
            />
          ))}

          <Section
            id="backlog"
            title="Backlog"
            subtitle="Issues not scheduled in a sprint"
            sprint={null}
            issues={(data?.issues || []).filter((i) => !i.sprint)}
          />

          {sprints.filter((s) => s.status === "completed").length > 0 && (
            <p className="text-xs text-slate-500">
              {sprints.filter((s) => s.status === "completed").length} completed sprint(s) — see{" "}
              <Link href={`/reports?project=${projectKey}`} className="font-semibold text-indigo-600">
                reports
              </Link>
              .
            </p>
          )}
        </div>
      )}

      {sprintModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <form onSubmit={createSprint} className="w-full max-w-md rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h2 className="text-lg font-bold text-slate-900">New sprint</h2>
              <button type="button" onClick={() => setSprintModal(false)} className="rounded p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-3 px-5 py-4">
              <input
                value={sprintName}
                onChange={(e) => setSprintName(e.target.value)}
                placeholder="Sprint name, e.g. Sprint 12"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
              <textarea
                value={sprintGoal}
                onChange={(e) => setSprintGoal(e.target.value)}
                placeholder="Sprint goal"
                rows={2}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Start</label>
                  <input
                    type="date"
                    value={sprintStart}
                    onChange={(e) => setSprintStart(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">End</label>
                  <input
                    type="date"
                    value={sprintEnd}
                    onChange={(e) => setSprintEnd(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-4">
              <button
                type="button"
                onClick={() => setSprintModal(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                Create sprint
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
