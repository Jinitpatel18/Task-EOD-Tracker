import {
  Bookmark,
  Bug,
  CheckSquare,
  Layers,
  ArrowDown,
  ArrowUp,
  CircleEqual,
} from "lucide-react";
import type { IssuePriority, IssueType, StatusCategory } from "@/lib/types";

const TYPE_STYLES: Record<IssueType, { icon: any; className: string; label: string }> = {
  Task: { icon: CheckSquare, className: "bg-sky-100 text-sky-700", label: "Task" },
  Bug: { icon: Bug, className: "bg-rose-100 text-rose-700", label: "Bug" },
  Story: { icon: Bookmark, className: "bg-emerald-100 text-emerald-700", label: "Story" },
  "Sub-task": { icon: Layers, className: "bg-slate-200 text-slate-700", label: "Sub-task" },
  Epic: { icon: Layers, className: "bg-violet-100 text-violet-700", label: "Epic" },
};

export function TypeBadge({ type }: { type: IssueType }) {
  const config = TYPE_STYLES[type] || TYPE_STYLES.Task;
  const Icon = config.icon;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${config.className}`}
      title={config.label}
    >
      <Icon className="h-3 w-3" />
      {config.label}
    </span>
  );
}

export function TypeIcon({ type }: { type: IssueType }) {
  const config = TYPE_STYLES[type] || TYPE_STYLES.Task;
  const Icon = config.icon;
  return <Icon className={`h-3.5 w-3.5 ${config.className.split(" ")[1]}`} aria-label={config.label} />;
}

const PRIORITY: Record<IssuePriority, { icon: any; className: string }> = {
  High: { icon: ArrowUp, className: "text-rose-600 bg-rose-50 border-rose-200" },
  Medium: { icon: CircleEqual, className: "text-amber-600 bg-amber-50 border-amber-200" },
  Low: { icon: ArrowDown, className: "text-emerald-600 bg-emerald-50 border-emerald-200" },
};

export function PriorityBadge({ priority }: { priority: IssuePriority }) {
  const config = PRIORITY[priority] || PRIORITY.Medium;
  const Icon = config.icon;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${config.className}`}
    >
      <Icon className="h-3 w-3" />
      {priority}
    </span>
  );
}

function statusClasses(category: StatusCategory): string {
  if (category === "done") return "bg-emerald-100 text-emerald-800 border-emerald-200";
  if (category === "active") return "bg-blue-100 text-blue-800 border-blue-200";
  return "bg-slate-100 text-slate-700 border-slate-200";
}

export function StatusPill({
  status,
  category,
}: {
  status: string;
  category: StatusCategory;
}) {
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusClasses(
        category
      )}`}
    >
      {status}
    </span>
  );
}

const AVATAR_COLORS = [
  "bg-indigo-500",
  "bg-sky-500",
  "bg-emerald-500",
  "bg-amber-500",
  "bg-rose-500",
  "bg-violet-500",
  "bg-teal-500",
];

export function Avatar({
  name,
  size = "sm",
  title,
}: {
  name?: string | null;
  size?: "xs" | "sm" | "md";
  title?: string;
}) {
  const label = (name || "?").trim();
  const initial = label.charAt(0).toUpperCase();
  const color =
    AVATAR_COLORS[
      label.split("").reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % AVATAR_COLORS.length
    ];
  const dimensions =
    size === "xs" ? "h-5 w-5 text-[9px]" : size === "md" ? "h-8 w-8 text-xs" : "h-6 w-6 text-[10px]";

  return (
    <span
      title={title || label}
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white ${color} ${dimensions}`}
    >
      {initial}
    </span>
  );
}

export function LabelChip({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
      {label}
    </span>
  );
}
