import { DEFAULT_WORKFLOW } from "@/lib/types";
import type { StatusCategory, WorkflowStatus } from "@/lib/types";

export { DEFAULT_WORKFLOW };

export function statusCategory(
  workflow: WorkflowStatus[] | undefined,
  status: string
): StatusCategory {
  const found = (workflow || DEFAULT_WORKFLOW).find((s) => s.name === status);
  if (found) return found.category;
  // Fallbacks for legacy data / custom status names
  if (/done|complete|closed|resolved/i.test(status)) return "done";
  if (/progress|review|block|doing|active/i.test(status)) return "active";
  return "todo";
}

export function isDoneStatus(
  workflow: WorkflowStatus[] | undefined,
  status: string
): boolean {
  return statusCategory(workflow, status) === "done";
}

export function firstStatus(workflow?: WorkflowStatus[]): string {
  return (workflow && workflow.length > 0 ? workflow : DEFAULT_WORKFLOW)[0].name;
}

/** Extracts SHOP-12 style issue keys from arbitrary text (branch names, PR titles, comments). */
export function extractIssueKeys(text: string): string[] {
  const matches = text.match(/\b[A-Z][A-Z0-9]{1,9}-\d+\b/g);
  return matches ? Array.from(new Set(matches)) : [];
}
