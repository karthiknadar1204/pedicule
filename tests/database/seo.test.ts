import { afterAll, afterEach, expect, spyOn, test } from "bun:test";
import { and, eq, sql } from "drizzle-orm";
import { db } from "../../src/db/client";
import {
  backgroundJobs,
  connections,
  monitoringUsage,
  projects,
  seoDecisions,
  seoDeliveries,
  seoReviews,
  seoIntakes,
  seoRevisions,
  users,
  workspaces,
} from "../../src/db/schema";
import { parseUserId } from "../../src/lib/domain/ids";
import { closeSeoQueue } from "../../src/queue/seo";
import {
  SeoError,
  assertSeoDeliveryCurrent,
  confirmSeoFacts,
  decideSeoRevision,
  getSeoReview,
  getSeoRevision,
  getSeoWorkspace,
  getSeoWorkStatus,
  prepareSeoRevision,
  refreshSeoDelivery,
  retrySeoReview,
  startSeoDelivery,
  startSeoReview,
  verifySeoPublication,
} from "../../src/lib/seo/service";
import {
  failSeoWork,
  finishSeoDelivery,
  publishSeoReview,
  publishSeoRevision,
  saveSeoDeliveryProgress,
  markSeoDeliveryIntent,
  startSeoJob,
} from "../../src/lib/seo/runner";
import { seoRevisionDigest } from "../../src/lib/seo/github";
import {
  createSeoJournal,
  getSeoActivity,
  SeoActivityError,
} from "../../src/lib/seo/activity";
import {
  createSeoIntakeCheckpoint,
  snapshotSeoIntake,
} from "../../src/lib/seo/intake";
import { intakeDigest } from "../../src/lib/seo/intake-service";
import { seoSourceCurrentSql } from "../../src/lib/seo/service";
import {
  saveWebsiteForOwner,
  selectResourceForOwner,
  refreshProviderForOwner,
} from "../../src/lib/connections";
import { ConnectionError } from "../../src/lib/composio";
import type {
  SeoDeliveryRemote,
  SeoReviewInput,
  SeoReviewResult,
  SeoRevisionResult,
} from "../../src/lib/seo/types";

const baseSha = "a".repeat(40),
  treeSha = "b".repeat(40);
let fetchSpy: ReturnType<typeof spyOn<typeof globalThis, "fetch">> | undefined;
afterEach(() => {
  fetchSpy?.mockRestore();
  fetchSpy = undefined;
});
afterAll(closeSeoQueue);
async function fixture() {
  const ownerId = parseUserId(`seo-${crypto.randomUUID()}`),
    workspaceId = crypto.randomUUID(),
    projectId = crypto.randomUUID();
  const rows = await db.batch([
    db.insert(users).values({
      id: ownerId,
      name: "SEO test",
      email: `${ownerId}@pedicule.test`,
    }),
    db.insert(workspaces).values({
      id: sql`${workspaceId}::uuid`,
      ownerId,
      name: "SEO test",
      onboardingStep: "questions",
    }),
    db
      .insert(projects)
      .values({
        id: sql`${projectId}::uuid`,
        workspaceId: sql`${workspaceId}::uuid`,
        name: "Acme",
        websiteUrl: "https://acme.example.com/",
      })
      .returning(),
    db
      .insert(connections)
      .values({
        workspaceId: sql`${workspaceId}::uuid`,
        projectId: sql`${projectId}::uuid`,
        provider: "github",
        status: "ready",
        externalAccountId: `ca_${ownerId}`,
        resourceId: `acme/${ownerId}`,
        verifiedAt: new Date(),
      })
      .returning(),
  ]);
  const project = rows[2][0],
    connection = rows[3][0];
  if (!project || !connection?.externalAccountId || !connection.resourceId)
    throw Error("SEO fixture missing");
  const input: SeoReviewInput = {
    source: {
      websiteUrl: project.websiteUrl,
      countryCode: project.countryCode,
      languageCode: project.languageCode,
      github: {
        connectionId: connection.id,
        externalAccountId: connection.externalAccountId,
        connectionRevision: connection.updatedAt.toISOString(),
        repository: connection.resourceId,
      },
      repository: {
        repository: connection.resourceId,
        defaultBranch: "main",
        baseSha,
        treeSha,
        files: [],
        truncated: false,
      },
    },
    skill: { version: "fixture.1", manifestHash: "c".repeat(64) },
    baseline: { monitoring: null, searchConsole: null },
  };
  return { ownerId, project, connection, input };
}
type Fixture = Awaited<ReturnType<typeof fixture>>;
async function intakeFor(value: Fixture) {
  const intakeId = crypto.randomUUID(),
    intakeJobId = crypto.randomUUID();
  const checkpoint = createSeoIntakeCheckpoint(value.input.source);
  checkpoint.status = "exhausted";
  checkpoint.frontier = { public: [], repository: [] };
  const snapshot = snapshotSeoIntake(value.input.source, checkpoint);
  await db.batch([
    db.insert(backgroundJobs).values({
      id: sql`${intakeJobId}::uuid`,
      workspaceId: value.project.workspaceId,
      projectId: value.project.id,
      kind: "seo_intake",
      status: "succeeded",
      finishedAt: new Date(),
      idempotencyKey: `fixture-intake-${intakeId}`,
      maxAttempts: 1,
    }),
    db.insert(seoIntakes).values({
      id: intakeId,
      workspaceId: value.project.workspaceId,
      projectId: value.project.id,
      jobId: sql`${intakeJobId}::uuid`,
      requestId: crypto.randomUUID(),
      source: value.input.source,
      checkpoint,
      snapshot,
      digest: intakeDigest(snapshot),
      status: "ready",
      finishedAt: new Date(),
    }),
  ]);
}
async function remove(value: Fixture) {
  await db.delete(users).where(eq(users.id, value.ownerId));
}
function resultFor(value: Fixture): SeoReviewResult {
  return {
    facts: [
      { id: "product", text: "Acme edits photos.", evidenceIds: ["home"] },
    ],
    evidence: [
      {
        id: "home",
        kind: "website",
        title: "Acme",
        url: value.project.websiteUrl,
        observedAt: new Date().toISOString(),
        summary: "Public product information.",
      },
    ],
    recommendation: {
      kind: "change",
      title: "Answer a buyer question",
      summary: "Clarify the public editing workflow.",
      evidenceIds: ["home"],
      limitations: ["No conversion baseline."],
      brief: {
        action: "improve",
        targetUrl: `${value.project.websiteUrl}faq`,
        buyerNeed: "Understand the editing workflow",
        contribution: "A factual answer",
        writeScope: ["public/faq.md"],
        publicRoutes: [
          {
            htmlPath: "/faq",
            markdownPath: "/faq.md",
            expectedTexts: ["Acme edits photos."],
          },
        ],
        verification: ["Read the public answer"],
        preEditQuestions: Array.from({ length: 15 }, (_, i) => ({
          question: `Question ${i + 1}`,
          answer: "Verified or explicitly unknown.",
        })),
      },
    },
    stages: [],
  };
}
async function reviewFor(value: Fixture, status: "ready" | "queued" = "ready") {
  const id = crypto.randomUUID(),
    jobId = crypto.randomUUID(),
    finishedAt = status === "ready" ? new Date() : null;
  await db.batch([
    db.insert(backgroundJobs).values({
      id: sql`${jobId}::uuid`,
      projectId: value.project.id,
      workspaceId: value.project.workspaceId,
      kind: "seo_review",
      idempotencyKey: `fixture-${id}`,
      status: status === "ready" ? "succeeded" : "queued",
      finishedAt,
      maxAttempts: 1,
    }),
    db.insert(seoReviews).values({
      id,
      projectId: value.project.id,
      workspaceId: value.project.workspaceId,
      connectionId: value.connection.id,
      jobId: sql`${jobId}::uuid`,
      requestId: crypto.randomUUID(),
      status,
      input: value.input,
      result: status === "ready" ? resultFor(value) : null,
      finishedAt,
    }),
  ]);
  return id;
}
async function claimReview(id: string) {
  const [review] = await db
    .update(seoReviews)
    .set({
      status: "running",
      generation: sql`${seoReviews.generation}+1`,
      startedAt: new Date(),
      heartbeatAt: new Date(),
    })
    .where(and(eq(seoReviews.id, id), eq(seoReviews.status, "queued")))
    .returning();
  if (!review) throw Error("Review missing");
  await startSeoJob("review", review);
  return review;
}
function revisionResult(value: Fixture): SeoRevisionResult {
  const files = [
    {
      path: "public/faq.md",
      before: null,
      after: "# Acme\n\nAcme edits photos.\n",
    },
  ];
  return {
    title: "Clarify the editing workflow",
    summary: "A factual public answer.",
    files,
    publicRoutes: [
      {
        htmlPath: "/faq",
        markdownPath: "/faq.md",
        expectedTexts: ["Acme edits photos."],
      },
    ],
    limitations: [],
    digest: seoRevisionDigest(value.input.source.repository.baseSha, files),
    diff: "+Acme edits photos.\n",
    checks: [
      {
        id: "scope",
        label: "Reviewed content scope",
        status: "passed",
        details: "The exact public file is in scope.",
        required: true,
      },
    ],
    preview: {
      sourcePath: "public/faq.md",
      format: "markdown",
      content: files[0].after,
    },
  };
}
async function readyRevision(value: Fixture, reviewId?: string) {
  const review = reviewId ?? (await reviewFor(value));
  const detail = await getSeoReview(value.ownerId, review);
  if (!detail?.result) throw Error("Review missing");
  if (!detail.review.factsConfirmed)
    await confirmSeoFacts(
      value.ownerId,
      review,
      detail.review.factsVersion,
      detail.result.facts,
    );
  const id = await prepareSeoRevision(
    value.ownerId,
    review,
    crypto.randomUUID(),
    "Keep the public answer factual.",
  );
  const [row] = await db
    .update(seoRevisions)
    .set({
      status: "running",
      generation: sql`${seoRevisions.generation}+1`,
      startedAt: new Date(),
      heartbeatAt: new Date(),
    })
    .where(eq(seoRevisions.id, id))
    .returning();
  if (!row) throw Error("Revision missing");
  await startSeoJob("revision", row);
  const result = revisionResult(value);
  expect(await publishSeoRevision(id, row.generation, result)).toBe(true);
  return { id, reviewId: review, result };
}
function remoteFor(id: string): SeoDeliveryRemote {
  return {
    branch: `pedicule/seo-${id}`,
    treeSha: "d".repeat(40),
    commitSha: "e".repeat(40),
    pullRequestNumber: 1,
    pullRequestUrl: "https://github.com/acme/site/pull/1",
    headSha: "e".repeat(40),
  };
}
async function claimDelivery(id: string) {
  const [delivery] = await db
    .update(seoDeliveries)
    .set({
      status: "running",
      generation: sql`${seoDeliveries.generation}+1`,
      startedAt: new Date(),
      heartbeatAt: new Date(),
    })
    .where(and(eq(seoDeliveries.id, id), eq(seoDeliveries.status, "queued")))
    .returning();
  if (!delivery) throw Error("Delivery missing");
  await startSeoJob("delivery", delivery);
  return delivery;
}
function mockGitHub(values: Fixture[]) {
  process.env.COMPOSIO_API_KEY = "seo-test-key";
  process.env.COMPOSIO_GITHUB_AUTH_CONFIG_ID = "seo-test-config";
  const nativeFetch = globalThis.fetch;
  fetchSpy = spyOn(globalThis, "fetch");
  fetchSpy.mockImplementation(
    Object.assign(
      async (
        url: Parameters<typeof fetch>[0],
        init?: Parameters<typeof fetch>[1],
      ) => {
        if (!String(url).includes("backend.composio.dev"))
          return nativeFetch(url, init);
        if (String(url).includes("/connected_accounts/")) {
          const value = values.find((v) =>
            String(url).endsWith(v.connection.externalAccountId ?? ""),
          );
          if (!value) throw Error("Unknown fixture account");
          return Response.json({
            id: value.connection.externalAccountId,
            user_id: value.ownerId,
            auth_config: { id: "seo-test-config" },
            toolkit: { slug: "github" },
            status: "ACTIVE",
          });
        }
        const body = JSON.parse(String(init?.body));
        const value = values.find((v) => v.ownerId === body.user_id);
        if (!value) throw Error("Unknown fixture owner");
        const path = new URL(body.endpoint).pathname;
        const data =
          path === "/user/repos"
            ? values.map((value) => ({
                full_name: value.connection.resourceId,
              }))
            : path.endsWith("/contents")
              ? []
              : path.endsWith("/git/ref/heads/main")
                ? {
                    ref: "refs/heads/main",
                    object: { sha: baseSha, type: "commit" },
                  }
                : path.includes("/git/commits/")
                  ? { sha: baseSha, tree: { sha: treeSha }, parents: [] }
                  : path.includes("/git/trees/")
                    ? { sha: treeSha, truncated: false, tree: [] }
                    : {
                        full_name: value.connection.resourceId,
                        default_branch: "main",
                        archived: false,
                        permissions: { push: true },
                      };
        return Response.json({ status: 200, data });
      },
      { preconnect: () => {} },
    ),
  );
}

test("SEO review starts freeze source context, deduplicate requests and isolate owners", async () => {
  const a = await fixture(),
    b = await fixture();
  mockGitHub([a, b]);
  try {
    await intakeFor(a);
    const request = crypto.randomUUID();
    const ids = await Promise.all([
      startSeoReview(a.ownerId, request),
      startSeoReview(a.ownerId, request),
      startSeoReview(a.ownerId, crypto.randomUUID()),
    ]);
    expect(new Set(ids).size).toBe(1);
    const id = ids[0];
    if (!id) throw Error("Review missing");
    const detail = await getSeoReview(a.ownerId, id);
    expect(detail?.input.source.repository.baseSha).toBe(baseSha);
    expect(detail?.input.source.github.externalAccountId).toBe(
      a.connection.externalAccountId ?? undefined,
    );
    expect(await getSeoReview(b.ownerId, id)).toBeNull();
    expect(await getSeoReview(a.ownerId, "wrong-id")).toBeNull();
    const jobs = await db
      .select()
      .from(backgroundJobs)
      .where(
        and(
          eq(backgroundJobs.projectId, a.project.id),
          eq(backgroundJobs.kind, "seo_review"),
        ),
      );
    expect(jobs).toHaveLength(1);
    expect((await getSeoWorkspace(a.ownerId)).activeWork).toEqual({
      kind: "review",
      id,
    });
  } finally {
    await remove(a);
    await remove(b);
  }
});

test("daily review allowance is enforced after completed attempts", async () => {
  const a = await fixture();
  mockGitHub([a]);
  try {
    await intakeFor(a);
    await reviewFor(a);
    await reviewFor(a);
    const id = await startSeoReview(a.ownerId, crypto.randomUUID());
    const running = await claimReview(id);
    expect(await publishSeoReview(id, running.generation, resultFor(a))).toBe(
      true,
    );
    expect((await getSeoWorkspace(a.ownerId)).reviewsUsedToday).toBe(3);
    await expect(
      startSeoReview(a.ownerId, crypto.randomUUID()),
    ).rejects.toBeInstanceOf(SeoError);
    expect(
      await db
        .select()
        .from(seoReviews)
        .where(eq(seoReviews.projectId, a.project.id)),
    ).toHaveLength(3);
  } finally {
    await remove(a);
  }
});

test("explicit review restart preserves captured input, history and quotas and deduplicates terminal replays", async () => {
  const a = await fixture();
  try {
    const id = await reviewFor(a, "queued"),
      original = await claimReview(id),
      requestId = crypto.randomUUID();
    const journal = createSeoJournal({
      kind: "review",
      work: original,
      context: seoSourceCurrentSql(
        a.input.source,
        a.project.id,
        a.project.workspaceId,
      ),
    });
    await journal.append({
      kind: "agent_started",
      mode: "review",
      runtimeVersion: "fixture.1",
    });
    await journal.append({
      kind: "decision",
      summary: "Inspect the public website before changing content.",
      evidenceIds: [],
    });
    await db.insert(monitoringUsage).values({
      ownerId: a.ownerId,
      period: new Date().toISOString().slice(0, 10),
      kind: "analysis",
      used: 10,
      limit: 30,
    });
    await reviewFor(a);
    await reviewFor(a);
    await failSeoWork(
      "review",
      id,
      original.generation,
      "The paid request outcome is unknown.",
    );
    expect(
      await Promise.all([
        retrySeoReview(a.ownerId, id, requestId),
        retrySeoReview(a.ownerId, id, requestId),
      ]),
    ).toEqual([id, id]);
    const [queued] = await db
      .select()
      .from(seoReviews)
      .where(eq(seoReviews.id, id));
    expect(queued?.status).toBe("queued");
    expect(queued?.generation).toBe(original.generation);
    expect(queued?.jobId).toBe(original.jobId);
    expect(queued?.input).toEqual(original.input);
    expect(queued?.requestId).toBe(original.requestId);
    expect(queued?.createdAt).toEqual(original.createdAt);
    expect([
      queued?.result,
      queued?.error,
      queued?.startedAt,
      queued?.finishedAt,
      queued?.heartbeatAt,
    ]).toEqual([null, null, null, null, null]);
    const [job] = await db
      .select()
      .from(backgroundJobs)
      .where(eq(backgroundJobs.id, original.jobId));
    expect(job?.status).toBe("queued");
    expect(job?.attempts).toBe(0);
    const history = await getSeoActivity({
      ownerId: a.ownerId,
      kind: "review",
      id,
    });
    expect(history.map((entry) => entry.sequence)).toEqual([1, 2, 3]);
    expect(history[2]?.event).toMatchObject({
      kind: "tool_started",
      tool: "restart_review",
      callId: requestId,
      arguments: {
        requestId,
        previousError: "The paid request outcome is unknown.",
      },
    });
    const fresh = await claimReview(id);
    expect(fresh.generation).toBe(2);
    const freshJournal = createSeoJournal({
      kind: "review",
      work: fresh,
      context: seoSourceCurrentSql(
        a.input.source,
        a.project.id,
        a.project.workspaceId,
      ),
    });
    await freshJournal.append({
      kind: "agent_started",
      mode: "review",
      runtimeVersion: "fixture.1",
    });
    await expect(
      journal.append({
        kind: "agent_finished",
        summary: "The old worker cannot finish.",
      }),
    ).rejects.toBeInstanceOf(SeoActivityError);
    await failSeoWork(
      "review",
      id,
      fresh.generation,
      "Second attempt stopped.",
    );
    expect(await retrySeoReview(a.ownerId, id, requestId)).toBe(id);
    expect((await getSeoReview(a.ownerId, id))?.review.status).toBe("failed");
    const finalRequest = crypto.randomUUID();
    expect(await retrySeoReview(a.ownerId, id, finalRequest)).toBe(id);
    const final = await claimReview(id);
    expect(final.generation).toBe(3);
    await failSeoWork("review", id, final.generation, "Final attempt stopped.");
    await expect(
      retrySeoReview(a.ownerId, id, crypto.randomUUID()),
    ).rejects.toThrow("attempt limit");
    expect(await retrySeoReview(a.ownerId, id, finalRequest)).toBe(id);
    const finalHistory = await getSeoActivity({
      ownerId: a.ownerId,
      kind: "review",
      id,
    });
    expect(finalHistory.slice(0, history.length)).toEqual(history);
    expect(
      finalHistory.map((entry) => [entry.generation, entry.sequence]),
    ).toEqual([
      [1, 1],
      [1, 2],
      [1, 3],
      [2, 1],
      [2, 2],
    ]);
    expect((await getSeoWorkspace(a.ownerId)).reviewsUsedToday).toBe(3);
    const [usage] = await db
      .select()
      .from(monitoringUsage)
      .where(eq(monitoringUsage.ownerId, a.ownerId));
    expect(usage?.used).toBe(10);
    expect(
      await db
        .select()
        .from(backgroundJobs)
        .where(eq(backgroundJobs.projectId, a.project.id)),
    ).toHaveLength(3);
  } finally {
    await remove(a);
  }
}, 60000);

test("explicit review restart rejects other owners, active work and changed sources", async () => {
  const a = await fixture(),
    b = await fixture();
  try {
    const id = await reviewFor(a, "queued"),
      work = await claimReview(id);
    await expect(
      retrySeoReview(a.ownerId, id, crypto.randomUUID()),
    ).rejects.toThrow("Only a failed review");
    await failSeoWork("review", id, work.generation, "Stopped.");
    await expect(
      retrySeoReview(b.ownerId, id, crypto.randomUUID()),
    ).rejects.toBeInstanceOf(SeoError);
    const other = await reviewFor(a, "queued"),
      active = await claimReview(other);
    await expect(
      retrySeoReview(a.ownerId, id, crypto.randomUUID()),
    ).rejects.toThrow("could not restart");
    await failSeoWork(
      "review",
      other,
      active.generation,
      "Stopped competing work.",
    );
    await db
      .update(connections)
      .set({ updatedAt: new Date(a.connection.updatedAt.getTime() + 1000) })
      .where(eq(connections.id, a.connection.id));
    await expect(
      retrySeoReview(a.ownerId, id, crypto.randomUUID()),
    ).rejects.toThrow("connection changed");
    expect((await getSeoReview(a.ownerId, id))?.review.status).toBe("failed");
    expect(
      await getSeoActivity({ ownerId: a.ownerId, kind: "review", id }),
    ).toEqual([]);
  } finally {
    await remove(a);
    await remove(b);
  }
}, 30000);

test("fact confirmation, exact digest decisions and consumed delivery leases protect approved bytes", async () => {
  const a = await fixture(),
    b = await fixture();
  try {
    const draft = await readyRevision(a);
    const digest = draft.result.digest;
    await expect(
      startSeoDelivery(a.ownerId, draft.id, digest, crypto.randomUUID()),
    ).rejects.toBeInstanceOf(SeoError);
    await expect(
      decideSeoRevision(b.ownerId, draft.id, digest, "approve"),
    ).rejects.toBeInstanceOf(SeoError);
    await expect(
      decideSeoRevision(a.ownerId, draft.id, "f".repeat(64), "approve"),
    ).rejects.toBeInstanceOf(SeoError);
    const approval = await decideSeoRevision(
      a.ownerId,
      draft.id,
      digest,
      "approve",
    );
    expect(
      await decideSeoRevision(a.ownerId, draft.id, digest, "approve"),
    ).toBe(approval);
    const deliveryId = await startSeoDelivery(
      a.ownerId,
      draft.id,
      digest,
      crypto.randomUUID(),
    );
    expect(
      await startSeoDelivery(a.ownerId, draft.id, digest, crypto.randomUUID()),
    ).toBe(deliveryId);
    await expect(
      confirmSeoFacts(
        a.ownerId,
        draft.reviewId,
        1,
        resultFor(a).facts.map((f) => ({
          ...f,
          text: "A changed public fact.",
        })),
      ),
    ).rejects.toBeInstanceOf(SeoError);
    await expect(
      prepareSeoRevision(
        a.ownerId,
        draft.reviewId,
        crypto.randomUUID(),
        "Another draft",
      ),
    ).rejects.toBeInstanceOf(SeoError);
    await expect(
      decideSeoRevision(a.ownerId, draft.id, digest, "reject"),
    ).rejects.toBeInstanceOf(SeoError);
    const delivery = await claimDelivery(deliveryId);
    await assertSeoDeliveryCurrent(a.ownerId, deliveryId, delivery.generation);
    const remote = remoteFor(draft.id);
    expect(
      await saveSeoDeliveryProgress(deliveryId, delivery.generation, remote),
    ).toBe(true);
    expect(
      await finishSeoDelivery(
        deliveryId,
        delivery.generation,
        remote,
        null,
        null,
      ),
    ).toBe(true);
    const [job] = await db
      .select()
      .from(backgroundJobs)
      .where(eq(backgroundJobs.id, delivery.jobId));
    expect(job?.status).toBe("succeeded");
    await confirmSeoFacts(
      a.ownerId,
      draft.reviewId,
      1,
      resultFor(a).facts.map((f) => ({ ...f, text: "A changed public fact." })),
    );
    expect((await getSeoRevision(a.ownerId, draft.id))?.sourceCurrent).toBe(
      false,
    );
    await expect(
      startSeoDelivery(a.ownerId, draft.id, digest, crypto.randomUUID()),
    ).rejects.toBeInstanceOf(SeoError);
    await expect(
      db
        .insert(seoDecisions)
        .values({
          revisionId: draft.id,
          projectId: a.project.id,
          workspaceId: a.project.workspaceId,
          ownerId: b.ownerId,
          digest,
          decision: "approve",
          sequence: 99,
        })
        .execute(),
    ).rejects.toThrow();
  } finally {
    await remove(a);
    await remove(b);
  }
});

test("rejection and requested revisions cannot reuse an earlier approval even when file digests match", async () => {
  const a = await fixture();
  try {
    const first = await readyRevision(a);
    await decideSeoRevision(
      a.ownerId,
      first.id,
      first.result.digest,
      "approve",
    );
    await decideSeoRevision(
      a.ownerId,
      first.id,
      first.result.digest,
      "request_changes",
      "Clarify the language.",
    );
    await expect(
      decideSeoRevision(a.ownerId, first.id, first.result.digest, "approve"),
    ).rejects.toBeInstanceOf(SeoError);
    await expect(
      startSeoDelivery(
        a.ownerId,
        first.id,
        first.result.digest,
        crypto.randomUUID(),
      ),
    ).rejects.toBeInstanceOf(SeoError);
    const next = await readyRevision(a, first.reviewId);
    expect(next.result.digest).toBe(first.result.digest);
    await expect(
      decideSeoRevision(a.ownerId, first.id, first.result.digest, "approve"),
    ).rejects.toBeInstanceOf(SeoError);
    await expect(
      startSeoDelivery(
        a.ownerId,
        next.id,
        next.result.digest,
        crypto.randomUUID(),
      ),
    ).rejects.toBeInstanceOf(SeoError);
    expect(
      (await getSeoReview(a.ownerId, first.reviewId))?.review
        .currentRevisionNumber,
    ).toBe(2);
  } finally {
    await remove(a);
  }
});

test("changed website and connection revisions fence review publication and later mutations", async () => {
  const a = await fixture();
  try {
    const id = await reviewFor(a, "queued"),
      running = await claimReview(id);
    await db
      .update(connections)
      .set({ updatedAt: new Date(a.connection.updatedAt.getTime() + 1000) })
      .where(eq(connections.id, a.connection.id));
    expect(await publishSeoReview(id, running.generation, resultFor(a))).toBe(
      false,
    );
    await failSeoWork("review", id, running.generation, "Source changed.");
    const [job] = await db
      .select()
      .from(backgroundJobs)
      .where(eq(backgroundJobs.id, running.jobId));
    expect(job?.status).toBe("failed");
    expect((await getSeoReview(a.ownerId, id))?.sourceCurrent).toBe(false);
    const [saved] = await db
      .select()
      .from(seoReviews)
      .where(eq(seoReviews.id, id));
    expect(saved?.result).toBeNull();
  } finally {
    await remove(a);
  }
});

test("stale workers cannot reopen terminal jobs, overwrite newer results or fail a fresh heartbeat", async () => {
  const a = await fixture();
  try {
    const id = await reviewFor(a, "queued"),
      old = await claimReview(id),
      cutoff = new Date(Date.now() - 300000);
    await failSeoWork("review", id, old.generation, "Stale check.", cutoff);
    expect((await getSeoReview(a.ownerId, id))?.review.status).toBe("running");
    await db
      .update(seoReviews)
      .set({ heartbeatAt: new Date(Date.now() - 600000) })
      .where(eq(seoReviews.id, id));
    await failSeoWork("review", id, old.generation, "Worker stopped.", cutoff);
    await startSeoJob("review", old);
    let [job] = await db
      .select()
      .from(backgroundJobs)
      .where(eq(backgroundJobs.id, old.jobId));
    expect(job?.status).toBe("failed");
    expect(await publishSeoReview(id, old.generation, resultFor(a))).toBe(
      false,
    );
    const [fresh] = await db
      .update(seoReviews)
      .set({
        status: "running",
        generation: sql`${seoReviews.generation}+1`,
        finishedAt: null,
        error: null,
        heartbeatAt: new Date(),
      })
      .where(eq(seoReviews.id, id))
      .returning();
    if (!fresh) throw Error("Fresh attempt missing");
    await db
      .update(backgroundJobs)
      .set({ status: "queued", finishedAt: null, lastError: null })
      .where(eq(backgroundJobs.id, fresh.jobId));
    await startSeoJob("review", fresh);
    await failSeoWork("review", id, old.generation, "Old worker error.");
    expect(await publishSeoReview(id, fresh.generation, resultFor(a))).toBe(
      true,
    );
    [job] = await db
      .select()
      .from(backgroundJobs)
      .where(eq(backgroundJobs.id, fresh.jobId));
    expect(job?.status).toBe("succeeded");
  } finally {
    await remove(a);
  }
});

test("explicit delivery retries retain remote progress and reject stale generation writes", async () => {
  const a = await fixture();
  try {
    const draft = await readyRevision(a);
    await decideSeoRevision(
      a.ownerId,
      draft.id,
      draft.result.digest,
      "approve",
    );
    const id = await startSeoDelivery(
        a.ownerId,
        draft.id,
        draft.result.digest,
        crypto.randomUUID(),
      ),
      old = await claimDelivery(id),
      remote = remoteFor(draft.id);
    expect(await saveSeoDeliveryProgress(id, old.generation, remote)).toBe(
      true,
    );
    await failSeoWork(
      "delivery",
      id,
      old.generation,
      "Connection interrupted after the remote step.",
    );
    expect(
      await startSeoDelivery(
        a.ownerId,
        draft.id,
        draft.result.digest,
        crypto.randomUUID(),
      ),
    ).toBe(id);
    const fresh = await claimDelivery(id);
    expect(fresh.remote.commitSha).toBe(remote.commitSha);
    expect(fresh.input.createdAt).toBe(old.input.createdAt);
    expect(
      await saveSeoDeliveryProgress(id, old.generation, {
        ...remote,
        commitSha: "f".repeat(40),
      }),
    ).toBe(false);
    await expect(
      assertSeoDeliveryCurrent(a.ownerId, id, old.generation),
    ).rejects.toBeInstanceOf(SeoError);
    expect(
      await finishSeoDelivery(id, fresh.generation, remote, null, null),
    ).toBe(true);
    const deliveries = await db
      .select()
      .from(seoDeliveries)
      .where(eq(seoDeliveries.revisionId, draft.id));
    expect(deliveries).toHaveLength(1);
    expect(deliveries[0]?.status).toBe("draft_pr");
  } finally {
    await remove(a);
  }
});

test("agent activity reconciles an accepted insert after its database acknowledgement is lost", async () => {
  const a = await fixture();
  try {
    const id = await reviewFor(a, "queued"),
      work = await claimReview(id);
    const journal = createSeoJournal({
      kind: "review",
      work,
      context: seoSourceCurrentSql(
        a.input.source,
        a.project.id,
        a.project.workspaceId,
      ),
    });
    await journal.append({
      kind: "agent_started",
      mode: "review",
      runtimeVersion: "fixture.1",
    });
    const nativeFetch = globalThis.fetch;
    let lostAcknowledgements = 0;
    fetchSpy = spyOn(globalThis, "fetch").mockImplementation(
      Object.assign(
        async (
          input: Parameters<typeof fetch>[0],
          init?: Parameters<typeof fetch>[1],
        ) => {
          const response = await nativeFetch(input, init);
          if (
            lostAcknowledgements === 0 &&
            String(init?.body).includes("insert into seo_agent_events")
          ) {
            expect(response.ok).toBe(true);
            await response.clone().json();
            lostAcknowledgements += 1;
            throw new Error("The committed database response was lost.");
          }
          return response;
        },
        { preconnect: () => {} },
      ),
    );
    await journal.append({
      kind: "decision",
      summary:
        "This run has at most 4 funded requests left. Nested model research is unavailable; the agent must finish with the evidence it can inspect within this allowance.",
      evidenceIds: [],
    });
    await journal.append({
      kind: "agent_finished",
      summary: "The acknowledged observations remain ordered.",
    });
    expect(lostAcknowledgements).toBe(1);
    const activity = await getSeoActivity({
      ownerId: a.ownerId,
      kind: "review",
      id,
    });
    expect(activity.map((entry) => entry.sequence)).toEqual([1, 2, 3]);
    expect(activity.map((entry) => entry.event.kind)).toEqual([
      "agent_started",
      "decision",
      "agent_finished",
    ]);
  } finally {
    await remove(a);
  }
}, 30000);

test("agent activity persists ordered observations, isolates owners and fences changed sources", async () => {
  const a = await fixture(),
    b = await fixture();
  try {
    const id = await reviewFor(a, "queued"),
      work = await claimReview(id);
    const journal = createSeoJournal({
      kind: "review",
      work,
      context: seoSourceCurrentSql(
        a.input.source,
        a.project.id,
        a.project.workspaceId,
      ),
    });
    await journal.assertCurrent();
    await journal.append({
      kind: "agent_started",
      mode: "review",
      runtimeVersion: "fixture.1",
    });
    await journal.append({
      kind: "tool_started",
      callId: "call_page",
      tool: "inspect_page",
      arguments: { path: "/faq" },
      purpose: "Read the existing public answer before proposing a change.",
      evidenceIds: [],
    });
    await journal.append({
      kind: "tool_completed",
      callId: "call_page",
      tool: "inspect_page",
      observation: { status: 200, text: "Acme edits photos.", source: "/faq" },
      evidenceIds: ["page_faq"],
    });
    await journal.append({
      kind: "decision",
      summary:
        "The page already answers this question. Check the content source next.",
      evidenceIds: ["page_faq"],
    });
    const saved = await getSeoActivity({
      ownerId: a.ownerId,
      kind: "review",
      id,
    });
    expect(saved.map((row) => row.sequence)).toEqual([1, 2, 3, 4]);
    expect(saved[2]?.event).toEqual({
      kind: "tool_completed",
      callId: "call_page",
      tool: "inspect_page",
      observation: { status: 200, text: "Acme edits photos.", source: "/faq" },
      evidenceIds: ["page_faq"],
    });
    expect((await getSeoReview(a.ownerId, id))?.activity).toEqual(saved);
    expect(
      await getSeoActivity({ ownerId: b.ownerId, kind: "review", id }),
    ).toEqual([]);
    expect(
      await getSeoActivity({ ownerId: a.ownerId, kind: "revision", id }),
    ).toEqual([]);
    await db
      .update(connections)
      .set({ updatedAt: new Date(Date.now() + 1000) })
      .where(eq(connections.id, a.connection.id));
    await expect(journal.assertCurrent()).rejects.toBeInstanceOf(
      SeoActivityError,
    );
    await expect(
      journal.append({
        kind: "agent_finished",
        summary: "A stale worker cannot finish.",
      }),
    ).rejects.toBeInstanceOf(SeoActivityError);
    expect(
      await getSeoActivity({ ownerId: a.ownerId, kind: "review", id }),
    ).toEqual(saved);
  } finally {
    await remove(a);
    await remove(b);
  }
}, 30000);

test("activity rejects a stale generation and retains observations after a terminal failure", async () => {
  const a = await fixture();
  try {
    const id = await reviewFor(a, "queued"),
      work = await claimReview(id);
    const journal = createSeoJournal({
      kind: "review",
      work,
      context: sql`true`,
    });
    await journal.append({
      kind: "model_started",
      requestId: crypto.randomUUID(),
      round: 1,
    });
    await failSeoWork(
      "review",
      id,
      work.generation,
      "Unknown paid request outcome. Explicit restart required.",
    );
    await expect(
      journal.append({
        kind: "decision",
        summary: "Terminal jobs cannot append new decisions.",
        evidenceIds: [],
      }),
    ).rejects.toBeInstanceOf(SeoActivityError);
    expect(
      (await getSeoActivity({ ownerId: a.ownerId, kind: "review", id })).length,
    ).toBe(1);
    expect((await getSeoReview(a.ownerId, id))?.review.status).toBe("failed");
  } finally {
    await remove(a);
  }
}, 30000);

test("website mutation cannot race a queued or running approved GitHub delivery", async () => {
  const a = await fixture();
  try {
    mockGitHub([a]);
    const draft = await readyRevision(a);
    await decideSeoRevision(
      a.ownerId,
      draft.id,
      draft.result.digest,
      "approve",
    );
    const deliveryId = await startSeoDelivery(
      a.ownerId,
      draft.id,
      draft.result.digest,
      crypto.randomUUID(),
    );
    await expect(
      saveWebsiteForOwner(a.ownerId, "https://changed.example/", "Changed"),
    ).rejects.toBeInstanceOf(ConnectionError);
    expect((await getSeoWorkspace(a.ownerId)).project?.websiteUrl).toBe(
      a.project.websiteUrl,
    );
    await expect(
      selectResourceForOwner(a.ownerId, "github", a.connection.resourceId),
    ).rejects.toMatchObject({ code: "delivery_in_progress" });
    await expect(
      refreshProviderForOwner(a.ownerId, "github"),
    ).rejects.toMatchObject({ code: "delivery_in_progress" });
    const [unchanged] = await db
      .select()
      .from(connections)
      .where(eq(connections.id, a.connection.id));
    expect(unchanged?.status).toBe("ready");
    expect(unchanged?.updatedAt.toISOString()).toBe(
      a.connection.updatedAt.toISOString(),
    );
    const delivery = await claimDelivery(deliveryId);
    await expect(
      saveWebsiteForOwner(a.ownerId, "https://changed.example/", "Changed"),
    ).rejects.toMatchObject({ code: "delivery_in_progress" });
    await failSeoWork(
      "delivery",
      deliveryId,
      delivery.generation,
      "Stopped safely before any provider write.",
    );
    await saveWebsiteForOwner(a.ownerId, "https://changed.example/", "Changed");
    expect((await getSeoWorkspace(a.ownerId)).project?.websiteUrl).toBe(
      "https://changed.example/",
    );
  } finally {
    await remove(a);
  }
}, 30000);

test("uncertain delivery keeps approval and source locked through failure, progress and an explicit retry", async () => {
  const a = await fixture();
  try {
    mockGitHub([a]);
    const draft = await readyRevision(a);
    const approvalId = await decideSeoRevision(
      a.ownerId,
      draft.id,
      draft.result.digest,
      "approve",
    );
    const id = await startSeoDelivery(
      a.ownerId,
      draft.id,
      draft.result.digest,
      crypto.randomUUID(),
    );
    const old = await claimDelivery(id);
    await markSeoDeliveryIntent(id, old.generation);
    const remote = remoteFor(draft.id);
    expect(await saveSeoDeliveryProgress(id, old.generation, remote)).toBe(
      true,
    );
    const [partial] = await db
      .select()
      .from(seoDeliveries)
      .where(eq(seoDeliveries.id, id));
    expect(partial?.outcomeUnknown).toBe(true);
    await db
      .update(seoDeliveries)
      .set({ heartbeatAt: new Date(Date.now() - 600000) })
      .where(eq(seoDeliveries.id, id));
    await failSeoWork(
      "delivery",
      id,
      old.generation,
      "A write outcome needs reconciliation.",
      new Date(Date.now() - 300000),
    );
    const [stopped] = await db
      .select()
      .from(seoDeliveries)
      .where(eq(seoDeliveries.id, id));
    expect(stopped?.status).toBe("failed");
    expect(stopped?.outcomeUnknown).toBe(true);
    expect(stopped?.remote.pullRequestNumber).toBe(1);
    await expect(refreshSeoDelivery(a.ownerId, id)).rejects.toThrow(
      "reconcile its unconfirmed GitHub write",
    );
    await expect(
      verifySeoPublication(a.ownerId, id, crypto.randomUUID()),
    ).rejects.toThrow("reconcile its unconfirmed GitHub write");
    const [stillLocked] = await db
      .select()
      .from(seoDeliveries)
      .where(eq(seoDeliveries.id, id));
    expect(stillLocked?.status).toBe("failed");
    expect(stillLocked?.operation).toBe("delivery");
    expect(stillLocked?.outcomeUnknown).toBe(true);
    await expect(
      confirmSeoFacts(
        a.ownerId,
        draft.reviewId,
        1,
        resultFor(a).facts.map((fact) => ({ ...fact, text: "Changed facts." })),
      ),
    ).rejects.toBeInstanceOf(SeoError);
    await expect(
      decideSeoRevision(a.ownerId, draft.id, draft.result.digest, "reject"),
    ).rejects.toBeInstanceOf(SeoError);
    await expect(
      prepareSeoRevision(
        a.ownerId,
        draft.reviewId,
        crypto.randomUUID(),
        "Changed draft.",
      ),
    ).rejects.toBeInstanceOf(SeoError);
    await expect(
      saveWebsiteForOwner(a.ownerId, "https://changed.example/", "Changed"),
    ).rejects.toMatchObject({ code: "delivery_in_progress" });
    await expect(
      selectResourceForOwner(a.ownerId, "github", a.connection.resourceId),
    ).rejects.toMatchObject({ code: "delivery_in_progress" });
    expect(
      await startSeoDelivery(
        a.ownerId,
        draft.id,
        draft.result.digest,
        crypto.randomUUID(),
      ),
    ).toBe(id);
    const fresh = await claimDelivery(id);
    expect(fresh.approvalId).toBe(approvalId);
    expect(fresh.outcomeUnknown).toBe(true);
    await expect(
      markSeoDeliveryIntent(id, old.generation),
    ).rejects.toBeInstanceOf(SeoError);
    expect(await saveSeoDeliveryProgress(id, old.generation, remote)).toBe(
      false,
    );
    expect(await saveSeoDeliveryProgress(id, fresh.generation, remote)).toBe(
      true,
    );
    const [reconciledProgress] = await db
      .select()
      .from(seoDeliveries)
      .where(eq(seoDeliveries.id, id));
    expect(reconciledProgress?.outcomeUnknown).toBe(true);
    expect(
      await finishSeoDelivery(id, fresh.generation, remote, null, null),
    ).toBe(true);
    const [finished] = await db
      .select()
      .from(seoDeliveries)
      .where(eq(seoDeliveries.id, id));
    expect(finished?.outcomeUnknown).toBe(false);
    expect(finished?.status).toBe("draft_pr");
    await saveWebsiteForOwner(a.ownerId, "https://changed.example/", "Changed");
    expect((await getSeoWorkspace(a.ownerId)).project?.websiteUrl).toBe(
      "https://changed.example/",
    );
  } finally {
    await remove(a);
  }
}, 30000);

test("status projections expose only owned task status and change with recorded activity", async () => {
  const a = await fixture(),
    b = await fixture();
  try {
    const id = await reviewFor(a, "queued");
    const queued = await getSeoWorkStatus(a.ownerId, "review", id);
    expect(queued).toEqual({ status: "queued", fingerprint: "queued:" });
    expect(await getSeoWorkStatus(b.ownerId, "review", id)).toBeNull();
    expect(await getSeoWorkStatus(a.ownerId, "revision", id)).toBeNull();
    expect(await getSeoWorkStatus(a.ownerId, "review", "not-an-id")).toBeNull();
    const work = await claimReview(id);
    const journal = createSeoJournal({
      kind: "review",
      work,
      context: sql`true`,
    });
    await journal.append({
      kind: "agent_started",
      mode: "review",
      runtimeVersion: "fixture.1",
    });
    const active = await getSeoWorkStatus(a.ownerId, "review", id);
    expect(active?.status).toBe("running");
    expect(active?.fingerprint).toStartWith("running:");
    expect(active?.fingerprint).not.toBe("running:");
    expect(Object.keys(active ?? {}).sort()).toEqual(["fingerprint", "status"]);
    expect(await publishSeoReview(id, work.generation, resultFor(a))).toBe(
      true,
    );
    const draft = await readyRevision(a, id);
    expect(
      (await getSeoWorkStatus(a.ownerId, "revision", draft.id))?.status,
    ).toBe("ready");
    expect(await getSeoWorkStatus(b.ownerId, "revision", draft.id)).toBeNull();
    await decideSeoRevision(
      a.ownerId,
      draft.id,
      draft.result.digest,
      "approve",
    );
    const deliveryId = await startSeoDelivery(
      a.ownerId,
      draft.id,
      draft.result.digest,
      crypto.randomUUID(),
    );
    expect(
      (await getSeoWorkStatus(a.ownerId, "delivery", deliveryId))?.status,
    ).toBe("queued");
    expect(
      await getSeoWorkStatus(b.ownerId, "delivery", deliveryId),
    ).toBeNull();
  } finally {
    await remove(a);
    await remove(b);
  }
}, 30000);

test("a partial evidence report persists its label and cannot prepare a content draft", async () => {
  const a = await fixture();
  try {
    const id = await reviewFor(a, "queued"),
      work = await claimReview(id);
    const result: SeoReviewResult = {
      completion: {
        kind: "bounded_partial",
        detail: "The bounded analysis stopped without a qualified change.",
      },
      facts: [],
      evidence: resultFor(a).evidence,
      recommendation: {
        kind: "gather",
        title: "Evidence saved; analysis needs follow-up",
        summary: "The evidence is retained and analysis remains incomplete.",
        evidenceIds: ["home"],
        missingEvidence: ["A qualified recommendation was not completed."],
        limitations: ["No accepted product facts or proposed public changes."],
      },
      stages: [],
    };
    expect(await publishSeoReview(id, work.generation, result)).toBe(true);
    const detail = await getSeoReview(a.ownerId, id);
    expect(detail?.review.status).toBe("ready");
    expect(detail?.result?.completion?.kind).toBe("bounded_partial");
    expect(detail?.result?.facts).toEqual([]);
    await expect(
      prepareSeoRevision(a.ownerId, id, crypto.randomUUID(), ""),
    ).rejects.toThrow("supported change");
    expect((await getSeoReview(a.ownerId, id))?.revisions).toEqual([]);
  } finally {
    await remove(a);
  }
}, 30000);
