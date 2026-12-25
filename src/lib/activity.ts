import { Activity, ActivityAction } from "@/models/Activity";
import type { SessionPayload } from "@/lib/auth";

interface LogActivityInput {
  project: any;
  issue: any;
  actor: SessionPayload | { userId: string };
  action: ActivityAction;
  message: string;
  field?: string;
  from?: string;
  to?: string;
  meta?: Record<string, unknown>;
}

/** Appends an entry to an issue's activity feed. Never throws into the request path. */
export async function logActivity(input: LogActivityInput): Promise<void> {
  try {
    await Activity.create({
      project: input.project,
      issue: input.issue,
      actor: input.actor.userId,
      action: input.action,
      message: input.message,
      field: input.field || "",
      from: input.from || "",
      to: input.to || "",
      meta: input.meta || {},
    });
  } catch (error) {
    console.error("Failed to write activity log:", error);
  }
}
