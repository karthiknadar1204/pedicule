import "server-only";
import { and, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import {
  backgroundJobs,
  monitoringAnswers,
  monitoringRuns,
  monitoringUsage,
  seoAgentEvents,
  seoIntakes,
  seoDecisions,
  seoDeliveries,
  seoReviews,
  seoRevisions,
  workspaces,
} from "@/db/schema";
import { getOnboardingData } from "@/lib/connections";
import type { UserId } from "@/lib/domain/ids";
import { ANALYSIS_LIMIT } from "@/lib/monitoring/service";
import { calculateMetrics } from "@/lib/monitoring/metrics";
import { getSearchConsoleDashboard } from "@/lib/search-console/service";
import { loadSeoRuntime, CURRENT_SEO_POLICY_VERSION } from "./runtime";
import { getSeoActivity } from "./activity";
import { refreshedSeoDeliveryStatus } from "./delivery-status";
import {
  inspectSeoRepository,
  refreshSeoPullRequest,
  readSeoRepositoryBlob,
} from "./github";
import { hydrateSeoReviewSource } from "./intake";
import { verifySeoRepositoryFile } from "./inventory";
import { enqueueSeoWork, requireSeoQueue } from "@/queue/seo";
import type {
  SeoBaseline,
  SeoDecisionKind,
  SeoDecisionSummary,
  SeoDeliveryRemote,
  SeoDeliverySnapshot,
  SeoDeliverySummary,
  SeoReviewDetail,
  SeoReviewInput,
  SeoReviewSummary,
  SeoRevisionDetail,
  SeoRevisionSummary,
  SeoSourceSnapshot,
  SeoWorkKind,
  SeoWorkspace,
} from "./types";

export class SeoError extends Error {}
export const SEO_REVIEW_DAILY_LIMIT = 3;
export const SEO_REVIEW_GENERATION_LIMIT = 3;
const idSchema = z.uuid();
const digestSchema = z.string().regex(/^[a-f0-9]{64}$/);
const versionSchema = z.coerce.number().int().nonnegative();
const decisionSchema = z.enum(["approve", "reject", "request_changes"]);
const notesSchema = z.string().trim().max(4000);
const factsSchema = z
  .array(
    z
      .object({
        id: z
          .string()
          .min(1)
          .max(100)
          .regex(/^[A-Za-z0-9_-]+$/),
        text: z.string().trim().min(1).max(2000),
        evidenceIds: z.array(z.string().min(1).max(120)).max(20),
      })
      .strict(),
  )
  .min(1)
  .max(30);
type Review = typeof seoReviews.$inferSelect;
type Revision = typeof seoRevisions.$inferSelect;
type Delivery = typeof seoDeliveries.$inferSelect;

function parseId(value: unknown) {
  const parsed = idSchema.safeParse(value);
  if (!parsed.success) throw new SeoError("Choose a valid SEO record.");
  return parsed.data;
}
function parseDigest(value: unknown) {
  const parsed = digestSchema.safeParse(value);
  if (!parsed.success)
    throw new SeoError("Reload the exact draft before making this decision.");
  return parsed.data;
}
function configuredQueue() {
  try {
    requireSeoQueue();
  } catch {
    throw new SeoError(
      "The SEO queue is not configured. Start Redis and the worker.",
    );
  }
}
async function scope(ownerId: UserId) {
  const data = await getOnboardingData(ownerId);
  if (!data.project)
    throw new SeoError("Save a website before starting an SEO review.");
  return { project: data.project, connections: data.connections };
}
function lock(ownerId: UserId) {
  return db.execute(sql`select pg_advisory_xact_lock(hashtext(${ownerId}))`);
}
function guard(condition: SQL) {
  return db.execute(sql`select 1 / (case when ${condition} then 1 else 0 end)`);
}
const todaySql = sql`(date_trunc('day', now() at time zone 'UTC') at time zone 'UTC')`;
function noActiveWork(projectId: string) {
  return sql`not exists(select 1 from background_jobs where project_id=${projectId}::uuid and kind in ('seo_review','repository_change','publication_check') and status in ('queued','running')) and not exists(select 1 from seo_sitemap_submissions where project_id=${projectId}::uuid and status in ('intent','unknown'))`;
}
function noActiveDelivery(reviewId: string) {
  return sql`not exists(select 1 from seo_deliveries where review_id=${reviewId}::uuid and operation='delivery' and (status in ('queued','running') or outcome_unknown)) and not exists(select 1 from seo_sitemap_submissions s join seo_deliveries d on d.id=s.delivery_id where d.review_id=${reviewId}::uuid and s.status in ('intent','unknown'))`;
}
export function seoSourceCurrentSql(
  source: SeoSourceSnapshot,
  projectId: string,
  workspaceId: string,
) {
  return sql`exists(select 1 from projects p join connections c on c.project_id=p.id and c.workspace_id=p.workspace_id
    where p.id=${projectId}::uuid and p.workspace_id=${workspaceId}::uuid and p.status<>'archived'
    and p.website_url=${source.websiteUrl} and p.country_code=${source.countryCode} and p.language_code=${source.languageCode}
    and c.id=${source.github.connectionId}::uuid and c.provider='github' and c.status='ready' and c.verified_at is not null
    and c.external_account_id=${source.github.externalAccountId} and c.resource_id=${source.github.repository}
    and date_trunc('milliseconds',c.updated_at)=${source.github.connectionRevision}::timestamptz)`;
}
function sourceMatches(
  source: SeoSourceSnapshot,
  data: Awaited<ReturnType<typeof scope>>,
) {
  const connection = data.connections.find((c) => c.provider === "github");
  return (
    data.project.websiteUrl === source.websiteUrl &&
    data.project.countryCode === source.countryCode &&
    data.project.languageCode === source.languageCode &&
    connection?.id === source.github.connectionId &&
    connection.status === "ready" &&
    connection.verifiedAt !== null &&
    connection.externalAccountId === source.github.externalAccountId &&
    connection.resourceId === source.github.repository &&
    connection.updatedAt.toISOString() === source.github.connectionRevision
  );
}
function requireSource(
  source: SeoSourceSnapshot,
  data: Awaited<ReturnType<typeof scope>>,
) {
  if (!sourceMatches(source, data))
    throw new SeoError(
      "The website or repository connection changed. Run a new SEO review before preparing or delivering changes.",
    );
}
const reviewFields = {
  id: seoReviews.id,
  status: seoReviews.status,
  createdAt: seoReviews.createdAt,
  finishedAt: seoReviews.finishedAt,
  error: seoReviews.error,
  dispatchError: seoReviews.dispatchError,
  factsVersion: seoReviews.factsVersion,
  factsConfirmedAt: seoReviews.factsConfirmedAt,
  currentRevisionNumber: seoReviews.currentRevisionNumber,
  title: sql<string | null>`${seoReviews.result}->'recommendation'->>'title'`,
  decision: sql<
    SeoReviewSummary["decision"]
  >`${seoReviews.result}->'recommendation'->>'kind'`,
};
const revisionFields = {
  id: seoRevisions.id,
  reviewId: seoRevisions.reviewId,
  number: seoRevisions.number,
  factsVersion: seoRevisions.factsVersion,
  status: seoRevisions.status,
  digest: seoRevisions.digest,
  createdAt: seoRevisions.createdAt,
  finishedAt: seoRevisions.finishedAt,
  error: seoRevisions.error,
  dispatchError: seoRevisions.dispatchError,
  title: sql<string | null>`${seoRevisions.result}->>'title'`,
  decision: sql<SeoDecisionKind | null>`(select d.decision from seo_decisions d where d.revision_id=${seoRevisions.id} order by d.sequence desc limit 1)`,
};
const deliveryFields = {
  outcomeUnknown: seoDeliveries.outcomeUnknown,
  id: seoDeliveries.id,
  revisionId: seoDeliveries.revisionId,
  status: seoDeliveries.status,
  digest: seoDeliveries.digest,
  remote: seoDeliveries.remote,
  operation: seoDeliveries.operation,
  pullRequestState: seoDeliveries.pullRequestState,
  publication: seoDeliveries.publication,
  createdAt: seoDeliveries.createdAt,
  finishedAt: seoDeliveries.finishedAt,
  error: seoDeliveries.error,
  dispatchError: seoDeliveries.dispatchError,
};
function reviewSummary(
  row: Pick<
    Review,
    | "id"
    | "status"
    | "createdAt"
    | "finishedAt"
    | "error"
    | "dispatchError"
    | "factsVersion"
    | "factsConfirmedAt"
    | "currentRevisionNumber"
  > & { title: string | null; decision: SeoReviewSummary["decision"] },
): SeoReviewSummary {
  return {
    id: row.id,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    finishedAt: row.finishedAt?.toISOString() ?? null,
    error: row.error,
    dispatchError: row.dispatchError,
    factsVersion: row.factsVersion,
    factsConfirmed: row.factsConfirmedAt !== null,
    currentRevisionNumber: row.currentRevisionNumber,
    title: row.title,
    decision: row.decision,
  };
}
function revisionSummary(
  row: Pick<
    Revision,
    | "id"
    | "reviewId"
    | "number"
    | "factsVersion"
    | "status"
    | "digest"
    | "createdAt"
    | "finishedAt"
    | "error"
    | "dispatchError"
  > & { title: string | null; decision: SeoDecisionKind | null },
): SeoRevisionSummary {
  return {
    id: row.id,
    reviewId: row.reviewId,
    number: row.number,
    factsVersion: row.factsVersion,
    status: row.status,
    digest: row.digest,
    createdAt: row.createdAt.toISOString(),
    finishedAt: row.finishedAt?.toISOString() ?? null,
    error: row.error,
    dispatchError: row.dispatchError,
    title: row.title,
    decision: row.decision,
  };
}
function deliverySummary(
  row: Pick<Delivery, keyof typeof deliveryFields>,
): SeoDeliverySummary {
  return {
    ...row,
    createdAt: row.createdAt.toISOString(),
    finishedAt: row.finishedAt?.toISOString() ?? null,
  };
}
function decisionSummary(
  row: typeof seoDecisions.$inferSelect,
): SeoDecisionSummary {
  return {
    id: row.id,
    revisionId: row.revisionId,
    digest: row.digest,
    decision: row.decision,
    notes: row.notes,
    createdAt: row.createdAt.toISOString(),
  };
}
async function currentReview(ownerId: UserId, rawReviewId: unknown) {
  const data = await scope(ownerId),
    id = parseId(rawReviewId);
  const [review] = await db
    .select()
    .from(seoReviews)
    .where(
      and(
        eq(seoReviews.id, id),
        eq(seoReviews.projectId, data.project.id),
        eq(seoReviews.workspaceId, data.project.workspaceId),
      ),
    );
  if (!review) throw new SeoError("SEO review not found.");
  return { ...data, review };
}
async function currentRevision(ownerId: UserId, rawRevisionId: unknown) {
  const data = await scope(ownerId),
    id = parseId(rawRevisionId);
  const [revision] = await db
    .select()
    .from(seoRevisions)
    .where(
      and(
        eq(seoRevisions.id, id),
        eq(seoRevisions.projectId, data.project.id),
        eq(seoRevisions.workspaceId, data.project.workspaceId),
      ),
    );
  if (!revision) throw new SeoError("SEO draft not found.");
  const [review] = await db
    .select()
    .from(seoReviews)
    .where(
      and(
        eq(seoReviews.id, revision.reviewId),
        eq(seoReviews.projectId, data.project.id),
        eq(seoReviews.workspaceId, data.project.workspaceId),
      ),
    );
  if (!review) throw new SeoError("SEO review not found.");
  return { ...data, revision, review };
}
async function currentDelivery(ownerId: UserId, rawDeliveryId: unknown) {
  const data = await scope(ownerId),
    id = parseId(rawDeliveryId);
  const [delivery] = await db
    .select()
    .from(seoDeliveries)
    .where(
      and(
        eq(seoDeliveries.id, id),
        eq(seoDeliveries.projectId, data.project.id),
        eq(seoDeliveries.workspaceId, data.project.workspaceId),
      ),
    );
  if (!delivery) throw new SeoError("GitHub delivery not found.");
  return { ...data, delivery };
}
function revisionIsCurrent(review: Review, revision: Revision) {
  return (
    review.status === "ready" &&
    revision.status === "ready" &&
    review.factsVersion === revision.factsVersion &&
    review.currentRevisionNumber === revision.number &&
    review.factsConfirmedAt !== null
  );
}
function requireCurrentRevision(review: Review, revision: Revision) {
  if (!revisionIsCurrent(review, revision))
    throw new SeoError(
      "This draft is outdated. Confirm the current facts and prepare a new revision.",
    );
}
function revisionCurrentSql(revision: Revision) {
  return sql`exists(select 1 from seo_reviews where id=${revision.reviewId}::uuid and status='ready' and facts_confirmed_at is not null and facts_version=${revision.factsVersion} and current_revision_number=${revision.number})`;
}
function approvedRevisionSql(
  revision: Revision,
  approvalId: string,
  digest: string,
) {
  return sql`exists(select 1 from seo_decisions d where d.id=${approvalId}::uuid and d.revision_id=${revision.id}::uuid and d.decision='approve' and d.digest=${digest} and d.sequence=(select max(sequence) from seo_decisions where revision_id=${revision.id}::uuid))`;
}

export async function getSeoWorkStatus(
  ownerId: UserId,
  kind: SeoWorkKind,
  rawId: unknown,
) {
  const parsed = idSchema.safeParse(rawId);
  if (!parsed.success) return null;
  if (kind === "review" || kind === "revision") {
    const table = kind === "review" ? seoReviews : seoRevisions;
    const [work] = await db
      .select({
        status: table.status,
        lastEventId: sql<
          string | null
        >`(select e.id::text from seo_agent_events e where e.job_id=${table.jobId} order by e.generation desc,e.sequence desc limit 1)`,
      })
      .from(table)
      .innerJoin(workspaces, eq(workspaces.id, table.workspaceId))
      .where(and(eq(table.id, parsed.data), eq(workspaces.ownerId, ownerId)))
      .limit(1);
    return work
      ? {
          status: work.status,
          fingerprint: `${work.status}:${work.lastEventId ?? ""}`,
        }
      : null;
  }
  const [delivery] = await db
    .select({
      status: seoDeliveries.status,
      headSha: sql<string | null>`${seoDeliveries.remote}->>'headSha'`,
      error: seoDeliveries.error,
      generation: seoDeliveries.generation,
      outcomeUnknown: seoDeliveries.outcomeUnknown,
    })
    .from(seoDeliveries)
    .innerJoin(workspaces, eq(workspaces.id, seoDeliveries.workspaceId))
    .where(
      and(eq(seoDeliveries.id, parsed.data), eq(workspaces.ownerId, ownerId)),
    )
    .limit(1);
  return delivery
    ? {
        status: delivery.status,
        fingerprint: `${delivery.status}:${delivery.generation}:${delivery.headSha ?? ""}:${delivery.outcomeUnknown}:${delivery.error ?? ""}`,
      }
    : null;
}

export async function getSeoWorkspace(ownerId: UserId): Promise<SeoWorkspace> {
  const data = await getOnboardingData(ownerId),
    project = data.project;
  const github = data.connections.find((c) => c.provider === "github");
  const [analysisUsage] = await db
    .select({ used: monitoringUsage.used })
    .from(monitoringUsage)
    .where(
      and(
        eq(monitoringUsage.ownerId, ownerId),
        eq(monitoringUsage.kind, "analysis"),
        eq(monitoringUsage.period, new Date().toISOString().slice(0, 10)),
      ),
    )
    .limit(1);
  const base = {
    analysisUsedToday: analysisUsage?.used ?? 0,
    analysisLimit: ANALYSIS_LIMIT,
    project: project
      ? { name: project.name, websiteUrl: project.websiteUrl }
      : null,
    githubReady:
      github?.status === "ready" &&
      Boolean(
        github.verifiedAt && github.resourceId && github.externalAccountId,
      ),
    reviewLimit: SEO_REVIEW_DAILY_LIMIT,
  };
  if (!project)
    return {
      ...base,
      reviews: [],
      revisions: [],
      deliveries: [],
      activeWork: null,
      reviewsUsedToday: 0,
    };
  const [
    reviews,
    revisions,
    deliveries,
    counts,
    activeReviews,
    activeRevisions,
    activeDeliveries,
  ] = await Promise.all([
    db
      .select(reviewFields)
      .from(seoReviews)
      .where(eq(seoReviews.projectId, project.id))
      .orderBy(desc(seoReviews.createdAt))
      .limit(20),
    db
      .select(revisionFields)
      .from(seoRevisions)
      .where(eq(seoRevisions.projectId, project.id))
      .orderBy(desc(seoRevisions.createdAt))
      .limit(20),
    db
      .select(deliveryFields)
      .from(seoDeliveries)
      .where(eq(seoDeliveries.projectId, project.id))
      .orderBy(desc(seoDeliveries.createdAt))
      .limit(20),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(seoReviews)
      .where(
        and(
          eq(seoReviews.workspaceId, project.workspaceId),
          sql`${seoReviews.createdAt}>=${todaySql}`,
        ),
      ),
    db
      .select({ id: seoReviews.id })
      .from(seoReviews)
      .where(
        and(
          eq(seoReviews.projectId, project.id),
          inArray(seoReviews.status, ["queued", "running"]),
        ),
      )
      .limit(1),
    db
      .select({ id: seoRevisions.id })
      .from(seoRevisions)
      .where(
        and(
          eq(seoRevisions.projectId, project.id),
          inArray(seoRevisions.status, ["queued", "running"]),
        ),
      )
      .limit(1),
    db
      .select({ id: seoDeliveries.id, operation: seoDeliveries.operation })
      .from(seoDeliveries)
      .where(
        and(
          eq(seoDeliveries.projectId, project.id),
          inArray(seoDeliveries.status, ["queued", "running"]),
        ),
      )
      .limit(1),
  ]);
  const activeReview = activeReviews[0],
    activeRevision = activeRevisions[0],
    activeDelivery = activeDeliveries[0];
  const activeWork: SeoWorkspace["activeWork"] = activeReview
    ? { kind: "review", id: activeReview.id }
    : activeRevision
      ? { kind: "revision", id: activeRevision.id }
      : activeDelivery
        ? { kind: activeDelivery.operation, id: activeDelivery.id }
        : null;
  return {
    ...base,
    reviews: reviews.map(reviewSummary),
    revisions: revisions.map(revisionSummary),
    deliveries: deliveries.map(deliverySummary),
    activeWork,
    reviewsUsedToday: counts[0]?.count ?? 0,
  };
}
export async function getSeoReview(
  ownerId: UserId,
  rawReviewId: unknown,
): Promise<SeoReviewDetail | null> {
  if (!idSchema.safeParse(rawReviewId).success) return null;
  let data;
  try {
    data = await currentReview(ownerId, rawReviewId);
  } catch (error) {
    if (error instanceof SeoError) return null;
    throw error;
  }
  const { review } = data;
  const [revisions, decisions, deliveries] = await Promise.all([
    db
      .select(revisionFields)
      .from(seoRevisions)
      .where(
        and(
          eq(seoRevisions.reviewId, review.id),
          eq(seoRevisions.projectId, data.project.id),
        ),
      )
      .orderBy(desc(seoRevisions.number))
      .limit(30),
    db
      .select()
      .from(seoDecisions)
      .where(
        and(
          eq(seoDecisions.projectId, data.project.id),
          sql`${seoDecisions.revisionId} in (select id from seo_revisions where review_id=${review.id}::uuid)`,
        ),
      )
      .orderBy(desc(seoDecisions.createdAt))
      .limit(60),
    db
      .select(deliveryFields)
      .from(seoDeliveries)
      .where(
        and(
          eq(seoDeliveries.reviewId, review.id),
          eq(seoDeliveries.projectId, data.project.id),
        ),
      )
      .orderBy(desc(seoDeliveries.createdAt))
      .limit(30),
  ]);
  return {
    review: reviewSummary({
      ...review,
      title: review.result?.recommendation.title ?? null,
      decision: review.result?.recommendation.kind ?? null,
    }),
    activity: await getSeoActivity({ ownerId, kind: "review", id: review.id }),
    input: review.input,
    result: review.result,
    confirmedFacts: review.confirmedFacts,
    sourceCurrent: sourceMatches(review.input.source, data),
    revisions: revisions.map(revisionSummary),
    decisions: decisions.map(decisionSummary),
    deliveries: deliveries.map(deliverySummary),
  };
}
export async function getSeoRevision(
  ownerId: UserId,
  rawRevisionId: unknown,
): Promise<SeoRevisionDetail | null> {
  if (!idSchema.safeParse(rawRevisionId).success) return null;
  let data;
  try {
    data = await currentRevision(ownerId, rawRevisionId);
  } catch (error) {
    if (error instanceof SeoError) return null;
    throw error;
  }
  const { revision, review } = data;
  const [decisions, deliveries] = await Promise.all([
    db
      .select()
      .from(seoDecisions)
      .where(
        and(
          eq(seoDecisions.revisionId, revision.id),
          eq(seoDecisions.projectId, data.project.id),
        ),
      )
      .orderBy(desc(seoDecisions.sequence))
      .limit(30),
    db
      .select(deliveryFields)
      .from(seoDeliveries)
      .where(
        and(
          eq(seoDeliveries.revisionId, revision.id),
          eq(seoDeliveries.projectId, data.project.id),
        ),
      )
      .limit(1),
  ]);
  return {
    revision: revisionSummary({
      ...revision,
      title: revision.result?.title ?? null,
      decision: decisions[0]?.decision ?? null,
    }),
    activity: await getSeoActivity({
      ownerId,
      kind: "revision",
      id: revision.id,
    }),
    input: revision.input,
    result: revision.result,
    sourceCurrent:
      sourceMatches(review.input.source, data) &&
      revisionIsCurrent(review, revision),
    decisions: decisions.map(decisionSummary),
    deliveries: deliveries.map(deliverySummary),
  };
}
async function captureBaseline(
  ownerId: UserId,
  project: Awaited<ReturnType<typeof scope>>["project"],
): Promise<SeoBaseline> {
  const [run] = await db
    .select()
    .from(monitoringRuns)
    .where(
      and(
        eq(monitoringRuns.projectId, project.id),
        inArray(monitoringRuns.status, ["completed", "partial"]),
        sql`${monitoringRuns.snapshot}->>'websiteUrl'=${project.websiteUrl}`,
      ),
    )
    .orderBy(desc(monitoringRuns.createdAt))
    .limit(1);
  const gsc = await getSearchConsoleDashboard(ownerId, 28);
  let monitoring: SeoBaseline["monitoring"] = null;
  if (run) {
    const rows = await db
      .select({
        id: monitoringAnswers.id,
        questionId: monitoringAnswers.questionId,
        engineKey: monitoringAnswers.engineKey,
        status: monitoringAnswers.status,
        grounding: monitoringAnswers.grounding,
        mentions: monitoringAnswers.mentions,
        sources: monitoringAnswers.sources,
        analysisStatus: monitoringAnswers.analysisStatus,
        actualModel: monitoringAnswers.actualModel,
      })
      .from(monitoringAnswers)
      .where(eq(monitoringAnswers.runId, run.id));
    const samples = await db
      .select({
        questionId: monitoringAnswers.questionId,
        text: monitoringAnswers.text,
        model: monitoringAnswers.actualModel,
        sources: monitoringAnswers.sources,
      })
      .from(monitoringAnswers)
      .where(
        and(
          eq(monitoringAnswers.runId, run.id),
          eq(monitoringAnswers.status, "succeeded"),
        ),
      )
      .orderBy(monitoringAnswers.createdAt)
      .limit(8);
    const metrics = calculateMetrics(run.snapshot, rows);
    monitoring = {
      runId: run.id,
      capturedAt: run.createdAt.toISOString(),
      eligibleAnswers: metrics.eligible,
      brandMentionRate: metrics.visibility,
      answers: samples.flatMap((sample) => {
        const question = run.snapshot.questions.find(
          (q) => q.id === sample.questionId,
        );
        return question && sample.text
          ? [
              {
                question: question.text,
                kind: question.kind,
                model: sample.model,
                excerpt: sample.text.slice(0, 3000),
                sources: sample.sources.slice(0, 10).map((s) => s.url),
              },
            ]
          : [];
      }),
    };
  }
  return {
    monitoring,
    searchConsole: gsc.report
      ? {
          source: {
            websiteUrl: gsc.report.input.websiteUrl,
            connectionId: gsc.report.input.connectionId,
            externalAccountId: gsc.report.input.externalAccountId,
            connectionRevision: gsc.report.input.connectionRevision,
            siteUrl: gsc.report.input.siteUrl,
            authMode: gsc.report.input.authMode ?? "reporting",
          },
          syncId: gsc.report.sync.id,
          capturedAt: gsc.report.sync.finishedAt ?? gsc.report.sync.createdAt,
          siteUrl: gsc.report.input.siteUrl,
          startDate: gsc.report.input.current.startDate,
          endDate: gsc.report.input.current.endDate,
          totals: gsc.report.data.totals.current,
          queries: gsc.report.data.queries.rows.slice(0, 20),
          pages: gsc.report.data.pages.rows.slice(0, 20),
        }
      : null,
  };
}
async function rememberReviewRequest(id: string, requestId: string) {
  const [saved] = await db
    .update(seoReviews)
    .set({
      startRequests: sql`case when start_requests @> ${JSON.stringify([requestId])}::jsonb then start_requests else start_requests || ${JSON.stringify([requestId])}::jsonb end`,
    })
    .where(
      and(
        eq(seoReviews.id, id),
        sql`(jsonb_array_length(start_requests)<128 or start_requests @> ${JSON.stringify([requestId])}::jsonb)`,
      ),
    )
    .returning({ id: seoReviews.id });
  if (!saved)
    throw new SeoError(
      "This review received too many start requests. Open its saved result directly.",
    );
  return saved.id;
}
export async function startSeoReview(ownerId: UserId, rawRequestId: unknown) {
  configuredQueue();
  const requestId = parseId(rawRequestId),
    data = await scope(ownerId);
  const [same] = await db
    .select({ id: seoReviews.id })
    .from(seoReviews)
    .where(
      and(
        eq(seoReviews.projectId, data.project.id),
        sql`(${seoReviews.requestId}=${requestId}::uuid or ${seoReviews.startRequests} @> ${JSON.stringify([requestId])}::jsonb)`,
      ),
    )
    .limit(1);
  if (same) return same.id;
  const [active] = await db
    .select({ id: seoReviews.id })
    .from(seoReviews)
    .where(
      and(
        eq(seoReviews.projectId, data.project.id),
        inArray(seoReviews.status, ["queued", "running"]),
      ),
    )
    .limit(1);
  if (active) return rememberReviewRequest(active.id, requestId);
  const connection = data.connections.find((c) => c.provider === "github");
  if (
    !connection ||
    connection.status !== "ready" ||
    !connection.externalAccountId ||
    !connection.resourceId ||
    !connection.verifiedAt
  )
    throw new SeoError(
      "Connect and verify the website repository in Connections before starting a review.",
    );
  const github = {
    connectionId: connection.id,
    externalAccountId: connection.externalAccountId,
    connectionRevision: connection.updatedAt.toISOString(),
    repository: connection.resourceId,
  };
  let repository;
  try {
    repository = await inspectSeoRepository(ownerId, github);
  } catch {
    throw new SeoError(
      "The website repository could not be read. Verify its GitHub connection and try again.",
    );
  }
  const [runtime, baseline] = await Promise.all([
    loadSeoRuntime({
      mode: "review",
      policyVersion: CURRENT_SEO_POLICY_VERSION,
    }),
    captureBaseline(ownerId, data.project),
  ]);
  const input: SeoReviewInput = {
    source: {
      websiteUrl: data.project.websiteUrl,
      countryCode: data.project.countryCode,
      languageCode: data.project.languageCode,
      github,
      repository,
    },
    skill: {
      version: runtime.version,
      manifestHash: runtime.manifestHash,
      policyVersion: CURRENT_SEO_POLICY_VERSION,
    },
    baseline,
  };
  const [intake] = await db
    .select()
    .from(seoIntakes)
    .where(
      and(
        eq(seoIntakes.projectId, data.project.id),
        eq(seoIntakes.workspaceId, data.project.workspaceId),
        eq(seoIntakes.status, "ready"),
      ),
    )
    .orderBy(desc(seoIntakes.createdAt))
    .limit(1);
  if (
    !intake?.snapshot ||
    intake.source.websiteUrl !== input.source.websiteUrl ||
    intake.source.countryCode !== input.source.countryCode ||
    intake.source.languageCode !== input.source.languageCode ||
    intake.source.repository?.baseSha !== repository.baseSha ||
    intake.source.repository.treeSha !== repository.treeSha ||
    intake.source.github?.connectionId !== github.connectionId ||
    intake.source.github.externalAccountId !== github.externalAccountId ||
    intake.source.github.connectionRevision !== github.connectionRevision ||
    intake.source.github.repository !== github.repository
  )
    throw new SeoError(
      "Inspect the website and selected repository before starting a review. A new inspection is needed after its source changes.",
    );
  input.source = hydrateSeoReviewSource(intake.source, intake.snapshot);
  input.intake = intake.snapshot;
  const id = crypto.randomUUID(),
    jobId = crypto.randomUUID();
  try {
    await db.batch([
      lock(ownerId),
      guard(noActiveWork(data.project.id)),
      guard(
        seoSourceCurrentSql(
          input.source,
          data.project.id,
          data.project.workspaceId,
        ),
      ),
      guard(
        sql`(select count(*) from seo_reviews where workspace_id=${data.project.workspaceId}::uuid and created_at>=${todaySql})<${SEO_REVIEW_DAILY_LIMIT}`,
      ),
      db.insert(backgroundJobs).values({
        id: sql`${jobId}::uuid`,
        projectId: data.project.id,
        workspaceId: data.project.workspaceId,
        kind: "seo_review",
        idempotencyKey: `seo-review:${requestId}`,
        maxAttempts: 1,
      }),
      db.insert(seoReviews).values({
        id,
        projectId: data.project.id,
        workspaceId: data.project.workspaceId,
        connectionId: connection.id,
        jobId: sql`${jobId}::uuid`,
        requestId,
        input,
      }),
    ]);
  } catch {
    const [duplicate] = await db
      .select({ id: seoReviews.id })
      .from(seoReviews)
      .where(
        and(
          eq(seoReviews.projectId, data.project.id),
          sql`(${seoReviews.requestId}=${requestId}::uuid or ${seoReviews.startRequests} @> ${JSON.stringify([requestId])}::jsonb)`,
        ),
      )
      .limit(1);
    if (duplicate) return duplicate.id;
    const [active] = await db
      .select({ id: seoReviews.id })
      .from(seoReviews)
      .where(
        and(
          eq(seoReviews.projectId, data.project.id),
          inArray(seoReviews.status, ["queued", "running"]),
        ),
      )
      .limit(1);
    if (active) return rememberReviewRequest(active.id, requestId);
    throw new SeoError(
      "A review could not start. Finish the active SEO task, check the connection and the daily review allowance, then try again.",
    );
  }
  await dispatchSeoWork("review", id);
  return id;
}
export async function retrySeoReview(
  ownerId: UserId,
  rawReviewId: unknown,
  rawRequestId: unknown,
) {
  configuredQueue();
  const requestId = parseId(rawRequestId),
    data = await currentReview(ownerId, rawReviewId),
    { review } = data;
  const recordedRequest = and(
    eq(seoAgentEvents.jobId, review.jobId),
    sql`${seoAgentEvents.event}->>'kind'='tool_started'`,
    sql`${seoAgentEvents.event}->>'tool'='restart_review'`,
    sql`${seoAgentEvents.event}->>'callId'=${requestId}`,
  );
  const wasRestarted = async () =>
    (
      await db
        .select({ id: seoAgentEvents.id })
        .from(seoAgentEvents)
        .where(recordedRequest)
        .limit(1)
    ).length > 0;
  if (await wasRestarted()) return review.id;
  requireSource(review.input.source, data);
  if (review.status !== "failed")
    throw new SeoError("Only a failed review can be explicitly restarted.");
  if (review.generation < 1 || review.generation >= SEO_REVIEW_GENERATION_LIMIT)
    throw new SeoError(
      "This review has reached its attempt limit. Start a new review instead.",
    );
  try {
    await db.batch([
      lock(ownerId),
      guard(noActiveWork(data.project.id)),
      guard(
        seoSourceCurrentSql(
          review.input.source,
          data.project.id,
          data.project.workspaceId,
        ),
      ),
      guard(
        sql`exists(select 1 from seo_reviews r join background_jobs j on j.id=r.job_id where r.id=${review.id}::uuid and r.generation=${review.generation} and r.status='failed' and j.status='failed')`,
      ),
      guard(
        sql`not exists(select 1 from seo_agent_events where job_id=${review.jobId}::uuid and event->>'kind'='tool_started' and event->>'tool'='restart_review' and event->>'callId'=${requestId})`,
      ),
      db.insert(seoAgentEvents).values({
        jobId: review.jobId,
        projectId: review.projectId,
        workspaceId: review.workspaceId,
        generation: review.generation,
        sequence: sql`(select coalesce(max(sequence),0)+1 from seo_agent_events where job_id=${review.jobId}::uuid and generation=${review.generation})`,
        event: {
          kind: "tool_started",
          tool: "restart_review",
          callId: requestId,
          arguments: { requestId, previousError: review.error },
          purpose:
            "Owner explicitly restarted this captured review. Previous paid requests may have completed; this attempt uses the same daily allowance.",
          evidenceIds: [],
        },
      }),
      db
        .update(seoReviews)
        .set({
          status: "queued",
          result: null,
          error: null,
          dispatchError: null,
          startedAt: null,
          finishedAt: null,
          heartbeatAt: null,
        })
        .where(
          and(
            eq(seoReviews.id, review.id),
            eq(seoReviews.generation, review.generation),
            eq(seoReviews.status, "failed"),
          ),
        ),
      db
        .update(backgroundJobs)
        .set({
          status: "queued",
          attempts: 0,
          startedAt: null,
          finishedAt: null,
          lastError: null,
        })
        .where(
          and(
            eq(backgroundJobs.id, review.jobId),
            eq(backgroundJobs.status, "failed"),
          ),
        ),
    ]);
  } catch {
    if (await wasRestarted()) return review.id;
    throw new SeoError(
      "This review could not restart. Finish the active task and reload the failed review before trying again.",
    );
  }
  await dispatchSeoWork("review", review.id);
  return review.id;
}
export async function confirmSeoFacts(
  ownerId: UserId,
  rawReviewId: unknown,
  rawExpectedVersion: unknown,
  rawFacts: unknown,
) {
  const data = await currentReview(ownerId, rawReviewId),
    { review } = data;
  requireSource(review.input.source, data);
  if (review.status !== "ready" || !review.result)
    throw new SeoError(
      "Wait for the review to finish before confirming product facts.",
    );
  const parsedVersion = versionSchema.safeParse(rawExpectedVersion);
  let value = rawFacts;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      throw new SeoError("Check the public product facts and try again.");
    }
  }
  const parsed = factsSchema.safeParse(value);
  if (
    !parsedVersion.success ||
    !parsed.success ||
    new Set(parsed.data.map((f) => f.id)).size !== parsed.data.length
  )
    throw new SeoError("Check the public product facts and try again.");
  const evidenceIds = new Set(review.result.evidence.map((e) => e.id));
  if (parsed.data.some((f) => f.evidenceIds.some((id) => !evidenceIds.has(id))))
    throw new SeoError(
      "A product fact refers to evidence that is not in this review.",
    );
  const facts = parsed.data;
  if (
    review.factsVersion === parsedVersion.data + 1 &&
    JSON.stringify(review.confirmedFacts) === JSON.stringify(facts)
  )
    return review.factsVersion;
  try {
    const results = await db.batch([
      lock(ownerId),
      guard(noActiveDelivery(review.id)),
      guard(
        seoSourceCurrentSql(
          review.input.source,
          data.project.id,
          data.project.workspaceId,
        ),
      ),
      guard(
        sql`exists(select 1 from seo_reviews where id=${review.id}::uuid and facts_version=${parsedVersion.data} and status='ready')`,
      ),
      db
        .update(seoReviews)
        .set({
          confirmedFacts: facts,
          factsVersion: sql`${seoReviews.factsVersion}+1`,
          factsConfirmedAt: new Date(),
        })
        .where(eq(seoReviews.id, review.id))
        .returning({ version: seoReviews.factsVersion }),
    ]);
    return results[4][0]?.version ?? review.factsVersion + 1;
  } catch {
    throw new SeoError(
      "These facts changed or GitHub delivery is in progress. Reload the review before confirming again.",
    );
  }
}
export async function prepareSeoRevision(
  ownerId: UserId,
  rawReviewId: unknown,
  rawRequestId: unknown,
  rawInstructions: unknown = "",
) {
  configuredQueue();
  const requestId = parseId(rawRequestId),
    data = await currentReview(ownerId, rawReviewId),
    { review } = data;
  const instructions = notesSchema.safeParse(rawInstructions);
  if (!instructions.success)
    throw new SeoError("Keep draft instructions under 4000 characters.");
  const [same] = await db
    .select({ id: seoRevisions.id })
    .from(seoRevisions)
    .where(
      and(
        eq(seoRevisions.projectId, data.project.id),
        eq(seoRevisions.requestId, requestId),
      ),
    )
    .limit(1);
  if (same) return same.id;
  requireSource(review.input.source, data);
  if (
    review.status !== "ready" ||
    review.result?.recommendation.kind !== "change"
  )
    throw new SeoError(
      "This review does not have a supported change to draft.",
    );
  if (
    !review.factsConfirmedAt ||
    review.factsVersion < 1 ||
    !review.confirmedFacts.length
  )
    throw new SeoError(
      "Confirm the public product facts before preparing a draft.",
    );
  const id = crypto.randomUUID(),
    jobId = crypto.randomUUID(),
    number = review.currentRevisionNumber + 1;
  const hydratedSource = structuredClone(review.input.source);
  for (const path of review.result.recommendation.brief.writeScope) {
    const file = hydratedSource.repository.files.find(
      (entry) => entry.path === path,
    );
    if (file && file.content === null) {
      const bytes = await readSeoRepositoryBlob(
        ownerId,
        hydratedSource.github,
        file.sha,
      );
      file.content = verifySeoRepositoryFile(file, bytes).content;
      if (file.content === null)
        throw new SeoError(
          "A scoped file could not be captured safely at the original commit.",
        );
    }
  }
  const input = {
    reviewId: review.id,
    number,
    factsVersion: review.factsVersion,
    facts: review.confirmedFacts,
    review: { ...review.input, source: hydratedSource },
    result: review.result,
    instructions: instructions.data,
  };
  try {
    await db.batch([
      lock(ownerId),
      guard(noActiveWork(data.project.id)),
      guard(noActiveDelivery(review.id)),
      guard(
        seoSourceCurrentSql(
          review.input.source,
          data.project.id,
          data.project.workspaceId,
        ),
      ),
      guard(
        sql`exists(select 1 from seo_reviews where id=${review.id}::uuid and status='ready' and facts_version=${review.factsVersion} and current_revision_number=${review.currentRevisionNumber} and facts_confirmed_at is not null)`,
      ),
      guard(
        sql`(select count(*) from seo_revisions where review_id=${review.id}::uuid)<30`,
      ),
      db.insert(backgroundJobs).values({
        id: sql`${jobId}::uuid`,
        projectId: data.project.id,
        workspaceId: data.project.workspaceId,
        kind: "repository_change",
        idempotencyKey: `seo-revision:${requestId}`,
        maxAttempts: 1,
      }),
      db.insert(seoRevisions).values({
        id,
        reviewId: review.id,
        projectId: data.project.id,
        workspaceId: data.project.workspaceId,
        jobId: sql`${jobId}::uuid`,
        requestId,
        number,
        factsVersion: review.factsVersion,
        input,
      }),
      db
        .update(seoReviews)
        .set({ currentRevisionNumber: number })
        .where(eq(seoReviews.id, review.id)),
    ]);
  } catch {
    const [duplicate] = await db
      .select({ id: seoRevisions.id })
      .from(seoRevisions)
      .where(
        and(
          eq(seoRevisions.projectId, data.project.id),
          eq(seoRevisions.requestId, requestId),
        ),
      )
      .limit(1);
    if (duplicate) return duplicate.id;
    throw new SeoError(
      "A draft could not start. Finish the active task, reload the current facts and try again.",
    );
  }
  await dispatchSeoWork("revision", id);
  return id;
}
export async function decideSeoRevision(
  ownerId: UserId,
  rawRevisionId: unknown,
  rawExpectedDigest: unknown,
  rawDecision: unknown,
  rawNotes: unknown = "",
) {
  const digest = parseDigest(rawExpectedDigest),
    decision = decisionSchema.safeParse(rawDecision),
    notes = notesSchema.safeParse(rawNotes);
  if (!decision.success || !notes.success)
    throw new SeoError(
      "Choose a valid draft decision and keep notes under 4000 characters.",
    );
  const data = await currentRevision(ownerId, rawRevisionId),
    { review, revision } = data;
  requireSource(review.input.source, data);
  requireCurrentRevision(review, revision);
  if (
    revision.digest !== digest ||
    !revision.result ||
    revision.result.digest !== digest
  )
    throw new SeoError(
      "This draft changed. Reload its exact files before making a decision.",
    );
  const [latest] = await db
    .select()
    .from(seoDecisions)
    .where(eq(seoDecisions.revisionId, revision.id))
    .orderBy(desc(seoDecisions.sequence))
    .limit(1);
  if (latest?.decision === decision.data && latest.digest === digest)
    return latest.id;
  if (
    latest &&
    (latest.decision === "reject" || latest.decision === "request_changes")
  )
    throw new SeoError(
      "Prepare a revised draft before making another decision on this change.",
    );
  if (
    decision.data === "approve" &&
    (!revision.result.checks.some((c) => c.required) ||
      revision.result.checks.some((c) => c.required && c.status !== "passed"))
  )
    throw new SeoError(
      "Resolve the required draft checks before approving GitHub delivery.",
    );
  const id = crypto.randomUUID();
  try {
    await db.batch([
      lock(ownerId),
      guard(noActiveDelivery(review.id)),
      guard(
        seoSourceCurrentSql(
          review.input.source,
          data.project.id,
          data.project.workspaceId,
        ),
      ),
      guard(revisionCurrentSql(revision)),
      guard(
        sql`exists(select 1 from seo_revisions where id=${revision.id}::uuid and status='ready' and digest=${digest})`,
      ),
      guard(
        sql`coalesce((select max(sequence) from seo_decisions where revision_id=${revision.id}::uuid),0)=${latest?.sequence ?? 0}`,
      ),
      db.insert(seoDecisions).values({
        id,
        revisionId: revision.id,
        projectId: data.project.id,
        workspaceId: data.project.workspaceId,
        ownerId,
        digest,
        decision: decision.data,
        notes: notes.data,
        sequence: (latest?.sequence ?? 0) + 1,
      }),
    ]);
  } catch {
    throw new SeoError(
      "The draft decision changed or delivery is in progress. Reload before deciding again.",
    );
  }
  return id;
}
function emptyRemote(revisionId: string): SeoDeliveryRemote {
  return {
    branch: `pedicule/seo-${revisionId}`,
    treeSha: null,
    commitSha: null,
    pullRequestNumber: null,
    pullRequestUrl: null,
    headSha: null,
  };
}
export async function startSeoDelivery(
  ownerId: UserId,
  rawRevisionId: unknown,
  rawExpectedDigest: unknown,
  rawRequestId: unknown,
) {
  configuredQueue();
  const requestId = parseId(rawRequestId),
    digest = parseDigest(rawExpectedDigest),
    data = await currentRevision(ownerId, rawRevisionId),
    { revision, review } = data;
  requireSource(review.input.source, data);
  requireCurrentRevision(review, revision);
  if (
    revision.digest !== digest ||
    !revision.result ||
    revision.result.digest !== digest
  )
    throw new SeoError("Reload the exact approved draft before delivery.");
  if (
    !revision.result.checks.some((c) => c.required) ||
    revision.result.checks.some((c) => c.required && c.status !== "passed")
  )
    throw new SeoError("Resolve the required draft checks before delivery.");
  const [approval] = await db
    .select()
    .from(seoDecisions)
    .where(eq(seoDecisions.revisionId, revision.id))
    .orderBy(desc(seoDecisions.sequence))
    .limit(1);
  if (
    !approval ||
    approval.decision !== "approve" ||
    approval.digest !== digest
  )
    throw new SeoError(
      "Approve this exact draft before creating its GitHub pull request.",
    );
  const [existing] = await db
    .select()
    .from(seoDeliveries)
    .where(eq(seoDeliveries.revisionId, revision.id))
    .limit(1);
  if (existing && existing.status !== "failed") return existing.id;
  const [priorRequest] = await db
    .select({ id: backgroundJobs.id })
    .from(backgroundJobs)
    .where(
      and(
        eq(backgroundJobs.projectId, data.project.id),
        eq(backgroundJobs.kind, "repository_change"),
        eq(backgroundJobs.idempotencyKey, `seo-delivery:${requestId}`),
      ),
    )
    .limit(1);
  if (priorRequest && existing) return existing.id;
  if (priorRequest)
    throw new SeoError(
      "This delivery request belongs to another draft. Reload and try again.",
    );
  const id = existing?.id ?? crypto.randomUUID(),
    jobId = crypto.randomUUID();
  const snapshot: SeoDeliverySnapshot = existing?.input ?? {
    policyVersion: review.input.skill.policyVersion,
    intake: review.input.intake,
    revisionId: revision.id,
    reviewId: review.id,
    approvalId: approval.id,
    digest,
    source: review.input.source,
    revision: revision.result,
    createdAt: new Date().toISOString(),
  };
  if (existing && existing.approvalId !== approval.id)
    throw new SeoError(
      "This failed delivery belongs to an earlier approval. Prepare a new revision before trying again.",
    );
  try {
    await db.batch([
      lock(ownerId),
      guard(noActiveWork(data.project.id)),
      guard(
        seoSourceCurrentSql(
          snapshot.source,
          data.project.id,
          data.project.workspaceId,
        ),
      ),
      guard(revisionCurrentSql(revision)),
      guard(approvedRevisionSql(revision, approval.id, digest)),
      guard(
        existing
          ? sql`exists(select 1 from seo_deliveries where id=${existing.id}::uuid and generation=${existing.generation} and status='failed')`
          : sql`not exists(select 1 from seo_deliveries where revision_id=${revision.id}::uuid)`,
      ),
      db.insert(backgroundJobs).values({
        id: sql`${jobId}::uuid`,
        projectId: data.project.id,
        workspaceId: data.project.workspaceId,
        kind: "repository_change",
        idempotencyKey: `seo-delivery:${requestId}`,
        maxAttempts: 1,
      }),
      existing
        ? db
            .update(seoDeliveries)
            .set({
              status: "queued",
              operation: "delivery",
              jobId: sql`${jobId}::uuid`,
              finishedAt: null,
              error: null,
              dispatchError: null,
            })
            .where(
              and(eq(seoDeliveries.id, id), eq(seoDeliveries.status, "failed")),
            )
        : db.insert(seoDeliveries).values({
            id,
            revisionId: revision.id,
            reviewId: review.id,
            projectId: data.project.id,
            workspaceId: data.project.workspaceId,
            approvalId: approval.id,
            jobId: sql`${jobId}::uuid`,
            requestId,
            digest,
            input: snapshot,
            remote: emptyRemote(revision.id),
          }),
    ]);
  } catch {
    const [duplicate] = await db
      .select({ id: seoDeliveries.id })
      .from(seoDeliveries)
      .where(eq(seoDeliveries.revisionId, revision.id))
      .limit(1);
    if (duplicate) return duplicate.id;
    throw new SeoError(
      "Delivery could not start. Finish the active task and reload the approved revision.",
    );
  }
  await dispatchSeoWork("delivery", id);
  return id;
}
export async function refreshSeoDelivery(
  ownerId: UserId,
  rawDeliveryId: unknown,
) {
  const data = await currentDelivery(ownerId, rawDeliveryId),
    { delivery } = data;
  if (delivery.status === "queued" || delivery.status === "running")
    return deliverySummary(delivery);
  if (delivery.outcomeUnknown)
    throw new SeoError(
      "Retry this delivery to reconcile its unconfirmed GitHub write before refreshing or verifying publication.",
    );
  if (!delivery.remote.pullRequestNumber)
    throw new SeoError("This delivery has not created a pull request yet.");
  if (!sourceMatches(delivery.input.source, data))
    throw new SeoError(
      "The website or repository connection changed. Review the original pull request in GitHub.",
    );
  let state;
  try {
    state = await refreshSeoPullRequest({
      ownerId,
      snapshot: delivery.input,
      remote: delivery.remote,
    });
  } catch {
    throw new SeoError(
      "GitHub status could not be refreshed. The saved delivery is unchanged. Try again.",
    );
  }
  const nextStatus = refreshedSeoDeliveryStatus({
    previous: delivery,
    current: state,
  });
  const result = await db.batch([
    lock(ownerId),
    db
      .update(seoDeliveries)
      .set({
        status: nextStatus,
        remote: state.remote,
        pullRequestState: state,
        generation: sql`${seoDeliveries.generation}+1`,
        error: null,
      })
      .where(
        and(
          eq(seoDeliveries.id, delivery.id),
          eq(seoDeliveries.generation, delivery.generation),
          eq(seoDeliveries.outcomeUnknown, false),
          sql`${seoDeliveries.status} not in ('queued','running')`,
          sql`not exists(select 1 from seo_sitemap_submissions where delivery_id=${delivery.id}::uuid and status in ('intent','unknown'))`,
        ),
      )
      .returning(),
  ]);
  return deliverySummary(result[1][0] ?? delivery);
}
export async function verifySeoPublication(
  ownerId: UserId,
  rawDeliveryId: unknown,
  rawRequestId: unknown,
) {
  configuredQueue();
  const requestId = parseId(rawRequestId),
    data = await currentDelivery(ownerId, rawDeliveryId),
    { delivery } = data;
  if (delivery.outcomeUnknown)
    throw new SeoError(
      "Retry this delivery to reconcile its unconfirmed GitHub write before refreshing or verifying publication.",
    );
  if (delivery.verificationRequestId === requestId) return delivery.id;
  if (delivery.status === "queued" || delivery.status === "running")
    return delivery.id;
  requireSource(delivery.input.source, data);
  const current = await currentRevision(ownerId, delivery.revisionId);
  requireCurrentRevision(current.review, current.revision);
  const [approval] = await db
    .select()
    .from(seoDecisions)
    .where(eq(seoDecisions.revisionId, delivery.revisionId))
    .orderBy(desc(seoDecisions.sequence))
    .limit(1);
  if (
    approval?.id !== delivery.approvalId ||
    approval.decision !== "approve" ||
    approval.digest !== delivery.digest
  )
    throw new SeoError("The approval for this delivery is no longer current.");
  if (
    !delivery.pullRequestState?.mergedCommitSha ||
    !["merged", "deployment_pending", "live_verified"].includes(
      delivery.status,
    ) ||
    delivery.remote.headSha !== delivery.remote.commitSha
  )
    throw new SeoError(
      "Refresh the approved pull request after it is merged before checking the live website.",
    );
  const jobId = crypto.randomUUID();
  try {
    await db.batch([
      lock(ownerId),
      guard(noActiveWork(data.project.id)),
      guard(
        seoSourceCurrentSql(
          delivery.input.source,
          data.project.id,
          data.project.workspaceId,
        ),
      ),
      guard(revisionCurrentSql(current.revision)),
      guard(
        approvedRevisionSql(
          current.revision,
          delivery.approvalId,
          delivery.digest,
        ),
      ),
      guard(
        sql`exists(select 1 from seo_deliveries where id=${delivery.id}::uuid and generation=${delivery.generation} and not outcome_unknown and status in ('merged','deployment_pending','live_verified'))`,
      ),
      db.insert(backgroundJobs).values({
        id: sql`${jobId}::uuid`,
        projectId: data.project.id,
        workspaceId: data.project.workspaceId,
        kind: "publication_check",
        idempotencyKey: `seo-verification:${requestId}`,
        maxAttempts: 1,
      }),
      db
        .update(seoDeliveries)
        .set({
          status: "queued",
          operation: "verification",
          jobId: sql`${jobId}::uuid`,
          verificationRequestId: requestId,
          finishedAt: null,
          error: null,
          dispatchError: null,
        })
        .where(
          and(
            eq(seoDeliveries.id, delivery.id),
            eq(seoDeliveries.generation, delivery.generation),
            eq(seoDeliveries.outcomeUnknown, false),
            sql`${seoDeliveries.status} not in ('queued','running')`,
            sql`not exists(select 1 from seo_sitemap_submissions where delivery_id=${delivery.id}::uuid and status in ('intent','unknown'))`,
          ),
        ),
    ]);
  } catch {
    throw new SeoError(
      "The live check could not start. Finish the active task and refresh the merged pull request first.",
    );
  }
  await dispatchSeoWork("verification", delivery.id);
  return delivery.id;
}
const workTables = {
  review: seoReviews,
  revision: seoRevisions,
  delivery: seoDeliveries,
  verification: seoDeliveries,
};
export async function dispatchSeoWork(kind: SeoWorkKind, id: string) {
  const table = workTables[kind];
  try {
    await enqueueSeoWork(kind, id);
    await db.execute(
      sql`update ${table} set dispatch_error=null where id=${id}::uuid and status='queued'`,
    );
  } catch {
    await db.execute(
      sql`update ${table} set dispatch_error='Saved and waiting for the SEO worker. You can return later.' where id=${id}::uuid and status='queued'`,
    );
  }
}
export async function assertSeoDeliveryCurrent(
  ownerId: UserId,
  deliveryId: string,
  generation: number,
) {
  const data = await currentDelivery(ownerId, deliveryId),
    { delivery } = data;
  requireSource(delivery.input.source, data);
  if (
    delivery.status !== "running" ||
    delivery.operation !== "delivery" ||
    delivery.generation !== generation
  )
    throw new SeoError("This delivery attempt is no longer active.");
  const current = await currentRevision(ownerId, delivery.revisionId);
  requireCurrentRevision(current.review, current.revision);
  const [approval] = await db
    .select()
    .from(seoDecisions)
    .where(eq(seoDecisions.revisionId, delivery.revisionId))
    .orderBy(desc(seoDecisions.sequence))
    .limit(1);
  if (
    approval?.id !== delivery.approvalId ||
    approval.decision !== "approve" ||
    approval.digest !== delivery.digest ||
    current.revision.digest !== delivery.digest
  )
    throw new SeoError(
      "The exact approval for this delivery is no longer current.",
    );
}
