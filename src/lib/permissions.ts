import mongoose from "mongoose";
import { Project, IProject } from "@/models/Project";
import type { SessionPayload } from "@/lib/auth";
import type { AccessLevel } from "@/lib/types";

const RANK: Record<AccessLevel, number> = { VIEWER: 1, MEMBER: 2, ADMIN: 3 };

export function accessRank(level: AccessLevel): number {
  return RANK[level];
}

export async function findProject(keyOrId: string): Promise<IProject | null> {
  if (!keyOrId) return null;
  if (mongoose.Types.ObjectId.isValid(keyOrId) && keyOrId.length === 24) {
    const byId = await Project.findById(keyOrId);
    if (byId) return byId;
  }
  return Project.findOne({ key: keyOrId.toUpperCase() });
}

export interface ProjectLike {
  members: { user: any; role: AccessLevel }[];
}

export function accessLevelFor(
  user: SessionPayload | null,
  project: ProjectLike
): AccessLevel | null {
  if (!user) return null;
  if (user.role === "ADMIN") return "ADMIN";
  const member = project.members.find(
    (m) => m.user && String((m.user as any)._id ?? m.user) === user.userId
  );
  return member ? member.role : null;
}

/** Returns the project and the caller's access level, or null when the project is missing / not accessible. */
export async function requireProjectAccess(
  user: SessionPayload | null,
  keyOrId: string,
  minLevel: AccessLevel = "VIEWER"
): Promise<{ project: IProject; level: AccessLevel } | null> {
  if (!user) return null;
  const project = await findProject(keyOrId);
  if (!project) return null;
  const level = accessLevelFor(user, project);
  if (!level) return null;
  if (RANK[level] < RANK[minLevel]) return null;
  return { project, level };
}

/** Project ids the caller may read. Global admins can read everything. */
export async function accessibleProjectIds(
  user: SessionPayload
): Promise<{ all: boolean; ids: mongoose.Types.ObjectId[] }> {
  if (user.role === "ADMIN") return { all: true, ids: [] };
  const projects = await Project.find({ "members.user": user.userId }).select("_id").lean();
  return { all: false, ids: projects.map((p) => p._id) };
}

/** Ensures the caller may read the issue's project. */
export async function canReadProject(
  user: SessionPayload | null,
  project: ProjectLike
): Promise<boolean> {
  return accessLevelFor(user, project) !== null;
}
