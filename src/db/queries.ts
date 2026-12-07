import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { db } from "./client";
import { backgroundJobs, connections, projects, workspaces } from "./schema";
import type { ConnectionId, JobId, ProjectId, UserId } from "@/lib/domain/ids";

export async function findWorkspaceForOwner({ ownerId }: { ownerId: UserId }) {
  const [workspace] = await db.select().from(workspaces).where(eq(workspaces.ownerId, ownerId)).limit(1);
  return workspace ?? null;
}

export async function listProjectsForOwner({ ownerId }: { ownerId: UserId }) {
  return db.select({ project: projects }).from(projects)
    .innerJoin(workspaces, eq(projects.workspaceId, workspaces.id))
    .where(eq(workspaces.ownerId, ownerId)).orderBy(desc(projects.createdAt)).limit(50);
}

export async function findProjectForOwner({ ownerId, projectId }: { ownerId: UserId; projectId: ProjectId }) {
  const [row] = await db.select({ project: projects }).from(projects)
    .innerJoin(workspaces, eq(projects.workspaceId, workspaces.id))
    .where(and(eq(projects.id, projectId), eq(workspaces.ownerId, ownerId))).limit(1);
  return row?.project ?? null;
}

export async function findConnectionForOwner({ ownerId, connectionId }: { ownerId: UserId; connectionId: ConnectionId }) {
  const [row] = await db.select({ connection: connections }).from(connections)
    .innerJoin(workspaces, eq(connections.workspaceId, workspaces.id))
    .where(and(eq(connections.id, connectionId), eq(workspaces.ownerId, ownerId))).limit(1);
  return row?.connection ?? null;
}

export async function findJobForOwner({ ownerId, jobId }: { ownerId: UserId; jobId: JobId }) {
  const [row] = await db.select({ job: backgroundJobs }).from(backgroundJobs)
    .innerJoin(workspaces, eq(backgroundJobs.workspaceId, workspaces.id))
    .where(and(eq(backgroundJobs.id, jobId), eq(workspaces.ownerId, ownerId))).limit(1);
  return row?.job ?? null;
}
