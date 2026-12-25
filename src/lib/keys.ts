import { Project } from "@/models/Project";
import { Issue } from "@/models/Issue";

/**
 * Atomically reserves the next issue number for a project and returns the display key.
 * The unique index on { project, keyNum } protects against duplicate keys.
 */
export async function nextIssueKey(
  projectId: any
): Promise<{ key: string; keyNum: number }> {
  const project = await Project.findByIdAndUpdate(
    projectId,
    { $inc: { issueCounter: 1 } },
    { new: true, projection: { key: 1, issueCounter: 1 } }
  ).lean();

  if (!project) throw new Error("Project not found while generating issue key");

  return { key: `${project.key}-${project.issueCounter}`, keyNum: project.issueCounter };
}

/** Finds an issue by Mongo id or by human key (SHOP-12). */
export async function findIssue(idOrKey: string) {
  if (!idOrKey) return null;
  if (/^[0-9a-fA-F]{24}$/.test(idOrKey)) {
    return Issue.findById(idOrKey);
  }
  const key = idOrKey.toUpperCase();
  return Issue.findOne({ key });
}
