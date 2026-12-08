import "server-only";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import { backgroundJobs, searchConsoleSyncs } from "@/db/schema";
import { getOnboardingData } from "@/lib/connections";
import type { UserId } from "@/lib/domain/ids";
import {
  enqueueSearchConsoleSync,
  requireSearchConsoleQueue,
} from "@/queue/search-console";
import { reportOptionsSchema, reportSelectionKey } from "./query";
import { parseSearchConsoleDays, searchConsoleRanges } from "./metrics";
import type {
  SearchConsoleDashboard,
  SearchConsoleDays,
  SearchConsoleInput,
  SearchConsoleSyncSummary,
} from "./types";

export class SearchConsoleError extends Error {}
const idSchema = z.uuid();
type Sync = typeof searchConsoleSyncs.$inferSelect;
const summaryFields = {
  id: searchConsoleSyncs.id,
  status: searchConsoleSyncs.status,
  input: searchConsoleSyncs.input,
  createdAt: searchConsoleSyncs.createdAt,
  finishedAt: searchConsoleSyncs.finishedAt,
  error: searchConsoleSyncs.error,
  dispatchError: searchConsoleSyncs.dispatchError,
};
export function summarizeSearchConsoleSync(
  sync: Pick<Sync, keyof typeof summaryFields>,
): SearchConsoleSyncSummary {
  return {
    id: sync.id,
    status: sync.status,
    days: sync.input.days,
    createdAt: sync.createdAt.toISOString(),
    finishedAt: sync.finishedAt?.toISOString() ?? null,
    error: sync.error,
    dispatchError: sync.dispatchError,
  };
}
export async function getSearchConsoleDashboard(
  ownerId: UserId,
  rawDays: unknown = 28,
  rawOptions: unknown = undefined,
): Promise<SearchConsoleDashboard> {
  const options = reportOptionsSchema.parse(rawOptions);
  let days: SearchConsoleDays;
  try {
    days = parseSearchConsoleDays(rawDays);
  } catch {
    days = 28;
  }
  const { project, connections } = await getOnboardingData(ownerId);
  const connection = connections.find(
    (c) => c.provider === "google_search_console",
  );
  const base = {
    project: project
      ? { name: project.name, websiteUrl: project.websiteUrl }
      : null,
    days,
    options,
    connection: {
      state:
        !connection?.externalAccountId || !connection.resourceId
          ? "missing"
          : connection.status === "ready"
            ? "ready"
            : "needs_attention",
      siteUrl: connection?.resourceId ?? null,
    },
  } satisfies Pick<
    SearchConsoleDashboard,
    "project" | "days" | "options" | "connection"
  >;
  if (!project || !connection)
    return {
      ...base,
      latestSync: null,
      activeSync: null,
      report: null,
      history: [],
    };
  const selectionKey = reportSelectionKey(days, options);
  const selection = sql`(${searchConsoleSyncs.input}->>'selectionKey' = ${selectionKey} or (${searchConsoleSyncs.input}->>'selectionKey' is null and ${searchConsoleSyncs.input}->>'days' = ${String(days)} and ${reportSelectionKey(days, { searchType: "web", filterGroups: [] })} = ${selectionKey}))`;
  const source = and(
    eq(searchConsoleSyncs.projectId, project.id),
    eq(searchConsoleSyncs.workspaceId, project.workspaceId),
    sql`${searchConsoleSyncs.input}->>'websiteUrl' = ${project.websiteUrl}`,
    sql`${searchConsoleSyncs.input}->>'connectionId' = ${connection.id}`,
    sql`${searchConsoleSyncs.input}->>'externalAccountId' = ${connection.externalAccountId}`,
    sql`${searchConsoleSyncs.input}->>'siteUrl' = ${connection.resourceId}`,
  );
  const [historyRows, reportRows, activeRows] = await Promise.all([
    db
      .select(summaryFields)
      .from(searchConsoleSyncs)
      .where(and(source, selection))
      .orderBy(desc(searchConsoleSyncs.createdAt))
      .limit(10),
    db
      .select()
      .from(searchConsoleSyncs)
      .where(and(source, selection, eq(searchConsoleSyncs.status, "completed")))
      .orderBy(desc(searchConsoleSyncs.createdAt))
      .limit(1),
    db
      .select(summaryFields)
      .from(searchConsoleSyncs)
      .where(
        and(
          eq(searchConsoleSyncs.projectId, project.id),
          eq(searchConsoleSyncs.workspaceId, project.workspaceId),
          inArray(searchConsoleSyncs.status, ["queued", "running"]),
        ),
      )
      .limit(1),
  ]);
  const report = reportRows[0];
  return {
    ...base,
    latestSync: historyRows[0]
      ? summarizeSearchConsoleSync(historyRows[0])
      : null,
    activeSync: activeRows[0]
      ? summarizeSearchConsoleSync(activeRows[0])
      : null,
    report: report?.report
      ? {
          sync: summarizeSearchConsoleSync(report),
          input: report.input,
          data: report.report,
        }
      : null,
    history: historyRows.map(summarizeSearchConsoleSync),
  };
}
export async function getSearchConsoleSync(
  ownerId: UserId,
  rawSyncId: unknown,
) {
  const parsed = idSchema.safeParse(rawSyncId);
  if (!parsed.success) return null;
  const { project } = await getOnboardingData(ownerId);
  if (!project) return null;
  const [sync] = await db
    .select(summaryFields)
    .from(searchConsoleSyncs)
    .where(
      and(
        eq(searchConsoleSyncs.id, parsed.data),
        eq(searchConsoleSyncs.projectId, project.id),
        eq(searchConsoleSyncs.workspaceId, project.workspaceId),
      ),
    );
  return sync ? summarizeSearchConsoleSync(sync) : null;
}
export async function startSearchConsoleSync(
  ownerId: UserId,
  rawRequestId: unknown,
  rawDays: unknown,
  rawOptions: unknown = undefined,
) {
  const options = reportOptionsSchema.parse(rawOptions);
  let days, requestId;
  try {
    days = parseSearchConsoleDays(rawDays);
    requestId = idSchema.parse(rawRequestId);
    requireSearchConsoleQueue();
  } catch {
    throw new SearchConsoleError(
      "Choose a valid report period and make sure the reporting worker is configured.",
    );
  }
  const { project, connections } = await getOnboardingData(ownerId);
  const connection = connections.find(
    (c) => c.provider === "google_search_console",
  );
  if (
    !project ||
    !connection ||
    connection.status !== "ready" ||
    !connection.externalAccountId ||
    !connection.resourceId ||
    !connection.verifiedAt
  )
    throw new SearchConsoleError(
      "Connect and verify Search Console in Connections before syncing.",
    );
  const existing = await db
    .select()
    .from(searchConsoleSyncs)
    .where(
      and(
        eq(searchConsoleSyncs.projectId, project.id),
        eq(searchConsoleSyncs.requestId, requestId),
      ),
    )
    .limit(1);
  if (existing[0]) return existing[0].id;
  const active = await db
    .select()
    .from(searchConsoleSyncs)
    .where(
      and(
        eq(searchConsoleSyncs.projectId, project.id),
        inArray(searchConsoleSyncs.status, ["queued", "running"]),
      ),
    )
    .limit(1);
  if (active[0]) return active[0].id;
  const ranges = options.current
    ? (() => {
        const duration =
          Date.parse(options.current.endDate) -
          Date.parse(options.current.startDate) +
          86400000;
        return {
          current: options.current,
          previous: {
            startDate: new Date(
              Date.parse(options.current.startDate) - duration,
            )
              .toISOString()
              .slice(0, 10),
            endDate: new Date(Date.parse(options.current.startDate) - 86400000)
              .toISOString()
              .slice(0, 10),
          },
        };
      })()
    : searchConsoleRanges(days);
  const input: SearchConsoleInput = {
    days: options.current
      ? (Date.parse(options.current.endDate) -
          Date.parse(options.current.startDate)) /
          86400000 +
        1
      : days,
    websiteUrl: project.websiteUrl,
    connectionId: connection.id,
    externalAccountId: connection.externalAccountId,
    connectionRevision: connection.updatedAt.toISOString(),
    siteUrl: connection.resourceId,
    searchType: options.searchType,
    authMode: connection.authMode,
    filterGroups: options.filterGroups,
    cohortName: options.cohortName,
    selectionKey: reportSelectionKey(days, options),
    dataState: "final",
    timezone: "America/Los_Angeles",
    ...ranges,
  };
  const syncId = crypto.randomUUID(),
    jobId = crypto.randomUUID();
  try {
    await db.batch([
      db.insert(backgroundJobs).values({
        id: sql`${jobId}::uuid`,
        workspaceId: project.workspaceId,
        projectId: project.id,
        kind: "google_sync",
        idempotencyKey: requestId,
        maxAttempts: 1,
      }),
      db.insert(searchConsoleSyncs).values({
        id: syncId,
        workspaceId: project.workspaceId,
        projectId: project.id,
        connectionId: connection.id,
        jobId: sql`${jobId}::uuid`,
        requestId,
        input,
      }),
    ]);
  } catch {
    const [duplicate] = await db
      .select()
      .from(searchConsoleSyncs)
      .where(
        and(
          eq(searchConsoleSyncs.projectId, project.id),
          eq(searchConsoleSyncs.requestId, requestId),
        ),
      )
      .limit(1);
    if (duplicate) return duplicate.id;
    const [concurrent] = await db
      .select()
      .from(searchConsoleSyncs)
      .where(
        and(
          eq(searchConsoleSyncs.projectId, project.id),
          inArray(searchConsoleSyncs.status, ["queued", "running"]),
        ),
      )
      .limit(1);
    if (concurrent) return concurrent.id;
    throw new SearchConsoleError(
      "The Search Console sync could not be saved. Try again.",
    );
  }
  await dispatchSearchConsoleSync(syncId);
  return syncId;
}
export async function dispatchSearchConsoleSync(syncId: string) {
  try {
    await enqueueSearchConsoleSync(syncId);
    await db
      .update(searchConsoleSyncs)
      .set({ dispatchError: null })
      .where(
        and(
          eq(searchConsoleSyncs.id, syncId),
          eq(searchConsoleSyncs.status, "queued"),
        ),
      );
  } catch {
    await db
      .update(searchConsoleSyncs)
      .set({
        dispatchError:
          "Saved and waiting for the reporting worker. Your previous report is unchanged.",
      })
      .where(
        and(
          eq(searchConsoleSyncs.id, syncId),
          eq(searchConsoleSyncs.status, "queued"),
        ),
      );
  }
}
