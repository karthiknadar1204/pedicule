import "server-only";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import {
  backgroundJobs,
  monitoringAnswers,
  monitoringCompetitors,
  monitoringCredentials,
  monitoringProfiles,
  monitoringQuestions,
  monitoringRuns,
  monitoringTopics,
  monitoringUsage,
  workspaces,
} from "@/db/schema";
import { getOnboardingData } from "@/lib/connections";
import type { UserId } from "@/lib/domain/ids";
import {
  DEFAULT_ENGINES,
  PROVIDER_CATALOG,
  isSupportedEngine,
} from "./catalog";
import {
  decryptProviderSecret,
  encryptProviderSecret,
  maskProviderSecret,
} from "./crypto";
import {
  buildAnswerInstructions,
  classifyMentions,
  generateQuestions,
  suggestCompetitors,
  verifyCredential,
} from "./providers";
import { detectMentions, isBrandedQuestion } from "./detection";
import { calculateMetrics } from "./metrics";
import {
  enqueueMonitoringRun,
  requireMonitoringQueue,
} from "@/queue/monitoring";
import type { Mention, RunEngine, RunSnapshot } from "./types";

export const TRIAL_LIMIT = 20;
export const ANALYSIS_LIMIT = 30;
const idSchema = z.uuid();
const providerSchema = z.enum([
  "openai",
  "anthropic",
  "google",
  "perplexity",
  "concentrate",
]);
const engineSchema = z
  .object({
    provider: z.enum(["openai", "anthropic", "google", "perplexity"]),
    model: z.string().min(1).max(120),
    webSearch: z.boolean(),
  })
  .refine(isSupportedEngine, "Choose a supported model and search mode.");
const aliasesSchema = z
  .union([
    z.string().max(2000),
    z.array(z.string().trim().min(1).max(120)).max(20),
  ])
  .transform((value) => [
    ...new Set(
      (typeof value === "string" ? value.split(/[,\n]/) : value)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ])
  .pipe(z.array(z.string().max(120)).max(20));
const nullableUrl = z.preprocess(
  (v) => (v === "" || v === undefined ? null : v),
  z
    .url()
    .max(2048)
    .refine((s) => /^https?:/.test(s))
    .nullable(),
);
const questionSchema = z.object({
  topicId: idSchema,
  text: z.string().trim().min(1).max(2000),
  specificity: z.enum(["general", "mid", "niche"]).default("general"),
  kind: z.enum(["neutral", "branded"]).default("neutral"),
  targetUrl: nullableUrl,
});
const profileSchema = z.object({
  brandName: z.string().trim().min(1).max(120),
  aliases: aliasesSchema,
  description: z.string().trim().max(6000),
  engines: z.preprocess(
    (v) => (typeof v === "string" ? JSON.parse(v) : v),
    z.array(engineSchema).min(1).max(8),
  ),
  replicates: z.coerce.number().int().min(1).max(10),
});
export class MonitoringError extends Error {}
const scope = async (ownerId: UserId) => {
  const { project } = await getOnboardingData(ownerId);
  if (!project)
    throw new MonitoringError("Save a website before setting up monitoring.");
  return project;
};
function assertQueueConfigured() {
  try {
    requireMonitoringQueue();
  } catch {
    throw new MonitoringError(
      "The monitoring queue is not configured. Set REDIS_URL and start the worker.",
    );
  }
}
const period = () => new Date().toISOString().slice(0, 10);
export function reserveUsageStatement(
  ownerId: UserId,
  kind: "trial" | "analysis",
  count: number,
) {
  return db
    .insert(monitoringUsage)
    .values({
      ownerId,
      period: kind === "trial" ? "lifetime" : period(),
      kind,
      used: count,
      limit: kind === "trial" ? TRIAL_LIMIT : ANALYSIS_LIMIT,
    })
    .onConflictDoUpdate({
      target: [
        monitoringUsage.ownerId,
        monitoringUsage.period,
        monitoringUsage.kind,
      ],
      set: { used: sql`${monitoringUsage.used} + ${count}` },
    });
}
export async function reserveAnalysis(ownerId: UserId) {
  if (!process.env.OPENAI_API_KEY)
    throw new MonitoringError(
      "The included analysis service is not configured.",
    );
  try {
    await reserveUsageStatement(ownerId, "analysis", 1);
  } catch {
    throw new MonitoringError(
      "The daily included analysis allowance is used up.",
    );
  }
}
function projectLock(projectId: string) {
  return db.execute(sql`select pg_advisory_xact_lock(hashtext(${projectId}))`);
}

export async function getMonitoringWorkspace(ownerId: UserId) {
  const project = await scope(ownerId);
  const [profiles, topics, questions, competitors, credentials, runs, usage] =
    await Promise.all([
      db
        .select()
        .from(monitoringProfiles)
        .where(eq(monitoringProfiles.projectId, project.id)),
      db
        .select()
        .from(monitoringTopics)
        .where(eq(monitoringTopics.projectId, project.id))
        .orderBy(monitoringTopics.createdAt),
      db
        .select()
        .from(monitoringQuestions)
        .where(eq(monitoringQuestions.projectId, project.id))
        .orderBy(monitoringQuestions.createdAt),
      db
        .select()
        .from(monitoringCompetitors)
        .where(eq(monitoringCompetitors.projectId, project.id))
        .orderBy(monitoringCompetitors.createdAt),
      db
        .select({
          id: monitoringCredentials.id,
          provider: monitoringCredentials.provider,
          hint: monitoringCredentials.hint,
          verifiedAt: monitoringCredentials.verifiedAt,
          searchVerified: monitoringCredentials.searchVerified,
        })
        .from(monitoringCredentials)
        .where(eq(monitoringCredentials.projectId, project.id)),
      db
        .select()
        .from(monitoringRuns)
        .where(eq(monitoringRuns.projectId, project.id))
        .orderBy(desc(monitoringRuns.createdAt))
        .limit(50),
      db
        .select()
        .from(monitoringUsage)
        .where(
          and(
            eq(monitoringUsage.ownerId, ownerId),
            inArray(monitoringUsage.period, ["lifetime", period()]),
          ),
        ),
    ]);
  const profile = profiles[0] ?? {
    projectId: project.id,
    workspaceId: project.workspaceId,
    brandName: project.name,
    aliases: [],
    description: "",
    engines: DEFAULT_ENGINES,
    replicates: 1,
  };
  const availableEngines = PROVIDER_CATALOG.flatMap((provider) =>
    provider.models.map((model) => {
      const direct = credentials.find((c) => c.provider === provider.id);
      const router = credentials.find((c) => c.provider === "concentrate");
      const searchRouter =
        provider.id !== "perplexity" &&
        router?.searchVerified.includes(provider.id);
      const trial =
        provider.id === "openai" && Boolean(process.env.OPENAI_API_KEY);
      return {
        id: `${provider.id}:${model.id}`,
        provider: provider.id,
        providerName: provider.name,
        model: model.id,
        name: model.name,
        surface: provider.surface,
        enabled: Boolean(direct || searchRouter || trial),
        plainEnabled:
          provider.id !== "perplexity" && Boolean(direct || router || trial),
        searchEnabled: Boolean(direct || searchRouter || trial),
        plainFunding:
          provider.id === "perplexity"
            ? null
            : direct
              ? "byok"
              : router
                ? "router"
                : trial
                  ? "trial"
                  : null,
        searchFunding: direct
          ? "byok"
          : searchRouter
            ? "router"
            : trial
              ? "trial"
              : null,
        funding: direct
          ? "byok"
          : searchRouter
            ? "router"
            : trial
              ? "trial"
              : null,
      };
    }),
  );
  return {
    project,
    profile,
    topics: topics.map((topic) => ({
      ...topic,
      questions: questions.filter((q) => q.topicId === topic.id),
    })),
    competitors,
    credentials,
    runs,
    usage: {
      trialUsed: usage.find((u) => u.kind === "trial")?.used ?? 0,
      trialLimit: TRIAL_LIMIT,
      analysisUsed:
        usage.find((u) => u.kind === "analysis" && u.period === period())
          ?.used ?? 0,
      analysisLimit: ANALYSIS_LIMIT,
    },
    availableEngines,
  };
}
export async function getMonitoringRun(ownerId: UserId, rawRunId: unknown) {
  const project = await scope(ownerId);
  const runId = idSchema.parse(rawRunId);
  const [run] = await db
    .select()
    .from(monitoringRuns)
    .where(
      and(
        eq(monitoringRuns.id, runId),
        eq(monitoringRuns.projectId, project.id),
        eq(monitoringRuns.workspaceId, project.workspaceId),
      ),
    );
  if (!run) return null;
  const answers = await db
    .select()
    .from(monitoringAnswers)
    .where(
      and(
        eq(monitoringAnswers.runId, run.id),
        eq(monitoringAnswers.projectId, project.id),
      ),
    )
    .orderBy(monitoringAnswers.createdAt);
  return {
    project,
    run,
    snapshot: run.snapshot,
    answers,
    metrics: calculateMetrics(run.snapshot, answers),
  };
}
export async function saveMonitoringProfile(ownerId: UserId, input: unknown) {
  const project = await scope(ownerId);
  const data = profileSchema.parse(input);
  if (
    new Set(data.engines.map((e) => `${e.provider}:${e.model}:${e.webSearch}`))
      .size !== data.engines.length
  )
    throw new MonitoringError("Choose each model and mode only once.");
  await db
    .insert(monitoringProfiles)
    .values({
      projectId: project.id,
      workspaceId: project.workspaceId,
      ...data,
    })
    .onConflictDoUpdate({ target: monitoringProfiles.projectId, set: data });
}
export async function addMonitoringTopic(ownerId: UserId, input: unknown) {
  const project = await scope(ownerId);
  const name = z.string().trim().min(1).max(160).parse(input);
  const id = crypto.randomUUID();
  const [, result] = await db.batch([
    projectLock(project.id),
    db.execute(
      sql`insert into monitoring_topics(id, project_id, workspace_id, name) select ${id}::uuid, ${project.id}::uuid, ${project.workspaceId}::uuid, ${name} where (select count(*) from monitoring_topics where project_id=${project.id}::uuid)<10 returning id`,
    ),
  ]);
  if (!result.rows.length)
    throw new MonitoringError("A project can have at most 10 topics.");
}
export async function removeMonitoringTopic(ownerId: UserId, input: unknown) {
  const project = await scope(ownerId);
  const id = idSchema.parse(input);
  await db
    .delete(monitoringTopics)
    .where(
      and(
        eq(monitoringTopics.id, id),
        eq(monitoringTopics.projectId, project.id),
      ),
    );
}
async function insertQuestions(
  ownerId: UserId,
  values: z.infer<typeof questionSchema>[],
  source: "manual" | "ai",
) {
  const project = await scope(ownerId);
  const data = await getMonitoringWorkspace(ownerId);
  const entity = {
    key: "brand",
    name: data.profile.brandName,
    aliases: data.profile.aliases,
    kind: "brand",
    domain: new URL(project.websiteUrl).hostname,
  } satisfies RunSnapshot["entities"][number];
  for (const value of values)
    if (!data.topics.some((t) => t.id === value.topicId))
      throw new MonitoringError("Topic not found.");
  const rows = values.map(
    (v) =>
      ({
        ...v,
        id: crypto.randomUUID(),
        projectId: project.id,
        workspaceId: project.workspaceId,
        source,
        kind: isBrandedQuestion(v.text, entity) ? "branded" : v.kind,
      }) satisfies typeof monitoringQuestions.$inferInsert,
  );
  await db
    .batch([
      projectLock(project.id),
      db.execute(
        sql`select 1 / (case when (select count(*) from monitoring_questions where project_id=${project.id}::uuid and active) + ${rows.length} <= 50 then 1 else 0 end)`,
      ),
      db.insert(monitoringQuestions).values(rows),
    ])
    .catch(() => {
      throw new MonitoringError(
        "Could not add questions. Keep at most 50 active questions per project.",
      );
    });
}
export async function addMonitoringQuestion(ownerId: UserId, input: unknown) {
  await insertQuestions(ownerId, [questionSchema.parse(input)], "manual");
}
export async function updateMonitoringQuestion(
  ownerId: UserId,
  rawId: unknown,
  input: unknown,
) {
  const project = await scope(ownerId);
  const id = idSchema.parse(rawId);
  const data = questionSchema.omit({ topicId: true }).parse(input);
  const workspace = await getMonitoringWorkspace(ownerId);
  const branded = isBrandedQuestion(data.text, {
    key: "brand",
    kind: "brand",
    name: workspace.profile.brandName,
    aliases: workspace.profile.aliases,
    domain: new URL(project.websiteUrl).hostname,
  });
  await db
    .update(monitoringQuestions)
    .set({ ...data, kind: branded ? "branded" : data.kind })
    .where(
      and(
        eq(monitoringQuestions.id, id),
        eq(monitoringQuestions.projectId, project.id),
      ),
    );
}
export async function toggleMonitoringQuestion(
  ownerId: UserId,
  rawId: unknown,
  input: unknown,
) {
  const project = await scope(ownerId);
  const id = idSchema.parse(rawId);
  const active = z
    .preprocess(
      (v) => (v === "true" || v === "on" ? true : v === "false" ? false : v),
      z.boolean(),
    )
    .parse(input);
  await db
    .batch([
      projectLock(project.id),
      db.execute(
        sql`select 1 / (case when not ${active} or exists(select 1 from monitoring_questions where id=${id}::uuid and project_id=${project.id}::uuid and active) or (select count(*) from monitoring_questions where project_id=${project.id}::uuid and active)<50 then 1 else 0 end)`,
      ),
      db
        .update(monitoringQuestions)
        .set({ active })
        .where(
          and(
            eq(monitoringQuestions.id, id),
            eq(monitoringQuestions.projectId, project.id),
          ),
        ),
    ])
    .catch(() => {
      throw new MonitoringError("Keep at most 50 active questions.");
    });
}
export async function removeMonitoringQuestion(
  ownerId: UserId,
  input: unknown,
) {
  const project = await scope(ownerId);
  const id = idSchema.parse(input);
  await db
    .delete(monitoringQuestions)
    .where(
      and(
        eq(monitoringQuestions.id, id),
        eq(monitoringQuestions.projectId, project.id),
      ),
    );
}
export async function generateMonitoringQuestions(
  ownerId: UserId,
  rawTopicId: unknown,
  rawCount: unknown,
) {
  const topicId = idSchema.parse(rawTopicId);
  const count = z.coerce
    .number()
    .int()
    .min(1)
    .max(20)
    .parse(rawCount ?? 8);
  const data = await getMonitoringWorkspace(ownerId);
  const topic = data.topics.find((t) => t.id === topicId);
  if (!topic) throw new MonitoringError("Topic not found.");
  if (
    data.topics.flatMap((t) => t.questions).filter((q) => q.active).length +
      count >
    50
  )
    throw new MonitoringError("Keep at most 50 active questions.");
  await reserveAnalysis(ownerId);
  const generated = await generateQuestions({
    brandName: data.profile.brandName,
    aliases: data.profile.aliases,
    description: data.profile.description,
    topic: topic.name,
    count,
  });
  await insertQuestions(
    ownerId,
    generated.map((q) =>
      questionSchema.parse({ ...q, topicId, targetUrl: null }),
    ),
    "ai",
  );
}
export async function addMonitoringCompetitor(ownerId: UserId, input: unknown) {
  const project = await scope(ownerId);
  const data = z
    .object({
      name: z.string().trim().min(1).max(120),
      aliases: aliasesSchema,
      domain: z.preprocess(
        (v) => (v === "" || v === undefined ? null : v),
        z
          .string()
          .trim()
          .max(253)
          .regex(/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i)
          .nullable(),
      ),
    })
    .parse(input);
  const id = crypto.randomUUID();
  const [, result] = await db.batch([
    projectLock(project.id),
    db.execute(
      sql`insert into monitoring_competitors(id, project_id, workspace_id, name, aliases, domain) select ${id}::uuid, ${project.id}::uuid, ${project.workspaceId}::uuid, ${data.name}, ${JSON.stringify(data.aliases)}::jsonb, ${data.domain} where (select count(*) from monitoring_competitors where project_id=${project.id}::uuid)<10 returning id`,
    ),
  ]);
  if (!result.rows.length)
    throw new MonitoringError("A project can have at most 10 competitors.");
}
export async function removeMonitoringCompetitor(
  ownerId: UserId,
  input: unknown,
) {
  const project = await scope(ownerId);
  const id = idSchema.parse(input);
  await db
    .delete(monitoringCompetitors)
    .where(
      and(
        eq(monitoringCompetitors.id, id),
        eq(monitoringCompetitors.projectId, project.id),
      ),
    );
}
export async function suggestMonitoringCompetitors(ownerId: UserId) {
  const data = await getMonitoringWorkspace(ownerId);
  await reserveAnalysis(ownerId);
  return suggestCompetitors({
    brandName: data.profile.brandName,
    description: data.profile.description,
  });
}
export async function saveMonitoringCredential(
  ownerId: UserId,
  input: unknown,
) {
  const project = await scope(ownerId);
  const data = z
    .object({
      provider: providerSchema,
      apiKey: z.string().trim().min(8).max(4096),
    })
    .parse(input);
  const verified = await verifyCredential(data);
  const encrypted = {
    ciphertext: encryptProviderSecret({
      secret: data.apiKey,
      workspaceId: project.workspaceId,
      provider: data.provider,
    }),
    hint: maskProviderSecret(data.apiKey),
    searchVerified: verified.searchVerified,
    verifiedAt: new Date(),
  };
  await db
    .insert(monitoringCredentials)
    .values({
      ...encrypted,
      projectId: project.id,
      workspaceId: project.workspaceId,
      provider: data.provider,
    })
    .onConflictDoUpdate({
      target: [monitoringCredentials.projectId, monitoringCredentials.provider],
      set: { ...encrypted, id: crypto.randomUUID() },
    });
}
export async function removeMonitoringCredential(
  ownerId: UserId,
  input: unknown,
) {
  const project = await scope(ownerId);
  const id = idSchema.parse(input);
  await db
    .delete(monitoringCredentials)
    .where(
      and(
        eq(monitoringCredentials.id, id),
        eq(monitoringCredentials.projectId, project.id),
      ),
    );
}

export async function startMonitoringRun(
  ownerId: UserId,
  rawRequestId: unknown,
) {
  assertQueueConfigured();
  const requestId = idSchema.parse(rawRequestId);
  const data = await getMonitoringWorkspace(ownerId);
  const { project } = data;
  const existing = data.runs.find((r) => r.requestId === requestId);
  if (existing) return existing.id;
  const currentBrand = {
    key: "brand",
    kind: "brand",
    name: data.profile.brandName,
    aliases: data.profile.aliases,
    domain: new URL(project.websiteUrl).hostname,
  } satisfies RunSnapshot["entities"][number];
  const questions = data.topics.flatMap((t) =>
    t.questions
      .filter((q) => q.active)
      .map(
        (q) =>
          ({
            id: q.id,
            topicId: t.id,
            topicName: t.name,
            text: q.text,
            specificity: q.specificity,
            kind: isBrandedQuestion(q.text, currentBrand) ? "branded" : q.kind,
            targetUrl: q.targetUrl,
          }) satisfies RunSnapshot["questions"][number],
      ),
  );
  if (!questions.length)
    throw new MonitoringError(
      "Add at least one active question before starting a run.",
    );
  const credentials = await db
    .select()
    .from(monitoringCredentials)
    .where(eq(monitoringCredentials.projectId, project.id));
  const engines: RunEngine[] = data.profile.engines.map((engine) => {
    const direct = credentials.find((c) => c.provider === engine.provider);
    const router = credentials.find(
      (c) =>
        c.provider === "concentrate" &&
        (!engine.webSearch || c.searchVerified.includes(engine.provider)) &&
        engine.provider !== "perplexity",
    );
    if (direct)
      return {
        ...engine,
        instructions: buildAnswerInstructions({
          engine,
          countryCode: project.countryCode,
          languageCode: project.languageCode,
        }),
        key: `${engine.provider}:${engine.model}:${engine.webSearch ? "search" : "plain"}`,
        route: "direct",
        funding: "byok",
        credentialId: direct.id,
      };
    if (router)
      return {
        ...engine,
        instructions: buildAnswerInstructions({
          engine,
          countryCode: project.countryCode,
          languageCode: project.languageCode,
        }),
        key: `${engine.provider}:${engine.model}:${engine.webSearch ? "search" : "plain"}`,
        route: "concentrate",
        funding: "byok",
        credentialId: router.id,
      };
    if (engine.provider === "openai" && process.env.OPENAI_API_KEY)
      return {
        ...engine,
        instructions: buildAnswerInstructions({
          engine,
          countryCode: project.countryCode,
          languageCode: project.languageCode,
        }),
        key: `${engine.provider}:${engine.model}:${engine.webSearch ? "search" : "plain"}`,
        route: "direct",
        funding: "trial",
        credentialId: null,
      };
    throw new MonitoringError(
      `Add a verified key for ${engine.provider} before running this model.`,
    );
  });
  const total = questions.length * engines.length * data.profile.replicates;
  if (total > 200)
    throw new MonitoringError(
      "A run can request at most 200 answers. Reduce questions, models, or replicates.",
    );
  const snapshot: RunSnapshot = {
    version: 1,
    brandName: data.profile.brandName,
    description: data.profile.description,
    websiteUrl: project.websiteUrl,
    countryCode: project.countryCode,
    languageCode: project.languageCode,
    replicates: data.profile.replicates,
    questions,
    engines,
    entities: [
      {
        key: "brand",
        kind: "brand",
        name: data.profile.brandName,
        aliases: data.profile.aliases,
        domain: new URL(project.websiteUrl).hostname,
      },
      ...data.competitors.map(
        (c) =>
          ({
            key: c.id,
            kind: "competitor",
            name: c.name,
            aliases: c.aliases,
            domain: c.domain,
          }) satisfies RunSnapshot["entities"][number],
      ),
    ],
  };
  const runId = crypto.randomUUID();
  const slots = questions.flatMap((question) =>
    engines.flatMap((engine) =>
      Array.from({ length: snapshot.replicates }, (_, index) => ({
        runId,
        projectId: project.id,
        workspaceId: project.workspaceId,
        questionId: question.id,
        engineKey: engine.key,
        replicate: index + 1,
      })),
    ),
  );
  const trialCount =
    questions.length *
    engines.filter((e) => e.funding === "trial").length *
    snapshot.replicates;
  const jobInsert = db.insert(backgroundJobs).values({
    workspaceId: project.workspaceId,
    projectId: project.id,
    kind: "monitoring",
    idempotencyKey: requestId,
    maxAttempts: 1,
  });
  try {
    await db.batch([
      projectLock(project.id),
      jobInsert,
      db.insert(monitoringRuns).values({
        id: runId,
        projectId: project.id,
        workspaceId: project.workspaceId,
        jobId: sql`(select id from background_jobs where project_id=${project.id}::uuid and kind='monitoring' and idempotency_key=${requestId})`,
        requestId,
        snapshot,
      }),
      db.insert(monitoringAnswers).values(slots),
      ...(trialCount
        ? [reserveUsageStatement(ownerId, "trial", trialCount)]
        : []),
    ]);
  } catch {
    const [same] = await db
      .select()
      .from(monitoringRuns)
      .where(
        and(
          eq(monitoringRuns.projectId, project.id),
          eq(monitoringRuns.requestId, requestId),
        ),
      );
    if (same) return same.id;
    throw new MonitoringError(
      "A run is already active or the included answer allowance is too small for this run.",
    );
  }
  await dispatchRun(runId);
  return runId;
}
export async function dispatchRun(runId: string) {
  try {
    await enqueueMonitoringRun(runId);
    await db
      .update(monitoringRuns)
      .set({ dispatchError: null })
      .where(eq(monitoringRuns.id, runId));
  } catch {
    await db
      .update(monitoringRuns)
      .set({
        dispatchError:
          "Waiting for the monitoring queue. The worker will recover this saved run.",
      })
      .where(eq(monitoringRuns.id, runId));
  }
}
export async function retryMonitoringRun(
  ownerId: UserId,
  rawRunId: unknown,
  rawRequestId: unknown,
) {
  assertQueueConfigured();
  const requestId = idSchema.parse(rawRequestId);
  const data = await getMonitoringRun(ownerId, rawRunId);
  if (!data) throw new MonitoringError("Run not found.");
  if (data.run.status === "running" || data.run.status === "queued")
    return data.run.id;
  const failed = data.answers.filter((a) => a.status === "failed");
  const failedAnalysis = data.answers.filter(
    (a) => a.status === "succeeded" && a.analysisStatus === "failed",
  );
  if (!failed.length && !failedAnalysis.length)
    throw new MonitoringError(
      "This run has no failed answers or analysis to retry.",
    );
  const trialCount = failed.filter(
    (a) =>
      data.snapshot.engines.find((e) => e.key === a.engineKey)?.funding ===
      "trial",
  ).length;
  try {
    await db.execute(sql`with eligible as (
      select id from monitoring_runs where id=${data.run.id}::uuid and project_id=${data.project.id}::uuid and status in ('completed','partial','failed') for update
    ), new_job as (
      insert into background_jobs(workspace_id,project_id,kind,idempotency_key,max_attempts)
      select ${data.project.workspaceId}::uuid,${data.project.id}::uuid,'monitoring',${requestId},1 from eligible
      on conflict(project_id,kind,idempotency_key) do nothing returning id
    ), changed_run as (
      update monitoring_runs set status='queued',error=null,finished_at=null,job_id=new_job.id,updated_at=now()
      from new_job where monitoring_runs.id=${data.run.id}::uuid returning monitoring_runs.id
    ), reset_answers as (
      update monitoring_answers set
        status=case when status='failed' then 'pending' else status end,
        error=case when status='failed' then null else error end,
        started_at=case when status='failed' then null else started_at end,
        finished_at=case when status='failed' then null else finished_at end,
        analysis_status=case when status='succeeded' and analysis_status='failed' then 'pending' else analysis_status end,
        analysis_error=case when status='succeeded' and analysis_status='failed' then null else analysis_error end,updated_at=now()
      where run_id in(select id from changed_run) and (status='failed' or (status='succeeded' and analysis_status='failed')) returning id
    ), quota as (
      insert into monitoring_usage(owner_id,period,kind,used,"limit")
      select ${ownerId},'lifetime','trial',${trialCount},${TRIAL_LIMIT} where ${trialCount}>0 and exists(select 1 from changed_run)
      on conflict(owner_id,period,kind) do update set used=monitoring_usage.used+excluded.used
      returning used
    ) select id from changed_run`);
  } catch {
    throw new MonitoringError(
      "Retry could not start. Check the active run and included answer allowance.",
    );
  }
  const current = await getMonitoringRun(ownerId, data.run.id);
  if (current?.run.status === "queued") await dispatchRun(data.run.id);
  return data.run.id;
}

export async function readRunCredential(
  engine: RunEngine,
  workspaceId: string,
  projectId: string,
) {
  if (engine.funding === "trial") {
    if (!process.env.OPENAI_API_KEY)
      throw new MonitoringError("The included model key is unavailable.");
    return process.env.OPENAI_API_KEY;
  }
  const [credential] = await db
    .select()
    .from(monitoringCredentials)
    .where(
      and(
        eq(
          monitoringCredentials.id,
          engine.credentialId ?? "00000000-0000-0000-0000-000000000000",
        ),
        sql`${monitoringCredentials.workspaceId} = ${workspaceId}::uuid`,
        sql`${monitoringCredentials.projectId} = ${projectId}::uuid`,
      ),
    );
  if (
    !credential ||
    credential.provider !==
      (engine.route === "concentrate" ? "concentrate" : engine.provider)
  )
    throw new MonitoringError(
      "The provider key saved for this run was removed or replaced. Start a new run with your current key.",
    );
  return decryptProviderSecret({
    ciphertext: credential.ciphertext,
    workspaceId,
    provider: credential.provider,
  });
}
export async function analyzeCapturedAnswer(
  ownerId: UserId,
  question: string,
  answer: string,
  snapshot: RunSnapshot,
): Promise<{
  mentions: Mention[];
  status: (typeof monitoringAnswers.$inferSelect)["analysisStatus"];
  error: string | null;
}> {
  const mentions = detectMentions(answer, snapshot.entities);
  if (!mentions.length)
    return {
      mentions,
      status:
        "not_needed" satisfies (typeof monitoringAnswers.$inferSelect)["analysisStatus"],
      error: null,
    };
  try {
    await reserveAnalysis(ownerId);
    const judgments = await classifyMentions({
      question,
      answer,
      entities: snapshot.entities.filter((e) =>
        mentions.some((m) => m.entityKey === e.key),
      ),
    });
    return {
      mentions: mentions.map((mention) => {
        const judgment = judgments.find(
          (j) => j.entityKey === mention.entityKey,
        );
        return {
          ...mention,
          sentiment: judgment?.sentiment ?? null,
          recommended: judgment?.recommended ?? null,
        };
      }),
      status:
        "complete" satisfies (typeof monitoringAnswers.$inferSelect)["analysisStatus"],
      error: null,
    };
  } catch {
    return {
      mentions,
      status:
        "failed" satisfies (typeof monitoringAnswers.$inferSelect)["analysisStatus"],
      error: "Analysis unavailable. The captured answer is retained.",
    };
  }
}
export async function runOwner(
  workspaceId: (typeof monitoringRuns.$inferSelect)["workspaceId"],
) {
  const [workspace] = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId));
  if (!workspace) throw new MonitoringError("Workspace unavailable.");
  return workspace.ownerId;
}
