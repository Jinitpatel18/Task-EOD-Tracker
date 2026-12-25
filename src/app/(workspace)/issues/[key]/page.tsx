"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Loader2,
  Eye,
  EyeOff,
  Trash2,
  Paperclip,
  Link2,
  Plus,
  Pencil,
  Check,
  X,
  MessageSquare,
  Activity as ActivityIcon,
  ListTree,
} from "lucide-react";
import { toast } from "sonner";
import type {
  ActivityDTO,
  CommentDTO,
  IssueDTO,
  PersonDTO,
  ProjectDTO,
  SprintDTO,
} from "@/lib/types";
import { ISSUE_PRIORITIES, ISSUE_TYPES } from "@/lib/types";
import { Avatar, LabelChip, PriorityBadge, TypeBadge } from "@/components/workspace/IssueBadges";
import Markdown from "@/components/workspace/Markdown";
import { statusCategory } from "@/lib/workflow";

interface DetailResponse {
  issue: IssueDTO & { watching: boolean; subTasks?: any[] };
  comments: CommentDTO[];
  activity: ActivityDTO[];
  project: { key: string; name: string; workflow: ProjectDTO["workflow"] };
}

function timeAgo(value: string): string {
  const diff = Date.now() - new Date(value).getTime();
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(value).toLocaleDateString();
}

export default function IssueDetailPage() {
  const params = useParams<{ key: string }>();
  const router = useRouter();
  const issueKey = decodeURIComponent(params.key);

  const [detail, setDetail] = useState<DetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [users, setUsers] = useState<PersonDTO[]>([]);
  const [me, setMe] = useState<PersonDTO | null>(null);
  const [sprints, setSprints] = useState<SprintDTO[]>([]);
  const [saving, setSaving] = useState(false);

  const [editingDescription, setEditingDescription] = useState(false);
  const [descriptionDraft, setDescriptionDraft] = useState("");
  const [commentBody, setCommentBody] = useState("");
  const [postingComment, setPostingComment] = useState(false);
  const [labelDraft, setLabelDraft] = useState("");
  const [linkType, setLinkType] = useState("relates to");
  const [linkKey, setLinkKey] = useState("");
  const [attachmentName, setAttachmentName] = useState("");
  const [attachmentUrl, setAttachmentUrl] = useState("");
  const [subtaskTitle, setSubtaskTitle] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/issues/${encodeURIComponent(issueKey)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Issue not found");
      setDetail(data);
      setDescriptionDraft(data.issue.description || "");
      setLabelDraft((data.issue.labels || []).join(", "));

      if (data.project?.key) {
        const [projectRes, meRes] = await Promise.all([
          fetch(`/api/projects/${data.project.key}`),
          fetch("/api/auth/me"),
        ]);
        if (projectRes.ok) {
          const projectData = await projectRes.json();
          setSprints(projectData.sprints || []);
          setUsers(projectData.users || []);
        }
        if (meRes.ok) {
          const meData = await meRes.json();
          if (meData.user) setMe(meData.user);
        }
      }
    } catch (err: any) {
      setError(err.message || "Issue not found");
    } finally {
      setLoading(false);
    }
  }, [issueKey]);

  useEffect(() => {
    load();
  }, [load]);

  const patch = async (payload: Record<string, unknown>, successMessage?: string) => {
    if (!detail) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/issues/${detail.issue.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update issue");
      if (successMessage) toast.success(successMessage);
      await load();
    } catch (err: any) {
      toast.error(err.message || "Failed to update issue");
    } finally {
      setSaving(false);
    }
  };

  const addComment = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!detail || !commentBody.trim()) return;
    setPostingComment(true);
    try {
      const res = await fetch(`/api/issues/${detail.issue.id}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: commentBody }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to add comment");
      setCommentBody("");
      await load();
    } catch (err: any) {
      toast.error(err.message || "Failed to add comment");
    } finally {
      setPostingComment(false);
    }
  };

  const toggleWatch = async () => {
    if (!detail) return;
    try {
      const res = await fetch(`/api/issues/${detail.issue.id}/watch`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update watch");
      toast.success(data.watching ? "Watching this issue" : "Stopped watching");
      await load();
    } catch (err: any) {
      toast.error(err.message || "Failed to update watch");
    }
  };

  const deleteIssue = async () => {
    if (!detail) return;
    if (!confirm(`Delete ${detail.issue.key}? This also removes its comments and history.`)) return;
    try {
      const res = await fetch(`/api/issues/${detail.issue.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to delete issue");
      toast.success(`${detail.issue.key} deleted`);
      router.push(`/board?project=${detail.project.key}`);
    } catch (err: any) {
      toast.error(err.message || "Failed to delete issue");
    }
  };

  const addSubtask = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!detail || !subtaskTitle.trim()) return;
    try {
      const res = await fetch("/api/issues", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectKey: detail.project.key,
          type: "Sub-task",
          title: subtaskTitle,
          parentKey: detail.issue.key,
          assignedTo: detail.issue.assignee?.id || null,
          sprintId: detail.issue.sprint?.id || null,
          status: detail.project.workflow[0]?.name,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to add sub-task");
      setSubtaskTitle("");
      toast.success(`Added ${data.issue.key}`);
      await load();
    } catch (err: any) {
      toast.error(err.message || "Failed to add sub-task");
    }
  };

  if (loading && !detail) {
    return (
      <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading issue…
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
        <p className="text-sm font-semibold text-slate-800">{error || "Issue not found"}</p>
        <Link href="/board" className="mt-3 inline-block text-sm font-semibold text-indigo-600">
          ← Back to board
        </Link>
      </div>
    );
  }

  const { issue, comments, activity, project } = detail;
  const fieldClass =
    "w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100";

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <button
            onClick={() => router.back()}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 font-medium hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back
          </button>
          <Link href={`/board?project=${project.key}`} className="font-semibold text-indigo-600 hover:underline">
            {project.name}
          </Link>
          <span>/</span>
          <span className="font-mono font-semibold text-slate-700">{issue.key}</span>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={toggleWatch}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
              issue.watching
                ? "border-indigo-200 bg-indigo-50 text-indigo-700"
                : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            {issue.watching ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            {issue.watching ? "Watching" : "Watch"}
          </button>
          {detail.issue.watchers.length > 0 && (
            <span className="text-[11px] text-slate-500">{detail.issue.watchers.length} watcher(s)</span>
          )}
          <button
            onClick={deleteIssue}
            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50"
            title="Delete issue (project admins)"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        {/* Main column */}
        <div className="space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-center gap-2">
              <TypeBadge type={issue.type} />
              <span className="font-mono text-xs font-semibold text-slate-500">{issue.key}</span>
              <PriorityBadge priority={issue.priority} />
              {issue.sprint && (
                <span className="rounded bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700">
                  {issue.sprint.name}
                </span>
              )}
            </div>

            <h1
              className="mt-2 cursor-text text-xl font-bold leading-snug text-slate-900"
              onClick={() => {
                const next = prompt("Issue title", issue.title);
                if (next && next.trim() && next.trim() !== issue.title) patch({ title: next.trim() });
              }}
              title="Click to rename"
            >
              {issue.title}
            </h1>

            <div className="mt-4 flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wide text-slate-400">Description</h2>
              {!editingDescription ? (
                <button
                  onClick={() => setEditingDescription(true)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-800"
                >
                  <Pencil className="h-3 w-3" /> Edit
                </button>
              ) : (
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => {
                      setEditingDescription(false);
                      setDescriptionDraft(issue.description || "");
                    }}
                    className="rounded p-1 text-slate-400 hover:bg-slate-100"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={async () => {
                      setEditingDescription(false);
                      await patch({ description: descriptionDraft }, "Description saved");
                    }}
                    className="rounded p-1 text-emerald-600 hover:bg-emerald-50"
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>

            <div className="mt-2">
              {editingDescription ? (
                <textarea
                  value={descriptionDraft}
                  onChange={(e) => setDescriptionDraft(e.target.value)}
                  rows={8}
                  className="w-full rounded-lg border border-slate-300 p-3 font-mono text-xs outline-none focus:border-indigo-500"
                  placeholder="Markdown supported"
                />
              ) : (
                <div className="rounded-lg bg-slate-50/60 p-3">
                  <Markdown content={issue.description} />
                </div>
              )}
            </div>
          </div>

          {/* Sub-tasks */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-400">
              <ListTree className="h-3.5 w-3.5" /> Sub-tasks ({issue.subTasks?.length || 0})
            </h2>

            <div className="mt-3 space-y-1.5">
              {(issue.subTasks || []).map((task: any) => (
                <Link
                  key={task.id}
                  href={`/issues/${task.key}`}
                  className="flex items-center gap-2 rounded-lg border border-slate-100 px-2.5 py-1.5 text-xs hover:bg-slate-50"
                >
                  <span className="font-mono font-semibold text-indigo-600">{task.key}</span>
                  <span className="min-w-0 flex-1 truncate text-slate-700">{task.title}</span>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                    {task.status}
                  </span>
                </Link>
              ))}
              {(issue.subTasks?.length || 0) === 0 && (
                <p className="text-xs text-slate-400">No sub-tasks yet.</p>
              )}
            </div>

            <form onSubmit={addSubtask} className="mt-3 flex gap-2">
              <input
                value={subtaskTitle}
                onChange={(e) => setSubtaskTitle(e.target.value)}
                placeholder="Add a sub-task…"
                className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs outline-none focus:border-indigo-500"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <Plus className="h-3 w-3" /> Add
              </button>
            </form>
          </div>

          {/* Links & attachments */}
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-400">
                <Link2 className="h-3.5 w-3.5" /> Linked issues
              </h2>

              <div className="mt-3 space-y-1.5">
                {issue.links.map((link, index) => (
                  <div key={`${link.issue.id}-${index}`} className="flex items-center gap-2 text-xs">
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                      {link.type}
                    </span>
                    <Link href={`/issues/${link.issue.key}`} className="truncate text-indigo-600 hover:underline">
                      {link.issue.key} · {link.issue.title}
                    </Link>
                    <button
                      onClick={() =>
                        patch({
                          links: issue.links
                            .filter((_, i) => i !== index)
                            .map((l) => ({ type: l.type, key: l.issue.key })),
                        })
                      }
                      className="ml-auto text-slate-400 hover:text-rose-600"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
                {issue.links.length === 0 && <p className="text-xs text-slate-400">No linked issues.</p>}
              </div>

              <div className="mt-3 space-y-2">
                <select value={linkType} onChange={(e) => setLinkType(e.target.value)} className={fieldClass}>
                  {["relates to", "blocks", "is blocked by", "duplicates"].map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
                <div className="flex gap-2">
                  <input
                    value={linkKey}
                    onChange={(e) => setLinkKey(e.target.value.toUpperCase())}
                    placeholder="SHOP-12"
                    className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs outline-none focus:border-indigo-500"
                  />
                  <button
                    onClick={() => {
                      if (!linkKey.trim()) return;
                      patch({
                        links: [
                          ...issue.links.map((l) => ({ type: l.type, key: l.issue.key })),
                          { type: linkType, key: linkKey.trim() },
                        ],
                      });
                      setLinkKey("");
                    }}
                    className="rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    Link
                  </button>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-400">
                <Paperclip className="h-3.5 w-3.5" /> Attachments
              </h2>

              <div className="mt-3 space-y-1.5">
                {issue.attachments.map((attachment, index) => (
                  <div key={`${attachment.url}-${index}`} className="flex items-center gap-2 text-xs">
                    <a
                      href={attachment.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="truncate text-indigo-600 hover:underline"
                    >
                      {attachment.name}
                    </a>
                    <button
                      onClick={() => patch({ attachments: issue.attachments.filter((_, i) => i !== index) })}
                      className="ml-auto text-slate-400 hover:text-rose-600"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
                {issue.attachments.length === 0 && (
                  <p className="text-xs text-slate-400">Attach links to PRs, designs or docs.</p>
                )}
              </div>

              <div className="mt-3 space-y-2">
                <input
                  value={attachmentName}
                  onChange={(e) => setAttachmentName(e.target.value)}
                  placeholder="Label, e.g. PR #42"
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs outline-none focus:border-indigo-500"
                />
                <div className="flex gap-2">
                  <input
                    value={attachmentUrl}
                    onChange={(e) => setAttachmentUrl(e.target.value)}
                    placeholder="https://github.com/org/repo/pull/42"
                    className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs outline-none focus:border-indigo-500"
                  />
                  <button
                    onClick={() => {
                      if (!attachmentName.trim() || !attachmentUrl.trim()) return;
                      patch({
                        attachments: [
                          ...issue.attachments,
                          { name: attachmentName.trim(), url: attachmentUrl.trim() },
                        ],
                      });
                      setAttachmentName("");
                      setAttachmentUrl("");
                    }}
                    className="rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    Add
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Comments */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-400">
              <MessageSquare className="h-3.5 w-3.5" /> Comments ({comments.length})
            </h2>

            <div className="mt-3 space-y-4">
              {comments.map((comment) => (
                <div key={comment.id} className="flex gap-3">
                  <Avatar name={comment.author?.name} size="md" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-800">
                        {comment.author?.name || "Unknown"}
                      </span>
                      <span className="text-[11px] text-slate-400">{timeAgo(comment.createdAt)}</span>
                    </div>
                    <div className="mt-0.5">
                      <Markdown content={comment.body} />
                    </div>
                    {comment.mentions.length > 0 && (
                      <p className="mt-1 text-[10px] text-indigo-500">
                        Notified: {comment.mentions.map((m) => m.name).join(", ")}
                      </p>
                    )}
                  </div>
                </div>
              ))}
              {comments.length === 0 && (
                <p className="text-xs text-slate-400">No comments yet — start the discussion.</p>
              )}
            </div>

            <form onSubmit={addComment} className="mt-4 flex gap-3">
              <Avatar name={me?.name} size="md" />
              <div className="flex-1">
                <textarea
                  value={commentBody}
                  onChange={(e) => setCommentBody(e.target.value)}
                  rows={3}
                  placeholder="Add a comment… markdown and @mentions supported"
                  className="w-full rounded-lg border border-slate-300 p-2.5 text-sm outline-none focus:border-indigo-500"
                />
                <div className="mt-1.5 flex items-center justify-between">
                  <span className="text-[10px] text-slate-400">Tip: type @email to notify a teammate.</span>
                  <button
                    type="submit"
                    disabled={postingComment || !commentBody.trim()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    {postingComment && <Loader2 className="h-3 w-3 animate-spin" />} Comment
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>

        {/* Side panel */}
        <aside className="space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <h2 className="text-xs font-bold uppercase tracking-wide text-slate-400">Details</h2>

            <div className="mt-3 space-y-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-500">Status</label>
                <select
                  value={issue.status}
                  disabled={saving}
                  onChange={(e) => patch({ status: e.target.value })}
                  className={fieldClass}
                >
                  {project.workflow.map((status) => (
                    <option key={status.name} value={status.name}>
                      {status.name}
                      {status.category === "done" ? " (done)" : ""}
                    </option>
                  ))}
                </select>
                <div className="mt-1 flex items-center gap-1">
                  {project.workflow.map((status) => (
                    <span
                      key={status.name}
                      className={`h-1 flex-1 rounded ${
                        status.name === issue.status
                          ? "bg-indigo-600"
                          : statusCategory(project.workflow, status.name) === "done"
                          ? "bg-emerald-200"
                          : "bg-slate-200"
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-500">Assignee</label>
                <select
                  value={issue.assignee?.id || ""}
                  disabled={saving}
                  onChange={(e) => patch({ assignedTo: e.target.value || null })}
                  className={fieldClass}
                >
                  <option value="">Unassigned</option>
                  {users.map((user) => (
                    <option key={user.id} value={user.id}>
                      {user.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-500">Priority</label>
                  <select
                    value={issue.priority}
                    disabled={saving}
                    onChange={(e) => patch({ priority: e.target.value })}
                    className={fieldClass}
                  >
                    {ISSUE_PRIORITIES.map((value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-500">Type</label>
                  <select
                    value={issue.type}
                    disabled={saving}
                    onChange={(e) => patch({ type: e.target.value })}
                    className={fieldClass}
                  >
                    {ISSUE_TYPES.map((value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-500">Points</label>
                  <input
                    type="number"
                    min={0}
                    defaultValue={issue.storyPoints ?? ""}
                    disabled={saving}
                    onBlur={(e) => {
                      const value = e.target.value === "" ? null : Number(e.target.value);
                      if (value !== issue.storyPoints) patch({ storyPoints: value });
                    }}
                    className={fieldClass}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-500">Due date</label>
                  <input
                    type="date"
                    defaultValue={issue.dueDate ? issue.dueDate.slice(0, 10) : ""}
                    disabled={saving}
                    onChange={(e) => patch({ dueDate: e.target.value || null })}
                    className={fieldClass}
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-500">Sprint</label>
                <select
                  value={issue.sprint?.id || ""}
                  disabled={saving}
                  onChange={(e) => patch({ sprintId: e.target.value || null })}
                  className={fieldClass}
                >
                  <option value="">Backlog</option>
                  {sprints.map((sprint) => (
                    <option key={sprint.id} value={sprint.id}>
                      {sprint.name} ({sprint.status})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-500">Labels</label>
                <div className="mb-1 flex flex-wrap gap-1">
                  {issue.labels.map((label) => (
                    <LabelChip key={label} label={label} />
                  ))}
                </div>
                <input
                  value={labelDraft}
                  onChange={(e) => setLabelDraft(e.target.value)}
                  onBlur={() => {
                    const labels = labelDraft
                      .split(",")
                      .map((l) => l.trim())
                      .filter(Boolean);
                    if (labels.join(",") !== issue.labels.join(",")) patch({ labels });
                  }}
                  placeholder="comma,separated"
                  className={fieldClass}
                />
              </div>

              <div className="border-t border-slate-100 pt-3 text-[11px] text-slate-500">
                <p className="flex items-center justify-between gap-2">
                  <span>Reporter</span>
                  <span className="flex items-center gap-1.5 font-medium text-slate-700">
                    <Avatar name={issue.reporter?.name} size="xs" />
                    {issue.reporter?.name || "—"}
                  </span>
                </p>
                <p className="mt-1.5 flex items-center justify-between gap-2">
                  <span>Created</span>
                  <span className="font-medium text-slate-700">
                    {new Date(issue.createdAt).toLocaleDateString()}
                  </span>
                </p>
                {issue.completedAt && (
                  <p className="mt-1.5 flex items-center justify-between gap-2">
                    <span>Completed</span>
                    <span className="font-medium text-emerald-700">
                      {new Date(issue.completedAt).toLocaleDateString()}
                    </span>
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-400">
              <ActivityIcon className="h-3.5 w-3.5" /> Activity
            </h2>
            <div className="mt-3 max-h-96 space-y-3 overflow-y-auto pr-1">
              {activity.map((entry) => (
                <div key={entry.id} className="flex gap-2">
                  <Avatar name={entry.actor?.name} size="xs" />
                  <div className="min-w-0 text-[11px] leading-snug">
                    <p className="text-slate-700">
                      <span className="font-semibold text-slate-900">
                        {entry.actor?.name || "Someone"}
                      </span>{" "}
                      {entry.message}
                    </p>
                    <p className="text-[10px] text-slate-400">{timeAgo(entry.createdAt)}</p>
                  </div>
                </div>
              ))}
              {activity.length === 0 && <p className="text-xs text-slate-400">No activity yet.</p>}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
