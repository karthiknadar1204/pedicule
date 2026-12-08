import { afterAll, expect, test } from "bun:test";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "../../src/db/client";
import {
  backgroundJobs,
  monitoringAnswers,
  monitoringCompetitors,
  monitoringCredentials,
  monitoringQuestions,
  monitoringRuns,
  monitoringTopics,
  monitoringUsage,
  projects,
  users,
  workspaces,
} from "../../src/db/schema";
import { parseUserId } from "../../src/lib/domain/ids";
import {
  addMonitoringCompetitor,
  addMonitoringQuestion,
  addMonitoringTopic,
  getMonitoringRun,
  getMonitoringWorkspace,
  removeMonitoringQuestion,
  reserveUsageStatement,
  retryMonitoringRun,
  saveMonitoringProfile,
  startMonitoringRun,
  toggleMonitoringQuestion,
  updateMonitoringQuestion,
} from "../../src/lib/monitoring/service";
import {
  failUncapturedAnswers,
  finalizeMonitoringRun,
} from "../../src/lib/monitoring/runner";
import type { RunSnapshot } from "../../src/lib/monitoring/types";
import { closeMonitoringQueue } from "../../src/queue/monitoring";

afterAll(closeMonitoringQueue);
async function fixture(suffix: string) {
  const ownerId = parseUserId(`monitoring-${suffix}-${crypto.randomUUID()}`);
  const workspaceId = crypto.randomUUID();
  const [, workspaceRows, projectRows] = await db.batch([
    db.insert(users).values({
      id: ownerId,
      name: "Monitoring test",
      email: `${ownerId}@pedicule.test`,
    }),
    db
      .insert(workspaces)
      .values({
        id: sql`${workspaceId}::uuid`,
        ownerId,
        name: "Monitoring test",
      })
      .returning(),
    db
      .insert(projects)
      .values({
        workspaceId: sql`${workspaceId}::uuid`,
        name: "Acme",
        websiteUrl: "https://acme.example.test",
      })
      .returning(),
  ]);
  const workspace = workspaceRows[0];
  const project = projectRows[0];
  if (!workspace || !project) throw new Error("Monitoring fixture missing.");
  return { ownerId, workspace, project };
}
test("quota reservations atomically reject concurrent over-cap requests and isolate owners", async () => {
  const a = await fixture("quota-a");
  let b: Awaited<ReturnType<typeof fixture>> | null = null;
  try {
    b = await fixture("quota-b");
    const outcomes = await Promise.allSettled([
      reserveUsageStatement(a.ownerId, "trial", 12).execute(),
      reserveUsageStatement(a.ownerId, "trial", 12).execute(),
    ]);
    expect(outcomes.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const [usage] = await db
      .select()
      .from(monitoringUsage)
      .where(eq(monitoringUsage.ownerId, a.ownerId));
    expect(usage?.used).toBe(12);
    await reserveUsageStatement(b.ownerId, "trial", 20);
    const [other] = await db
      .select()
      .from(monitoringUsage)
      .where(eq(monitoringUsage.ownerId, b.ownerId));
    expect(other?.used).toBe(20);
    const analyses = await Promise.allSettled([
      reserveUsageStatement(a.ownerId, "analysis", 20).execute(),
      reserveUsageStatement(a.ownerId, "analysis", 20).execute(),
    ]);
    expect(analyses.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  } finally {
    await db
      .delete(users)
      .where(inArray(users.id, [a.ownerId, ...(b ? [b.ownerId] : [])]));
  }
}, 30_000);

test("question writes classify owned domains even when neutral is requested", async () => {
  const a = await fixture("branded-questions");
  try {
    await addMonitoringTopic(a.ownerId, "Tools");
    let workspace = await getMonitoringWorkspace(a.ownerId);
    const topic = workspace.topics[0];
    if (!topic) throw new Error("Topic missing.");
    await addMonitoringQuestion(a.ownerId, {
      topicId: topic.id,
      text: "Is https://acme.example.test worth buying?",
      kind: "neutral",
    });
    await addMonitoringQuestion(a.ownerId, {
      topicId: topic.id,
      text: "Is acme.example.test.evil.test worth buying?",
      kind: "neutral",
    });
    workspace = await getMonitoringWorkspace(a.ownerId);
    const questions = workspace.topics[0]?.questions ?? [];
    expect(questions.map((question) => question.kind)).toEqual([
      "branded",
      "neutral",
    ]);
    const question = questions[1];
    if (!question) throw new Error("Question missing.");
    await updateMonitoringQuestion(a.ownerId, question.id, {
      text: "Is docs.acme.example.test worth buying?",
      kind: "neutral",
    });
    workspace = await getMonitoringWorkspace(a.ownerId);
    expect(workspace.topics[0]?.questions[1]?.kind).toBe("branded");
  } finally {
    await db.delete(users).where(eq(users.id, a.ownerId));
  }
}, 30_000);

test("Concentrate availability distinguishes plain answers from verified search", async () => {
  const a = await fixture("mode-access");
  try {
    await db.insert(monitoringCredentials).values({
      projectId: a.project.id,
      workspaceId: a.workspace.id,
      provider: "concentrate",
      ciphertext: "unused-fixture-ciphertext",
      hint: "fixture",
      searchVerified: ["openai"],
      verifiedAt: new Date(),
    });
    const workspace = await getMonitoringWorkspace(a.ownerId);
    expect(
      workspace.availableEngines.find((engine) => engine.provider === "google"),
    ).toMatchObject({
      enabled: false,
      plainEnabled: true,
      plainFunding: "router",
      searchEnabled: false,
      searchFunding: null,
    });
    expect(
      workspace.availableEngines.find((engine) => engine.provider === "openai"),
    ).toMatchObject({
      plainEnabled: true,
      searchEnabled: true,
      plainFunding: "router",
      searchFunding: "router",
    });
    expect(
      workspace.availableEngines.find(
        (engine) => engine.provider === "perplexity",
      ),
    ).toMatchObject({ plainEnabled: false, searchEnabled: false });
  } finally {
    await db.delete(users).where(eq(users.id, a.ownerId));
  }
}, 30_000);

test.skipIf(!process.env.OPENAI_API_KEY || !process.env.REDIS_URL)(
  "new run snapshots reclassify saved questions with the current profile and domain",
  async () => {
    const a = await fixture("current-question-brand");
    try {
      await addMonitoringTopic(a.ownerId, "Tools");
      const workspace = await getMonitoringWorkspace(a.ownerId);
      const topic = workspace.topics[0];
      if (!topic) throw new Error("Topic missing.");
      await db.insert(monitoringQuestions).values([
        {
          projectId: a.project.id,
          workspaceId: a.workspace.id,
          topicId: topic.id,
          text: "Is https://acme.example.test worth buying?",
          kind: "neutral",
        },
        {
          projectId: a.project.id,
          workspaceId: a.workspace.id,
          topicId: topic.id,
          text: "Is Future Tools worth buying?",
          kind: "neutral",
        },
      ]);
      await saveMonitoringProfile(a.ownerId, {
        brandName: "Future Brand",
        aliases: ["Future Tools"],
        description: "Updated profile",
        engines: [
          { provider: "openai", model: "gpt-4o-mini", webSearch: false },
        ],
        replicates: 1,
      });
      const runId = await startMonitoringRun(a.ownerId, crypto.randomUUID());
      const run = await getMonitoringRun(a.ownerId, runId);
      expect(run?.snapshot.questions.map((question) => question.kind)).toEqual([
        "branded",
        "branded",
      ]);
    } finally {
      await db.delete(users).where(eq(users.id, a.ownerId));
    }
  },
  30_000,
);

test.skipIf(!process.env.OPENAI_API_KEY || !process.env.REDIS_URL)(
  "run snapshots, owner access, answer slots, and explicit retries remain stable",
  async () => {
    const a = await fixture("run-a");
    let b: Awaited<ReturnType<typeof fixture>> | null = null;
    try {
      b = await fixture("run-b");
      await saveMonitoringProfile(a.ownerId, {
        brandName: "Acme",
        aliases: "Acme Co",
        description: "Original description",
        engines: [
          { provider: "openai", model: "gpt-4o-mini", webSearch: true },
        ],
        replicates: 1,
      });
      await addMonitoringTopic(a.ownerId, "Team tools");
      let workspace = await getMonitoringWorkspace(a.ownerId);
      const topic = workspace.topics[0];
      if (!topic) throw new Error("Topic missing.");
      await addMonitoringQuestion(a.ownerId, {
        topicId: topic.id,
        text: "Which team tools are useful?",
        specificity: "general",
        kind: "neutral",
        targetUrl: null,
      });
      await addMonitoringQuestion(a.ownerId, {
        topicId: topic.id,
        text: "Is Acme Co suitable for teams?",
        specificity: "mid",
        kind: "neutral",
        targetUrl: null,
      });
      await addMonitoringCompetitor(a.ownerId, {
        name: "Rival",
        aliases: "Rival Co",
        domain: "rival.example",
      });
      workspace = await getMonitoringWorkspace(a.ownerId);
      expect(workspace.topics[0]?.questions.map((q) => q.kind)).toEqual([
        "neutral",
        "branded",
      ]);
      const requestId = crypto.randomUUID();
      const [runId, duplicateId] = await Promise.all([
        startMonitoringRun(a.ownerId, requestId),
        startMonitoringRun(a.ownerId, requestId),
      ]);
      expect(runId).toBe(duplicateId);
      const data = await getMonitoringRun(a.ownerId, runId);
      if (!data) throw new Error("Run missing.");
      expect(data.answers).toHaveLength(2);
      expect(await getMonitoringRun(b.ownerId, runId)).toBeNull();
      expect(data.snapshot.questions[0]?.text).toBe(
        "Which team tools are useful?",
      );
      await saveMonitoringProfile(a.ownerId, {
        brandName: "New brand",
        aliases: [],
        description: "Changed",
        engines: [{ provider: "openai", model: "gpt-4o", webSearch: false }],
        replicates: 2,
      });
      expect(
        (await getMonitoringRun(a.ownerId, runId))?.snapshot.brandName,
      ).toBe("Acme");
      expect(
        (await getMonitoringRun(a.ownerId, runId))?.snapshot.engines[0]?.model,
      ).toBe("gpt-4o-mini");
      const good = data.answers[0];
      const failed = data.answers[1];
      if (!good || !failed) throw new Error("Slots missing.");
      await expect(
        db
          .insert(monitoringAnswers)
          .values({
            runId,
            projectId: a.project.id,
            workspaceId: a.workspace.id,
            questionId: good.questionId,
            engineKey: good.engineKey,
            replicate: good.replicate,
          })
          .execute(),
      ).rejects.toMatchObject({ cause: { code: "23505" } });
      await expect(
        db
          .insert(monitoringAnswers)
          .values({
            runId,
            projectId: b.project.id,
            workspaceId: b.workspace.id,
            questionId: crypto.randomUUID(),
            engineKey: "wrong",
            replicate: 1,
          })
          .execute(),
      ).rejects.toMatchObject({ cause: { code: "23503" } });
      await db
        .update(monitoringAnswers)
        .set({
          status: "succeeded",
          text: "Captured Acme answer.",
          actualModel: "gpt-4o-mini-actual",
          grounding: "confirmed",
          analysisStatus: "failed",
          analysisError: "Fixture analysis unavailable",
          finishedAt: new Date(),
        })
        .where(eq(monitoringAnswers.id, good.id));
      await db
        .update(monitoringAnswers)
        .set({
          status: "failed",
          error: "Fixture provider failure",
          finishedAt: new Date(),
        })
        .where(eq(monitoringAnswers.id, failed.id));
      await db
        .update(monitoringRuns)
        .set({ status: "partial", finishedAt: new Date() })
        .where(eq(monitoringRuns.id, runId));
      await db
        .update(backgroundJobs)
        .set({ status: "succeeded", finishedAt: new Date() })
        .where(eq(backgroundJobs.id, data.run.jobId));
      const retryId = crypto.randomUUID();
      await Promise.all([
        retryMonitoringRun(a.ownerId, runId, retryId),
        retryMonitoringRun(a.ownerId, runId, retryId),
      ]);
      const retried = await getMonitoringRun(a.ownerId, runId);
      expect(retried?.answers.find((a) => a.id === good.id)?.text).toBe(
        "Captured Acme answer.",
      );
      expect(retried?.answers.find((a) => a.id === good.id)?.status).toBe(
        "succeeded",
      );
      expect(retried?.answers.find((a) => a.id === failed.id)?.status).toBe(
        "pending",
      );
      expect(retried?.run.snapshot).toEqual(data.snapshot);
      const [usage] = await db
        .select()
        .from(monitoringUsage)
        .where(
          and(
            eq(monitoringUsage.ownerId, a.ownerId),
            eq(monitoringUsage.kind, "trial"),
          ),
        );
      expect(usage?.used).toBe(3);
      const jobs = await db
        .select()
        .from(backgroundJobs)
        .where(eq(backgroundJobs.projectId, a.project.id));
      expect(jobs).toHaveLength(2);
      if (!retried) throw new Error("Retried run missing.");
      await db
        .update(monitoringAnswers)
        .set({
          status: "succeeded",
          text: "A captured answer without tracked names.",
          actualModel: "gpt-4o-mini-actual",
          grounding: "confirmed",
          analysisStatus: "not_needed",
          finishedAt: new Date(),
        })
        .where(eq(monitoringAnswers.id, failed.id));
      await db
        .update(monitoringAnswers)
        .set({ analysisStatus: "failed" })
        .where(eq(monitoringAnswers.id, good.id));
      await db
        .update(monitoringRuns)
        .set({ status: "completed", finishedAt: new Date() })
        .where(eq(monitoringRuns.id, runId));
      await db
        .update(backgroundJobs)
        .set({ status: "succeeded", finishedAt: new Date() })
        .where(eq(backgroundJobs.id, retried.run.jobId));
      await retryMonitoringRun(a.ownerId, runId, crypto.randomUUID());
      const analysisRetry = await getMonitoringRun(a.ownerId, runId);
      expect(
        analysisRetry?.answers.find((a) => a.id === good.id)?.analysisStatus,
      ).toBe("pending");
      expect(analysisRetry?.answers.find((a) => a.id === good.id)?.text).toBe(
        "Captured Acme answer.",
      );
      expect(
        analysisRetry?.answers.every((a) => a.status === "succeeded"),
      ).toBe(true);
      const [afterAnalysisUsage] = await db
        .select()
        .from(monitoringUsage)
        .where(
          and(
            eq(monitoringUsage.ownerId, a.ownerId),
            eq(monitoringUsage.kind, "trial"),
          ),
        );
      expect(afterAnalysisUsage?.used).toBe(3);
      await toggleMonitoringQuestion(a.ownerId, good.questionId, false);
    } finally {
      await db
        .delete(users)
        .where(inArray(users.id, [a.ownerId, ...(b ? [b.ownerId] : [])]));
    }
  },
  60_000,
);

test("project caps and mutation scopes hold at the database boundary", async () => {
  const a = await fixture("caps-a");
  let b: Awaited<ReturnType<typeof fixture>> | null = null;
  try {
    b = await fixture("caps-b");
    const topics = await db
      .insert(monitoringTopics)
      .values(
        Array.from({ length: 10 }, (_, i) => ({
          projectId: a.project.id,
          workspaceId: a.workspace.id,
          name: `Topic ${i}`,
        })),
      )
      .returning();
    const topic = topics[0];
    if (!topic) throw new Error("Topic missing.");
    await expect(addMonitoringTopic(a.ownerId, "Over cap")).rejects.toThrow(
      "at most 10 topics",
    );
    const questions = await db
      .insert(monitoringQuestions)
      .values(
        Array.from({ length: 50 }, (_, i) => ({
          projectId: a.project.id,
          workspaceId: a.workspace.id,
          topicId: topic.id,
          text: `Which tool ${i}?`,
        })),
      )
      .returning();
    const first = questions[0];
    if (!first) throw new Error("Question missing.");
    const [inactive] = await db
      .insert(monitoringQuestions)
      .values({
        projectId: a.project.id,
        workspaceId: a.workspace.id,
        topicId: topic.id,
        text: "Inactive tool?",
        active: false,
      })
      .returning();
    if (!inactive) throw new Error("Inactive question missing.");
    await expect(
      addMonitoringQuestion(a.ownerId, {
        topicId: topic.id,
        text: "Over cap?",
        targetUrl: null,
      }),
    ).rejects.toThrow("50 active questions");
    await expect(
      toggleMonitoringQuestion(a.ownerId, inactive.id, true),
    ).rejects.toThrow("50 active questions");
    await expect(
      addMonitoringQuestion(b.ownerId, {
        topicId: topic.id,
        text: "Wrong owner?",
        targetUrl: null,
      }),
    ).rejects.toThrow("Topic not found");
    await removeMonitoringQuestion(b.ownerId, first.id);
    expect(
      (
        await db
          .select()
          .from(monitoringQuestions)
          .where(eq(monitoringQuestions.id, first.id))
      )[0]?.id,
    ).toBe(first.id);
    await db.insert(monitoringCompetitors).values(
      Array.from({ length: 10 }, (_, i) => ({
        projectId: a.project.id,
        workspaceId: a.workspace.id,
        name: `Rival ${i}`,
      })),
    );
    await expect(
      addMonitoringCompetitor(a.ownerId, {
        name: "Over cap",
        aliases: [],
        domain: null,
      }),
    ).rejects.toThrow("at most 10 competitors");
  } finally {
    await db
      .delete(users)
      .where(inArray(users.id, [a.ownerId, ...(b ? [b.ownerId] : [])]));
  }
}, 30_000);

test("an old worker cannot fail a new attempt and run completion updates its job", async () => {
  const a = await fixture("fence");
  try {
    const [job] = await db
      .insert(backgroundJobs)
      .values({
        projectId: a.project.id,
        workspaceId: a.workspace.id,
        kind: "monitoring",
        idempotencyKey: crypto.randomUUID(),
        status: "running",
        startedAt: new Date(),
        attempts: 1,
      })
      .returning();
    if (!job) throw new Error("Job missing.");
    const questionId = crypto.randomUUID();
    const snapshot: RunSnapshot = {
      version: 1,
      brandName: "Acme",
      description: "",
      websiteUrl: a.project.websiteUrl,
      countryCode: "US",
      languageCode: "en",
      replicates: 2,
      entities: [],
      questions: [
        {
          id: questionId,
          topicId: crypto.randomUUID(),
          topicName: "Tools",
          text: "Which tools?",
          specificity: "general",
          kind: "neutral",
          targetUrl: null,
        },
      ],
      engines: [
        {
          key: "openai",
          provider: "openai",
          model: "gpt-4o-mini",
          webSearch: true,
          route: "direct",
          funding: "trial",
          credentialId: null,
          instructions: "Saved instructions",
        },
      ],
    };
    const [run] = await db
      .insert(monitoringRuns)
      .values({
        projectId: a.project.id,
        workspaceId: a.workspace.id,
        jobId: job.id,
        requestId: crypto.randomUUID(),
        snapshot,
        status: "running",
        generation: 2,
        startedAt: new Date(),
        heartbeatAt: new Date(),
      })
      .returning();
    if (!run) throw new Error("Run missing.");
    const [good, pending] = await db
      .insert(monitoringAnswers)
      .values([
        {
          runId: run.id,
          projectId: a.project.id,
          workspaceId: a.workspace.id,
          questionId,
          engineKey: "openai",
          replicate: 1,
          status: "succeeded",
          text: "Saved response.",
          actualModel: "actual-model",
          grounding: "confirmed",
          analysisStatus: "not_needed",
        },
        {
          runId: run.id,
          projectId: a.project.id,
          workspaceId: a.workspace.id,
          questionId,
          engineKey: "openai",
          replicate: 2,
        },
      ])
      .returning();
    if (!good || !pending) throw new Error("Answers missing.");
    await failUncapturedAnswers(run.id, 1, "Stale worker failure");
    expect(
      (
        await db
          .select()
          .from(monitoringAnswers)
          .where(eq(monitoringAnswers.id, pending.id))
      )[0]?.status,
    ).toBe("pending");
    await failUncapturedAnswers(run.id, 2, "Current worker failure");
    await finalizeMonitoringRun(run.id, 1);
    expect(
      (
        await db
          .select()
          .from(monitoringRuns)
          .where(eq(monitoringRuns.id, run.id))
      )[0]?.status,
    ).toBe("running");
    expect(
      (
        await db
          .select()
          .from(backgroundJobs)
          .where(eq(backgroundJobs.id, job.id))
      )[0]?.status,
    ).toBe("running");
    await finalizeMonitoringRun(run.id, 2);
    const [finished] = await db
      .select()
      .from(monitoringRuns)
      .where(eq(monitoringRuns.id, run.id));
    const [finishedJob] = await db
      .select()
      .from(backgroundJobs)
      .where(eq(backgroundJobs.id, job.id));
    expect(finished?.status).toBe("partial");
    expect(finished?.finishedAt).not.toBeNull();
    expect(finishedJob?.status).toBe("succeeded");
    expect(finishedJob?.finishedAt).not.toBeNull();
    expect(
      (
        await db
          .select()
          .from(monitoringAnswers)
          .where(eq(monitoringAnswers.id, good.id))
      )[0]?.text,
    ).toBe("Saved response.");
  } finally {
    await db.delete(users).where(eq(users.id, a.ownerId));
  }
}, 30_000);
