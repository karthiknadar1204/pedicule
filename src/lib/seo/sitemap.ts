import "server-only";
import { createHash } from "node:crypto";
import { and, eq, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import {
  seoDeliveries,
  seoReviews,
  seoRevisions,
  seoSitemapSubmissions,
  workspaces,
} from "@/db/schema";
import { getOnboardingData } from "@/lib/connections";
import { ConnectionError } from "@/lib/composio";
import type { UserId } from "@/lib/domain/ids";
import { canonicalSitemapUrl } from "@/lib/search-console/query";
import {
  getSearchConsoleSitemapForOwner,
  submitSearchConsoleSitemapForOwner,
} from "@/lib/search-console/operations";
import { safePublicFetch } from "./network";
import { seoSourceCurrentSql } from "./service";
import {
  SeoSitemapError,
  seoSitemapReceiptMatches,
  verifyLiveSeoSitemap,
} from "./sitemap-policy";
export { SeoSitemapError } from "./sitemap-policy";
type Submission = typeof seoSitemapSubmissions.$inferSelect;
type Source = Submission["source"];
const idSchema = z.uuid(),
  digestSchema = z.string().regex(/^[a-f0-9]{64}$/);
async function deliveryContext(ownerId: UserId, id: string) {
  const [row] = await db
    .select({
      delivery: seoDeliveries,
      review: seoReviews,
      revision: seoRevisions,
    })
    .from(seoDeliveries)
    .innerJoin(workspaces, eq(workspaces.id, seoDeliveries.workspaceId))
    .innerJoin(seoReviews, eq(seoReviews.id, seoDeliveries.reviewId))
    .innerJoin(seoRevisions, eq(seoRevisions.id, seoDeliveries.revisionId))
    .where(and(eq(seoDeliveries.id, id), eq(workspaces.ownerId, ownerId)))
    .limit(1);
  if (!row) throw new SeoSitemapError("Choose a delivery in your workspace.");
  return row;
}
type Context = Awaited<ReturnType<typeof deliveryContext>>;
function approvedLiveSql({ delivery, revision, review }: Context) {
  return sql`exists(select 1 from seo_deliveries d join seo_revisions r on r.id=d.revision_id join seo_reviews v on v.id=d.review_id
    where d.id=${delivery.id}::uuid and d.status='live_verified' and not d.outcome_unknown and d.publication->>'verified'='true'
    and d.digest=${delivery.digest} and d.input->>'digest'=${delivery.digest} and r.digest=d.digest and r.result->>'digest'=d.digest
    and r.status='ready' and r.facts_version=v.facts_version and r.number=v.current_revision_number and r.id=${revision.id}::uuid and v.id=${review.id}::uuid
    and exists(select 1 from seo_decisions a where a.id=d.approval_id and a.revision_id=r.id and a.decision='approve' and a.digest=d.digest and a.sequence=(select max(sequence) from seo_decisions where revision_id=r.id)))
    and ${seoSourceCurrentSql(delivery.input.source, delivery.projectId, delivery.workspaceId)}`;
}
function googleSourceSql(source: Source, context: Context) {
  return sql`exists(select 1 from connections c join projects p on p.id=c.project_id and p.workspace_id=c.workspace_id where c.id=${source.connectionId}::uuid and c.project_id=${context.delivery.projectId}::uuid and c.workspace_id=${context.delivery.workspaceId}::uuid and c.provider='google_search_console' and c.status='ready' and c.verified_at is not null and c.auth_mode=${source.authMode} and c.external_account_id=${source.externalAccountId} and c.resource_id=${source.siteUrl} and date_trunc('milliseconds',c.updated_at)=${source.connectionRevision}::timestamptz and p.website_url=${source.websiteUrl} and p.status<>'archived')`;
}
async function assertCurrent(context: Context, source?: Source) {
  const result = await db.execute(
    sql`select 1 where ${approvedLiveSql(context)} ${source ? sql`and ${googleSourceSql(source, context)}` : sql``}`,
  );
  if (!result.rows.length)
    throw new SeoSitemapError(
      "The approved delivery or selected website account changed. Refresh the revision before continuing.",
    );
}
async function reportingSource(
  ownerId: UserId,
  context: Context,
): Promise<Source> {
  const data = await getOnboardingData(ownerId),
    connection = data.connections.find(
      (c) => c.provider === "google_search_console",
    );
  if (
    !data.project ||
    data.project.id !== context.delivery.projectId ||
    !connection ||
    connection.status !== "ready" ||
    !connection.verifiedAt ||
    !connection.externalAccountId ||
    !connection.resourceId
  )
    throw new SeoSitemapError(
      "Connect and verify Search Console for this website before submitting its sitemap.",
    );
  return {
    websiteUrl: data.project.websiteUrl,
    connectionId: connection.id,
    externalAccountId: connection.externalAccountId,
    connectionRevision: connection.updatedAt.toISOString(),
    siteUrl: connection.resourceId,
    authMode: connection.authMode,
  };
}
function candidateUrl(context: Context, source: Source) {
  const intake = context.delivery.input.intake ?? context.review.input.intake,
    captured = intake?.publicInventory.find(
      (entry) =>
        entry.kind === "sitemap" &&
        entry.outcome === "captured" &&
        entry.status === 200,
    );
  try {
    return canonicalSitemapUrl(
      captured?.finalUrl ??
        captured?.url ??
        new URL("/sitemap.xml", intake?.canonicalOrigin ?? source.websiteUrl)
          .href,
      source.websiteUrl,
      source.siteUrl,
    );
  } catch {
    throw new SeoSitemapError(
      "The captured canonical sitemap is outside this website or Search Console property. Inspect the site and select its matching property.",
    );
  }
}
function savedTargetDigest(
  target: Pick<Submission, "deliveryId" | "digest" | "source" | "sitemapUrl">,
) {
  const { source } = target;
  return createHash("sha256")
    .update(
      JSON.stringify({
        deliveryId: target.deliveryId,
        digest: target.digest,
        source: {
          websiteUrl: source.websiteUrl,
          connectionId: source.connectionId,
          externalAccountId: source.externalAccountId,
          connectionRevision: source.connectionRevision,
          siteUrl: source.siteUrl,
          authMode: source.authMode,
        },
        sitemapUrl: target.sitemapUrl,
      }),
    )
    .digest("hex");
}
function targetDigest(context: Context, source: Source, sitemapUrl: string) {
  return savedTargetDigest({
    deliveryId: context.delivery.id,
    digest: context.delivery.digest,
    source,
    sitemapUrl,
  });
}
async function receiptFor(ownerId: UserId, deliveryId: string) {
  const [row] = await db
    .select({ receipt: seoSitemapSubmissions })
    .from(seoSitemapSubmissions)
    .innerJoin(workspaces, eq(workspaces.id, seoSitemapSubmissions.workspaceId))
    .where(
      and(
        eq(workspaces.ownerId, ownerId),
        eq(seoSitemapSubmissions.deliveryId, deliveryId),
      ),
    )
    .limit(1);
  return row?.receipt ?? null;
}
function receiptSummary(receipt: Submission | null) {
  return receipt
    ? {
        id: receipt.id,
        status: receipt.status,
        sitemapUrl: receipt.sitemapUrl,
        siteUrl: receipt.source.siteUrl,
        recoveryTargetDigest: savedTargetDigest(receipt),
        requestedAt: receipt.requestedAt.toISOString(),
        completedAt: receipt.completedAt?.toISOString() ?? null,
        error: receipt.error,
        lastSubmitted: receipt.receipt?.lastSubmitted ?? null,
      }
    : null;
}
export async function getSeoSitemapState(
  ownerId: UserId,
  rawDeliveryId: unknown,
) {
  const id = idSchema.safeParse(rawDeliveryId);
  if (!id.success) return null;
  let context: Context;
  try {
    context = await deliveryContext(ownerId, id.data);
  } catch (error) {
    if (error instanceof SeoSitemapError) return null;
    throw error;
  }
  const receipt = await receiptFor(ownerId, id.data);
  try {
    await assertCurrent(context);
    const source = await reportingSource(ownerId, context),
      sitemapUrl = candidateUrl(context, source);
    return {
      eligible: true,
      reason: null,
      sitemapUrl: receipt?.sitemapUrl ?? sitemapUrl,
      siteUrl: receipt?.source.siteUrl ?? source.siteUrl,
      targetDigest: targetDigest(context, source, sitemapUrl),
      managementReady:
        source.authMode === "management" &&
        Boolean(process.env.COMPOSIO_SEARCH_CONSOLE_MANAGEMENT_AUTH_CONFIG_ID),
      receipt: receiptSummary(receipt),
    };
  } catch (error) {
    if (!(error instanceof SeoSitemapError)) throw error;
    return {
      eligible: false,
      reason: error.message,
      sitemapUrl: receipt?.sitemapUrl ?? null,
      siteUrl: receipt?.source.siteUrl ?? null,
      targetDigest: null,
      managementReady: false,
      receipt: receiptSummary(receipt),
    };
  }
}
type Dependencies = {
  fetchPublic: typeof safePublicFetch;
  submit: (
    ownerId: UserId,
    sitemapUrl: string,
    source: Source,
  ) => ReturnType<typeof submitSearchConsoleSitemapForOwner>;
  read: (
    ownerId: UserId,
    sitemapUrl: string,
    source: Source,
  ) => ReturnType<typeof getSearchConsoleSitemapForOwner>;
  managementConfigured: () => boolean;
};
function guard(condition: SQL) {
  return db.execute(sql`select 1/(case when ${condition} then 1 else 0 end)`);
}
export function createSeoSitemapService(overrides: Partial<Dependencies> = {}) {
  const deps: Dependencies = {
    fetchPublic: safePublicFetch,
    submit: submitSearchConsoleSitemapForOwner,
    read: getSearchConsoleSitemapForOwner,
    managementConfigured: () =>
      Boolean(process.env.COMPOSIO_SEARCH_CONSOLE_MANAGEMENT_AUTH_CONFIG_ID),
    ...overrides,
  };
  return {
    async submit(
      ownerId: UserId,
      raw: {
        deliveryId: unknown;
        digest: unknown;
        requestId: unknown;
        targetDigest: unknown;
      },
    ) {
      const id = idSchema.parse(raw.deliveryId),
        digest = digestSchema.parse(raw.digest),
        requestId = idSchema.parse(raw.requestId),
        expectedTarget = digestSchema.parse(raw.targetDigest);
      const context = await deliveryContext(ownerId, id),
        prior = await receiptFor(ownerId, id);
      if (prior) {
        if (prior.digest !== digest)
          throw new SeoSitemapError(
            "Reload the exact delivered revision before continuing.",
          );
        return prior.id;
      }
      if (context.delivery.digest !== digest)
        throw new SeoSitemapError(
          "Reload the exact delivered revision before continuing.",
        );
      await assertCurrent(context);
      const source = await reportingSource(ownerId, context);
      if (source.authMode !== "management" || !deps.managementConfigured())
        throw new SeoSitemapError(
          "Sitemap submission needs the optional Google management connection. You can submit the sitemap manually in Search Console instead.",
        );
      const sitemapUrl = candidateUrl(context, source);
      if (expectedTarget !== targetDigest(context, source, sitemapUrl))
        throw new SeoSitemapError(
          "The sitemap URL or Google account selection changed. Reload and approve the displayed sitemap again.",
        );
      try {
        await verifyLiveSeoSitemap({
          source,
          sitemapUrl,
          routes: context.delivery.input.revision.publicRoutes,
          fetchPublic: deps.fetchPublic,
        });
      } catch (error) {
        if (error instanceof SeoSitemapError) throw error;
        throw new SeoSitemapError(
          "The live sitemap could not be verified securely. Check its canonical URL and published XML before submitting it.",
        );
      }
      const receiptId = crypto.randomUUID(),
        requestedAt = new Date();
      try {
        await db.batch([
          db.execute(sql`select pg_advisory_xact_lock(hashtext(${ownerId}))`),
          guard(
            sql`${approvedLiveSql(context)} and ${googleSourceSql(source, context)} and not exists(select 1 from seo_sitemap_submissions where project_id=${context.delivery.projectId}::uuid and status in ('intent','unknown'))`,
          ),
          db.insert(seoSitemapSubmissions).values({
            id: receiptId,
            deliveryId: id,
            projectId: context.delivery.projectId,
            workspaceId: context.delivery.workspaceId,
            requestId,
            source,
            digest,
            sitemapUrl,
            status: "intent",
            requestedAt,
          }),
        ]);
      } catch (error) {
        const saved = await receiptFor(ownerId, id);
        if (!saved)
          throw new SeoSitemapError(
            "The sitemap request could not be saved. Reload the current delivery before trying again.",
            { cause: error },
          );
        if (
          saved.id !== receiptId ||
          saved.requestId !== requestId ||
          saved.status !== "intent"
        )
          return saved.id;
      }
      let dispatched = false;
      try {
        await assertCurrent(context, source);
        dispatched = true;
        await deps.submit(ownerId, sitemapUrl, source);
        await assertCurrent(context, source);
        await db
          .update(seoSitemapSubmissions)
          .set({
            status: "submitted",
            completedAt: new Date(),
            receipt: { path: sitemapUrl },
            error: null,
          })
          .where(
            and(
              eq(seoSitemapSubmissions.id, receiptId),
              eq(seoSitemapSubmissions.status, "intent"),
            ),
          );
      } catch (error) {
        const rejected =
            error instanceof ConnectionError &&
            [
              "connection_revoked",
              "insufficient_grant",
              "resource_unavailable",
              "management_authorization_required",
              "property_mismatch",
              "source_changed",
              "not_configured",
            ].includes(error.code),
          beforeDispatch = !dispatched;
        await db
          .update(seoSitemapSubmissions)
          .set({
            status: rejected || beforeDispatch ? "failed" : "unknown",
            completedAt: rejected || beforeDispatch ? new Date() : null,
            error:
              rejected || beforeDispatch
                ? "Google did not accept this request. Check access or submit the sitemap manually."
                : "Google may have accepted this request. Check its saved status before doing anything else; it will not be sent again automatically.",
          })
          .where(
            and(
              eq(seoSitemapSubmissions.id, receiptId),
              eq(seoSitemapSubmissions.status, "intent"),
            ),
          );
      }
      return receiptId;
    },
    async closeUnknown(
      ownerId: UserId,
      raw: {
        deliveryId: unknown;
        receiptId: unknown;
        targetDigest: unknown;
        acknowledgement: unknown;
      },
    ) {
      const id = idSchema.parse(raw.deliveryId),
        receiptId = idSchema.parse(raw.receiptId),
        expectedTarget = digestSchema.parse(raw.targetDigest);
      z.literal("stop_recovery_without_resubmitting").parse(
        raw.acknowledgement,
      );
      const receipt = await receiptFor(ownerId, id);
      if (!receipt || receipt.id !== receiptId)
        throw new SeoSitemapError(
          "Choose a saved sitemap request in your workspace.",
        );
      if (expectedTarget !== savedTargetDigest(receipt))
        throw new SeoSitemapError(
          "Reload the exact saved sitemap request before stopping recovery.",
        );
      if (receipt.status === "closed_unknown") return receipt.id;
      if (receipt.status !== "unknown")
        throw new SeoSitemapError(
          "Only a saved request with an unknown outcome can stop recovery. Wait for an active request to finish.",
        );
      const [, changed] = await db.batch([
        db.execute(sql`select pg_advisory_xact_lock(hashtext(${ownerId}))`),
        db
          .update(seoSitemapSubmissions)
          .set({ status: "closed_unknown", completedAt: new Date() })
          .where(
            and(
              eq(seoSitemapSubmissions.id, receipt.id),
              eq(seoSitemapSubmissions.workspaceId, receipt.workspaceId),
              eq(seoSitemapSubmissions.status, "unknown"),
              eq(seoSitemapSubmissions.requestId, receipt.requestId),
              eq(seoSitemapSubmissions.digest, receipt.digest),
              eq(seoSitemapSubmissions.sitemapUrl, receipt.sitemapUrl),
            ),
          )
          .returning({ id: seoSitemapSubmissions.id }),
      ]);
      if (!changed[0]) {
        const current = await receiptFor(ownerId, id);
        if (
          current?.id === receipt.id &&
          current.status === "closed_unknown" &&
          savedTargetDigest(current) === expectedTarget
        )
          return current.id;
        throw new SeoSitemapError(
          "The sitemap request changed. Reload its saved status before continuing.",
        );
      }
      return receipt.id;
    },
    async reconcile(ownerId: UserId, rawDeliveryId: unknown) {
      const id = idSchema.parse(rawDeliveryId),
        context = await deliveryContext(ownerId, id),
        receipt = await receiptFor(ownerId, id);
      if (!receipt)
        throw new SeoSitemapError(
          "No saved sitemap request exists for this delivery.",
        );
      if (["submitted", "failed", "closed_unknown"].includes(receipt.status))
        return receipt.id;
      if (
        receipt.status === "intent" &&
        Date.now() - receipt.requestedAt.getTime() < 60_000
      )
        throw new SeoSitemapError(
          "The sitemap request is still in progress. Wait a minute before checking its status.",
        );
      try {
        await assertCurrent(context, receipt.source);
        const result = await deps.read(
          ownerId,
          receipt.sitemapUrl,
          receipt.source,
        );
        if (
          seoSitemapReceiptMatches({
            receipt: result,
            sitemapUrl: receipt.sitemapUrl,
            requestedAt: receipt.requestedAt,
          })
        ) {
          await db
            .update(seoSitemapSubmissions)
            .set({
              status: "submitted",
              completedAt: new Date(),
              receipt: {
                path: result.path,
                ...(result.lastSubmitted
                  ? { lastSubmitted: result.lastSubmitted }
                  : {}),
              },
              error: null,
            })
            .where(
              and(
                eq(seoSitemapSubmissions.id, receipt.id),
                sql`${seoSitemapSubmissions.status} in ('intent','unknown')`,
              ),
            );
          return receipt.id;
        }
      } catch {}
      await db
        .update(seoSitemapSubmissions)
        .set({
          status: "unknown",
          completedAt: null,
          error:
            "No matching Google submission timestamp was confirmed. The original request will not be sent again. Check the sitemap in Search Console.",
        })
        .where(
          and(
            eq(seoSitemapSubmissions.id, receipt.id),
            sql`${seoSitemapSubmissions.status} in ('intent','unknown')`,
          ),
        );
      return receipt.id;
    },
  };
}
const service = createSeoSitemapService();
export const submitSeoSitemapForOwner = service.submit;
export const reconcileSeoSitemapForOwner = service.reconcile;

export const closeUnknownSeoSitemapForOwner = service.closeUnknown;
