import { and, eq, lt, sql } from "drizzle-orm";
import { db } from "@/db/client";
import {
  seoDeliveries,
  seoReviews,
  seoRevisions,
  workspaces,
} from "@/db/schema";
import { MonitoringError } from "@/lib/monitoring/service";
import {
  runSeoReview,
  SeoModelError,
  draftSeoRevision,
  verifySeoPublication as verifyPublicUrls,
} from "./agent";
import { createSeoJournal, SeoActivityError } from "./activity";
import { executeSeoIntake, reconcileSeoIntakes } from "./intake-service";
import { createSeoDraftPullRequest, refreshSeoPullRequest } from "./github";
import {
  SeoError,
  assertSeoDeliveryCurrent,
  dispatchSeoWork,
  seoSourceCurrentSql,
} from "./service";
import type {
  SeoDeliveryRemote,
  SeoPublicationResult,
  SeoPullRequestState,
  SeoReviewResult,
  SeoRevisionResult,
  SeoWorkKind,
} from "./types";

const workTables = {
  review: seoReviews,
  revision: seoRevisions,
  delivery: seoDeliveries,
  verification: seoDeliveries,
};
type WorkIdentity = { id: string; jobId: string; generation: number };
const changedContext =
  "The website, repository or approved context changed. Run a new review or prepare a new revision before continuing.";
async function ownerFor(workspaceId: (typeof workspaces.$inferSelect)["id"]) {
  const [workspace] = await db
    .select({ ownerId: workspaces.ownerId })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId));
  if (!workspace)
    throw new SeoError("The owner workspace is no longer available.");
  return workspace.ownerId;
}
function safeFailure(error: unknown, kind: SeoWorkKind) {
  if (
    error instanceof SeoError ||
    error instanceof MonitoringError ||
    error instanceof SeoModelError ||
    error instanceof SeoActivityError
  )
    return error.message;
  if (kind === "delivery")
    return "GitHub delivery did not finish. Saved branch and commit progress is retained. Check its status, then retry this delivery.";
  if (kind === "verification")
    return "The live website could not be verified. The pull request and previous evidence are unchanged. Try the live check again later.";
  return "The SEO task did not finish. Your earlier reviews and drafts are unchanged. Check the model connection and try again.";
}
export async function startSeoJob(kind: SeoWorkKind, work: WorkIdentity) {
  const table = workTables[kind];
  await db.execute(sql`update background_jobs set status='running',started_at=now(),attempts=1,finished_at=null,last_error=null,updated_at=now()
    where id=${work.jobId}::uuid and status='queued' and exists(select 1 from ${table} where id=${work.id}::uuid and job_id=${work.jobId}::uuid and generation=${work.generation} and status='running')`);
}
export async function failSeoWork(
  kind: SeoWorkKind,
  id: string,
  generation: number,
  error: string,
  staleBefore?: Date,
) {
  const table = workTables[kind];
  const resultReset =
    kind === "review"
      ? sql`,result=null`
      : kind === "revision"
        ? sql`,result=null,digest=null`
        : sql``;
  const increment = staleBefore ? sql`,generation=generation+1` : sql``;
  const heartbeatFence = staleBefore
    ? sql`and heartbeat_at<${staleBefore.toISOString()}::timestamptz`
    : sql``;
  await db.execute(sql`with finished as (
    update ${table} set status='failed',error=${error},finished_at=now(),updated_at=now()${resultReset}${increment}
    where id=${id}::uuid and generation=${generation} and status='running' ${heartbeatFence} returning job_id
  ) update background_jobs set status='failed',finished_at=now(),updated_at=now(),last_error=${error}
    from finished where background_jobs.id=finished.job_id`);
}
function heartbeat(kind: SeoWorkKind, work: WorkIdentity) {
  const table = workTables[kind];
  return setInterval(() => {
    void db
      .execute(
        sql`update ${table} set heartbeat_at=now() where id=${work.id}::uuid and generation=${work.generation} and status='running'`,
      )
      .catch(() => {});
  }, 15000);
}
export async function publishSeoReview(
  id: string,
  generation: number,
  result: SeoReviewResult,
) {
  const [review] = await db
    .select({
      input: seoReviews.input,
      projectId: seoReviews.projectId,
      workspaceId: seoReviews.workspaceId,
    })
    .from(seoReviews)
    .where(eq(seoReviews.id, id));
  if (!review) return false;
  const changed = await db.execute(sql`with finished as (
    update seo_reviews set status='ready',result=${JSON.stringify(result)}::jsonb,finished_at=now(),heartbeat_at=now(),error=null,dispatch_error=null,updated_at=now()
    where id=${id}::uuid and generation=${generation} and status='running' and ${seoSourceCurrentSql(review.input.source, review.projectId, review.workspaceId)} returning id,job_id
  ), finished_job as (
    update background_jobs set status='succeeded',finished_at=now(),last_error=null,updated_at=now() from finished where background_jobs.id=finished.job_id returning background_jobs.id
  ) select id from finished`);
  return changed.rows.length > 0;
}
export async function publishSeoRevision(
  id: string,
  generation: number,
  result: SeoRevisionResult,
) {
  const [revision] = await db
    .select()
    .from(seoRevisions)
    .where(eq(seoRevisions.id, id));
  if (!revision) return false;
  const changed = await db.execute(sql`with finished as (
    update seo_revisions set status='ready',result=${JSON.stringify(result)}::jsonb,digest=${result.digest},finished_at=now(),heartbeat_at=now(),error=null,dispatch_error=null,updated_at=now()
    where id=${id}::uuid and generation=${generation} and status='running'
    and ${seoSourceCurrentSql(revision.input.review.source, revision.projectId, revision.workspaceId)}
    and exists(select 1 from seo_reviews where id=seo_revisions.review_id and status='ready' and facts_confirmed_at is not null and facts_version=seo_revisions.facts_version and current_revision_number=seo_revisions.number)
    returning id,job_id
  ), finished_job as (
    update background_jobs set status='succeeded',finished_at=now(),last_error=null,updated_at=now() from finished where background_jobs.id=finished.job_id returning background_jobs.id
  ) select id from finished`);
  return changed.rows.length > 0;
}
const currentDeliveryContext = sql`exists(
  select 1 from seo_revisions v join seo_reviews r on r.id=v.review_id and r.project_id=v.project_id and r.workspace_id=v.workspace_id
  join seo_decisions a on a.revision_id=v.id and a.project_id=v.project_id and a.workspace_id=v.workspace_id
  where v.id=seo_deliveries.revision_id and r.id=seo_deliveries.review_id and a.id=seo_deliveries.approval_id
  and v.status='ready' and r.status='ready' and r.facts_confirmed_at is not null
  and r.facts_version=v.facts_version and r.current_revision_number=v.number
  and v.digest=seo_deliveries.digest and a.digest=seo_deliveries.digest and a.decision='approve'
  and a.sequence=(select max(sequence) from seo_decisions where revision_id=v.id)
)`;
export async function saveSeoDeliveryProgress(
  id: string,
  generation: number,
  remote: SeoDeliveryRemote,
) {
  const [delivery] = await db
    .select()
    .from(seoDeliveries)
    .where(eq(seoDeliveries.id, id));
  if (!delivery) return false;
  const changed =
    await db.execute(sql`update seo_deliveries set remote=${JSON.stringify(remote)}::jsonb,heartbeat_at=now(),updated_at=now()
    where id=${id}::uuid and generation=${generation} and status='running' and operation='delivery' and ${currentDeliveryContext}
    and ${seoSourceCurrentSql(delivery.input.source, delivery.projectId, delivery.workspaceId)} returning id`);
  return changed.rows.length > 0;
}
export async function markSeoDeliveryIntent(id: string, generation: number) {
  const [delivery] = await db
    .select({
      input: seoDeliveries.input,
      projectId: seoDeliveries.projectId,
      workspaceId: seoDeliveries.workspaceId,
    })
    .from(seoDeliveries)
    .where(eq(seoDeliveries.id, id));
  if (!delivery) throw new SeoError("The approved delivery no longer exists.");
  const changed = await db.execute(
    sql`update seo_deliveries set outcome_unknown=true,updated_at=now() where id=${id}::uuid and generation=${generation} and status='running' and operation='delivery' and ${currentDeliveryContext} and ${seoSourceCurrentSql(delivery.input.source, delivery.projectId, delivery.workspaceId)} returning id`,
  );
  if (!changed.rows.length)
    throw new SeoError(
      "The approved delivery lease changed before a GitHub write.",
    );
}
export async function finishSeoDelivery(
  id: string,
  generation: number,
  remote: SeoDeliveryRemote,
  state: SeoPullRequestState | null,
  publication: SeoPublicationResult | null,
) {
  const [delivery] = await db
    .select()
    .from(seoDeliveries)
    .where(eq(seoDeliveries.id, id));
  if (!delivery) return false;
  const status = publication
    ? publication.verified
      ? "live_verified"
      : "deployment_pending"
    : (state?.state ?? "draft_pr");
  const changed = await db.execute(sql`with finished as (
    update seo_deliveries set status=${status},outcome_unknown=false,remote=${JSON.stringify(remote)}::jsonb,pull_request_state=${state ? JSON.stringify(state) : null}::jsonb,publication=${publication ? JSON.stringify(publication) : null}::jsonb,
      finished_at=now(),heartbeat_at=now(),error=null,dispatch_error=null,updated_at=now()
    where id=${id}::uuid and generation=${generation} and status='running' and ${currentDeliveryContext}
      and ${seoSourceCurrentSql(delivery.input.source, delivery.projectId, delivery.workspaceId)} returning id,job_id
  ), finished_job as (
    update background_jobs set status='succeeded',finished_at=now(),last_error=null,updated_at=now() from finished where background_jobs.id=finished.job_id returning background_jobs.id
  ) select id from finished`);
  return changed.rows.length > 0;
}
async function executeReview(id: string) {
  const [review] = await db
    .update(seoReviews)
    .set({
      status: "running",
      generation: sql`${seoReviews.generation}+1`,
      startedAt: new Date(),
      heartbeatAt: new Date(),
      dispatchError: null,
    })
    .where(and(eq(seoReviews.id, id), eq(seoReviews.status, "queued")))
    .returning();
  if (!review) return;
  const timer = heartbeat("review", review);
  try {
    await startSeoJob("review", review);
    const [current] = await db
      .select({ id: seoReviews.id })
      .from(seoReviews)
      .where(
        and(
          eq(seoReviews.id, id),
          eq(seoReviews.generation, review.generation),
          eq(seoReviews.status, "running"),
          seoSourceCurrentSql(
            review.input.source,
            review.projectId,
            review.workspaceId,
          ),
        ),
      );
    if (!current) throw new SeoError(changedContext);
    const result = await runSeoReview({
      ownerId: await ownerFor(review.workspaceId),
      input: review.input,
      journal: createSeoJournal({
        kind: "review",
        work: review,
        context: seoSourceCurrentSql(
          review.input.source,
          review.projectId,
          review.workspaceId,
        ),
      }),
    });
    if (!(await publishSeoReview(id, review.generation, result)))
      throw new SeoError(changedContext);
  } catch (error) {
    await failSeoWork(
      "review",
      id,
      review.generation,
      safeFailure(error, "review"),
    );
  } finally {
    clearInterval(timer);
  }
}
async function executeRevision(id: string) {
  const [revision] = await db
    .update(seoRevisions)
    .set({
      status: "running",
      generation: sql`${seoRevisions.generation}+1`,
      startedAt: new Date(),
      heartbeatAt: new Date(),
      dispatchError: null,
    })
    .where(and(eq(seoRevisions.id, id), eq(seoRevisions.status, "queued")))
    .returning();
  if (!revision) return;
  const timer = heartbeat("revision", revision);
  try {
    await startSeoJob("revision", revision);
    const [current] = await db
      .select({ id: seoRevisions.id })
      .from(seoRevisions)
      .where(
        and(
          eq(seoRevisions.id, id),
          eq(seoRevisions.generation, revision.generation),
          eq(seoRevisions.status, "running"),
          seoSourceCurrentSql(
            revision.input.review.source,
            revision.projectId,
            revision.workspaceId,
          ),
          sql`exists(select 1 from seo_reviews where id=${revision.reviewId}::uuid and facts_version=${revision.factsVersion} and current_revision_number=${revision.number} and facts_confirmed_at is not null)`,
        ),
      );
    if (!current) throw new SeoError(changedContext);
    const ownerId = await ownerFor(revision.workspaceId);
    const result = await draftSeoRevision({
      ownerId,
      input: revision.input,
      journal: createSeoJournal({
        kind: "revision",
        work: revision,
        context: sql`${seoSourceCurrentSql(revision.input.review.source, revision.projectId, revision.workspaceId)} and exists(select 1 from seo_reviews where id=${revision.reviewId}::uuid and status='ready' and facts_version=${revision.factsVersion} and current_revision_number=${revision.number} and facts_confirmed_at is not null)`,
      }),
    });
    if (!(await publishSeoRevision(id, revision.generation, result)))
      throw new SeoError(changedContext);
  } catch (error) {
    await failSeoWork(
      "revision",
      id,
      revision.generation,
      safeFailure(error, "revision"),
    );
  } finally {
    clearInterval(timer);
  }
}
async function executeDelivery(kind: "delivery" | "verification", id: string) {
  const [delivery] = await db
    .update(seoDeliveries)
    .set({
      status: "running",
      generation: sql`${seoDeliveries.generation}+1`,
      startedAt: new Date(),
      heartbeatAt: new Date(),
      dispatchError: null,
    })
    .where(
      and(
        eq(seoDeliveries.id, id),
        eq(seoDeliveries.status, "queued"),
        eq(seoDeliveries.operation, kind),
      ),
    )
    .returning();
  if (!delivery) return;
  const timer = heartbeat(kind, delivery);
  try {
    await startSeoJob(kind, delivery);
    const ownerId = await ownerFor(delivery.workspaceId);
    if (kind === "delivery") {
      await assertSeoDeliveryCurrent(ownerId, id, delivery.generation);
      const remote = await createSeoDraftPullRequest({
        ownerId,
        snapshot: delivery.input,
        remote: delivery.remote,
        assertCurrent: () =>
          assertSeoDeliveryCurrent(ownerId, id, delivery.generation),
        onIntent: () => markSeoDeliveryIntent(id, delivery.generation),
        onProgress: async (remote) => {
          if (!(await saveSeoDeliveryProgress(id, delivery.generation, remote)))
            throw new SeoError(
              "This GitHub delivery attempt is no longer active.",
            );
        },
      });
      if (
        !remote.pullRequestNumber ||
        !remote.pullRequestUrl ||
        !remote.commitSha ||
        remote.headSha !== remote.commitSha
      ) {
        throw new SeoError(
          "GitHub has not confirmed the exact draft pull request yet. Saved progress is retained for a safe retry.",
        );
      }
      if (
        !(await finishSeoDelivery(id, delivery.generation, remote, null, null))
      )
        throw new SeoError(changedContext);
    } else {
      const [current] = await db
        .select({ id: seoDeliveries.id })
        .from(seoDeliveries)
        .where(
          and(
            eq(seoDeliveries.id, id),
            eq(seoDeliveries.generation, delivery.generation),
            eq(seoDeliveries.status, "running"),
            currentDeliveryContext,
            seoSourceCurrentSql(
              delivery.input.source,
              delivery.projectId,
              delivery.workspaceId,
            ),
          ),
        );
      if (!current) throw new SeoError(changedContext);
      const state = await refreshSeoPullRequest({
        ownerId,
        snapshot: delivery.input,
        remote: delivery.remote,
      });
      if (state.state === "needs_review" || !state.mergedCommitSha) {
        if (
          !(await finishSeoDelivery(
            id,
            delivery.generation,
            state.remote,
            state,
            null,
          ))
        )
          throw new SeoError(changedContext);
        return;
      }
      const publication = await verifyPublicUrls({
        policyVersion: delivery.input.policyVersion,
        intake: delivery.input.intake,
        source: delivery.input.source,
        revision: delivery.input.revision,
        mergedCommitSha: state.mergedCommitSha,
      });
      if (
        !(await finishSeoDelivery(
          id,
          delivery.generation,
          state.remote,
          state,
          publication,
        ))
      )
        throw new SeoError(changedContext);
    }
  } catch (error) {
    await failSeoWork(kind, id, delivery.generation, safeFailure(error, kind));
  } finally {
    clearInterval(timer);
  }
}
export async function executeSeoWork(kind: SeoWorkKind | "intake", id: string) {
  switch (kind) {
    case "intake":
      return executeSeoIntake(id);
    case "review":
      return executeReview(id);
    case "revision":
      return executeRevision(id);
    case "delivery":
    case "verification":
      return executeDelivery(kind, id);
    default: {
      const exhaustive: never = kind;
      return exhaustive;
    }
  }
}
export async function reconcileSeoWork() {
  await reconcileSeoIntakes();
  const [reviews, revisions, deliveries] = await Promise.all([
    db
      .select({ id: seoReviews.id })
      .from(seoReviews)
      .where(eq(seoReviews.status, "queued"))
      .limit(50),
    db
      .select({ id: seoRevisions.id })
      .from(seoRevisions)
      .where(eq(seoRevisions.status, "queued"))
      .limit(50),
    db
      .select({ id: seoDeliveries.id, operation: seoDeliveries.operation })
      .from(seoDeliveries)
      .where(eq(seoDeliveries.status, "queued"))
      .limit(50),
  ]);
  for (const work of reviews) await dispatchSeoWork("review", work.id);
  for (const work of revisions) await dispatchSeoWork("revision", work.id);
  for (const work of deliveries) await dispatchSeoWork(work.operation, work.id);
  const cutoff = new Date(Date.now() - 5 * 60000);
  const [staleReviews, staleRevisions, staleDeliveries] = await Promise.all([
    db
      .select({ id: seoReviews.id, generation: seoReviews.generation })
      .from(seoReviews)
      .where(
        and(
          eq(seoReviews.status, "running"),
          lt(seoReviews.heartbeatAt, cutoff),
        ),
      )
      .limit(50),
    db
      .select({ id: seoRevisions.id, generation: seoRevisions.generation })
      .from(seoRevisions)
      .where(
        and(
          eq(seoRevisions.status, "running"),
          lt(seoRevisions.heartbeatAt, cutoff),
        ),
      )
      .limit(50),
    db
      .select({
        id: seoDeliveries.id,
        generation: seoDeliveries.generation,
        operation: seoDeliveries.operation,
      })
      .from(seoDeliveries)
      .where(
        and(
          eq(seoDeliveries.status, "running"),
          lt(seoDeliveries.heartbeatAt, cutoff),
        ),
      )
      .limit(50),
  ]);
  const message =
    "The SEO worker stopped before this task was saved. Earlier evidence and remote progress are retained. Retry explicitly after reviewing its status.";
  for (const work of staleReviews)
    await failSeoWork("review", work.id, work.generation, message, cutoff);
  for (const work of staleRevisions)
    await failSeoWork("revision", work.id, work.generation, message, cutoff);
  for (const work of staleDeliveries)
    await failSeoWork(
      work.operation,
      work.id,
      work.generation,
      message,
      cutoff,
    );
}
