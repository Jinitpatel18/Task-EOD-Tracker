"use client";

import { CalendarDays, MessageSquare } from "lucide-react";
import type { IssueDTO } from "@/lib/types";
import { Avatar, LabelChip, PriorityBadge, TypeBadge } from "./IssueBadges";

interface IssueCardProps {
  issue: IssueDTO;
  onOpen: (issue: IssueDTO) => void;
  onDragStart?: (issue: IssueDTO) => void;
  compact?: boolean;
}

function dueLabel(dueDate: string | null): { text: string; overdue: boolean } | null {
  if (!dueDate) return null;
  const due = new Date(dueDate);
  if (Number.isNaN(due.getTime())) return null;
  const now = new Date();
  const diffDays = Math.ceil((due.getTime() - now.getTime()) / (24 * 60 * 60 * 1000));
  const text = due.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return { text, overdue: diffDays < 0 };
}

export default function IssueCard({ issue, onOpen, onDragStart, compact }: IssueCardProps) {
  const due = dueLabel(issue.dueDate);

  return (
    <button
      type="button"
      draggable
      onDragStart={(event) => {
        event.dataTransfer.setData("text/plain", issue.id);
        event.dataTransfer.effectAllowed = "move";
        onDragStart?.(issue);
      }}
      onClick={() => onOpen(issue)}
      className="w-full cursor-grab rounded-xl border border-slate-200 bg-white p-3 text-left shadow-sm transition hover:border-indigo-300 hover:shadow-md active:cursor-grabbing"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="font-mono text-[11px] font-semibold text-indigo-600">{issue.key}</span>
        <Avatar name={issue.assignee?.name} title={issue.assignee?.name || "Unassigned"} size="sm" />
      </div>

      <p className={`mt-1.5 line-clamp-2 text-sm font-medium text-slate-900 ${compact ? "" : "min-h-[2.5rem]"}`}>
        {issue.title}
      </p>

      {issue.labels.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {issue.labels.slice(0, 3).map((label) => (
            <LabelChip key={label} label={label} />
          ))}
        </div>
      )}

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <TypeBadge type={issue.type} />
        <PriorityBadge priority={issue.priority} />
        {typeof issue.storyPoints === "number" && (
          <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold text-white">
            {issue.storyPoints}
          </span>
        )}
        {due && (
          <span
            className={`inline-flex items-center gap-1 text-[10px] font-medium ${
              due.overdue ? "text-rose-600" : "text-slate-500"
            }`}
          >
            <CalendarDays className="h-3 w-3" />
            {due.text}
          </span>
        )}
        {(issue.commentCount ?? 0) > 0 && (
          <span className="inline-flex items-center gap-1 text-[10px] text-slate-500">
            <MessageSquare className="h-3 w-3" />
            {issue.commentCount}
          </span>
        )}
      </div>
    </button>
  );
}
