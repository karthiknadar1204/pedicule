import { expect, spyOn, test } from "bun:test";
import { eq, sql } from "drizzle-orm";
import { db } from "../../src/db/client";
import {
  backgroundJobs,
  connections,
  projects,
  seoDecisions,
  seoDeliveries,
  seoReviews,
  seoRevisions,
  seoSitemapSubmissions,
  users,
  workspaces,
} from "../../src/db/schema";
import { parseUserId } from "../../src/lib/domain/ids";
import { saveWebsiteForOwner } from "../../src/lib/connections";
import { ConnectionError } from "../../src/lib/composio";
import {
  createSeoSitemapService,
  getSeoSitemapState,
} from "../../src/lib/seo/sitemap";
import type {
  SeoReviewInput,
  SeoReviewResult,
  SeoRevisionResult,
} from "../../src/lib/seo/types";
import type { safePublicFetch } from "../../src/lib/seo/network";

async function fixture() {
  const ownerId = parseUserId(`sitemap-${crypto.randomUUID()}`),
    workspaceId = crypto.randomUUID(),
    projectId = crypto.randomUUID();
  const rows = await db.batch([
    db.insert(users).values({
      id: ownerId,
      name: "Sitemap fixture",
      email: `${ownerId}@pedicule.test`,
    }),
    db.insert(workspaces).values({
      id: sql`${workspaceId}::uuid`,
      ownerId,
      name: "Sitemap fixture",
      onboardingStep: "questions",
    }),
    db
      .insert(projects)
      .values({
        id: sql`${projectId}::uuid`,
        workspaceId: sql`${workspaceId}::uuid`,
        name: "Acme",
        websiteUrl: "https://example.com/",
      })
      .returning(),
    db
      .insert(connections)
      .values({
        projectId: sql`${projectId}::uuid`,
        workspaceId: sql`${workspaceId}::uuid`,
        provider: "github",
        status: "ready",
        externalAccountId: `ca_${ownerId}`,
        resourceId: "acme/site",
        verifiedAt: new Date(),
      })
      .returning(),
    db
      .insert(connections)
      .values({
        projectId: sql`${projectId}::uuid`,
        workspaceId: sql`${workspaceId}::uuid`,
        provider: "google_search_console",
        status: "ready",
        externalAccountId: `ca_google_${ownerId}`,
        resourceId: "sc-domain:example.com",
        authMode: "management",
        verifiedAt: new Date(),
      })
      .returning(),
  ]);
  const project = rows[2][0],
    github = rows[3][0],
    google = rows[4][0];
  if (!project || !github?.externalAccountId || !github.resourceId || !google)
    throw Error("Missing fixture");
  const reviewId = crypto.randomUUID(),
    revisionId = crypto.randomUUID(),
    decisionId = crypto.randomUUID(),
    deliveryId = crypto.randomUUID(),
    reviewJob = crypto.randomUUID(),
    revisionJob = crypto.randomUUID(),
    deliveryJob = crypto.randomUUID(),
    digest = "e".repeat(64);
  const input: SeoReviewInput = {
    source: {
      websiteUrl: project.websiteUrl,
      countryCode: project.countryCode,
      languageCode: project.languageCode,
      github: {
        connectionId: github.id,
        connectionRevision: github.updatedAt.toISOString(),
        externalAccountId: github.externalAccountId,
        repository: github.resourceId,
      },
      repository: {
        repository: github.resourceId,
        defaultBranch: "main",
        baseSha: "a".repeat(40),
        treeSha: "b".repeat(40),
        files: [],
        truncated: false,
      },
    },
    skill: { version: "fixture", manifestHash: "c".repeat(64) },
    baseline: { monitoring: null, searchConsole: null },
  };
  const review: SeoReviewResult = {
    facts: [{ id: "fact", text: "Acme edits photos.", evidenceIds: ["home"] }],
    evidence: [
      {
        id: "home",
        kind: "website",
        title: "Acme",
        url: project.websiteUrl,
        observedAt: new Date().toISOString(),
        summary: "Public editing product.",
      },
    ],
    recommendation: {
      kind: "no_change",
      title: "Fixture",
      summary: "Stored fixture",
      evidenceIds: ["home"],
      limitations: [],
      reason: "Fixture.",
    },
    stages: [],
  };
  const revision: SeoRevisionResult = {
    title: "Editing guide",
    summary: "Explain editing.",
    files: [
      {
        path: "public/guide.md",
        before: null,
        after: "# Guide\nAcme edits photos.",
      },
    ],
    publicRoutes: [
      {
        htmlPath: "/guide",
        markdownPath: "/guide.md",
        expectedTexts: ["Acme edits photos."],
      },
    ],
    limitations: [],
    digest,
    diff: "+Acme edits photos.",
    checks: [
      {
        id: "checked",
        label: "Fixture static check",
        status: "passed",
        details: "Controlled fixture",
        required: true,
      },
    ],
    preview: {
      sourcePath: "public/guide.md",
      format: "markdown",
      content: "# Guide\nAcme edits photos.",
    },
  };
  await db.batch([
    db.insert(backgroundJobs).values([
      {
        id: sql`${reviewJob}::uuid`,
        projectId: project.id,
        workspaceId: project.workspaceId,
        kind: "seo_review",
        status: "succeeded",
        idempotencyKey: reviewJob,
        finishedAt: new Date(),
      },
      {
        id: sql`${revisionJob}::uuid`,
        projectId: project.id,
        workspaceId: project.workspaceId,
        kind: "repository_change",
        status: "succeeded",
        idempotencyKey: revisionJob,
        finishedAt: new Date(),
      },
      {
        id: sql`${deliveryJob}::uuid`,
        projectId: project.id,
        workspaceId: project.workspaceId,
        kind: "publication_check",
        status: "succeeded",
        idempotencyKey: deliveryJob,
        finishedAt: new Date(),
      },
    ]),
    db.insert(seoReviews).values({
      id: reviewId,
      projectId: project.id,
      workspaceId: project.workspaceId,
      connectionId: github.id,
      jobId: sql`${reviewJob}::uuid`,
      requestId: crypto.randomUUID(),
      status: "ready",
      input,
      result: review,
      confirmedFacts: review.facts,
      factsVersion: 1,
      factsConfirmedAt: new Date(),
      currentRevisionNumber: 1,
      finishedAt: new Date(),
    }),
    db.insert(seoRevisions).values({
      id: revisionId,
      reviewId,
      projectId: project.id,
      workspaceId: project.workspaceId,
      jobId: sql`${revisionJob}::uuid`,
      requestId: crypto.randomUUID(),
      number: 1,
      factsVersion: 1,
      status: "ready",
      input: {
        reviewId,
        number: 1,
        factsVersion: 1,
        facts: review.facts,
        review: input,
        result: review,
        instructions: "",
      },
      result: revision,
      digest,
      finishedAt: new Date(),
    }),
    db.insert(seoDecisions).values({
      id: decisionId,
      revisionId,
      projectId: project.id,
      workspaceId: project.workspaceId,
      ownerId,
      digest,
      decision: "approve",
      sequence: 1,
    }),
    db.insert(seoDeliveries).values({
      id: deliveryId,
      revisionId,
      reviewId,
      projectId: project.id,
      workspaceId: project.workspaceId,
      approvalId: decisionId,
      jobId: sql`${deliveryJob}::uuid`,
      requestId: crypto.randomUUID(),
      status: "live_verified",
      input: {
        revisionId,
        reviewId,
        approvalId: decisionId,
        digest,
        source: input.source,
        revision,
        createdAt: new Date().toISOString(),
      },
      digest,
      remote: {
        branch: "pedicule/fixture",
        treeSha: null,
        commitSha: null,
        pullRequestNumber: 1,
        pullRequestUrl: "https://github.com/acme/site/pull/1",
        headSha: "f".repeat(40),
      },
      publication: {
        verified: true,
        checkedAt: new Date().toISOString(),
        checks: revision.checks,
      },
      finishedAt: new Date(),
    }),
  ]);
  return {
    ownerId,
    project,
    github,
    google,
    deliveryId,
    revisionId,
    reviewId,
    digest,
    remove: () => db.delete(users).where(eq(users.id, ownerId)),
  };
}
async function requestFor(value: Awaited<ReturnType<typeof fixture>>) {
  const state = await getSeoSitemapState(value.ownerId, value.deliveryId);
  if (!state?.targetDigest) throw Error("Missing target approval");
  return {
    deliveryId: value.deliveryId,
    digest: value.digest,
    requestId: crypto.randomUUID(),
    targetDigest: state.targetDigest,
  };
}
const fetchPublic: typeof safePublicFetch = async (raw) => ({
  url: String(raw),
  status: 200,
  headers: { "content-type": "application/xml" },
  body: Buffer.from(
    "<urlset><url><loc>https://example.com/guide</loc></url></urlset>",
  ),
});
async function saved(deliveryId: string) {
  const [row] = await db
    .select()
    .from(seoSitemapSubmissions)
    .where(eq(seoSitemapSubmissions.deliveryId, deliveryId));
  if (!row) throw Error("Missing receipt");
  return row;
}

test("sitemap submission persists intent before PUT, binds the delivered digest, isolates owners and deduplicates", async () => {
  const value = await fixture();
  let writes = 0;
  const service = createSeoSitemapService({
    fetchPublic,
    managementConfigured: () => true,
    submit: async (_owner, url, source) => {
      writes++;
      const row = await saved(value.deliveryId);
      expect(row.status).toBe("intent");
      expect(row.sitemapUrl).toBe(url);
      expect(row.source.connectionId).toBe(source?.connectionId);
      return { siteUrl: "sc-domain:example.com", sitemapUrl: url };
    },
  });
  const request = await requestFor(value);
  try {
    expect(
      await getSeoSitemapState(
        parseUserId(`other-${crypto.randomUUID()}`),
        value.deliveryId,
      ),
    ).toBeNull();
    await expect(
      service.submit(parseUserId(`other-${crypto.randomUUID()}`), request),
    ).rejects.toThrow("workspace");
    await expect(
      service.submit(value.ownerId, { ...request, digest: "d".repeat(64) }),
    ).rejects.toThrow("exact delivered");
    await expect(
      service.submit(value.ownerId, {
        ...request,
        targetDigest: "d".repeat(64),
      }),
    ).rejects.toThrow("Google account selection changed");
    const ids = await Promise.all([
      service.submit(value.ownerId, request),
      service.submit(value.ownerId, request),
    ]);
    expect(new Set(ids).size).toBe(1);
    expect(writes).toBe(1);
    expect((await saved(value.deliveryId)).status).toBe("submitted");
    await service.submit(value.ownerId, {
      ...request,
      requestId: crypto.randomUUID(),
    });
    expect(writes).toBe(1);
  } finally {
    await value.remove();
  }
}, 30000);

test("unknown sitemap outcomes never replay PUT, lock context, and reconcile only a newer Google receipt", async () => {
  const value = await fixture();
  let writes = 0,
    newer = false;
  const service = createSeoSitemapService({
    fetchPublic,
    managementConfigured: () => true,
    submit: async () => {
      writes++;
      throw Error("Disconnected after upstream acceptance");
    },
    read: async (_owner, url) => ({
      path: String(url),
      lastSubmitted: newer
        ? new Date(Date.now() + 1000).toISOString()
        : "2020-01-01T00:00:00Z",
    }),
  });
  const request = await requestFor(value);
  try {
    await service.submit(value.ownerId, request);
    expect((await saved(value.deliveryId)).status).toBe("unknown");
    await service.submit(value.ownerId, {
      ...request,
      requestId: crypto.randomUUID(),
    });
    expect(writes).toBe(1);
    await expect(
      saveWebsiteForOwner(
        value.ownerId,
        "https://different.example.com/",
        "Different",
      ),
    ).rejects.toBeInstanceOf(ConnectionError);
    await service.reconcile(value.ownerId, value.deliveryId);
    expect((await saved(value.deliveryId)).status).toBe("unknown");
    newer = true;
    await service.reconcile(value.ownerId, value.deliveryId);
    expect((await saved(value.deliveryId)).status).toBe("submitted");
    expect(writes).toBe(1);
  } finally {
    await value.remove();
  }
}, 30000);

test("unverified delivery, withdrawn approval, reporting-only access and changed context prevent all sitemap writes", async () => {
  const value = await fixture();
  let writes = 0;
  const service = createSeoSitemapService({
    fetchPublic,
    managementConfigured: () => true,
    submit: async (_owner, url) => {
      writes++;
      return { siteUrl: "sc-domain:example.com", sitemapUrl: url };
    },
  });
  const request = await requestFor(value);
  try {
    await db
      .update(seoDeliveries)
      .set({ status: "merged", publication: null })
      .where(eq(seoDeliveries.id, value.deliveryId));
    await expect(service.submit(value.ownerId, request)).rejects.toThrow(
      "approved delivery",
    );
    await db
      .update(seoDeliveries)
      .set({
        status: "live_verified",
        publication: {
          verified: true,
          checkedAt: new Date().toISOString(),
          checks: [],
        },
      })
      .where(eq(seoDeliveries.id, value.deliveryId));
    await db
      .update(connections)
      .set({ authMode: "reporting" })
      .where(eq(connections.id, value.google.id));
    await expect(service.submit(value.ownerId, request)).rejects.toThrow(
      "management",
    );
    await db
      .update(connections)
      .set({ authMode: "management" })
      .where(eq(connections.id, value.google.id));
    await db.insert(seoDecisions).values({
      revisionId: value.revisionId,
      projectId: value.project.id,
      workspaceId: value.project.workspaceId,
      ownerId: value.ownerId,
      digest: value.digest,
      decision: "reject",
      sequence: 2,
    });
    await expect(service.submit(value.ownerId, request)).rejects.toThrow(
      "approved delivery",
    );
    expect(writes).toBe(0);
    expect(
      await db
        .select()
        .from(seoSitemapSubmissions)
        .where(eq(seoSitemapSubmissions.deliveryId, value.deliveryId)),
    ).toHaveLength(0);
  } finally {
    await value.remove();
  }
}, 30000);

test("a definitive provider rejection stops without retry and source changes after dispatch remain unknown", async () => {
  const a = await fixture(),
    b = await fixture();
  try {
    const rejected = createSeoSitemapService({
      fetchPublic,
      managementConfigured: () => true,
      submit: async () => {
        throw new ConnectionError("insufficient_grant");
      },
    });
    await rejected.submit(a.ownerId, await requestFor(a));
    expect((await saved(a.deliveryId)).status).toBe("failed");
    const changed = createSeoSitemapService({
      fetchPublic,
      managementConfigured: () => true,
      submit: async (_owner, url) => {
        await db
          .update(projects)
          .set({ websiteUrl: "https://different.example.com/" })
          .where(eq(projects.id, b.project.id));
        return { siteUrl: "sc-domain:example.com", sitemapUrl: url };
      },
    });
    await changed.submit(b.ownerId, await requestFor(b));
    expect((await saved(b.deliveryId)).status).toBe("unknown");
  } finally {
    await a.remove();
    await b.remove();
  }
}, 30000);

test("a committed intent survives a lost database acknowledgement without losing the authorized submission", async () => {
  const value = await fixture();
  let writes = 0;
  const service = createSeoSitemapService({
    fetchPublic,
    managementConfigured: () => true,
    submit: async (_owner, url) => {
      writes++;
      expect((await saved(value.deliveryId)).status).toBe("intent");
      return { siteUrl: "sc-domain:example.com", sitemapUrl: url };
    },
  });
  const realBatch = db.batch.bind(db);
  const batchSpy = spyOn(db, "batch").mockImplementationOnce(
    async (queries) => {
      await realBatch(queries);
      throw Error("Database acknowledgement lost");
    },
  );
  try {
    await service.submit(value.ownerId, await requestFor(value));
    expect(writes).toBe(1);
    expect((await saved(value.deliveryId)).status).toBe("submitted");
  } finally {
    batchSpy.mockRestore();
    await value.remove();
  }
}, 30000);

test("an owner can close an unknown sitemap outcome after Google access is revoked without resubmitting", async () => {
  const value = await fixture();
  let writes = 0,
    reads = 0;
  const service = createSeoSitemapService({
    fetchPublic,
    managementConfigured: () => true,
    submit: async () => {
      writes++;
      throw Error("Disconnected after upstream acceptance");
    },
    read: async () => {
      reads++;
      throw new ConnectionError("connection_revoked");
    },
  });
  const request = await requestFor(value);
  try {
    await service.submit(value.ownerId, request);
    const original = await saved(value.deliveryId);
    expect(original.status).toBe("unknown");
    await service.reconcile(value.ownerId, value.deliveryId);
    expect(reads).toBe(1);
    expect((await saved(value.deliveryId)).status).toBe("unknown");
    await expect(
      saveWebsiteForOwner(
        value.ownerId,
        "https://different.example.com/",
        "Different",
      ),
    ).rejects.toBeInstanceOf(ConnectionError);
    const state = await getSeoSitemapState(value.ownerId, value.deliveryId);
    if (!state?.receipt) throw Error("Missing saved receipt");
    const resolution = {
      deliveryId: value.deliveryId,
      receiptId: state.receipt.id,
      targetDigest: state.receipt.recoveryTargetDigest,
      acknowledgement: "stop_recovery_without_resubmitting",
    };
    await expect(
      service.closeUnknown(
        parseUserId(`other-${crypto.randomUUID()}`),
        resolution,
      ),
    ).rejects.toThrow("workspace");
    await expect(
      service.closeUnknown(value.ownerId, {
        ...resolution,
        acknowledgement: null,
      }),
    ).rejects.toThrow();
    await expect(
      service.closeUnknown(value.ownerId, {
        ...resolution,
        targetDigest: "0".repeat(64),
      }),
    ).rejects.toThrow("exact saved");
    await expect(
      service.closeUnknown(value.ownerId, {
        ...resolution,
        receiptId: crypto.randomUUID(),
      }),
    ).rejects.toThrow("workspace");
    expect((await saved(value.deliveryId)).status).toBe("unknown");
    expect(await service.closeUnknown(value.ownerId, resolution)).toBe(
      original.id,
    );
    const closed = await saved(value.deliveryId);
    expect(closed.status).toBe("closed_unknown");
    expect(closed.completedAt).toBeInstanceOf(Date);
    expect(closed.source).toEqual(original.source);
    expect(closed.sitemapUrl).toBe(original.sitemapUrl);
    expect(closed.requestId).toBe(original.requestId);
    expect(closed.digest).toBe(original.digest);
    expect(closed.error).toContain("No matching Google submission");
    expect(closed.receipt).toEqual(original.receipt);
    expect(closed.requestedAt).toEqual(original.requestedAt);
    await service.closeUnknown(value.ownerId, resolution);
    expect((await saved(value.deliveryId)).completedAt).toEqual(
      closed.completedAt,
    );
    await saveWebsiteForOwner(
      value.ownerId,
      "https://different.example.com/",
      "Different",
    );
    expect(await service.reconcile(value.ownerId, value.deliveryId)).toBe(
      original.id,
    );
    expect(
      await service.submit(value.ownerId, {
        ...request,
        requestId: crypto.randomUUID(),
      }),
    ).toBe(original.id);
    expect(reads).toBe(1);
    expect(writes).toBe(1);
  } finally {
    await value.remove();
  }
}, 30000);

test("an in-flight sitemap intent cannot be closed as an unknown outcome", async () => {
  const value = await fixture();
  const service = createSeoSitemapService({
    fetchPublic,
    managementConfigured: () => true,
    submit: async (_owner, url) => {
      const state = await getSeoSitemapState(value.ownerId, value.deliveryId);
      if (!state?.receipt) throw Error("Missing saved intent");
      await expect(
        service.closeUnknown(value.ownerId, {
          deliveryId: value.deliveryId,
          receiptId: state.receipt.id,
          targetDigest: state.receipt.recoveryTargetDigest,
          acknowledgement: "stop_recovery_without_resubmitting",
        }),
      ).rejects.toThrow("unknown outcome");
      expect((await saved(value.deliveryId)).status).toBe("intent");
      return { siteUrl: "sc-domain:example.com", sitemapUrl: url };
    },
  });
  try {
    await service.submit(value.ownerId, await requestFor(value));
    expect((await saved(value.deliveryId)).status).toBe("submitted");
  } finally {
    await value.remove();
  }
}, 30000);

test("an expired intent with lost source access becomes an owner-resolvable unknown", async () => {
  const value = await fixture();
  let reads = 0,
    writes = 0;
  const service = createSeoSitemapService({
    fetchPublic,
    managementConfigured: () => true,
    submit: async () => {
      writes++;
      throw Error("Unknown transport outcome");
    },
    read: async () => {
      reads++;
      throw new ConnectionError("connection_revoked");
    },
  });
  try {
    await service.submit(value.ownerId, await requestFor(value));
    await db
      .update(seoSitemapSubmissions)
      .set({ status: "intent", requestedAt: new Date(Date.now() - 120000) })
      .where(eq(seoSitemapSubmissions.deliveryId, value.deliveryId));
    await db
      .update(connections)
      .set({ status: "needs_attention" })
      .where(eq(connections.id, value.google.id));
    await service.reconcile(value.ownerId, value.deliveryId);
    expect((await saved(value.deliveryId)).status).toBe("unknown");
    const state = await getSeoSitemapState(value.ownerId, value.deliveryId);
    if (!state?.receipt) throw Error("Missing receipt");
    await service.closeUnknown(value.ownerId, {
      deliveryId: value.deliveryId,
      receiptId: state.receipt.id,
      targetDigest: state.receipt.recoveryTargetDigest,
      acknowledgement: "stop_recovery_without_resubmitting",
    });
    expect((await saved(value.deliveryId)).status).toBe("closed_unknown");
    expect(writes).toBe(1);
    expect(reads).toBe(0);
  } finally {
    await value.remove();
  }
}, 30000);
