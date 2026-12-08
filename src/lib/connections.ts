import "server-only";
import { z } from "zod";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { connections, projects, workspaces } from "@/db/schema";
import { findConnectionForOwner, findWorkspaceForOwner } from "@/db/queries";
import { parseProjectId, type UserId } from "@/lib/domain/ids";
import {
  assertAccount,
  ConnectionError,
  createConnectLink,
  listResources,
  requiredProviders,
  verifyResource,
  type Provider,
} from "./composio";

type Connection = typeof connections.$inferSelect;
function sourceLock(ownerId: UserId) {
  return db.execute(sql`select pg_advisory_xact_lock(hashtext(${ownerId}))`);
}
function sourceGuard(workspaceId: string, protectedSource = true) {
  return db.execute(
    sql`select 1 / (case when ${protectedSource} and exists(select 1 from seo_deliveries where workspace_id=${workspaceId}::uuid and operation='delivery' and (status in ('queued','running') or outcome_unknown)) then 0 else 1 end)`,
  );
}
function sourceMutationFailure(error: unknown): never {
  const databaseError = z
    .union([
      z.object({ code: z.literal("22012") }),
      z.object({ cause: z.object({ code: z.literal("22012") }) }),
    ])
    .safeParse(error);
  if (databaseError.success) throw new ConnectionError("delivery_in_progress");
  throw error;
}
const nextConnectionRevision = sql`greatest(date_trunc('milliseconds', clock_timestamp()), date_trunc('milliseconds', ${connections.updatedAt}) + interval '1 millisecond')`;
export function parseWebsite(value: unknown) {
  if (typeof value !== "string" || value.length > 2048)
    throw new ConnectionError("invalid_website");
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new ConnectionError("invalid_website");
  }
  const host = url.hostname.toLowerCase();
  if (
    !/^https?:$/.test(url.protocol) ||
    url.username ||
    url.password ||
    !host.includes(".") ||
    host.endsWith(".") ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    /^[\d.]+$/.test(host) ||
    host.includes(":")
  )
    throw new ConnectionError("invalid_website");
  url.hash = "";
  return url.href;
}
export async function getOnboardingData(ownerId: UserId) {
  const workspace = await findWorkspaceForOwner({ ownerId });
  if (!workspace) throw new ConnectionError("website_required");
  const [project] = await db
    .select()
    .from(projects)
    .where(eq(projects.workspaceId, workspace.id))
    .orderBy(desc(projects.createdAt))
    .limit(1);
  const rows = project
    ? await db
        .select()
        .from(connections)
        .where(
          and(
            eq(connections.workspaceId, workspace.id),
            eq(connections.projectId, project.id),
          ),
        )
    : [];
  return { project: project ?? null, connections: rows };
}
export async function saveWebsiteForOwner(
  ownerId: UserId,
  website: unknown,
  name: unknown,
) {
  const websiteUrl = parseWebsite(website);
  const projectName =
    typeof name === "string" && name.trim()
      ? name.trim().slice(0, 120)
      : new URL(websiteUrl).hostname;
  const workspace = await findWorkspaceForOwner({ ownerId });
  if (!workspace) throw new ConnectionError("website_required");
  const { project } = await getOnboardingData(ownerId);
  const saveProject = project
    ? db
        .update(projects)
        .set({ websiteUrl, name: projectName })
        .where(
          and(
            eq(projects.id, project.id),
            eq(projects.workspaceId, workspace.id),
          ),
        )
    : db
        .insert(projects)
        .values({
          id: parseProjectId(workspace.id),
          workspaceId: workspace.id,
          websiteUrl,
          name: projectName,
        })
        .onConflictDoUpdate({
          target: projects.id,
          set: { websiteUrl, name: projectName },
        });
  const advance = db
    .update(workspaces)
    .set({ onboardingStep: "connections" })
    .where(
      and(eq(workspaces.id, workspace.id), eq(workspaces.ownerId, ownerId)),
    );
  if (project && project.websiteUrl !== websiteUrl) {
    await db
      .batch([
        sourceLock(ownerId),
        sourceGuard(workspace.id),
        saveProject,
        db
          .update(connections)
          .set({
            resourceId: null,
            verifiedAt: null,
            status: "needs_attention",
            updatedAt: nextConnectionRevision,
          })
          .where(
            and(
              eq(connections.projectId, project.id),
              eq(connections.workspaceId, workspace.id),
            ),
          ),
        advance,
      ])
      .catch(sourceMutationFailure);
  } else
    await db
      .batch([
        sourceLock(ownerId),
        sourceGuard(workspace.id),
        saveProject,
        advance,
      ])
      .catch(sourceMutationFailure);
}
async function ownedConnection(ownerId: UserId, provider: Provider) {
  const data = await getOnboardingData(ownerId);
  if (!data.project) throw new ConnectionError("website_required");
  const connection = data.connections.find(
    (entry) => entry.provider === provider,
  );
  if (!connection?.externalAccountId)
    throw new ConnectionError("connection_pending");
  return connection;
}
export async function connectProviderForOwner(
  ownerId: UserId,
  provider: Provider,
) {
  const { project } = await getOnboardingData(ownerId);
  if (!project) throw new ConnectionError("website_required");
  const baseUrl = process.env.BETTER_AUTH_URL;
  if (!baseUrl) throw new ConnectionError("not_configured");
  const callback = new URL("/dashboard/connections/callback", baseUrl);
  callback.searchParams.set("provider", provider);
  const link = await createConnectLink(provider, ownerId, callback.href);
  await db
    .batch([
      sourceLock(ownerId),
      sourceGuard(project.workspaceId, provider === "github"),
      db
        .insert(connections)
        .values({
          workspaceId: project.workspaceId,
          projectId: project.id,
          provider,
          externalAccountId: link.accountId,
          status: "pending",
        })
        .onConflictDoUpdate({
          target: [connections.projectId, connections.provider],
          set: {
            externalAccountId: link.accountId,
            status: "pending",
            resourceId: null,
            verifiedAt: null,
            updatedAt: nextConnectionRevision,
          },
        }),
    ])
    .catch(sourceMutationFailure);
  return link.redirectUrl;
}
function sameAttempt(connection: Connection) {
  return and(
    eq(connections.id, connection.id),
    eq(connections.workspaceId, connection.workspaceId),
    eq(connections.externalAccountId, connection.externalAccountId ?? ""),
    eq(connections.status, connection.status),
    connection.resourceId === null
      ? isNull(connections.resourceId)
      : eq(connections.resourceId, connection.resourceId),
    sql`date_trunc('milliseconds', ${connections.updatedAt}) = ${connection.updatedAt.toISOString()}::timestamptz`,
  );
}
export async function refreshProviderForOwner(
  ownerId: UserId,
  provider: Provider,
) {
  const connection = await ownedConnection(ownerId, provider);
  try {
    await assertAccount(provider, connection.externalAccountId ?? "", ownerId);
    if (connection.resourceId)
      await verifyResource(
        provider,
        connection.externalAccountId ?? "",
        ownerId,
        connection.resourceId,
      );
    const [, , changed] = await db
      .batch([
        sourceLock(ownerId),
        sourceGuard(connection.workspaceId, provider === "github"),
        db
          .update(connections)
          .set(
            connection.resourceId
              ? {
                  status: "ready",
                  verifiedAt: new Date(),
                  updatedAt: nextConnectionRevision,
                }
              : {
                  status: "needs_selection",
                  resourceId: null,
                  verifiedAt: null,
                  updatedAt: nextConnectionRevision,
                },
          )
          .where(sameAttempt(connection))
          .returning({ id: connections.id }),
      ])
      .catch(sourceMutationFailure);
    const [updated] = changed;
    if (!updated) throw new ConnectionError("connection_pending");
    return connection.resourceId ? "resource_verified" : "choose_resource";
  } catch (error) {
    if (
      error instanceof ConnectionError &&
      error.code !== "connection_pending" &&
      error.code !== "delivery_in_progress"
    )
      await db
        .batch([
          sourceLock(ownerId),
          sourceGuard(connection.workspaceId, provider === "github"),
          db
            .update(connections)
            .set({
              status: "needs_attention",
              verifiedAt: null,
              updatedAt: nextConnectionRevision,
            })
            .where(sameAttempt(connection)),
        ])
        .catch(sourceMutationFailure);
    throw error;
  }
}
export async function listResourcesForConnection(
  connection: Connection,
  ownerId: UserId,
) {
  const owned = await findConnectionForOwner({
    ownerId,
    connectionId: connection.id,
  });
  if (!owned?.externalAccountId)
    throw new ConnectionError("resource_unavailable");
  return listResources(owned.provider, owned.externalAccountId, ownerId);
}
export async function selectResourceForOwner(
  ownerId: UserId,
  provider: Provider,
  resourceId: unknown,
) {
  if (typeof resourceId !== "string" || !resourceId || resourceId.length > 2048)
    throw new ConnectionError("resource_unavailable");
  const connection = await ownedConnection(ownerId, provider);
  await verifyResource(
    provider,
    connection.externalAccountId ?? "",
    ownerId,
    resourceId,
  );
  const [, , changed] = await db
    .batch([
      sourceLock(ownerId),
      sourceGuard(connection.workspaceId, provider === "github"),
      db
        .update(connections)
        .set({
          resourceId,
          status: "ready",
          verifiedAt: new Date(),
          updatedAt: nextConnectionRevision,
        })
        .where(sameAttempt(connection))
        .returning({ id: connections.id }),
    ])
    .catch(sourceMutationFailure);
  const [updated] = changed;
  if (!updated) throw new ConnectionError("connection_pending");
}
export async function finishOnboardingForOwner(ownerId: UserId) {
  const { project, connections: rows } = await getOnboardingData(ownerId);
  if (
    !project ||
    requiredProviders.some((provider) => {
      const entry = rows.find((row) => row.provider === provider);
      return (
        !entry ||
        entry.status !== "ready" ||
        !entry.resourceId ||
        !entry.verifiedAt
      );
    })
  )
    throw new ConnectionError("connections_required");
  for (const provider of requiredProviders)
    await refreshProviderForOwner(ownerId, provider);
  const current = await getOnboardingData(ownerId);
  if (
    requiredProviders.some(
      (provider) =>
        !current.connections.some(
          (entry) => entry.provider === provider && entry.status === "ready",
        ),
    )
  )
    throw new ConnectionError("connections_required");
  const [advanced] = await db
    .update(workspaces)
    .set({ onboardingStep: "questions" })
    .where(
      and(
        eq(workspaces.id, project.workspaceId),
        eq(workspaces.ownerId, ownerId),
        inArray(workspaces.onboardingStep, [
          "website",
          "connections",
          "questions",
        ]),
        sql`(select count(*) from ${connections} where ${connections.projectId} = ${project.id} and ${connections.workspaceId} = ${project.workspaceId} and ${inArray(connections.provider, requiredProviders)} and ${connections.status} = 'ready' and ${connections.resourceId} is not null and ${connections.verifiedAt} is not null) = ${requiredProviders.length}`,
      ),
    )
    .returning({ id: workspaces.id });
  if (!advanced) throw new ConnectionError("connections_required");
}
