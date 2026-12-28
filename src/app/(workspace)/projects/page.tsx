"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FolderKanban, Plus, Loader2, ArrowRight, Layers, X } from "lucide-react";
import { toast } from "sonner";
import type { ProjectDTO } from "@/lib/types";
import { Avatar } from "@/components/workspace/IssueBadges";

export default function ProjectsPage() {
  const router = useRouter();
  const [projects, setProjects] = useState<ProjectDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [role, setRole] = useState<string>("");
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState("");
  const [key, setKey] = useState("");
  const [description, setDescription] = useState("");
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [projectsRes, meRes] = await Promise.all([
        fetch("/api/projects"),
        fetch("/api/auth/me"),
      ]);
      const projectsData = await projectsRes.json();
      const meData = await meRes.json();
      if (!projectsRes.ok) throw new Error(projectsData.error || "Failed to load projects");
      setProjects(projectsData.projects || []);
      setRole(meData.user?.role || "");
    } catch (error: any) {
      toast.error(error.message || "Failed to load projects");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const createProject = async (event: React.FormEvent) => {
    event.preventDefault();
    setCreating(true);
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, key, description }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create project");
      toast.success(`Created project ${data.project.key}`);
      setModalOpen(false);
      setName("");
      setKey("");
      setDescription("");
      router.push(`/board?project=${data.project.key}`);
    } catch (error: any) {
      toast.error(error.message || "Failed to create project");
    } finally {
      setCreating(false);
    }
  };

  const inputClass =
    "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100";

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Projects</h1>
          <p className="text-sm text-slate-500">
            Issue tracking, boards, sprints and workload for every team you belong to.
          </p>
        </div>
        {role === "ADMIN" && (
          <button
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" /> New project
          </button>
        )}
      </div>

      {loading ? (
        <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading projects…
        </div>
      ) : projects.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <FolderKanban className="mx-auto h-10 w-10 text-slate-300" />
          <h2 className="mt-3 text-base font-semibold text-slate-800">No projects yet</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
            {role === "ADMIN"
              ? "Create your first project to start tracking issues on a board."
              : "You have not been added to a project yet. Ask an admin to add you."}
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {projects.map((project) => (
            <div
              key={project.id}
              className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-indigo-300 hover:shadow-md"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-sm font-bold text-indigo-700">
                    {project.key.slice(0, 2)}
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">{project.name}</h3>
                    <p className="font-mono text-[11px] text-slate-500">{project.key}</p>
                  </div>
                </div>
                {project.activeSprint && (
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                    SPRINT ACTIVE
                  </span>
                )}
              </div>

              <p className="mt-3 line-clamp-2 min-h-[2.5rem] text-xs text-slate-600">
                {project.description || "No description yet."}
              </p>

              <div className="mt-4 flex items-center gap-4 border-t border-slate-100 pt-3 text-xs">
                <span className="font-semibold text-slate-800">
                  {project.openIssues ?? 0}
                  <span className="ml-1 font-normal text-slate-500">open</span>
                </span>
                <span className="font-semibold text-slate-800">
                  {project.totalIssues ?? 0}
                  <span className="ml-1 font-normal text-slate-500">total</span>
                </span>
                <span className="ml-auto inline-flex items-center gap-1 text-slate-500">
                  <Layers className="h-3.5 w-3.5" /> {project.workflow.length} statuses
                </span>
              </div>

              <div className="mt-3 flex items-center justify-between">
                <div className="flex -space-x-1.5">
                  {project.members.slice(0, 5).map((member, idx) => (
                    <Avatar key={member.id || `${project.id}-${idx}`} name={member.name} size="sm" title={member.name} />
                  ))}
                  {project.members.length > 5 && (
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-slate-200 text-[10px] font-bold text-slate-600">
                      +{project.members.length - 5}
                    </span>
                  )}
                </div>
                <Link
                  href={`/board?project=${project.key}`}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                >
                  Open board <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <form onSubmit={createProject} className="w-full max-w-lg rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h2 className="text-lg font-bold text-slate-900">New project</h2>
              <button type="button" onClick={() => setModalOpen(false)} className="rounded p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-4 px-5 py-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Name *</label>
                <input value={name} onChange={(e) => setName(e.target.value)} className={inputClass} placeholder="Platform Team" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Key *</label>
                <input
                  value={key}
                  onChange={(e) => setKey(e.target.value.toUpperCase())}
                  className={inputClass}
                  placeholder="PLAT"
                  maxLength={10}
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Used as the issue prefix: <span className="font-mono">{key || "KEY"}-12</span>. 2–10 letters/digits.
                </p>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Description</label>
                <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} className={inputClass} />
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-4">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {creating && <Loader2 className="h-4 w-4 animate-spin" />} Create project
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
