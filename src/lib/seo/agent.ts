import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { UserId } from "@/lib/domain/ids";
import type { SeoAgentJournal } from "./activity-types";
import { checkSeoRevision, isSeoWritePath } from "./checks";
import { loadSeoRuntime } from "./runtime";
import { publicUrl, safePublicFetch } from "./network";
import {
  collectBaselineEvidence,
  collectRepositoryEvidence,
  collectSearchConsolePairs,
  inspectPublicResponse,
  robotsAllow,
  verifyPublicRevision,
} from "./tools";
import {
  DRAFT_INSTRUCTIONS,
  REVIEW_INSTRUCTIONS,
  safePublicPath,
  sameWebsiteUrl,
  seoDraftOutputSchema,
  seoReviewOutputSchema,
  productEvidence,
  validateSeoDraftOutput,
  validateSeoReviewOutput,
} from "./prompt";
import {
  defineSeoTool,
  runSeoToolLoop,
  toolExplanation,
  type SeoTool,
  type SeoToolResult,
} from "./loop";
import {
  createSeoModelClient,
  createFundedSeoModelClient,
  SeoModelError,
  SeoProviderRejection,
} from "./model";
import type {
  SeoDraft,
  SeoEvidence,
  SeoPublicationResult,
  SeoReviewInput,
  SeoReviewResult,
  SeoRevisionInput,
  SeoRevisionResult,
  SeoSourceSnapshot,
} from "./types";
export {
  createSeoModelClient,
  parseSeoModelResponse,
  SeoModelError,
} from "./model";

const json = (value: unknown) => z.json().parse(value);
function publicEvidenceContext(evidence: SeoEvidence[]) {
  let remaining = 25_000;
  return evidence
    .filter((item) => ["website", "repository", "research"].includes(item.kind))
    .flatMap((item) => {
      if (remaining < 300) return [];
      const summary = item.summary.slice(0, remaining - 100);
      remaining -= summary.length + 100;
      return [
        {
          ...item,
          summary:
            summary.length < item.summary.length
              ? `${summary}\n[Source excerpt truncated for drafting context.]`
              : summary,
        },
      ];
    });
}
const evidenceId = (kind: string, value: string) =>
  `${kind}_${createHash("sha256").update(value).digest("hex").slice(0, 20)}`;
const explain = z.object(toolExplanation).strict();
const observation = <T>(
  value: unknown,
  evidence: SeoEvidence[] = [],
): SeoToolResult<T> => ({
  kind: "observation",
  observation: json(value),
  evidenceIds: evidence.map((item) => item.id),
});

async function inspectPage(url: URL) {
  const robotsUrl = new URL("/robots.txt", url);
  const robots = await safePublicFetch(robotsUrl, {
    maxBytes: 150_000,
    timeoutMs: 8000,
  });
  if (
    robots.status >= 500 ||
    (robots.status === 200 &&
      !robotsAllow(robots.body.toString("utf8"), url.pathname))
  )
    throw new Error(
      "This page could not be inspected under the robots policy.",
    );
  const response = await safePublicFetch(url, {
    maxBytes: 750_000,
    timeoutMs: 12_000,
  });
  if (!sameWebsiteUrl(response.url, url.href))
    throw new Error(
      "The inspected page redirected outside its approved origin.",
    );
  return {
    page: inspectPublicResponse(response),
    policy: {
      url: robots.url,
      status: robots.status,
      observedAt: new Date().toISOString(),
      path: url.pathname,
      allowed: true,
    },
  };
}

export function createSeoReviewTools({
  ownerId,
  input,
  stages,
  research,
}: {
  ownerId: UserId;
  input: SeoReviewInput;
  stages: Awaited<ReturnType<typeof loadSeoRuntime>>["stages"];
  research: ReturnType<typeof createSeoModelClient>["research"];
}) {
  const collected = new Map<string, SeoEvidence>();
  const loadedPaths = input.source.repository.files
    .filter((file) => isSeoWritePath(file.path) && file.content !== null)
    .map((file) => file.path);
  const researchSources = new Set<string>();
  let publicReads = 0,
    searches = 0;
  const remember = (items: SeoEvidence[]) => {
    for (const item of items) collected.set(item.id, item);
    return items;
  };
  const tool = <A>(
    config: Parameters<typeof defineSeoTool<A, SeoReviewResult>>[0],
  ) => defineSeoTool<A, SeoReviewResult>(config);
  const tools: SeoTool<SeoReviewResult>[] = [
    tool({
      name: "read_project_context",
      description:
        "Read the owner's selected canonical website, frozen repository identity and available baseline dates. This is configuration, not verified product capability evidence.",
      schema: explain,
      execute: async () => {
        const context: SeoEvidence = {
          id: "project_context",
          kind: "website",
          title: "Owner-selected project context",
          url: input.source.websiteUrl,
          observedAt: new Date().toISOString(),
          summary: JSON.stringify({
            status: 0,
            websiteUrl: input.source.websiteUrl,
            repository: input.source.repository.repository,
            baseSha: input.source.repository.baseSha,
            limitation:
              "Owner configuration only. No public page was fetched by this tool.",
          }),
        };
        remember([context]);
        return observation(context, [context]);
      },
    }),
    tool({
      name: "read_search_performance",
      description:
        "Read the frozen Search Console property report. Its independent query and page lists cannot establish query-to-page relationships.",
      schema: explain,
      execute: async () => {
        const items = remember(
          collectBaselineEvidence(input).filter(
            (item) => item.kind === "search_console",
          ),
        );
        return observation(
          { evidence: items, available: items.length > 0 },
          items,
        );
      },
    }),
    tool({
      name: "read_ai_answers",
      description:
        "Read saved API answers, mentions and sources. This is a controlled API sample, never consumer chats or Google AI Overview data.",
      schema: explain,
      execute: async () => {
        const items = remember(
          collectBaselineEvidence(input).filter(
            (item) => item.kind === "ai_sample",
          ),
        );
        return observation(
          { evidence: items, available: items.length > 0 },
          items,
        );
      },
    }),
    tool({
      name: "read_search_landing_pairs",
      description:
        "Request actual joint query/page rows for the saved Search Console reporting window using the owner's currently authorized connection.",
      schema: explain,
      execute: async () => {
        const pair = await collectSearchConsolePairs(ownerId, input);
        const items = remember(pair ? [pair] : []);
        return observation(
          {
            evidence: items,
            limitation: pair
              ? "Joint returned top rows only; see recorded reporting limitations."
              : "Joint query/page data was unavailable. Do not join the separate lists.",
          },
          items,
        );
      },
    }),
    tool({
      name: "list_repository_files",
      description:
        "List supported public content paths in the frozen repository. Loaded source bytes can be read with read_repository_file.",
      schema: z
        .object({ ...toolExplanation, prefix: z.string().max(200) })
        .strict(),
      execute: async ({ prefix }) => {
        const files = input.source.repository.files.filter(
          (file) => isSeoWritePath(file.path) && file.path.startsWith(prefix),
        );
        return observation({
          baseSha: input.source.repository.baseSha,
          files: files.slice(0, 180).map((file) => ({
            path: file.path,
            sha: file.sha,
            size: file.size,
            loaded: file.content !== null,
          })),
          truncated: files.length > 180,
        });
      },
    }),
    tool({
      name: "read_repository_file",
      description:
        "Read one loaded, approved public-content source file at the pinned commit. Requests cannot select another repository or account.",
      schema: z
        .object({ ...toolExplanation, path: z.enum(loadedPaths) })
        .strict(),
      execute: async ({ path }) => {
        if (!isSeoWritePath(path))
          throw new Error("This path is outside public-content scope.");
        const source = input.source.repository.files.find(
          (file) => file.path === path,
        );
        if (!source || source.content === null)
          throw new Error("The pinned source bytes are not available.");
        const item = collectRepositoryEvidence({
          ...input,
          source: {
            ...input.source,
            repository: { ...input.source.repository, files: [source] },
          },
        })[0];
        if (!item) throw new Error("No public source evidence was available.");
        remember([item]);
        return observation(item, [item]);
      },
    }),
    tool({
      name: "fetch_public_page",
      description:
        "Inspect one signed-out public path on the selected canonical website, after checking robots.txt. Returns actual status, headings, links and text.",
      schema: z
        .object({ ...toolExplanation, path: z.string().min(1).max(500) })
        .strict(),
      execute: async ({ path }) => {
        if (!safePublicPath(path) || ++publicReads > 10)
          throw new Error(
            "This public path or inspection limit is unsupported.",
          );
        const { page, policy } = await inspectPage(
          new URL(path, input.source.websiteUrl),
        );
        const item: SeoEvidence = {
          id: evidenceId("website", page.url),
          kind: "website",
          title: page.title ?? path,
          url: page.url,
          observedAt: new Date().toISOString(),
          summary: JSON.stringify(page),
        };
        remember([item]);
        return observation({ evidence: item, robotsPolicy: policy }, [item]);
      },
    }),
    tool({
      name: "search_web",
      usesModel: true,
      description:
        "Research a public buyer question using native web search. Use public language only, never private metrics or repository source. Read a returned source before citing it as independently inspected evidence.",
      schema: z
        .object({
          ...toolExplanation,
          question: z.string().trim().min(3).max(1200),
        })
        .strict(),
      execute: async ({ question }, context) => {
        if (++searches > 2)
          throw new Error("The public research search limit was reached.");
        try {
          const result = await research({
            ownerId,
            websiteUrl: input.source.websiteUrl,
            countryCode: input.source.countryCode,
            context: question,
            ...context,
          });
          for (const source of result.sources) researchSources.add(source.url);
          return observation({
            summary: result.text.slice(0, 6000),
            sources: result.sources,
            model: result.model,
            limitation:
              "Search-generated summary. Read the relevant source to register inspected evidence.",
          });
        } catch (error) {
          if (error instanceof SeoProviderRejection && error.status === 400)
            return observation({
              available: false,
              limitation:
                "Native research was rejected by the configured model. Continue with independently collected evidence or report this research gap.",
            });
          throw error;
        }
      },
    }),
    tool({
      name: "read_research_source",
      description:
        "Read one public URL returned by search_web and register its actual content as cited research evidence. This does not verify product facts.",
      schema: z
        .object({ ...toolExplanation, url: z.string().url().max(2048) })
        .strict(),
      execute: async ({ url }) => {
        const approved = publicUrl(url);
        if (!researchSources.has(approved.href) || ++publicReads > 10)
          throw new Error(
            "Choose a returned source within the public read limit.",
          );
        const { page, policy } = await inspectPage(approved);
        const item: SeoEvidence = {
          id: evidenceId("research", page.url),
          kind: "research",
          title: page.title ?? page.url,
          url: page.url,
          observedAt: new Date().toISOString(),
          summary: JSON.stringify(page),
        };
        remember([item]);
        return observation({ evidence: item, robotsPolicy: policy }, [item]);
      },
    }),
    tool({
      name: "read_workflow_stage",
      description:
        "Read the pinned workflow's capability and completion requirements for one stage. Instructions are already supplied; this tool makes the selected stage explicit in the activity history.",
      schema: z
        .object({ ...toolExplanation, stage: z.number().int().min(1).max(22) })
        .strict(),
      execute: async ({ stage }) =>
        observation({
          stage: stages[stage - 1],
          limitation:
            "A workflow instruction is not evidence that a check was performed.",
        }),
    }),
    tool({
      name: "finish_review",
      description:
        "Finish with one supported action, gather request, observation or no change. Cite only evidence collected through tools. Return all 22 stage assessments truthfully.",
      schema: () => {
        const productIds = [...collected.values()]
          .filter(productEvidence)
          .map((item) => item.id);
        const [change, gather, observe, noChange] =
          seoReviewOutputSchema.shape.recommendation.options;
        const uncertain = z.discriminatedUnion("kind", [gather, observe]);
        if (!productIds.length)
          return z
            .object({
              ...toolExplanation,
              result: seoReviewOutputSchema.extend({
                facts: seoReviewOutputSchema.shape.facts.max(0),
                recommendation: uncertain,
              }),
            })
            .strict();
        const facts = z
          .array(
            seoReviewOutputSchema.shape.facts.element.extend({
              evidenceIds: z.array(z.enum(productIds)).min(1).max(12),
            }),
          )
          .max(12);
        const verified = seoReviewOutputSchema.extend({
          facts: facts.min(1),
          recommendation: z.discriminatedUnion("kind", [change, noChange]),
        });
        const limited = seoReviewOutputSchema.extend({
          facts,
          recommendation: uncertain,
        });
        return z
          .object({ ...toolExplanation, result: z.union([verified, limited]) })
          .strict();
      },
      finish: true,
      execute: async ({ result }) => {
        const checked = validateSeoReviewOutput(
          result,
          input,
          [...collected.values()],
          isSeoWritePath,
        );
        return {
          kind: "finish",
          result: checked,
          summary: checked.recommendation.summary.slice(0, 1200),
          evidenceIds: checked.recommendation.evidenceIds,
        };
      },
    }),
  ];
  return tools.filter(
    (tool) => tool.name !== "read_repository_file" || loadedPaths.length > 0,
  );
}

export function createSeoRevisionTools({
  ownerId,
  input,
  check = checkSeoRevision,
}: {
  ownerId: UserId;
  input: SeoRevisionInput;
  check?: typeof checkSeoRevision;
}) {
  let latest: {
    id: string;
    draft: SeoDraft;
    checked: SeoRevisionResult | null;
  } | null = null;
  let candidates = 0;
  const tool = <A>(
    config: Parameters<typeof defineSeoTool<A, SeoRevisionResult>>[0],
  ) => defineSeoTool<A, SeoRevisionResult>(config);
  return [
    tool({
      name: "read_approved_file",
      description:
        "Read the original pinned bytes of a file within the owner-confirmed brief's exact write scope.",
      schema: z
        .object({ ...toolExplanation, path: z.string().min(1).max(400) })
        .strict(),
      execute: async ({ path }) => {
        if (
          input.result.recommendation.kind !== "change" ||
          !input.result.recommendation.brief.writeScope.includes(path)
        )
          throw new Error("This file is outside the approved scope.");
        const file = input.review.source.repository.files.find(
          (file) => file.path === path,
        );
        if (file && file.content === null)
          throw new Error("The pinned bytes are missing.");
        return observation({
          path,
          before: file?.content ?? null,
          baseSha: input.review.source.repository.baseSha,
        });
      },
    }),
    tool({
      name: "propose_candidate",
      description:
        "Prepare complete replacement bytes within the exact approved scope. Maximum three candidates including two repairs. This never writes remotely or approves a revision.",
      schema: z
        .object({ ...toolExplanation, draft: seoDraftOutputSchema })
        .strict(),
      execute: async ({ draft }) => {
        if (candidates >= 3)
          throw new Error(
            "The draft repair limit was reached. Finish the latest checked candidate with its limitations.",
          );
        const validated = validateSeoDraftOutput(draft, input, isSeoWritePath);
        latest = {
          id: `candidate_${++candidates}`,
          draft: validated,
          checked: null,
        };
        return observation({
          candidateId: latest.id,
          files: validated.files.map((file) => ({
            path: file.path,
            beforeBytes: Buffer.byteLength(file.before ?? ""),
            afterBytes: Buffer.byteLength(file.after ?? ""),
          })),
          checked: false,
        });
      },
    }),
    tool({
      name: "run_candidate_checks",
      description:
        "Run actual server and isolated repository checks on the latest candidate. Inspect failures, then propose repaired bytes if useful. Check results cannot be supplied by the model.",
      schema: z
        .object({ ...toolExplanation, candidateId: z.string().min(1).max(100) })
        .strict(),
      execute: async ({ candidateId }) => {
        if (!latest || latest.id !== candidateId)
          throw new Error("Choose the latest candidate.");
        latest.checked = await check({ ownerId, input, draft: latest.draft });
        return observation({
          candidateId,
          digest: latest.checked.digest,
          checks: latest.checked.checks,
          diff: latest.checked.diff,
          requiredPassed: latest.checked.checks
            .filter((check) => check.required)
            .every((check) => check.status === "passed"),
          nextAction: latest.checked.checks.some(
            (check) => check.required && check.status !== "passed",
          )
            ? "Repair within the existing scope and check again, or preserve a blocked draft with truthful failed checks."
            : "Finish this exact checked candidate for owner review.",
        });
      },
    }),
    tool({
      name: "finish_revision",
      description:
        "Finish only the latest actually checked candidate. Failed required checks remain visible and block delivery. The server returns its immutable checked bytes and digest.",
      schema: z
        .object({ ...toolExplanation, candidateId: z.string().min(1).max(100) })
        .strict(),
      finish: true,
      execute: async ({ candidateId }) => {
        if (!latest?.checked || latest.id !== candidateId)
          throw new Error("Only the latest checked candidate can finish.");
        const result = latest.checked;
        return {
          kind: "finish",
          result,
          summary: result.summary.slice(0, 1200),
          evidenceIds: input.result.recommendation.evidenceIds,
        };
      },
    }),
  ];
}

export async function runSeoReview({
  ownerId,
  input,
  journal,
}: {
  ownerId: UserId;
  input: SeoReviewInput;
  journal: SeoAgentJournal;
}): Promise<SeoReviewResult> {
  const runtime = await loadSeoRuntime({ mode: "review" });
  if (
    runtime.manifestHash !== input.skill.manifestHash ||
    runtime.version !== input.skill.version
  )
    throw new SeoModelError(
      "The SEO workflow changed. Start a new review to use its current version.",
    );
  const model = await createFundedSeoModelClient(ownerId);
  return runSeoToolLoop({
    ownerId,
    mode: "review",
    runtimeVersion: runtime.version,
    instructions: `${REVIEW_INSTRUCTIONS}\n\n${runtime.instructions}`,
    initial: json({
      websiteUrl: input.source.websiteUrl,
      countryCode: input.source.countryCode,
      languageCode: input.source.languageCode,
      repository: input.source.repository.repository,
      baseSha: input.source.repository.baseSha,
      baselineAvailable: {
        searchConsole: Boolean(input.baseline.searchConsole),
        aiAnswers: Boolean(input.baseline.monitoring),
      },
      task: "Inspect the available measurements and public content. Investigate what the observations support, then finish one evidence-backed SEO review. Read actual product evidence before proposing facts. Do not force a content change.",
    }),
    tools: createSeoReviewTools({
      ownerId,
      input,
      stages: runtime.stages,
      research: model.research,
    }),
    model: model.round,
    remainingRequests: model.remainingRequests,
    journal,
  });
}
export async function draftSeoRevision({
  ownerId,
  input,
  journal,
}: {
  ownerId: UserId;
  input: SeoRevisionInput;
  journal: SeoAgentJournal;
}): Promise<SeoRevisionResult> {
  if (
    input.result.recommendation.kind !== "change" ||
    input.factsVersion < 1 ||
    !input.facts.length
  )
    throw new SeoModelError(
      "Confirm the public product facts before preparing a draft.",
    );
  const runtime = await loadSeoRuntime({ mode: "draft" });
  if (runtime.manifestHash !== input.review.skill.manifestHash)
    throw new SeoModelError(
      "The SEO workflow changed. Start a new review before drafting.",
    );
  const model = await createFundedSeoModelClient(ownerId);
  return runSeoToolLoop({
    ownerId,
    mode: "revision",
    runtimeVersion: runtime.version,
    instructions: `${DRAFT_INSTRUCTIONS}\n\n${runtime.instructions}`,
    initial: json({
      websiteUrl: input.review.source.websiteUrl,
      baseSha: input.review.source.repository.baseSha,
      factsVersion: input.factsVersion,
      confirmedPublicFacts: input.facts,
      brief: input.result.recommendation.brief,
      publicEvidence: publicEvidenceContext(input.result.evidence),
      requestedChanges: input.instructions,
      task: "Read the approved files, propose one candidate, run checks, repair based on actual failures when useful, and finish only the latest checked candidate. Required checks that fail or cannot run must remain visible.",
    }),
    tools: createSeoRevisionTools({ ownerId, input }),
    model: model.round,
    remainingRequests: model.remainingRequests,
    journal,
    initialEvidenceIds: input.result.evidence.map((item) => item.id),
  });
}
export async function verifySeoPublication(input: {
  source: SeoSourceSnapshot;
  revision: SeoRevisionResult;
  mergedCommitSha: string;
}): Promise<SeoPublicationResult> {
  return verifyPublicRevision(input);
}
