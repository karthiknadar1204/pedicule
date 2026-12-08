import "server-only";
import { z } from "zod";
import { createHash, randomBytes } from "node:crypto";
import { propertyCoversUrl } from "./search-console/query";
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
  readGoogleIdentity,
  listConnectedGoogleAccounts,
  type GoogleAuthMode,
  verifyResource,
  type Provider,
} from "./composio";

type Connection = typeof connections.$inferSelect;
function sourceLock(ownerId: UserId) {
  return db.execute(sql`select pg_advisory_xact_lock(hashtext(${ownerId}))`);
}
function sourceGuard(workspaceId: string, protectedSource = true) {
  return db.execute(
    sql`select 1 / (case when ((${protectedSource} and exists(select 1 from seo_deliveries where workspace_id=${workspaceId}::uuid and operation='delivery' and (status in ('queued','running') or outcome_unknown))) or exists(select 1 from seo_sitemap_submissions where workspace_id=${workspaceId}::uuid and status in ('intent','unknown'))) then 0 else 1 end)`,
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
            ...clearPending,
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
  if (!connection?.externalAccountId && !connection?.pendingAccountId)
    throw new ConnectionError("connection_pending");
  return connection;
}
export function connectionReturnPath(value: unknown): string {
  if (typeof value !== "string") return "/dashboard/connections";
  const path = value.split("?")[0];
  return [
    "/dashboard/connections",
    "/dashboard/seo",
    "/dashboard/search-console",
    "/dashboard/visibility",
  ].includes(path)
    ? value.slice(0, 2048)
    : "/dashboard/connections";
}
function stateHash(value: string) {
  return createHash("sha256").update(value).digest("hex");
}
const clearAuthorization = {
  authorizationStateHash: null,
  authorizationExpiresAt: null,
  authorizationReturnPath: null,
  authorizationConsumedAt: null,
};
const clearPending = {
  pendingAccountId: null,
  pendingIdentity: null,
  pendingAuthMode: null,
  ...clearAuthorization,
};
export async function connectProviderForOwner(
  ownerId: UserId,
  provider: Provider,
  returnPath: unknown = "/dashboard/connections",
  mode: GoogleAuthMode = "reporting",
) {
  if (provider !== "google_search_console" && mode !== "reporting")
    throw new ConnectionError("invalid_provider");
  const { project } = await getOnboardingData(ownerId);
  if (!project) throw new ConnectionError("website_required");
  const baseUrl = process.env.BETTER_AUTH_URL;
  if (!baseUrl) throw new ConnectionError("not_configured");
  const state = randomBytes(32).toString("base64url");
  const callback = new URL("/dashboard/connections/callback", baseUrl);
  callback.searchParams.set("state", state);
  const link = await createConnectLink(provider, ownerId, callback.href, mode);
  const pending = {
    pendingAccountId: link.accountId,
    pendingIdentity: null,
    pendingAuthMode: mode,
    authorizationStateHash: stateHash(state),
    authorizationExpiresAt: new Date(Date.now() + 15 * 60_000),
    authorizationReturnPath: connectionReturnPath(returnPath),
    authorizationConsumedAt: null,
  };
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
          status: "pending",
          ...pending,
        })
        .onConflictDoUpdate({
          target: [connections.projectId, connections.provider],
          set: { ...pending, updatedAt: connections.updatedAt },
        }),
    ])
    .catch(sourceMutationFailure);
  return link.redirectUrl;
}
export async function completeConnectionAuthorization(
  ownerId: UserId,
  rawState: unknown,
  cancelled = false,
) {
  const state = z
    .string()
    .regex(/^[A-Za-z0-9_-]{43}$/)
    .safeParse(rawState);
  if (!state.success) throw new ConnectionError("invalid_callback");
  const { project } = await getOnboardingData(ownerId);
  if (!project) throw new ConnectionError("website_required");
  const [attempt] = await db
    .update(connections)
    .set({
      authorizationConsumedAt: new Date(),
      updatedAt: connections.updatedAt,
    })
    .where(
      and(
        eq(connections.projectId, project.id),
        eq(connections.workspaceId, project.workspaceId),
        eq(connections.authorizationStateHash, stateHash(state.data)),
        isNull(connections.authorizationConsumedAt),
        sql`${connections.authorizationExpiresAt} > now()`,
      ),
    )
    .returning();
  if (!attempt) throw new ConnectionError("invalid_callback");
  const returnPath = connectionReturnPath(attempt.authorizationReturnPath);
  if (cancelled) {
    await cancelPendingConnectionForOwner(
      ownerId,
      attempt.provider,
      attempt.pendingAccountId,
    );
    return { returnPath, notice: "authorization_cancelled" };
  }
  try {
    await refreshProviderForOwner(ownerId, attempt.provider, {
      pendingAccountId: attempt.pendingAccountId,
      stateHash: attempt.authorizationStateHash,
    });
    return { returnPath, notice: "choose_resource" };
  } catch (error) {
    return {
      returnPath,
      error:
        error instanceof ConnectionError ? error.code : "temporary_failure",
    };
  }
}
export async function cancelPendingConnectionForOwner(
  ownerId: UserId,
  provider: Provider,
  expectedAccountId?: string | null,
) {
  const connection = await ownedConnection(ownerId, provider);
  if (expectedAccountId && connection.pendingAccountId !== expectedAccountId)
    throw new ConnectionError("connection_pending");
  await db
    .batch([
      sourceLock(ownerId),
      sourceGuard(connection.workspaceId, provider === "github"),
      db
        .update(connections)
        .set({
          ...clearPending,
          status: connection.externalAccountId
            ? connection.status
            : "disconnected",
          updatedAt: connection.updatedAt,
        })
        .where(sameAttempt(connection)),
    ])
    .catch(sourceMutationFailure);
}
export async function chooseConnectedAccountForOwner(
  ownerId: UserId,
  provider: Provider,
  accountId: unknown,
) {
  if (
    provider === "github" ||
    typeof accountId !== "string" ||
    !accountId ||
    accountId.length > 200
  )
    throw new ConnectionError("invalid_provider");
  const { project, connections: rows } = await getOnboardingData(ownerId);
  if (!project) throw new ConnectionError("website_required");
  const connection = rows.find((row) => row.provider === provider);
  const identity = await readGoogleIdentity(provider, accountId, ownerId);
  const pending = {
    ...clearAuthorization,
    authorizationConsumedAt: new Date(),
    pendingAccountId: accountId,
    pendingIdentity: identity,
    pendingAuthMode: "reporting" as const,
  };
  const [, , changed] = await db
    .batch([
      sourceLock(ownerId),
      sourceGuard(project.workspaceId, false),
      connection
        ? db
            .update(connections)
            .set({ ...pending, updatedAt: connection.updatedAt })
            .where(sameAttempt(connection))
            .returning({ id: connections.id })
        : db
            .insert(connections)
            .values({
              workspaceId: project.workspaceId,
              projectId: project.id,
              provider,
              ...pending,
            })
            .onConflictDoNothing()
            .returning({ id: connections.id }),
    ])
    .catch(sourceMutationFailure);
  if (!changed[0]) throw new ConnectionError("connection_pending");
}
export async function listGoogleAccountsForOwner(
  ownerId: UserId,
  provider: Provider,
) {
  if (provider === "github") return [];
  return listConnectedGoogleAccounts(provider, ownerId);
}
function sameAttempt(connection: Connection) {
  return and(
    eq(connections.id, connection.id),
    eq(connections.workspaceId, connection.workspaceId),
    connection.externalAccountId === null
      ? isNull(connections.externalAccountId)
      : eq(connections.externalAccountId, connection.externalAccountId),
    eq(connections.status, connection.status),
    connection.authorizationStateHash === null
      ? isNull(connections.authorizationStateHash)
      : eq(
          connections.authorizationStateHash,
          connection.authorizationStateHash,
        ),
    connection.pendingAccountId === null
      ? isNull(connections.pendingAccountId)
      : eq(connections.pendingAccountId, connection.pendingAccountId),
    connection.resourceId === null
      ? isNull(connections.resourceId)
      : eq(connections.resourceId, connection.resourceId),
    sql`date_trunc('milliseconds', ${connections.updatedAt}) = ${connection.updatedAt.toISOString()}::timestamptz`,
  );
}
export async function refreshProviderForOwner(
  ownerId: UserId,
  provider: Provider,
  expectedAttempt?: {
    pendingAccountId: string | null;
    stateHash: string | null;
  },
) {
  const connection = await ownedConnection(ownerId, provider);
  if (
    expectedAttempt &&
    (connection.pendingAccountId !== expectedAttempt.pendingAccountId ||
      connection.authorizationStateHash !== expectedAttempt.stateHash)
  )
    throw new ConnectionError("connection_pending");
  const accountId =
    connection.pendingAccountId ?? connection.externalAccountId ?? "";
  const mode = connection.pendingAccountId
    ? (connection.pendingAuthMode ?? "reporting")
    : connection.authMode;
  try {
    await assertAccount(provider, accountId, ownerId, mode);
    const identity =
      provider === "github"
        ? null
        : await readGoogleIdentity(provider, accountId, ownerId, mode);
    if (connection.pendingAccountId) {
      const [, , changed] = await db
        .batch([
          sourceLock(ownerId),
          sourceGuard(connection.workspaceId, provider === "github"),
          db
            .update(connections)
            .set({
              pendingIdentity: identity,
              authorizationConsumedAt: new Date(),
              updatedAt: connection.updatedAt,
            })
            .where(sameAttempt(connection))
            .returning({ id: connections.id }),
        ])
        .catch(sourceMutationFailure);
      if (!changed[0]) throw new ConnectionError("connection_pending");
      return "choose_resource";
    }
    if (connection.resourceId) {
      const { project } = await getOnboardingData(ownerId);
      if (
        provider === "google_search_console" &&
        (!project ||
          !propertyCoversUrl(connection.resourceId, project.websiteUrl))
      )
        throw new ConnectionError("property_mismatch");
      await verifyResource(
        provider,
        accountId,
        ownerId,
        connection.resourceId,
        mode,
      );
    }
    const [, , changed] = await db
      .batch([
        sourceLock(ownerId),
        sourceGuard(connection.workspaceId, provider === "github"),
        db
          .update(connections)
          .set({
            accountIdentity: identity,
            status: connection.resourceId ? "ready" : "needs_selection",
            verifiedAt: connection.resourceId ? new Date() : null,
            updatedAt: nextConnectionRevision,
          })
          .where(sameAttempt(connection))
          .returning({ id: connections.id }),
      ])
      .catch(sourceMutationFailure);
    if (!changed[0]) throw new ConnectionError("connection_pending");
    return connection.resourceId ? "resource_verified" : "choose_resource";
  } catch (error) {
    if (
      !connection.pendingAccountId &&
      error instanceof ConnectionError &&
      [
        "connection_revoked",
        "insufficient_grant",
        "missing_property",
        "property_mismatch",
      ].includes(error.code)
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
  if (!owned || (!owned.externalAccountId && !owned.pendingAccountId))
    throw new ConnectionError("resource_unavailable");
  const pendingReady = owned.pendingAccountId && owned.authorizationConsumedAt;
  const resources = await listResources(
    owned.provider,
    pendingReady
      ? (owned.pendingAccountId ?? "")
      : (owned.externalAccountId ?? ""),
    ownerId,
    pendingReady ? (owned.pendingAuthMode ?? "reporting") : owned.authMode,
  );
  const { project } = await getOnboardingData(ownerId);
  return owned.provider === "google_search_console"
    ? resources.filter(
        (resource) =>
          project && propertyCoversUrl(resource.id, project.websiteUrl),
      )
    : resources;
}
export async function selectResourceForOwner(
  ownerId: UserId,
  provider: Provider,
  resourceId: unknown,
) {
  if (typeof resourceId !== "string" || !resourceId || resourceId.length > 2048)
    throw new ConnectionError("resource_unavailable");
  const connection = await ownedConnection(ownerId, provider);
  if (connection.pendingAccountId && !connection.authorizationConsumedAt)
    throw new ConnectionError("connection_pending");
  const { project } = await getOnboardingData(ownerId);
  if (
    provider === "google_search_console" &&
    (!project || !propertyCoversUrl(resourceId, project.websiteUrl))
  )
    throw new ConnectionError("property_mismatch");
  const accountId =
    connection.pendingAccountId ?? connection.externalAccountId ?? "";
  const mode = connection.pendingAccountId
    ? (connection.pendingAuthMode ?? "reporting")
    : connection.authMode;
  await verifyResource(provider, accountId, ownerId, resourceId, mode);
  const identity =
    provider === "github"
      ? null
      : await readGoogleIdentity(provider, accountId, ownerId, mode);
  const [, , changed] = await db
    .batch([
      sourceLock(ownerId),
      sourceGuard(connection.workspaceId, provider === "github"),
      db
        .update(connections)
        .set({
          externalAccountId: accountId,
          accountIdentity: identity,
          authMode: mode,
          ...clearPending,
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
  const { project } = await getOnboardingData(ownerId);
  if (!project) throw new ConnectionError("website_required");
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
      ),
    )
    .returning({ id: workspaces.id });
  if (!advanced) throw new ConnectionError("connections_required");
}
