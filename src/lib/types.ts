// Shared DTO + value types used by both server routes and client components.
// Kept free of mongoose imports so client bundles stay clean.

export type IssueType = "Task" | "Bug" | "Story" | "Sub-task" | "Epic";
export type IssuePriority = "Low" | "Medium" | "High";
export type StatusCategory = "todo" | "active" | "done";
export type ProjectMemberRole = "ADMIN" | "MEMBER" | "VIEWER";
export type SprintStatus = "planned" | "active" | "completed";
export type AccessLevel = "VIEWER" | "MEMBER" | "ADMIN";

export interface WorkflowStatus {
  name: string;
  category: StatusCategory;
}

export const DEFAULT_WORKFLOW: WorkflowStatus[] = [
  { name: "Pending", category: "todo" },
  { name: "In Progress", category: "active" },
  { name: "In Review", category: "active" },
  { name: "Blocked", category: "active" },
  { name: "Completed", category: "done" },
];

export interface PersonDTO {
  id: string;
  name: string;
  email: string;
}

export interface IssueLinkDTO {
  type: string;
  issue: { id: string; key: string; title: string; status: string };
}

export interface AttachmentDTO {
  name: string;
  url: string;
}

export interface SprintDTO {
  id: string;
  name: string;
  goal: string;
  status: SprintStatus;
  startDate: string | null;
  endDate: string | null;
  project?: string;
}

export interface ProjectDTO {
  id: string;
  name: string;
  key: string;
  description: string;
  workflow: WorkflowStatus[];
  members: { id: string; name: string; email: string; role: ProjectMemberRole }[];
  openIssues?: number;
  totalIssues?: number;
  activeSprint?: SprintDTO | null;
}

export interface IssueDTO {
  id: string;
  key: string;
  title: string;
  description: string;
  type: IssueType;
  status: string;
  priority: IssuePriority;
  project: { id: string; key: string; name: string } | null;
  assignee: PersonDTO | null;
  reporter: PersonDTO | null;
  parent: { id: string; key: string; title: string } | null;
  sprint: { id: string; name: string; status: SprintStatus } | null;
  labels: string[];
  storyPoints: number | null;
  assignedDate: string | null;
  dueDate: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  watchers: string[];
  watching?: boolean;
  links: IssueLinkDTO[];
  attachments: AttachmentDTO[];
  comment: string;
  commentCount?: number;
  subTasks?: { id: string; key: string; title: string; status: string }[];
}

export interface CommentDTO {
  id: string;
  body: string;
  author: PersonDTO | null;
  mentions: PersonDTO[];
  createdAt: string;
  editedAt: string | null;
}

export interface ActivityDTO {
  id: string;
  action: string;
  message: string;
  field?: string;
  from?: string;
  to?: string;
  actor: PersonDTO | null;
  createdAt: string;
}

export interface SprintReport {
  sprint: SprintDTO;
  totalPoints: number;
  completedPoints: number;
  remainingPoints: number;
  totalIssues: number;
  completedIssues: number;
  burndown: { date: string; ideal: number; remaining: number }[];
  byAssignee: { id: string; name: string; points: number; issues: number }[];
}

export const ISSUE_TYPES: IssueType[] = ["Task", "Bug", "Story", "Sub-task", "Epic"];
export const ISSUE_PRIORITIES: IssuePriority[] = ["Low", "Medium", "High"];
