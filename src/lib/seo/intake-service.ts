import "server-only";
import { createHash } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import { backgroundJobs, seoIntakes, workspaces } from "@/db/schema";
import type { UserId } from "@/lib/domain/ids";
import { getOnboardingData } from "@/lib/connections";
import { enqueueSeoWork, requireSeoQueue } from "@/queue/seo";
import { inspectSeoRepository, readSeoRepositoryBlob } from "./github";
import {
  createSeoIntakeCheckpoint,
  collectSeoIntakeBatch,
  snapshotSeoIntake,
  type SeoIntakeOptions,
} from "./intake";
import type {
  SeoIntakeSource,
  SeoIntakeCheckpoint,
  SeoIntakeCoverage,
} from "./intake-types";
import { seoSourceCurrentSql, SeoError } from "./service";

export const intakeDigest = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
type Intake = typeof seoIntakes.$inferSelect;
export function intakeSourceCurrentSql(
  source: SeoIntakeSource,
  projectId: string,
  workspaceId: string,
) {
  if (source.github && source.repository)
    return seoSourceCurrentSql(
      { ...source, github: source.github, repository: source.repository },
      projectId,
      workspaceId,
    );
  return sql`exists(select 1 from projects where id=${projectId}::uuid and workspace_id=${workspaceId}::uuid and status<>'archived' and website_url=${source.websiteUrl} and country_code=${source.countryCode} and language_code=${source.languageCode})`;
}
export async function getSeoIntakes(ownerId: UserId) {
  return db
    .select({
      id: seoIntakes.id,
      status: seoIntakes.status,
      createdAt: seoIntakes.createdAt,
      sourceCurrent: sql<boolean>`exists(select 1 from projects p where p.id=${seoIntakes.projectId} and p.workspace_id=${seoIntakes.workspaceId} and p.status<>'archived' and p.website_url=${seoIntakes.source}->>'websiteUrl' and p.country_code=${seoIntakes.source}->>'countryCode' and p.language_code=${seoIntakes.source}->>'languageCode') and (${seoIntakes.source}->'github'='null'::jsonb or exists(select 1 from connections c where c.id=(${seoIntakes.source}->'github'->>'connectionId')::uuid and c.project_id=${seoIntakes.projectId} and c.workspace_id=${seoIntakes.workspaceId} and c.status='ready' and c.verified_at is not null and c.external_account_id=${seoIntakes.source}->'github'->>'externalAccountId' and c.resource_id=${seoIntakes.source}->'github'->>'repository' and date_trunc('milliseconds',c.updated_at)=(${seoIntakes.source}->'github'->>'connectionRevision')::timestamptz))`,
      finishedAt: seoIntakes.finishedAt,
      error: seoIntakes.error,
      dispatchError: seoIntakes.dispatchError,
      websiteUrl: sql<string>`${seoIntakes.source}->>'websiteUrl'`,
      repository: sql<
        string | null
      >`${seoIntakes.source}->'github'->>'repository'`,
      coverage: sql<SeoIntakeCoverage | null>`coalesce(${seoIntakes.snapshot}->'coverage',${seoIntakes.checkpoint}->'coverage')`,
    })
    .from(seoIntakes)
    .innerJoin(workspaces, eq(workspaces.id, seoIntakes.workspaceId))
    .where(eq(workspaces.ownerId, ownerId))
    .orderBy(desc(seoIntakes.createdAt))
    .limit(12);
}
export async function getSeoIntake(ownerId: UserId, id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const [row] = await db
    .select({ intake: seoIntakes })
    .from(seoIntakes)
    .innerJoin(workspaces, eq(workspaces.id, seoIntakes.workspaceId))
    .where(and(eq(workspaces.ownerId, ownerId), eq(seoIntakes.id, id)))
    .limit(1);
  return row?.intake ?? null;
}
async function rememberIntakeRequest(id: string, requestId: string) {
  const [saved] = await db
    .update(seoIntakes)
    .set({
      startRequests: sql`case when start_requests @> ${JSON.stringify([requestId])}::jsonb then start_requests else start_requests || ${JSON.stringify([requestId])}::jsonb end`,
    })
    .where(
      and(
        eq(seoIntakes.id, id),
        sql`(jsonb_array_length(start_requests)<128 or start_requests @> ${JSON.stringify([requestId])}::jsonb)`,
      ),
    )
    .returning({ id: seoIntakes.id });
  if (!saved)
    throw new SeoError(
      "This inspection received too many start requests. Open its saved result directly.",
    );
  return saved.id;
}
export async function startSeoIntake(ownerId: UserId, rawRequestId: unknown) {
  requireSeoQueue();
  const requestId = z.uuid().parse(rawRequestId);
  const data = await getOnboardingData(ownerId);
  if (!data.project)
    throw new SeoError("Save your website before inspecting it.");
  const [duplicate] = await db
    .select({ id: seoIntakes.id })
    .from(seoIntakes)
    .where(
      and(
        eq(seoIntakes.projectId, data.project.id),
        sql`(${seoIntakes.requestId}=${requestId}::uuid or ${seoIntakes.startRequests} @> ${JSON.stringify([requestId])}::jsonb)`,
      ),
    )
    .limit(1);
  if (duplicate) return duplicate.id;
  const [active] = await db
    .select({ id: seoIntakes.id })
    .from(seoIntakes)
    .where(
      and(
        eq(seoIntakes.projectId, data.project.id),
        sql`${seoIntakes.status} in ('queued','running')`,
      ),
    )
    .limit(1);
  if (active) return rememberIntakeRequest(active.id, requestId);
  const connection = data.connections.find(
    (item) =>
      item.provider === "github" &&
      item.status === "ready" &&
      item.externalAccountId &&
      item.resourceId &&
      item.verifiedAt,
  );
  const github =
    connection?.externalAccountId && connection.resourceId
      ? {
          connectionId: connection.id,
          externalAccountId: connection.externalAccountId,
          connectionRevision: connection.updatedAt.toISOString(),
          repository: connection.resourceId,
        }
      : null;
  const source: SeoIntakeSource = {
    websiteUrl: data.project.websiteUrl,
    countryCode: data.project.countryCode,
    languageCode: data.project.languageCode,
    github,
    repository: github ? await inspectSeoRepository(ownerId, github) : null,
  };
  const id = crypto.randomUUID(),
    jobId = crypto.randomUUID();
  try {
    await db.batch([
      db.execute(sql`select pg_advisory_xact_lock(hashtext(${ownerId}))`),
      db.execute(
        sql`select 1/(case when ${intakeSourceCurrentSql(source, data.project.id, data.project.workspaceId)} and (select count(*) from seo_intakes where workspace_id=${data.project.workspaceId}::uuid and created_at>=date_trunc('day',now()))<6 then 1 else 0 end)`,
      ),
      db.insert(backgroundJobs).values({
        id: sql`${jobId}::uuid`,
        workspaceId: data.project.workspaceId,
        projectId: data.project.id,
        kind: "seo_intake",
        idempotencyKey: `seo-intake:${requestId}`,
        maxAttempts: 21,
      }),
      db.insert(seoIntakes).values({
        id,
        jobId: sql`${jobId}::uuid`,
        projectId: data.project.id,
        workspaceId: data.project.workspaceId,
        requestId,
        source,
        checkpoint: createSeoIntakeCheckpoint(source),
      }),
    ]);
  } catch {
    const [same] = await db
      .select({ id: seoIntakes.id })
      .from(seoIntakes)
      .where(
        and(
          eq(seoIntakes.projectId, data.project.id),
          sql`(${seoIntakes.requestId}=${requestId}::uuid or ${seoIntakes.status} in ('queued','running'))`,
        ),
      )
      .limit(1);
    if (same) return rememberIntakeRequest(same.id, requestId);
    throw new SeoError(
      "Website inspection could not start. Check your connection and the daily inspection allowance.",
    );
  }
  await dispatchIntake(id);
  return id;
}
async function dispatchIntake(id: string) {
  try {
    await enqueueSeoWork("intake", id);
    await db
      .update(seoIntakes)
      .set({ dispatchError: null })
      .where(eq(seoIntakes.id, id));
  } catch {
    await db
      .update(seoIntakes)
      .set({
        dispatchError:
          "The inspection is saved and waiting for its background worker.",
      })
      .where(eq(seoIntakes.id, id));
  }
}
export async function continueSeoIntake(
  ownerId: UserId,
  rawId: unknown,
  rawRequestId: unknown,
) {
  requireSeoQueue();
  const id = z.uuid().parse(rawId),
    requestId = z.uuid().parse(rawRequestId),
    intake = await getSeoIntake(ownerId, id);
  if (!intake) throw new SeoError("Choose an inspection in your workspace.");
  if (
    intake.resumeRequests.includes(requestId) ||
    intake.status === "ready" ||
    intake.status === "queued" ||
    intake.status === "running"
  )
    return id;
  if (intake.resumeRequests.length >= 20)
    throw new SeoError(
      "This inspection reached its continuation limit. Start a fresh inspection.",
    );
  if (intake.checkpoint?.status === "limited")
    throw new SeoError(
      "This inspection reached its collection allowance. Its remaining coverage is recorded; start a new scoped inspection or review its partial evidence.",
    );
  const changed = await db.batch([
    db.execute(sql`select pg_advisory_xact_lock(hashtext(${ownerId}))`),
    db
      .update(seoIntakes)
      .set({
        status: "queued",
        error: null,
        dispatchError: null,
        finishedAt: null,
        resumeRequests: [...intake.resumeRequests, requestId],
      })
      .where(
        and(
          eq(seoIntakes.id, id),
          eq(seoIntakes.generation, intake.generation),
          sql`${seoIntakes.status} in ('paused','failed')`,
          intakeSourceCurrentSql(
            intake.source,
            intake.projectId,
            intake.workspaceId,
          ),
        ),
      )
      .returning(),
    db
      .update(backgroundJobs)
      .set({ status: "queued", lastError: null, finishedAt: null })
      .where(
        and(
          eq(backgroundJobs.id, intake.jobId),
          sql`exists(select 1 from seo_intakes where id=${id}::uuid and generation=${intake.generation} and status='queued' and resume_requests @> ${JSON.stringify([requestId])}::jsonb)`,
        ),
      ),
  ]);
  if (!changed[1].length)
    throw new SeoError(
      "The project changed or this inspection already resumed. Reload before continuing.",
    );
  await dispatchIntake(id);
  return id;
}
export async function acceptPartialSeoIntake(ownerId: UserId, rawId: unknown) {
  const id = z.uuid().parse(rawId);
  const intake = await getSeoIntake(ownerId, id);
  if (!intake) throw new SeoError("Choose an inspection in your workspace.");
  if (intake.status === "ready") return id;
  if (!intake.checkpoint || !["paused", "failed"].includes(intake.status))
    throw new SeoError(
      "Wait for a saved inspection before using its partial evidence.",
    );
  if (
    !intake.checkpoint.publicInventory.some(
      (entry) => entry.outcome === "captured",
    )
  )
    throw new SeoError(
      "No public page was captured. Check the website before continuing.",
    );
  const snapshot = snapshotSeoIntake(intake.source, intake.checkpoint);
  snapshot.coverage.complete = false;
  snapshot.coverage.limitations.push(
    "The owner chose to analyze this partial inventory. Remaining pages and repository files were not inspected.",
  );
  const [saved] = await db
    .update(seoIntakes)
    .set({
      status: "ready",
      snapshot,
      digest: intakeDigest(snapshot),
      finishedAt: new Date(),
      error: null,
    })
    .where(
      and(
        eq(seoIntakes.id, id),
        eq(seoIntakes.generation, intake.generation),
        eq(seoIntakes.revision, intake.revision),
        sql`${seoIntakes.status} in ('paused','failed')`,
        intakeSourceCurrentSql(
          intake.source,
          intake.projectId,
          intake.workspaceId,
        ),
      ),
    )
    .returning({ id: seoIntakes.id });
  if (!saved)
    throw new SeoError(
      "The inspection changed. Reload before using its partial evidence.",
    );
  return id;
}
export async function getSeoIntakeStatus(ownerId: UserId, rawId: unknown) {
  const id = z.uuid().safeParse(rawId);
  if (!id.success) return null;
  const [row] = await db
    .select({
      status: seoIntakes.status,
      generation: seoIntakes.generation,
      revision: seoIntakes.revision,
      updatedAt: seoIntakes.updatedAt,
    })
    .from(seoIntakes)
    .innerJoin(workspaces, eq(workspaces.id, seoIntakes.workspaceId))
    .where(and(eq(workspaces.ownerId, ownerId), eq(seoIntakes.id, id.data)))
    .limit(1);
  return row
    ? {
        status: row.status,
        fingerprint: `${row.status}:${row.generation}:${row.revision}:${row.updatedAt.toISOString()}`,
      }
    : null;
}
async function saveCheckpoint(
  work: Intake,
  checkpoint: SeoIntakeCheckpoint,
  expected: number,
) {
  if (Buffer.byteLength(JSON.stringify(checkpoint)) > 8_000_000)
    throw new SeoError(
      "The inspection reached its stored evidence size limit.",
    );
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const [saved] = await db
        .update(seoIntakes)
        .set({ checkpoint, revision: expected + 1, heartbeatAt: new Date() })
        .where(
          and(
            eq(seoIntakes.id, work.id),
            eq(seoIntakes.generation, work.generation),
            eq(seoIntakes.revision, expected),
            eq(seoIntakes.status, "running"),
            intakeSourceCurrentSql(
              work.source,
              work.projectId,
              work.workspaceId,
            ),
          ),
        )
        .returning({ revision: seoIntakes.revision });
      if (saved) return saved.revision;
      const [prior] = await db
        .select({
          checkpoint: seoIntakes.checkpoint,
          revision: seoIntakes.revision,
        })
        .from(seoIntakes)
        .where(
          and(
            eq(seoIntakes.id, work.id),
            eq(seoIntakes.generation, work.generation),
            eq(seoIntakes.revision, expected + 1),
            eq(seoIntakes.status, "running"),
            intakeSourceCurrentSql(
              work.source,
              work.projectId,
              work.workspaceId,
            ),
          ),
        );
      if (prior && intakeDigest(prior.checkpoint) === intakeDigest(checkpoint))
        return prior.revision;
      throw new SeoError("The inspection lease or selected website changed.");
    } catch (error) {
      if (error instanceof SeoError || attempt === 1) throw error;
    }
  }
  throw new SeoError("The inspection checkpoint could not be saved.");
}
export async function executeSeoIntake(
  id: string,
  options: Pick<SeoIntakeOptions, "fetchPublic" | "limits"> = {},
) {
  const [claimed] = await db.batch([
    db
      .update(seoIntakes)
      .set({
        status: "running",
        generation: sql`${seoIntakes.generation}+1`,
        heartbeatAt: new Date(),
        startedAt: new Date(),
        error: null,
      })
      .where(and(eq(seoIntakes.id, id), eq(seoIntakes.status, "queued")))
      .returning(),
    db
      .update(backgroundJobs)
      .set({
        status: "running",
        startedAt: new Date(),
        attempts: sql`${backgroundJobs.attempts}+1`,
        lastError: null,
      })
      .where(
        and(
          eq(backgroundJobs.status, "queued"),
          sql`exists(select 1 from seo_intakes s where s.id=${id}::uuid and s.status='running' and s.job_id=${backgroundJobs.id})`,
        ),
      ),
  ]);
  const work = claimed[0];
  if (!work) return;
  const timer = setInterval(() => {
    void db
      .update(seoIntakes)
      .set({ heartbeatAt: new Date() })
      .where(
        and(
          eq(seoIntakes.id, id),
          eq(seoIntakes.generation, work.generation),
          eq(seoIntakes.status, "running"),
        ),
      )
      .catch(() => {});
  }, 15000);
  try {
    const [scope] = await db
      .select({ ownerId: workspaces.ownerId })
      .from(workspaces)
      .where(eq(workspaces.id, work.workspaceId));
    if (!scope) throw new SeoError("The inspection workspace is unavailable.");
    let checkpoint = work.checkpoint ?? createSeoIntakeCheckpoint(work.source),
      revision = work.revision;
    const deadline = Date.now() + 8 * 60_000;
    for (let batch = 0; batch < 12 && Date.now() < deadline; batch++) {
      const current = await db.execute(
        sql`select 1 where ${intakeSourceCurrentSql(work.source, work.projectId, work.workspaceId)}`,
      );
      if (!current.rows.length)
        throw new SeoError(
          "The selected website or repository changed. Start a new inspection.",
        );
      const github = work.source.github;
      checkpoint = await collectSeoIntakeBatch({
        source: work.source,
        checkpoint,
        options: {
          ...options,
          readRepositoryBlob: github
            ? (sha) => readSeoRepositoryBlob(scope.ownerId, github, sha)
            : undefined,
        },
      });
      revision = await saveCheckpoint(work, checkpoint, revision);
      if (checkpoint.status === "exhausted" || checkpoint.status === "limited")
        break;
    }
    const ready = checkpoint.status === "exhausted";
    const snapshot = ready ? snapshotSeoIntake(work.source, checkpoint) : null;
    const [finished] = await db.batch([
      db
        .update(seoIntakes)
        .set({
          status: ready ? "ready" : "paused",
          snapshot,
          digest: snapshot ? intakeDigest(snapshot) : null,
          finishedAt: new Date(),
          error: ready
            ? null
            : checkpoint.status === "limited"
              ? "Collection allowance reached. Remaining coverage and gaps are retained."
              : "Inspection paused at a batch boundary. Continue to collect the remaining sources.",
        })
        .where(
          and(
            eq(seoIntakes.id, id),
            eq(seoIntakes.generation, work.generation),
            eq(seoIntakes.status, "running"),
            intakeSourceCurrentSql(
              work.source,
              work.projectId,
              work.workspaceId,
            ),
          ),
        )
        .returning({ id: seoIntakes.id }),
      db
        .update(backgroundJobs)
        .set({ status: "succeeded", finishedAt: new Date(), lastError: null })
        .where(
          and(
            eq(backgroundJobs.id, work.jobId),
            sql`exists(select 1 from seo_intakes where id=${id}::uuid and generation=${work.generation} and status in ('ready','paused'))`,
          ),
        ),
    ]);
    if (!finished[0])
      throw new SeoError("The inspection context changed before completion.");
  } catch (error) {
    const message =
      error instanceof SeoError
        ? error.message
        : "Website inspection stopped. Captured sources are retained; check the project and continue.";
    await db.batch([
      db
        .update(seoIntakes)
        .set({ status: "failed", error: message, finishedAt: new Date() })
        .where(
          and(
            eq(seoIntakes.id, id),
            eq(seoIntakes.generation, work.generation),
            eq(seoIntakes.status, "running"),
          ),
        ),
      db
        .update(backgroundJobs)
        .set({ status: "failed", lastError: message, finishedAt: new Date() })
        .where(
          and(
            eq(backgroundJobs.id, work.jobId),
            sql`exists(select 1 from seo_intakes where id=${id}::uuid and generation=${work.generation} and status='failed')`,
          ),
        ),
    ]);
  } finally {
    clearInterval(timer);
  }
}
export async function reconcileSeoIntakes() {
  await db.execute(
    sql`with stale as (update seo_intakes set status='failed',error='The inspection worker stopped. Saved sources can be explicitly resumed.',generation=generation+1,finished_at=now(),updated_at=now() where status='running' and heartbeat_at<now()-interval '3 minutes' returning job_id) update background_jobs set status='failed',last_error='Website inspection worker stopped',finished_at=now() from stale where background_jobs.id=stale.job_id`,
  );
  const pending = await db
    .select({ id: seoIntakes.id })
    .from(seoIntakes)
    .where(eq(seoIntakes.status, "queued"))
    .limit(20);
  for (const row of pending) await dispatchIntake(row.id);
}
