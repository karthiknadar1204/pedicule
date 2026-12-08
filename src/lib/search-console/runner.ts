import { and, eq, lt, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { backgroundJobs, searchConsoleSyncs, workspaces } from "@/db/schema";
import { ConnectionError } from "@/lib/composio";
import {
  collectSearchConsoleReport,
  SearchConsoleProviderError,
} from "./provider";
import { dispatchSearchConsoleSync } from "./service";
import type { SearchConsoleReport } from "./types";

const currentSource = sql`exists (
  select 1 from connections c join projects p on p.id=c.project_id and p.workspace_id=c.workspace_id
  where c.id=search_console_syncs.connection_id and c.project_id=search_console_syncs.project_id and c.workspace_id=search_console_syncs.workspace_id
  and c.provider='google_search_console' and c.status='ready' and c.verified_at is not null
  and c.external_account_id=search_console_syncs.input->>'externalAccountId'
  and c.auth_mode=coalesce(search_console_syncs.input->>'authMode','reporting')
  and c.resource_id=search_console_syncs.input->>'siteUrl'
  and p.website_url=search_console_syncs.input->>'websiteUrl'
  and date_trunc('milliseconds',c.updated_at)=(search_console_syncs.input->>'connectionRevision')::timestamptz
)`;
const changedSource =
  "The website or Search Console connection changed while syncing. Sync again using the current connection.";
export async function publishSearchConsoleReport(
  syncId: string,
  generation: number,
  report: SearchConsoleReport,
) {
  const result = await db.execute(sql`with finished as (
    update search_console_syncs set status='completed',report=${JSON.stringify(report)}::jsonb,finished_at=now(),heartbeat_at=now(),updated_at=now(),error=null,dispatch_error=null
    where id=${syncId}::uuid and generation=${generation} and status='running' and ${currentSource}
    returning id,job_id
  ), finished_job as (
    update background_jobs set status='succeeded',finished_at=now(),updated_at=now(),last_error=null
    from finished where background_jobs.id=finished.job_id returning background_jobs.id
  ) select id from finished`);
  return result.rows.length > 0;
}
export async function failSearchConsoleSync(
  syncId: string,
  generation: number,
  error: string,
) {
  await db.execute(sql`with finished as (
    update search_console_syncs set status='failed',error=${error},finished_at=now(),updated_at=now(),report=null
    where id=${syncId}::uuid and generation=${generation} and status='running' returning job_id
  ) update background_jobs set status='failed',finished_at=now(),updated_at=now(),last_error=${error}
    from finished where background_jobs.id=finished.job_id`);
}
export async function startSearchConsoleJob(
  sync: Pick<
    typeof searchConsoleSyncs.$inferSelect,
    "id" | "generation" | "jobId"
  >,
) {
  await db
    .update(backgroundJobs)
    .set({
      status: "running",
      startedAt: new Date(),
      attempts: 1,
      finishedAt: null,
      lastError: null,
    })
    .where(
      and(
        eq(backgroundJobs.id, sync.jobId),
        eq(backgroundJobs.status, "queued"),
        sql`exists (
          select 1 from search_console_syncs
          where id=${sync.id}::uuid and job_id=${sync.jobId}::uuid
          and generation=${sync.generation} and status='running'
        )`,
      ),
    );
}
function safeFailure(error: unknown) {
  if (error instanceof SearchConsoleProviderError) return error.message;
  if (error instanceof ConnectionError) {
    if (error.code === "connection_revoked")
      return "Google access was revoked or expired. Reconnect Search Console in Connections, then sync again.";
    if (error.code === "insufficient_grant")
      return "Google has not granted reporting access. Reconnect Search Console and allow the required read access.";
    if (error.code === "temporary_failure")
      return "Google is temporarily unavailable. Your last saved report is unchanged. Try again.";
    if (error.code === "resource_unavailable")
      return "Search Console data is unavailable for this report. Try syncing again. If the problem persists, verify the property in Connections.";
  }
  return "Search Console sync failed. The last saved report is unchanged. Try syncing again.";
}
export async function executeSearchConsoleSync(syncId: string) {
  const [sync] = await db
    .update(searchConsoleSyncs)
    .set({
      status: "running",
      generation: sql`${searchConsoleSyncs.generation}+1`,
      startedAt: new Date(),
      heartbeatAt: new Date(),
      dispatchError: null,
    })
    .where(
      and(
        eq(searchConsoleSyncs.id, syncId),
        eq(searchConsoleSyncs.status, "queued"),
      ),
    )
    .returning();
  if (!sync) return;
  const fence = and(
    eq(searchConsoleSyncs.id, sync.id),
    eq(searchConsoleSyncs.generation, sync.generation),
    eq(searchConsoleSyncs.status, "running"),
  );
  const heartbeat = setInterval(() => {
    void db
      .update(searchConsoleSyncs)
      .set({ heartbeatAt: new Date() })
      .where(fence)
      .catch(() => {});
  }, 15_000);
  try {
    await startSearchConsoleJob(sync);
    const [current] = await db
      .select({ id: searchConsoleSyncs.id })
      .from(searchConsoleSyncs)
      .where(and(fence, currentSource));
    if (!current) {
      await failSearchConsoleSync(sync.id, sync.generation, changedSource);
      return;
    }
    const [workspace] = await db
      .select({ ownerId: workspaces.ownerId })
      .from(workspaces)
      .where(eq(workspaces.id, sync.workspaceId));
    if (!workspace) throw new Error("Owner unavailable");
    const report = await collectSearchConsoleReport(
      workspace.ownerId,
      sync.input,
    );
    if (!(await publishSearchConsoleReport(sync.id, sync.generation, report)))
      await failSearchConsoleSync(sync.id, sync.generation, changedSource);
  } catch (error) {
    await failSearchConsoleSync(sync.id, sync.generation, safeFailure(error));
  } finally {
    clearInterval(heartbeat);
  }
}
export async function reconcileSearchConsoleSyncs() {
  const queued = await db
    .select({ id: searchConsoleSyncs.id })
    .from(searchConsoleSyncs)
    .where(eq(searchConsoleSyncs.status, "queued"))
    .limit(100);
  for (const sync of queued) await dispatchSearchConsoleSync(sync.id);
  const cutoff = new Date(Date.now() - 5 * 60_000);
  const stale = await db
    .select({
      id: searchConsoleSyncs.id,
      generation: searchConsoleSyncs.generation,
    })
    .from(searchConsoleSyncs)
    .where(
      and(
        eq(searchConsoleSyncs.status, "running"),
        lt(searchConsoleSyncs.heartbeatAt, cutoff),
      ),
    )
    .limit(100);
  for (const sync of stale) {
    const error =
      "The reporting worker stopped before the report was saved. Your previous report is unchanged. Sync again to retry.";
    await db.execute(sql`with finished as (
      update search_console_syncs set status='failed',generation=generation+1,error=${error},finished_at=now(),updated_at=now(),report=null
      where id=${sync.id}::uuid and generation=${sync.generation} and status='running' and heartbeat_at<${cutoff.toISOString()}::timestamptz returning job_id
    ) update background_jobs set status='failed',finished_at=now(),updated_at=now(),last_error=${error}
      from finished where background_jobs.id=finished.job_id`);
  }
}
