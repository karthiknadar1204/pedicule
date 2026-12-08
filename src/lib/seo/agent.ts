import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { UserId } from "@/lib/domain/ids";
import type { SeoAgentJournal } from "./activity-types";
import {
  filterGroupsSchema,
  searchTypeSchema,
  searchAnalyticsRequestSchema,
} from "@/lib/search-console/query";
import type * as SearchConsoleOperations from "@/lib/search-console/operations";
import { checkSeoRevision, isSeoWritePath } from "./checks";
import { loadSeoRuntime, seoProcedureRequestSchema } from "./runtime";
import { CURRENT_SEO_POLICY_VERSION } from "./workflow-policy";
import {
  readableSeoRepositoryPath,
  repositoryRoutes,
  verifySeoRepositoryFile,
} from "./inventory";
import { readSeoRepositoryBlob } from "./github";
import {
  createSeoResearchStore,
  seoKeywordInputSchema,
  seoCustomerQuestionInputSchema,
  seoOpportunityInputSchema,
  seoChangeOptions,
} from "./research";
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
  seoModelReviewOutputSchema,
  modelSeoReviewToStored,
  productEvidence,
  observedProductQuotes,
  validateSeoDraftOutput,
  SeoValidationError,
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
  SeoBudgetError,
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
function boundedGoogleItems<T>(items: T[], maximum = 20) {
  let characters = 0;
  const selected: T[] = [];
  for (const item of items.slice(0, maximum)) {
    const size = JSON.stringify(item).length;
    if (characters + size > 12_000) break;
    selected.push(item);
    characters += size;
  }
  return selected;
}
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

export function boundedStoredSeoEvidence(item: SeoEvidence): SeoEvidence {
  if (item.summary.length <= 3500) return item;
  let summary = `${item.summary.slice(0, 3300)}\n[Observed source excerpt truncated.]`;
  if (item.kind === "website" || item.kind === "research") {
    try {
      const parsed = z
        .object({
          status: z.number(),
          text: z.string(),
          title: z.string().nullable().optional(),
          description: z.string().nullable().optional(),
          headings: z.array(z.string()).optional(),
          url: z.string().optional(),
        })
        .parse(JSON.parse(item.summary));
      summary = JSON.stringify({
        ...parsed,
        text: parsed.text.slice(0, 2000),
        title: parsed.title?.slice(0, 300),
        description: parsed.description?.slice(0, 500),
        headings: parsed.headings
          ?.slice(0, 4)
          .map((heading) => heading.slice(0, 100)),
        truncated: true,
      });
    } catch {}
  }
  return { ...item, summary };
}
function observedFactCandidates(evidence: SeoEvidence[]) {
  const candidates = new Map<string, { text: string; evidenceIds: string[] }>();
  let characters = 0;
  for (const item of evidence.filter(productEvidence)) {
    if (item.kind === "website" && item.url) {
      const path = new URL(item.url).pathname;
      if (
        /\/(?:robots\.txt|(?:sitemap[^/]*\.(?:xml|txt))|llms(?:-full)?\.txt)$/i.test(
          path,
        )
      )
        continue;
    }
    const quotes = observedProductQuotes(item);
    const orderedQuotes =
      item.kind === "website"
        ? [...quotes.slice(1), ...quotes.slice(0, 1)]
        : quotes;
    const excerpts = orderedQuotes
      .flatMap((quote) =>
        quote.length <= 600
          ? [quote]
          : quote.split(/(?<=[.!?])\s+(?=[\p{Lu}\p{N}])/u),
      )
      .filter((text) => text.length >= 12 && text.length <= 600)
      .slice(0, 4);
    for (const text of excerpts) {
      const existing = candidates.get(text);
      if (existing) {
        if (!existing.evidenceIds.includes(item.id))
          existing.evidenceIds.push(item.id);
        continue;
      }
      if (candidates.size >= 12 || characters + text.length > 3500) continue;
      candidates.set(text, { text, evidenceIds: [item.id] });
      characters += text.length;
    }
  }
  return [...candidates.values()];
}
export function seoInitialIntakeContext(input: SeoReviewInput) {
  let characters = 0;
  const evidence: SeoEvidence[] = [];
  for (const item of input.intake?.evidence ?? []) {
    const bounded = boundedStoredSeoEvidence(item);
    const size = JSON.stringify(bounded).length;
    if (characters + size > 12_000 || evidence.length >= 6) break;
    evidence.push(bounded);
    characters += size;
  }
  const writablePaths = input.source.repository.files
    .filter((file) => file.mode === "100644" && isSeoWritePath(file.path))
    .map((file) => file.path);
  const routes = repositoryRoutes(input.source.repository.files).filter(
    (route) => writablePaths.includes(route.repositoryPath),
  );
  return {
    evidence,
    factCandidates: observedFactCandidates(evidence),
    repository: {
      writablePaths: writablePaths.slice(0, 60),
      routes: routes.slice(0, 30),
      truncated:
        input.source.repository.truncated ||
        writablePaths.length > 60 ||
        routes.length > 30,
    },
    totalEvidence: input.intake?.evidence.length ?? 0,
    remainingEvidence: (input.intake?.evidence.length ?? 0) - evidence.length,
    coverage: input.intake
      ? {
          ...input.intake.coverage,
          gaps: input.intake.coverage.gaps.slice(0, 10),
          repositoryRoutes: input.intake.coverage.repositoryRoutes.slice(0, 15),
          limitations: input.intake.coverage.limitations.slice(0, 10),
        }
      : null,
  };
}

export function createSeoReviewTools({
  ownerId,
  input,
  stages,
  research,
  runtime,
  google,
}: {
  ownerId: UserId;
  input: SeoReviewInput;
  stages: Awaited<ReturnType<typeof loadSeoRuntime>>["stages"];
  research: ReturnType<typeof createSeoModelClient>["research"];
  runtime?: Awaited<ReturnType<typeof loadSeoRuntime>>;
  google?: Pick<
    typeof SearchConsoleOperations,
    | "querySearchConsoleForOwner"
    | "inspectSearchConsoleUrlForOwner"
    | "listSearchConsoleSitemapsForOwner"
  >;
}) {
  const collected = new Map(
    seoInitialIntakeContext(input).evidence.map((item) => [item.id, item]),
  );
  const stored = input.intake?.evidence ?? [];
  const files = new Map(
    input.source.repository.files.map((file) => [file.path, file]),
  );
  for (const file of input.intake?.capturedRepositoryFiles ?? []) {
    const frozen = files.get(file.path);
    if (frozen?.sha === file.sha && file.content !== null)
      files.set(
        file.path,
        verifySeoRepositoryFile(frozen, Buffer.from(file.content)),
      );
  }
  let repositoryReads = 0,
    procedureReads = 0;
  const researchStore = createSeoResearchStore({
    ...input.source,
    evidence: () => [...collected.values()],
  });
  const researchSources = new Set<string>();
  let publicReads = 0,
    searches = 0,
    googleReads = 0;
  const googleSource = () => {
    const source = input.baseline.searchConsole?.source;
    if (
      !source ||
      source.websiteUrl !== input.source.websiteUrl ||
      source.siteUrl !== input.baseline.searchConsole?.siteUrl
    )
      throw new SeoValidationError(
        "Fresh Google reads need the frozen Search Console connection identity, revision, authorization mode and property. Start a new review with a current baseline, or retain this evidence gap.",
      );
    if (++googleReads > 4)
      throw new SeoValidationError(
        "The bounded read-only Google request limit was reached.",
      );
    return source;
  };
  const rememberGoogle = (
    operation: string,
    parameters: unknown,
    response: unknown,
    source: ReturnType<typeof googleSource>,
  ) => {
    const item: SeoEvidence = {
      id: evidenceId("gsc", JSON.stringify({ operation, parameters, source })),
      kind: "search_console",
      title:
        operation === "search_analytics"
          ? "Fresh Search Console cohort query and landing-page rows"
          : operation === "url_inspection"
            ? "Existing Google URL inspection state"
            : "Existing Google sitemap status",
      url:
        operation === "url_inspection" && typeof parameters === "string"
          ? parameters
          : null,
      observedAt: new Date().toISOString(),
      summary: JSON.stringify({
        operation,
        source: {
          syncId: input.baseline.searchConsole?.syncId,
          siteUrl: source.siteUrl,
          connectionRevision: source.connectionRevision,
          authMode: source.authMode,
        },
        parameters,
        response,
        limitations:
          "Read-only provider observation at the recorded time. Google top-row, anonymization and reporting limits apply. This does not request indexing, submit a sitemap, prove release of a proposed revision, or authorize public use of private metrics.",
      }),
    };
    remember([item]);
    return observation<SeoReviewResult>({ evidence: item }, [item]);
  };
  const remember = (items: SeoEvidence[]) => {
    for (const item of items) collected.set(item.id, item);
    return items;
  };
  const tool = <A>(
    config: Parameters<typeof defineSeoTool<A, SeoReviewResult>>[0],
  ) => defineSeoTool<A, SeoReviewResult>(config);
  const tools: SeoTool<SeoReviewResult>[] = [
    tool({
      name: "read_workflow_procedure",
      description:
        "Read a manifest-listed pinned Markdown procedure by exact catalogue path with bounded pagination. Source hashes prove the procedure version, not execution of its steps.",
      schema: seoProcedureRequestSchema.extend(toolExplanation),
      execute: async ({ path, cursor, maxCharacters }) => {
        if (++procedureReads > 8)
          throw new Error("The procedure read limit was reached.");
        const selected =
          runtime ??
          (await loadSeoRuntime({ policyVersion: input.skill.policyVersion }));
        return observation(
          selected.readProcedure({ path, cursor, maxCharacters }),
        );
      },
    }),
    tool({
      name: "read_stored_observations",
      description:
        "Read actual frozen intake evidence with bounded pagination. Only records returned by this tool or supplied initially are available as citations.",
      schema: z
        .object({
          ...toolExplanation,
          cursor: z.number().int().min(0).max(5000),
          limit: z.number().int().min(1).max(6),
        })
        .strict(),
      execute: async ({ cursor, limit }) => {
        if (cursor > stored.length)
          throw new Error(
            "Choose a stored observation cursor within the snapshot.",
          );
        const items = remember(
          stored.slice(cursor, cursor + limit).map(boundedStoredSeoEvidence),
        );
        return observation(
          {
            evidence: items,
            factCandidates: observedFactCandidates(items),
            nextCursor:
              cursor + items.length < stored.length
                ? cursor + items.length
                : null,
            total: stored.length,
          },
          items,
        );
      },
    }),
    tool({
      name: "read_intake_inventory",
      description:
        "Read captured public URL inventory and explicit format/crawl gaps. Captured HTML does not prove rendering or indexing. Pagination returns actual saved observations only.",
      schema: z
        .object({
          ...toolExplanation,
          cursor: z.number().int().min(0).max(5000),
          limit: z.number().int().min(1).max(20),
        })
        .strict(),
      execute: async ({ cursor, limit }) => {
        const inventory = input.intake?.publicInventory ?? [];
        if (cursor > inventory.length)
          throw new Error("Choose an inventory cursor within the snapshot.");
        return observation({
          available: Boolean(input.intake),
          coverage: seoInitialIntakeContext(input).coverage,
          entries: inventory
            .slice(cursor, cursor + limit)
            .map(({ text, links, ...entry }) => ({
              ...entry,
              text: text.slice(0, 700),
              links: links.slice(0, 15),
            })),
          nextCursor: cursor + limit < inventory.length ? cursor + limit : null,
          total: inventory.length,
        });
      },
    }),
    tool({
      name: "save_research_records",
      description:
        "Save sourced keyword and customer-question candidates with buyer intent and owned-page mapping. Only observed source IDs are eligible. Owned site copy supplies candidates, not observed customer demand. No market-volume provider is available, so marketVolume must be null. Server assigns IDs and observed dates.",
      schema: z
        .object({
          ...toolExplanation,
          keywords: z.array(seoKeywordInputSchema).max(12),
          customerQuestions: z.array(seoCustomerQuestionInputSchema).max(12),
        })
        .strict(),
      execute: async ({ keywords, customerQuestions }) =>
        observation(
          researchStore.saveResearch({ keywords, customerQuestions }),
        ),
    }),
    tool({
      name: "save_opportunities",
      description:
        "Save evidence-backed opportunities linked to saved keyword/question IDs. Competitor URLs must each have been independently inspected at the exact URL. Contribution must explain a specific reader task and match the final page brief. Link a saved question or keyword mapped to the exact target URL. A generic visibility/traffic improvement is insufficient. Estimate must remain null.",
      schema: z
        .object({
          ...toolExplanation,
          opportunities: z.array(seoOpportunityInputSchema).max(8),
        })
        .strict(),
      execute: async ({ opportunities }) => {
        const saved = researchStore.saveOpportunities(opportunities);
        const changeOptions = seoChangeOptions(researchStore.snapshot());
        return observation({
          opportunities: saved,
          changeOptions: changeOptions.slice(0, 8),
          changeOptionsTruncated: changeOptions.length > 8,
          nextAction: changeOptions.length
            ? "Choose one listed change option. Copy its exact targetUrl, buyerNeed and contribution into the brief, then use actual writable repository paths and literal observed facts."
            : "No content change qualifies. Save a source-backed buyer task and linked opportunity, or finish with gather, observe or no_change.",
        });
      },
    }),
    tool({
      name: "read_search_cohort",
      description:
        "Read one actual finalized Search Console query with explicit dates, search type, dimensions and AND filters, including regex/brand exclusions. Maximum100 returned rows, first20 retained. Uses the frozen selected connection/property; no credentials or mutation arguments.",
      schema: z
        .object({
          ...toolExplanation,
          startDate: z.iso.date(),
          endDate: z.iso.date(),
          searchType: searchTypeSchema,
          dimensions: z
            .array(z.enum(["date", "query", "page", "country", "device"]))
            .max(5),
          aggregation: z.enum(["byProperty", "byPage"]),
          filterGroups: filterGroupsSchema,
        })
        .strict(),
      execute: async ({
        startDate,
        endDate,
        searchType,
        dimensions,
        aggregation,
        filterGroups,
      }) => {
        const query = searchAnalyticsRequestSchema.parse({
          startDate,
          endDate,
          type: searchType,
          dataState: "final",
          dimensions,
          aggregationType: aggregation,
          dimensionFilterGroups: filterGroups,
          rowLimit: 100,
          startRow: 0,
        });
        const source = googleSource();
        const operations =
          google ?? (await import("@/lib/search-console/operations"));
        const result = z
          .object({
            rows: z
              .array(
                z.object({
                  keys: z.array(z.string().max(2000)).max(5).optional(),
                  clicks: z.number().nonnegative(),
                  impressions: z.number().nonnegative(),
                  ctr: z.number().nonnegative(),
                  position: z.number().nonnegative(),
                }),
              )
              .max(100)
              .optional(),
            responseAggregationType: z.string().optional(),
          })
          .parse(
            await operations.querySearchConsoleForOwner(ownerId, query, source),
          );
        const rows = boundedGoogleItems(result.rows ?? []);
        return rememberGoogle(
          "search_analytics",
          query,
          {
            ...result,
            rows,
            returnedRows: result.rows?.length ?? 0,
            contextRows: rows.length,
            limited:
              (result.rows?.length ?? 0) >= 100 ||
              (result.rows?.length ?? 0) > rows.length,
          },
          source,
        );
      },
    }),
    tool({
      name: "inspect_search_url",
      description:
        "Read Google's existing URL Inspection status for one safe canonical public path. This requests no indexing and proves no proposed revision was deployed. The selected property/account/revision is fenced to the frozen baseline.",
      schema: z
        .object({ ...toolExplanation, path: z.string().min(1).max(500) })
        .strict(),
      execute: async ({ path }) => {
        if (!safePublicPath(path))
          throw new SeoValidationError(
            "Choose a safe public path on the selected website.",
          );
        const source = googleSource();
        const url = new URL(path, input.source.websiteUrl).href;
        const operations =
          google ?? (await import("@/lib/search-console/operations"));
        return rememberGoogle(
          "url_inspection",
          url,
          await operations.inspectSearchConsoleUrlForOwner(
            ownerId,
            url,
            source,
          ),
          source,
        );
      },
    }),
    tool({
      name: "read_search_sitemaps",
      description:
        "Read existing sitemap status from the frozen selected Search Console property. Records at most30 entries and truncation. This never submits a sitemap or requests indexing.",
      schema: explain,
      execute: async () => {
        const source = googleSource();
        const operations =
          google ?? (await import("@/lib/search-console/operations"));
        const entries = await operations.listSearchConsoleSitemapsForOwner(
          ownerId,
          source,
        );
        const selected = boundedGoogleItems(entries, 30);
        return rememberGoogle(
          "sitemap_status",
          {},
          {
            entries: selected,
            returnedEntries: entries.length,
            limited: entries.length > selected.length,
          },
          source,
        );
      },
    }),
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
        "List safe readable source paths in the frozen tree, separate from approved write scope. Use read_repository_file to inspect any returned path without modifying the input snapshot.",
      schema: z
        .object({
          ...toolExplanation,
          prefix: z.string().max(200),
          cursor: z.number().int().min(0).max(2000),
        })
        .strict(),
      execute: async ({ prefix, cursor }) => {
        const entries = [...files.values()].filter(
          (file) =>
            readableSeoRepositoryPath(file.path) &&
            file.mode === "100644" &&
            file.path.startsWith(prefix),
        );
        return observation({
          baseSha: input.source.repository.baseSha,
          files: entries.slice(cursor, cursor + 120).map((file) => ({
            path: file.path,
            sha: file.sha,
            size: file.size,
            loaded: file.content !== null,
            writable: isSeoWritePath(file.path),
          })),
          nextCursor: cursor + 120 < entries.length ? cursor + 120 : null,
          treeTruncated: input.source.repository.truncated,
        });
      },
    }),
    tool({
      name: "read_repository_file",
      description:
        "Read a safe readable file from the original frozen tree. Loads the pinned blob adaptively and verifies full SHA, size and UTF-8. Reading does not expand approved write scope.",
      schema: z
        .object({ ...toolExplanation, path: z.string().min(1).max(500) })
        .strict(),
      execute: async ({ path }) => {
        const frozen = files.get(path);
        if (
          !frozen ||
          !readableSeoRepositoryPath(path) ||
          frozen.mode !== "100644" ||
          frozen.size > 80_000
        )
          throw new Error(
            "Choose a supported readable regular file from the frozen tree.",
          );
        if (++repositoryReads > 12)
          throw new Error("The bounded repository read limit was reached.");
        const bytes =
          frozen.content === null
            ? await readSeoRepositoryBlob(
                ownerId,
                input.source.github,
                frozen.sha,
              )
            : Buffer.from(frozen.content);
        const source = verifySeoRepositoryFile(frozen, bytes);
        files.set(path, source);
        const item: SeoEvidence = collectRepositoryEvidence({
          ...input,
          source: {
            ...input.source,
            repository: { ...input.source.repository, files: [source] },
          },
        })[0] ?? {
          id: evidenceId(
            "repo",
            `${input.source.repository.baseSha}:${source.path}`,
          ),
          kind: "repository",
          title: source.path,
          url: null,
          observedAt: new Date().toISOString(),
          summary: `Pinned Git blob ${source.sha}.\n${source.content}`,
        };
        const bounded = boundedStoredSeoEvidence(item);
        remember([bounded]);
        return observation(
          { ...bounded, factCandidates: observedFactCandidates([bounded]) },
          [bounded],
        );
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
          .filter(
            (item) =>
              productEvidence(item) &&
              (input.skill.policyVersion !== CURRENT_SEO_POLICY_VERSION ||
                observedProductQuotes(item).length > 0),
          )
          .map((item) => item.id);
        const [change, gather, observe, noChange] =
          seoModelReviewOutputSchema.shape.recommendation.options;
        const changeOptions = seoChangeOptions(researchStore.snapshot()).slice(
          0,
          8,
        );
        const qualifiedChanges = changeOptions.map((option) =>
          change.extend({
            brief: change.shape.brief.extend({
              action: z.literal(option.action),
              targetUrl: z.literal(option.targetUrl),
              buyerNeed: z.literal(option.buyerNeed),
              contribution: z.literal(option.contribution),
              writeScope: change.shape.brief.shape.writeScope.describe(
                `Exact public content file paths. Existing writable choices include ${JSON.stringify(seoInitialIntakeContext(input).repository.writablePaths.slice(0, 20))}. New supported public paths remain allowed for a justified new page.`,
              ),
            }),
          }),
        );
        const uncertain = z.discriminatedUnion("kind", [gather, observe]);
        if (!productIds.length)
          return z
            .object({
              ...toolExplanation,
              result: seoModelReviewOutputSchema.extend({
                facts: seoModelReviewOutputSchema.shape.facts.max(0),
                recommendation: uncertain,
              }),
            })
            .strict();
        const facts = z
          .array(
            seoModelReviewOutputSchema.shape.facts.element.extend({
              text: z
                .string()
                .trim()
                .min(1)
                .max(4000)
                .describe(
                  `Copy a verbatim excerpt of the observed public text or repository string literal. Only whitespace normalization is permitted. Never use provenance metadata or infer unsupported claims. Observed excerpt choices: ${JSON.stringify(observedFactCandidates([...collected.values()]))}`,
                ),
              evidenceIds: z.array(z.enum(productIds)).min(1).max(12),
            }),
          )
          .max(12);
        const verified = seoModelReviewOutputSchema.extend({
          facts: facts.min(1),
          recommendation:
            input.skill.policyVersion === CURRENT_SEO_POLICY_VERSION &&
            !qualifiedChanges.length
              ? noChange
              : input.skill.policyVersion === CURRENT_SEO_POLICY_VERSION
                ? z.union([...qualifiedChanges, noChange])
                : z.discriminatedUnion("kind", [change, noChange]),
        });
        const limited = seoModelReviewOutputSchema.extend({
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
          modelSeoReviewToStored(result),
          input,
          [...collected.values()],
          isSeoWritePath,
          {
            research:
              researchStore.snapshot().keywords.length > 0 ||
              researchStore.snapshot().customerQuestions.length > 0,
            buyerQuestions:
              researchStore.snapshot().customerQuestions.length > 0,
            opportunity: researchStore.snapshot().opportunities.length > 0,
            representations: false,
          },
          researchStore.snapshot(),
        );
        return {
          kind: "finish",
          result: { ...checked, research: researchStore.snapshot() },
          summary: checked.recommendation.summary.slice(0, 1200),
          evidenceIds: checked.recommendation.evidenceIds,
        };
      },
    }),
  ];
  return tools;
}

export function createSeoRevisionTools({
  ownerId,
  input,
  check = checkSeoRevision,
  runtime,
}: {
  ownerId: UserId;
  input: SeoRevisionInput;
  check?: typeof checkSeoRevision;
  runtime?: Awaited<ReturnType<typeof loadSeoRuntime>>;
}) {
  let latest: {
    id: string;
    draft: SeoDraft;
    checked: SeoRevisionResult | null;
  } | null = null;
  let candidates = 0,
    procedureReads = 0;
  const tool = <A>(
    config: Parameters<typeof defineSeoTool<A, SeoRevisionResult>>[0],
  ) => defineSeoTool<A, SeoRevisionResult>(config);
  return [
    tool({
      name: "read_workflow_procedure",
      description:
        "Read a bounded pinned Markdown procedure within this draft's preserved policy version. Instructions do not expand approved write scope.",
      schema: seoProcedureRequestSchema.extend(toolExplanation),
      execute: async ({ path, cursor, maxCharacters }) => {
        if (++procedureReads > 8)
          throw new Error("The procedure read limit was reached.");
        const selected =
          runtime ??
          (await loadSeoRuntime({
            mode: "draft",
            policyVersion: input.review.skill.policyVersion,
          }));
        return observation(
          selected.readProcedure({ path, cursor, maxCharacters }),
        );
      },
    }),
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
  const runtime = await loadSeoRuntime({
    mode: "review",
    policyVersion: input.skill.policyVersion,
  });
  if (
    runtime.manifestHash !== input.skill.manifestHash ||
    runtime.version !== input.skill.version
  )
    throw new SeoModelError(
      "The SEO workflow changed. Start a new review to use its current version.",
    );
  const model = await createFundedSeoModelClient(ownerId);
  const initialIntake = seoInitialIntakeContext(input);
  const progress: { phase: "pending" | "model_completed" | "unsafe_failure" } =
    { phase: "pending" };
  const trackedJournal: SeoAgentJournal = {
    assertCurrent: journal.assertCurrent,
    append: async (event) => {
      try {
        await journal.append(event);
        if (event.kind === "model_failed" && event.outcome === "unknown")
          progress.phase = "unsafe_failure";
        if (
          event.kind === "model_completed" &&
          progress.phase !== "unsafe_failure"
        )
          progress.phase = "model_completed";
      } catch (error) {
        progress.phase = "unsafe_failure";
        throw error;
      }
    },
  };
  try {
    return await runSeoToolLoop({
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
        intake: initialIntake,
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
        runtime,
        research: model.research,
      }),
      model: model.round,
      remainingRequests: model.remainingRequests,
      journal: trackedJournal,
      initialEvidenceIds: initialIntake.evidence.map((item) => item.id),
    });
  } catch (error) {
    if (
      !(error instanceof SeoBudgetError) ||
      input.skill.policyVersion !== CURRENT_SEO_POLICY_VERSION ||
      !input.intake ||
      !initialIntake.evidence.length ||
      progress.phase !== "model_completed"
    )
      throw error;
    await journal.assertCurrent();
    const detail =
      "The bounded analysis stopped before producing a valid recommendation. No qualified change was established. The initially supplied evidence is retained; this is a partial evidence report, not a completed model recommendation.";
    await journal.append({
      kind: "decision",
      summary: detail,
      evidenceIds: initialIntake.evidence.map((item) => item.id),
    });
    await journal.append({
      kind: "agent_finished",
      summary:
        "A partial evidence report is saved for owner review. Analysis remains incomplete. No content change or publication was proposed.",
    });
    return {
      completion: { kind: "bounded_partial", detail },
      facts: [],
      evidence: initialIntake.evidence,
      recommendation: {
        kind: "gather",
        title: "Evidence saved; analysis needs follow-up",
        summary:
          "Sources were collected, but the bounded analysis did not establish a qualified next change.",
        evidenceIds: initialIntake.evidence.map((item) => item.id),
        missingEvidence: [
          "A validated, source-backed recommendation was not completed within the analysis limits.",
          "Review the recorded tool activity and remaining coverage gaps before starting a new review with current evidence.",
        ],
        limitations: [
          "No product facts or content-change proposal were accepted from the incomplete analysis.",
          "Only the intake excerpts initially supplied to the model are listed here. Later tool observations remain in the activity history.",
          ...(input.intake.coverage.complete
            ? []
            : [
                "The captured website inventory is partial; it does not establish complete site coverage.",
              ]),
        ],
      },
      stages: runtime.stages.map((stage) => ({
        stage: stage.id,
        status: "pending",
        detail:
          "No completed assessment is recorded because analysis stopped at its limits.",
        evidenceIds: [],
      })),
    };
  }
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
  const runtime = await loadSeoRuntime({
    mode: "draft",
    policyVersion: input.review.skill.policyVersion,
  });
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
    tools: createSeoRevisionTools({ ownerId, input, runtime }),
    model: model.round,
    remainingRequests: model.remainingRequests,
    journal,
    initialEvidenceIds: input.result.evidence.map((item) => item.id),
  });
}
export async function verifySeoPublication(input: {
  policyVersion?: string;
  intake?: import("./intake-types").SeoIntakeSnapshot;
  source: SeoSourceSnapshot;
  revision: SeoRevisionResult;
  mergedCommitSha: string;
}): Promise<SeoPublicationResult> {
  return verifyPublicRevision(input);
}
