import mongoose from "mongoose";
import type {
  ActivityDTO,
  CommentDTO,
  IssueDTO,
  PersonDTO,
  ProjectDTO,
  SprintDTO,
} from "@/lib/types";

function person(value: any): PersonDTO | null {
  if (!value) return null;
  if (typeof value === "object") {
    if (!value._id) return null;
    return {
      id: String(value._id),
      name: value.name || "",
      email: value.email || "",
    };
  }
  return { id: String(value), name: "", email: "" };
}

function iso(value: any): string | null {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function toId(value: any): string | null {
  if (!value) return null;
  return String(typeof value === "object" && value._id ? value._id : value);
}

export function serializeIssue(raw: any): IssueDTO {
  const issue = raw?.toObject ? raw.toObject() : raw;

  return {
    id: String(issue._id),
    key: issue.key,
    title: issue.title,
    description: issue.description || "",
    type: issue.type || "Task",
    status: issue.status,
    priority: issue.priority || "Medium",
    project:
      issue.project && typeof issue.project === "object" && issue.project._id
        ? {
            id: String(issue.project._id),
            key: issue.project.key || "",
            name: issue.project.name || "",
          }
        : null,
    assignee: person(issue.assignedTo),
    reporter: person(issue.reporter ?? issue.assignedBy),
    parent:
      issue.parent && typeof issue.parent === "object" && issue.parent._id
        ? {
            id: String(issue.parent._id),
            key: issue.parent.key || "",
            title: issue.parent.title || "",
          }
        : null,
    sprint:
      issue.sprint && typeof issue.sprint === "object" && issue.sprint._id
        ? {
            id: String(issue.sprint._id),
            name: issue.sprint.name || "",
            status: issue.sprint.status || "planned",
          }
        : null,
    labels: Array.isArray(issue.labels) ? issue.labels : [],
    storyPoints: typeof issue.storyPoints === "number" ? issue.storyPoints : null,
    assignedDate: iso(issue.assignedDate ?? issue.createdAt),
    dueDate: iso(issue.dueDate),
    completedAt: iso(issue.completedAt),
    createdAt: iso(issue.createdAt) || new Date().toISOString(),
    updatedAt: iso(issue.updatedAt) || new Date().toISOString(),
    watchers: (issue.watchers || []).map((w: any) => String(w)),
    links: (issue.links || []).map((l: any) => ({
      type: l.type,
      issue: {
        id: toId(l.issue) || "",
        key: l.issue?.key || "",
        title: l.issue?.title || "",
        status: l.issue?.status || "",
      },
    })),
    attachments: (issue.attachments || []).map((a: any) => ({
      name: a.name,
      url: a.url,
    })),
    comment: issue.comment || "",
  };
}

export function serializeComment(raw: any): CommentDTO {
  const c = raw?.toObject ? raw.toObject() : raw;
  return {
    id: String(c._id),
    body: c.body,
    author: person(c.author),
    mentions: (c.mentions || []).map((m: any) => person(m)).filter(Boolean) as PersonDTO[],
    createdAt: iso(c.createdAt) || new Date().toISOString(),
    editedAt: iso(c.editedAt),
  };
}

export function serializeActivity(raw: any): ActivityDTO {
  const a = raw?.toObject ? raw.toObject() : raw;
  return {
    id: String(a._id),
    action: a.action,
    message: a.message,
    field: a.field || "",
    from: a.from || "",
    to: a.to || "",
    actor: person(a.actor),
    createdAt: iso(a.createdAt) || new Date().toISOString(),
  };
}

export function serializeSprint(raw: any): SprintDTO {
  const s = raw?.toObject ? raw.toObject() : raw;
  return {
    id: String(s._id),
    name: s.name,
    goal: s.goal || "",
    status: s.status || "planned",
    startDate: iso(s.startDate),
    endDate: iso(s.endDate),
    project: toId(s.project) || undefined,
  };
}

export function serializeProject(raw: any): ProjectDTO {
  const p = raw?.toObject ? raw.toObject() : raw;
  return {
    id: String(p._id),
    name: p.name,
    key: p.key,
    description: p.description || "",
    workflow: p.workflow && p.workflow.length ? p.workflow : [],
    members: (p.members || [])
      .filter((m: any) => m.user != null)
      .map((m: any) => {
        const u = m.user && typeof m.user === "object" ? m.user : null;
        return {
          id: String(u ? u._id : m.user),
          name: u?.name || "",
          email: u?.email || "",
          role: m.role,
        };
      }),
  };
}

export function idOrNull(value: any): mongoose.Types.ObjectId | null {
  const id = toId(value);
  if (!id || !mongoose.Types.ObjectId.isValid(id)) return null;
  return new mongoose.Types.ObjectId(id);
}
