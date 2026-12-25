"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2, Plus, RefreshCw, Search, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import type { IssueDTO, PersonDTO, ProjectDTO, SprintDTO } from "@/lib/types";
import { ISSUE_PRIORITIES, ISSUE_TYPES, type IssuePriority, type IssueType } from "@/lib/types";
import IssueCard from "@/components/workspace/IssueCard";
import CreateIssueModal from "@/components/workspace/CreateIssueModal";
import { statusCategory } from "@/lib/workflow";

interface BoardResponse {
  project: ProjectDTO;
  accessLevel: string;
  sprints: SprintDTO[];
  currentSprintId: string | null;
  activeSprintId: string | null;
  issues: IssueDTO[];
}

export default function BoardPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading board…
        </div>
      }
    >
      <BoardInner />
    </Suspense>
  );
}

function BoardInner() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [projects, setProjects] = useState<ProjectDTO[]>([]);
  const [users, setUsers] = useState<PersonDTO[]>([]);
  const [me, setMe] = useState<{ id: string; role: string } | null>(null);
  const [projectKey, setProjectKey] = useState(searchParams.get("project") || "");
  const [sprint, setSprint] = useState(searchParams.get("sprint") || "active");
  const [board, setBoard] = useState<BoardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [createStatus, setCreateStatus] = useState<string | undefined>(undefined);

  const [assignee, setAssignee] = useState("all");
  const [type, setType] = useState("all");
  const [priority, setPriority] = useState("all");
  const [query, setQuery] = useState("");
  const [mineOnly, setMineOnly] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const [projectsRes, usersRes, meRes] = await Promise.all([
          fetch("/api/projects"),
          fetch("/api/users"),
          fetch("/api/auth/me"),
        ]);
        const projectsData = await projectsRes.json();
        const usersData = await usersRes.json();
        const meData = await meRes.json();
        setProjects(projectsData.projects || []);
        setUsers(usersData.users || []);
        setMe(meData.user ? { id: meData.user.id, role: meData.user.role } : null);
        if (!projectKey && projectsData.projects?.length) {
          setProjectKey(projectsData.projects[0].key);
        }
      } catch {
        toast.error("Failed to load workspace");
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadBoard = useCallback(async () => {
    if (!projectKey) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(
        `/api/board?project=${encodeURIComponent(projectKey)}&sprint=${encodeURIComponent(sprint)}`
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load board");
      setBoard(data);
      const url = `/board?project=${data.project.key}&sprint=${sprint}`;
      window.history.replaceState(null, "", url);
    } catch (err: any) {
      setError(err.message || "Failed to load board");
    } finally {
      setLoading(false);
    }
  }, [projectKey, sprint]);

  useEffect(() => {
    loadBoard();
  }, [loadBoard]);

  const moveIssue = async (issueId: string, status: string) => {
    if (!board) return;
    const issue = board.issues.find((i) => i.id === issueId);
    if (!issue || issue.status === status) return;

    const previous = board.issues;
    setBoard({ ...board, issues: board.issues.map((i) => (i.id === issueId ? { ...i, status } : i)) });

    try {
      const res = await fetch(`/api/issues/${issue.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to move issue");
      toast.success(`${issue.key} → ${status}`);
    } catch (err: any) {
      setBoard({ ...board, issues: previous });
      toast.error(err.message || "Failed to move issue");
    }
  };

  const columns = useMemo(() => board?.project.workflow || [], [board]);

  const filteredIssues = useMemo(() => {
    if (!board) return [];
    return board.issues.filter((issue) => {
      if (assignee !== "all") {
        if (assignee === "unassigned" && issue.assignee) return false;
        if (assignee !== "unassigned" && issue.assignee?.id !== assignee) return false;
      }
      if (type !== "all" && issue.type !== type) return false;
      if (priority !== "all" && issue.priority !== priority) return false;
      if (mineOnly && issue.assignee?.id !== me?.id) return false;
      if (query.trim()) {
        const needle = query.trim().toLowerCase();
        if (
          !issue.title.toLowerCase().includes(needle) &&
          !issue.key.toLowerCase().includes(needle) &&
          !issue.labels.some((l) => l.toLowerCase().includes(needle))
        ) {
          return false;
        }
      }
      return true;
    });
  }, [board, assignee, type, priority, mineOnly, me?.id, query]);

  const sprintOptions = useMemo(() => {
    if (!board) return [];
    return [
      { value: "active", label: "Active sprint" },
      { value: "backlog", label: "Backlog" },
      { value: "all", label: "All issues" },
      ...board.sprints
        .filter((s) => s.status !== "active")
        .map((s) => ({ value: s.id, label: `${s.name} (${s.status})` })),
    ];
  }, [board]);

  const selectClass =
    "rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100";

  if (!loading && projects.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
        <h2 className="text-base font-semibold text-slate-800">No projects available</h2>
        <p className="mt-1 text-sm text-slate-500">
          You need a project before using the board.
        </p>
        <Link href="/projects" className="mt-4 inline-block text-sm font-semibold text-indigo-600">
          Go to projects →
        </Link>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <select
              value={projectKey}
              onChange={(e) => {
                setProjectKey(e.target.value);
                setBoard(null);
              }}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-bold text-slate-900 outline-none focus:border-indigo-500"
            >
              {projects.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.name} ({p.key})
                </option>
              ))}
            </select>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
              {board?.accessLevel || ""}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Board · {filteredIssues.length} issue(s) shown
            {board?.project.activeSprint && ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select value={sprint} onChange={(e) => setSprint(e.target.value)} className={selectClass}>
            {sprintOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <button
            onClick={loadBoard}
            className="rounded-lg border border-slate-300 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
            title="Refresh"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => {
              setCreateStatus(undefined);
              setCreateOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-3.5 w-3.5" /> Create issue
          </button>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-2.5">
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
          <SlidersHorizontal className="h-3.5 w-3.5" /> Filters
        </span>
        <div className="flex items-center gap-1.5 rounded-lg border border-slate-300 px-2 py-1">
          <Search className="h-3.5 w-3.5 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search this board"
            className="w-40 bg-transparent text-xs outline-none placeholder:text-slate-400"
          />
        </div>
        <select value={assignee} onChange={(e) => setAssignee(e.target.value)} className={selectClass}>
          <option value="all">All assignees</option>
          <option value="unassigned">Unassigned</option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </select>
        <select value={type} onChange={(e) => setType(e.target.value)} className={selectClass}>
          <option value="all">All types</option>
          {ISSUE_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <select value={priority} onChange={(e) => setPriority(e.target.value)} className={selectClass}>
          <option value="all">All priorities</option>
          {ISSUE_PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
          <input
            type="checkbox"
            checked={mineOnly}
            onChange={(e) => setMineOnly(e.target.checked)}
            className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600"
          />
          Only mine
        </label>
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {loading && !board ? (
        <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading board…
        </div>
      ) : (
        <div className="flex gap-3 overflow-x-auto pb-4">
          {columns.map((column) => {
            const columnIssues = filteredIssues.filter((i) => i.status === column.name);
            const points = columnIssues.reduce((sum, i) => sum + (i.storyPoints || 0), 0);
            const isOver = dragOver === column.name;

            return (
              <div
                key={column.name}
                onDragOver={(event) => {
                  event.preventDefault();
                  setDragOver(column.name);
                }}
                onDragLeave={() => setDragOver((current) => (current === column.name ? null : current))}
                onDrop={(event) => {
                  event.preventDefault();
                  setDragOver(null);
                  const id = event.dataTransfer.getData("text/plain") || draggingId;
                  setDraggingId(null);
                  if (id) moveIssue(id, column.name);
                }}
                className={`flex w-[270px] shrink-0 flex-col rounded-2xl border bg-slate-100/70 p-2.5 transition ${
                  isOver ? "border-indigo-400 bg-indigo-50" : "border-slate-200"
                }`}
              >
                <div className="mb-2 flex items-center justify-between px-1">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`h-2 w-2 rounded-full ${
                        statusCategory(columns, column.name) === "done"
                          ? "bg-emerald-500"
                          : statusCategory(columns, column.name) === "active"
                          ? "bg-blue-500"
                          : "bg-slate-400"
                      }`}
                    />
                    <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">
                      {column.name}
                    </h3>
                    <span className="rounded bg-white px-1.5 text-[10px] font-bold text-slate-500">
                      {columnIssues.length}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    {points > 0 && (
                      <span className="text-[10px] font-bold text-slate-500">{points} pts</span>
                    )}
                    <button
                      onClick={() => {
                        setCreateStatus(column.name);
                        setCreateOpen(true);
                      }}
                      className="rounded p-0.5 text-slate-400 hover:bg-white hover:text-indigo-600"
                      title={`Add issue to ${column.name}`}
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex max-h-[calc(100vh-19rem)] flex-col gap-2 overflow-y-auto">
                  {columnIssues.length === 0 && (
                    <div className="rounded-xl border border-dashed border-slate-300 bg-white/50 px-3 py-6 text-center text-[11px] text-slate-400">
                      Drop issues here
                    </div>
                  )}
                  {columnIssues.map((issue) => (
                    <IssueCard
                      key={issue.id}
                      issue={issue}
                      onOpen={(value) => router.push(`/issues/${value.key}`)}
                      onDragStart={(value) => setDraggingId(value.id)}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {createOpen && board && (
        <CreateIssueModal
          project={board.project}
          sprints={board.sprints}
          users={users}
          defaultSprintId={board.currentSprintId}
          defaultStatus={createStatus}
          onClose={() => setCreateOpen(false)}
          onCreated={() => loadBoard()}
        />
      )}
    </div>
  );
}
