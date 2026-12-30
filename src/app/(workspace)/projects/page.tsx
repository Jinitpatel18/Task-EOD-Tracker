"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  FolderKanban,
  Plus,
  Loader2,
  ArrowRight,
  Layers,
  X,
  Users,
  Trash2,
  AlertTriangle,
} from "lucide-react";
import { toast } from "sonner";
import type { ProjectDTO } from "@/lib/types";
import { Avatar } from "@/components/workspace/IssueBadges";

interface EmployeeOption {
  id: string;
  name: string;
  email: string;
  role: string;
}

export default function ProjectsPage() {
  const router = useRouter();
  const [projects, setProjects] = useState<ProjectDTO[]>([]);
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [role, setRole] = useState<string>("");

  // Create Project Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState("");
  const [key, setKey] = useState("");
  const [description, setDescription] = useState("");
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);

  // Manage Members Modal
  const [membersProject, setMembersProject] = useState<ProjectDTO | null>(null);
  const [editMemberIds, setEditMemberIds] = useState<string[]>([]);
  const [savingMembers, setSavingMembers] = useState(false);

  // Delete Project Modal
  const [deleteProjectTarget, setDeleteProjectTarget] = useState<ProjectDTO | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [projectsRes, meRes, usersRes] = await Promise.all([
        fetch("/api/projects"),
        fetch("/api/auth/me"),
        fetch("/api/users"),
      ]);
      const projectsData = await projectsRes.json();
      const meData = await meRes.json();
      const usersData = usersRes.ok ? await usersRes.json() : { users: [] };

      if (!projectsRes.ok) throw new Error(projectsData.error || "Failed to load projects");
      setProjects(projectsData.projects || []);
      setRole(meData.user?.role || "");
      setEmployees(
        (usersData.users || []).filter((u: EmployeeOption) => u.role === "EMPLOYEE")
      );
    } catch (error: any) {
      toast.error(error.message || "Failed to load projects");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const toggleId = (list: string[], id: string, setter: (v: string[]) => void) => {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };

  const createProject = async (event: React.FormEvent) => {
    event.preventDefault();
    setCreating(true);
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          key,
          description,
          memberIds: selectedMemberIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create project");
      toast.success(`Created project ${data.project.key}`);
      setModalOpen(false);
      setName("");
      setKey("");
      setDescription("");
      setSelectedMemberIds([]);
      router.push(`/board?project=${data.project.key}`);
    } catch (error: any) {
      toast.error(error.message || "Failed to create project");
    } finally {
      setCreating(false);
    }
  };

  const openMembersModal = (project: ProjectDTO) => {
    setMembersProject(project);
    const currentMemberIds = project.members
      .filter((m) => m.role !== "ADMIN")
      .map((m) => m.id);
    setEditMemberIds(currentMemberIds);
  };

  const saveMembers = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!membersProject) return;
    setSavingMembers(true);
    try {
      const res = await fetch(`/api/projects/${membersProject.key}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memberIds: editMemberIds }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update members");
      toast.success(`Updated members for ${membersProject.key}`);
      setMembersProject(null);
      load();
    } catch (error: any) {
      toast.error(error.message || "Failed to update members");
    } finally {
      setSavingMembers(false);
    }
  };

  const confirmDeleteProject = async () => {
    if (!deleteProjectTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/projects/${deleteProjectTarget.key}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to delete project");
      toast.success(data.message || `Deleted ${deleteProjectTarget.key}`);
      setDeleteProjectTarget(null);
      load();
    } catch (error: any) {
      toast.error(error.message || "Failed to delete project");
    } finally {
      setDeleting(false);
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
            onClick={() => {
              setSelectedMemberIds([]);
              setModalOpen(true);
            }}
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
                <div className="flex items-center gap-1.5">
                  {project.activeSprint && (
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                      SPRINT ACTIVE
                    </span>
                  )}
                  {role === "ADMIN" && (
                    <>
                      <button
                        type="button"
                        onClick={() => openMembersModal(project)}
                        title="Manage project members"
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-indigo-50 hover:text-indigo-600 transition-colors"
                      >
                        <Users className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteProjectTarget(project)}
                        title="Delete project"
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition-colors"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </>
                  )}
                </div>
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

      {/* Create Project Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <form onSubmit={createProject} className="w-full max-w-lg rounded-2xl bg-white shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h2 className="text-lg font-bold text-slate-900">New project</h2>
              <button type="button" onClick={() => setModalOpen(false)} className="rounded p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="max-h-[75vh] overflow-y-auto space-y-4 px-5 py-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Name *</label>
                <input value={name} onChange={(e) => setName(e.target.value)} className={inputClass} placeholder="Platform Team" required />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Key *</label>
                <input
                  value={key}
                  onChange={(e) => setKey(e.target.value.toUpperCase())}
                  className={inputClass}
                  placeholder="PLAT"
                  maxLength={10}
                  required
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Used as the issue prefix: <span className="font-mono">{key || "KEY"}-12</span>. 2–10 letters/digits.
                </p>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Description</label>
                <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} className={inputClass} />
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="block text-xs font-semibold text-slate-700">
                    Assign Employees ({selectedMemberIds.length} selected)
                  </label>
                  <div className="flex gap-2 text-[11px] font-semibold">
                    <button
                      type="button"
                      onClick={() => setSelectedMemberIds(employees.map((e) => e.id))}
                      className="text-indigo-600 hover:underline"
                    >
                      Select all
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedMemberIds([])}
                      className="text-slate-500 hover:underline"
                    >
                      Clear
                    </button>
                  </div>
                </div>
                <p className="mb-2 text-[11px] text-slate-500">
                  Only selected employees will be able to see and access this project.
                </p>
                <div className="max-h-40 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
                  {employees.length === 0 ? (
                    <p className="p-3 text-xs text-slate-400">No active employees found.</p>
                  ) : (
                    employees.map((emp) => (
                      <label
                        key={emp.id}
                        className="flex items-center gap-3 px-3 py-2 text-xs hover:bg-slate-50 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={selectedMemberIds.includes(emp.id)}
                          onChange={() =>
                            toggleId(selectedMemberIds, emp.id, setSelectedMemberIds)
                          }
                          className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-slate-800 truncate">{emp.name}</p>
                          <p className="text-[11px] text-slate-500 truncate">{emp.email}</p>
                        </div>
                      </label>
                    ))
                  )}
                </div>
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

      {/* Manage Project Members Modal */}
      {membersProject && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <form onSubmit={saveMembers} className="w-full max-w-md rounded-2xl bg-white shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Manage Members ({membersProject.key})
                </h2>
                <p className="text-xs text-slate-500">
                  Only checked employees can view this project and its board.
                </p>
              </div>
              <button type="button" onClick={() => setMembersProject(null)} className="rounded p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 px-5 py-2">
              {employees.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">No active employees found.</p>
              ) : (
                employees.map((emp) => (
                  <label
                    key={emp.id}
                    className="flex items-center gap-3 py-2.5 text-sm hover:bg-slate-50 cursor-pointer rounded-lg px-2"
                  >
                    <input
                      type="checkbox"
                      checked={editMemberIds.includes(emp.id)}
                      onChange={() => toggleId(editMemberIds, emp.id, setEditMemberIds)}
                      className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-slate-800 truncate">{emp.name}</p>
                      <p className="text-xs text-slate-500 truncate">{emp.email}</p>
                    </div>
                  </label>
                ))
              )}
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-4">
              <button
                type="button"
                onClick={() => setMembersProject(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingMembers}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {savingMembers && <Loader2 className="h-4 w-4 animate-spin" />} Save Members
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Project Confirmation Modal */}
      {deleteProjectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-rose-100 text-rose-600">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Delete Project {deleteProjectTarget.key}?
                </h3>
                <p className="mt-1 text-xs text-slate-600">
                  This will permanently delete <strong>{deleteProjectTarget.name}</strong> along with all its issues, sprints, comments, and activity logs. This action cannot be undone.
                </p>
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteProjectTarget(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={confirmDeleteProject}
                className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {deleting && <Loader2 className="h-4 w-4 animate-spin" />} Delete Project
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
