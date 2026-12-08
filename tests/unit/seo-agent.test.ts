import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { parseUserId, type ConnectionId } from "../../src/lib/domain/ids";
import type {
  SeoEvidence,
  SeoReviewInput,
  SeoReviewResult,
  SeoRevisionInput,
  SeoRevisionResult,
} from "../../src/lib/seo/types";
mock.module("server-only", () => ({}));
const { createSeoModelClient, parseSeoModelResponse } =
  await import("../../src/lib/seo/agent");
const {
  safePublicPath,
  seoReviewOutputSchema,
  validateSeoReviewOutput,
  validateSeoDraftOutput,
} = await import("../../src/lib/seo/prompt");
const {
  createPublicationVerifier,
  inspectPublicResponse,
  robotsAllow,
  collectBaselineEvidence,
} = await import("../../src/lib/seo/tools");
function installFetch(
  implementation: (
    ...args: Parameters<typeof fetch>
  ) => ReturnType<typeof fetch>,
) {
  return spyOn(globalThis, "fetch").mockImplementation(
    Object.assign(implementation, { preconnect: fetch.preconnect }),
  );
}
const ownerId = parseUserId("seo-test-owner");
const oldKey = process.env.OPENAI_API_KEY,
  oldModel = process.env.ANALYSIS_MODEL;
afterEach(() => {
  mock.restore();
  if (oldKey === undefined) delete process.env.OPENAI_API_KEY;
  else process.env.OPENAI_API_KEY = oldKey;
  if (oldModel === undefined) delete process.env.ANALYSIS_MODEL;
  else process.env.ANALYSIS_MODEL = oldModel;
});
function connectionId(value: string): ConnectionId {
  const valid = (input: string): input is ConnectionId =>
    /^[a-f0-9-]{36}$/.test(input);
  if (!valid(value)) throw new Error("bad fixture");
  return value;
}
const before = "export const answer = 'An existing public answer';\n",
  after = "export const answer = 'A specific revised public answer';\n";
function input(): SeoReviewInput {
  return {
    source: {
      websiteUrl: "https://example.com/",
      countryCode: "US",
      languageCode: "en",
      github: {
        connectionId: connectionId("11111111-1111-4111-8111-111111111111"),
        externalAccountId: "ca_example",
        connectionRevision: "2026-12-08T00:00:00Z",
        repository: "example/site",
      },
      repository: {
        repository: "example/site",
        defaultBranch: "main",
        baseSha: "a".repeat(40),
        treeSha: "b".repeat(40),
        truncated: false,
        files: [
          {
            path: "lib/research/faq.ts",
            sha: "c".repeat(40),
            mode: "100644",
            size: before.length,
            content: before,
          },
        ],
      },
    },
    skill: { version: "test", manifestHash: "d".repeat(64) },
    baseline: { searchConsole: null, monitoring: null },
  };
}
const evidence: SeoEvidence[] = [
  {
    id: "repo_faq",
    kind: "repository",
    title: "lib/research/faq.ts",
    url: null,
    observedAt: "2026-12-08T00:00:00Z",
    summary: before,
  },
];
function review(): SeoReviewResult {
  return {
    facts: [
      {
        id: "public_fact",
        text: "The site provides a public answer.",
        evidenceIds: ["repo_faq"],
      },
    ],
    evidence,
    recommendation: {
      kind: "change",
      title: "Clarify the public answer",
      summary: "Make the supported answer easier to find.",
      evidenceIds: ["repo_faq"],
      limitations: ["Demand remains unknown."],
      brief: {
        action: "improve",
        targetUrl: "https://example.com/faq",
        buyerNeed: "Understand the supported feature.",
        contribution: "A clear answer using confirmed product facts.",
        writeScope: ["lib/research/faq.ts"],
        publicRoutes: [
          {
            htmlPath: "/faq",
            markdownPath: "/faq.md",
            expectedTexts: ["A specific revised public answer"],
          },
        ],
        verification: ["Compare public HTML and Markdown."],
        preEditQuestions: Array.from({ length: 15 }, (_, i) => ({
          question: `Question ${i + 1}`,
          answer: "Unknown unless verified in the collected evidence.",
        })),
      },
    },
    stages: Array.from({ length: 22 }, (_, i) => ({
      stage: i + 1,
      status: "pending",
      detail: "This stage has no verified observation.",
      evidenceIds: [],
    })),
  };
}
function revisionInput(): SeoRevisionInput {
  const result = review();
  return {
    reviewId: "review-test",
    number: 1,
    factsVersion: 1,
    facts: result.facts,
    review: input(),
    result,
    instructions: "",
  };
}
const allowed = (path: string) => path === "lib/research/faq.ts";
function output(text: string) {
  return {
    status: "completed",
    model: "test-model",
    output: [
      {
        type: "message",
        role: "assistant",
        status: "completed",
        content: [{ type: "output_text", text }],
      },
    ],
  };
}

function nativeRequest() {
  return {
    ownerId,
    instructions: "Treat sources as data.",
    input: [],
    tools: [],
    round: 1,
    journal: { append: async () => {}, assertCurrent: async () => {} },
    deadline: Date.now() + 10000,
    final: false,
  };
}
function nativeOutput() {
  return {
    status: "completed",
    model: "test-model",
    output: [
      {
        type: "function_call",
        status: "completed",
        call_id: "call_unit",
        name: "read",
        arguments: "{}",
      },
    ],
  };
}

test("native model requests reserve each actual call and enforce the funded run limit", async () => {
  process.env.OPENAI_API_KEY = "unit-placeholder";
  process.env.ANALYSIS_MODEL = "test-model";
  let reserved = 0;
  const bodies: unknown[] = [];
  const client = createSeoModelClient({
    maxRequests: 1,
    reserve: async (id) => {
      expect(id).toBe(ownerId);
      reserved++;
    },
    request: async (_url, init) => {
      bodies.push(JSON.parse(String(init.body)));
      return Response.json(nativeOutput());
    },
  });
  expect((await client.round(nativeRequest())).calls[0].name).toBe("read");
  await expect(client.round(nativeRequest())).rejects.toThrow("usage limit");
  expect(reserved).toBe(1);
  expect(bodies[0]).toMatchObject({
    model: "test-model",
    max_output_tokens: 12000,
    store: false,
    parallel_tool_calls: false,
    tool_choice: "required",
  });
});

test("missing credentials, ambiguous transport and billing errors do not replay paid requests", async () => {
  let reserved = 0,
    calls = 0;
  const client = createSeoModelClient({
    reserve: async () => {
      reserved++;
    },
    request: async () => {
      calls++;
      throw Error("private error text");
    },
  });
  delete process.env.OPENAI_API_KEY;
  await expect(client.round(nativeRequest())).rejects.toThrow("not configured");
  expect(reserved).toBe(0);
  process.env.OPENAI_API_KEY = "unit-placeholder";
  await expect(client.round(nativeRequest())).rejects.toThrow("not replayed");
  expect(calls).toBe(1);
  expect(reserved).toBe(1);
  const billing = createSeoModelClient({
    reserve: async () => {
      reserved++;
    },
    request: async () => {
      calls++;
      return Response.json(
        { error: { code: "credit_balance_exhausted" } },
        { status: 429 },
      );
    },
  });
  await expect(billing.round(nativeRequest())).rejects.toThrow("credits");
  expect(calls).toBe(2);
  expect(reserved).toBe(2);
});

test("only recoverable rate limits replay and each attempt reserves usage", async () => {
  process.env.OPENAI_API_KEY = "unit-placeholder";
  let calls = 0,
    reserved = 0;
  const client = createSeoModelClient({
    reserve: async () => {
      reserved++;
    },
    request: async () =>
      ++calls === 1
        ? Response.json(
            { error: { code: "rate_limit_exceeded" } },
            { status: 429 },
          )
        : Response.json(nativeOutput()),
  });
  expect((await client.round(nativeRequest())).calls[0].name).toBe("read");
  expect(calls).toBe(2);
  expect(reserved).toBe(2);
});

test("refusal, truncated and blank research responses cannot become evidence", () => {
  for (const value of [
    { ...output("{}"), status: "incomplete" },
    output(" "),
    {
      ...output("{}"),
      output: [
        { type: "message", content: [{ type: "refusal", refusal: "No" }] },
      ],
    },
  ])
    expect(() => parseSeoModelResponse(value)).toThrow();
});

test("research requires a completed native search and caps native tools", async () => {
  process.env.OPENAI_API_KEY = "unit-placeholder";
  let body: unknown;
  installFetch(async (_url, init) => {
    body = JSON.parse(String(init?.body));
    return Response.json(output("Unsupported research claim"));
  });
  await expect(
    createSeoModelClient({ reserve: async () => {} }).research({
      ownerId,
      websiteUrl: "https://example.com",
      countryCode: "US",
      context: "public",
    }),
  ).rejects.toThrow("native search");
  expect(body).toMatchObject({
    max_tool_calls: 2,
    max_output_tokens: 1000,
    store: false,
    tool_choice: { type: "web_search" },
  });
});

test("public route validation rejects encoded private paths and traversal", () => {
  for (const path of [
    "//evil.example/a",
    "/dashboard",
    "/%64ashboard",
    "/%252e%252e/private",
    "/faq?secret=x",
    "/api/report",
    "/faq\\private",
    "/faq%00.md",
  ])
    expect(safePublicPath(path)).toBe(false);
  expect(safePublicPath("/research/useful-guide.md")).toBe(true);
});

test("reviews reject unknown citations, private writes and unsourced facts; evidence gaps may return zero facts", () => {
  const valid = review();
  const value = {
    facts: valid.facts,
    recommendation: valid.recommendation,
    stages: valid.stages,
  };
  expect(
    validateSeoReviewOutput(value, input(), evidence, allowed).facts,
  ).toHaveLength(1);
  expect(() =>
    validateSeoReviewOutput(
      { ...value, facts: [{ ...valid.facts[0], evidenceIds: ["invented"] }] },
      input(),
      evidence,
      allowed,
    ),
  ).toThrow("unknown");
  const privateResult = review();
  if (privateResult.recommendation.kind !== "change")
    throw new Error("fixture");
  privateResult.recommendation.brief.writeScope = ["src/db/schema.ts"];
  expect(() =>
    validateSeoReviewOutput(
      seoReviewOutputSchema.parse(privateResult),
      input(),
      evidence,
      allowed,
    ),
  ).toThrow();
  const failedSite: SeoEvidence = {
    ...evidence[0],
    id: "missing",
    kind: "website",
    summary: JSON.stringify({ status: 404, text: "Not found" }),
  };
  expect(() =>
    validateSeoReviewOutput(
      {
        ...value,
        facts: [{ ...valid.facts[0], evidenceIds: ["missing"] }],
        recommendation: {
          kind: "gather",
          title: "Gather facts",
          summary: "Need public product details.",
          evidenceIds: ["missing"],
          limitations: [],
          missingEvidence: ["Public product description."],
        },
      },
      input(),
      [failedSite],
      allowed,
    ),
  ).toThrow("Product facts");
  const gather = {
    ...value,
    facts: [],
    recommendation: {
      kind: "gather",
      title: "Gather facts",
      summary: "Need public product details.",
      evidenceIds: ["missing"],
      limitations: [],
      missingEvidence: ["Public product description."],
    },
  };
  expect(
    validateSeoReviewOutput(gather, input(), [failedSite], allowed).facts,
  ).toEqual([]);
});

test("draft before bytes are reconstructed and destinations, loaded sources and exact scope are enforced", () => {
  const source = revisionInput();
  const value = {
    title: "Clarify FAQ",
    summary: "Add a supported explanation.",
    files: [{ path: "lib/research/faq.ts", after }],
    publicRoutes:
      review().recommendation.kind === "change"
        ? [
            {
              htmlPath: "/faq",
              markdownPath: "/faq.md",
              expectedTexts: ["A specific revised public answer"],
            },
          ]
        : [],
    limitations: [],
  };
  expect(validateSeoDraftOutput(value, source, allowed).files[0]).toEqual({
    path: "lib/research/faq.ts",
    before,
    after,
  });
  expect(() =>
    validateSeoDraftOutput(
      { ...value, files: [{ path: "lib/research/faq.ts", after: before }] },
      source,
      allowed,
    ),
  ).toThrow("empty");
  expect(() =>
    validateSeoDraftOutput(
      {
        ...value,
        publicRoutes: [{ ...value.publicRoutes[0], htmlPath: "/different" }],
      },
      source,
      allowed,
    ),
  ).toThrow("destinations");
  source.review.source.repository.files[0].content = null;
  expect(() => validateSeoDraftOutput(value, source, allowed)).toThrow(
    "source bytes",
  );
});

test("HTML extraction never executes scripts and robots uses the most specific allow rule", () => {
  const observation = inspectPublicResponse({
    url: "https://example.com/faq",
    status: 200,
    headers: { "content-type": "text/html" },
    body: Buffer.from(
      '<html><head><title>Public FAQ</title><meta name="description" content="Useful answers"><link rel="canonical" href="/faq"></head><body><main><h1>Useful answers</h1><script>globalThis.executed=true</script><a href="/dashboard">Private</a><a href="/research">Research</a></main></body></html>',
    ),
  });
  expect(observation.text).not.toContain("executed");
  expect(observation.links).toEqual(["https://example.com/research"]);
  expect(observation.canonical).toBe("https://example.com/faq");
  const policy = "User-agent: *\nDisallow: /\nAllow: /faq\n";
  expect(robotsAllow(policy, "/faq")).toBe(true);
  expect(robotsAllow(policy, "/private")).toBe(false);
});

function checkedRevision(): SeoRevisionResult {
  return {
    title: "Clarify FAQ",
    summary: "Add an answer",
    files: [{ path: "lib/research/faq.ts", before, after }],
    publicRoutes: [
      {
        htmlPath: "/faq",
        markdownPath: "/faq.md",
        expectedTexts: ["A specific revised public answer"],
      },
    ],
    limitations: [],
    digest: "d".repeat(64),
    diff: "actual diff",
    checks: [],
    preview: {
      sourcePath: "lib/research/faq.ts",
      format: "text",
      content: after,
    },
  };
}
function publicationFetcher(markdownType = "text/markdown", newText = true) {
  return async (raw: string | URL) => {
    const url = new URL(raw),
      path = url.pathname;
    const text = newText
      ? "A specific revised public answer"
      : "An existing public answer";
    return {
      url: url.href,
      status: 200,
      headers: {
        "content-type":
          path === "/llms.txt"
            ? "text/plain"
            : path.endsWith(".md")
              ? markdownType
              : "text/html",
      },
      body: Buffer.from(
        path === "/llms.txt"
          ? "# Public documentation\n- [FAQ](/faq.md)\nRead maintained public answers."
          : path.endsWith(".md")
            ? `# FAQ\n${text}`
            : `<html><body><main>${text}</main></body></html>`,
      ),
    };
  };
}

test("live verification requires revised signed-out HTML, actual Markdown and root llms parity", async () => {
  const check = createPublicationVerifier(publicationFetcher());
  expect(
    (
      await check({
        source: input().source,
        revision: checkedRevision(),
        mergedCommitSha: "e".repeat(40),
      })
    ).verified,
  ).toBe(true);
  const shell = createPublicationVerifier(publicationFetcher("text/html"));
  const result = await shell({
    source: input().source,
    revision: checkedRevision(),
    mergedCommitSha: "e".repeat(40),
  });
  expect(result.verified).toBe(false);
  expect(result.checks.find((check) => check.id === "markdown_0")?.status).toBe(
    "failed",
  );
  const stale = createPublicationVerifier(
    publicationFetcher("text/markdown", false),
  );
  expect(
    (
      await stale({
        source: input().source,
        revision: checkedRevision(),
        mergedCommitSha: "e".repeat(40),
      })
    ).verified,
  ).toBe(false);
});

test("old text and a successful HTTP response alone cannot establish deployment or indexing", async () => {
  const revision = checkedRevision();
  revision.publicRoutes[0].expectedTexts = ["An existing public answer"];
  const result = await createPublicationVerifier(
    publicationFetcher("text/markdown", false),
  )({ source: input().source, revision, mergedCommitSha: "e".repeat(40) });
  expect(result.verified).toBe(false);
  expect(result.checks.find((check) => check.id === "novel_0")?.status).toBe(
    "not_run",
  );
  expect(
    result.checks.some((check) =>
      /indexing|conversion verified/i.test(check.details),
    ),
  ).toBe(false);
});

test("saved query and page summaries retain their independent scope", () => {
  const source = input();
  source.baseline.searchConsole = {
    syncId: "sync_test",
    capturedAt: "2026-12-07T00:00:00Z",
    siteUrl: "sc-domain:example.com",
    startDate: "2026-11-01",
    endDate: "2026-11-28",
    totals: { clicks: 0, impressions: 14, ctr: 0, position: 5 },
    queries: [],
    pages: [],
  };
  const captured = collectBaselineEvidence(source)[0];
  expect(captured.observedAt).toBe("2026-12-07T00:00:00Z");
  expect(captured.summary).toContain("do not join");
  expect(captured.summary).toContain("private baseline");
});

test("a foreign redirect cannot supply the canonical root content index", async () => {
  const read = publicationFetcher();
  const verify = createPublicationVerifier(async (raw) => {
    const result = await read(raw);
    return new URL(raw).pathname === "/llms.txt"
      ? { ...result, url: "https://unrelated.example/foreign-index.txt" }
      : result;
  });
  const result = await verify({
    source: input().source,
    revision: checkedRevision(),
    mergedCommitSha: "e".repeat(40),
  });
  expect(result.verified).toBe(false);
  expect(result.checks.find((check) => check.id === "llms")?.status).toBe(
    "failed",
  );
});

test("missing product facts require a gather or observe decision and cannot become a no-change verdict", () => {
  const valid = review();
  const request = {
    facts: [],
    stages: valid.stages,
    recommendation: {
      kind: "no_change",
      title: "Improve metadata",
      summary: "Rewrite metadata immediately.",
      reason: "No public product facts were established.",
      evidenceIds: ["repo_faq"],
      limitations: [],
    },
  };
  expect(() =>
    validateSeoReviewOutput(request, input(), evidence, allowed),
  ).toThrow("gather or observe");
  const gathered = validateSeoReviewOutput(
    {
      ...request,
      recommendation: {
        kind: "gather",
        title: "Improve metadata",
        summary: "Rewrite metadata immediately.",
        missingEvidence: ["Confirm the public feature description."],
        evidenceIds: ["repo_faq"],
        limitations: [],
      },
    },
    input(),
    evidence,
    allowed,
  );
  expect(gathered.recommendation).toMatchObject({
    kind: "gather",
    title: "More evidence needed",
    summary: "Confirm the public feature description.",
  });
  const observed = validateSeoReviewOutput(
    {
      ...request,
      recommendation: {
        kind: "observe",
        title: "Improve metadata",
        summary: "Rewrite metadata immediately.",
        nextReviewTrigger: "Review after a complete reporting window.",
        evidenceIds: ["repo_faq"],
        limitations: [],
      },
    },
    input(),
    evidence,
    allowed,
  );
  expect(observed.recommendation).toMatchObject({
    kind: "observe",
    title: "Keep observing",
    summary: "Review after a complete reporting window.",
  });
});

test("public product facts cannot mix source evidence with private measurement citations", () => {
  const valid = review();
  const measurement: SeoEvidence = {
    ...evidence[0],
    id: "gsc_sample",
    kind: "search_console",
    summary: "Fourteen impressions.",
  };
  expect(() =>
    validateSeoReviewOutput(
      {
        facts: [{ ...valid.facts[0], evidenceIds: ["repo_faq", "gsc_sample"] }],
        recommendation: valid.recommendation,
        stages: valid.stages,
      },
      input(),
      [...evidence, measurement],
      allowed,
    ),
  ).toThrow("Product facts");
});

test("fact IDs are server-owned, stable and deduplicated after evidence validation", () => {
  const value = review();
  const result = validateSeoReviewOutput(
    {
      facts: [
        value.facts[0],
        {
          ...value.facts[0],
          id: "same_model_id",
          text: "  The site provides a public answer.  ",
        },
      ],
      recommendation: value.recommendation,
      stages: value.stages,
    },
    input(),
    evidence,
    allowed,
  );
  expect(result.facts).toHaveLength(1);
  expect(result.facts[0].id).toMatch(/^fact_[a-f0-9]{20}$/);
  expect(result.facts[0].id).toBe(
    validateSeoReviewOutput(
      {
        facts: [{ ...value.facts[0], id: "another_model_id" }],
        recommendation: value.recommendation,
        stages: value.stages,
      },
      input(),
      evidence,
      allowed,
    ).facts[0].id,
  );
  const duplicateIds = validateSeoReviewOutput(
    {
      facts: [
        value.facts[0],
        { ...value.facts[0], text: "The public site explains this feature." },
      ],
      recommendation: value.recommendation,
      stages: value.stages,
    },
    input(),
    evidence,
    allowed,
  );
  expect(new Set(duplicateIds.facts.map((fact) => fact.id)).size).toBe(2);
  expect(() =>
    validateSeoReviewOutput(
      {
        facts: [{ ...value.facts[0], evidenceIds: ["unobserved"] }],
        recommendation: value.recommendation,
        stages: value.stages,
      },
      input(),
      evidence,
      allowed,
    ),
  ).toThrow("unknown");
});

test("the model answers the exact source fifteen questions through server-defined keys", async () => {
  const { seoModelReviewOutputSchema, modelSeoReviewToStored } =
    await import("../../src/lib/seo/prompt");
  const { seoPreEditAnswersSchema } =
    await import("../../src/lib/seo/workflow-policy");
  const value = review();
  if (value.recommendation.kind !== "change") throw Error("fixture");
  const answers = seoPreEditAnswersSchema.parse(
    Object.fromEntries(
      Object.keys(seoPreEditAnswersSchema.shape).map((key) => [
        key,
        "Unknown. No corresponding observation was collected.",
      ]),
    ),
  );
  const model = {
    facts: value.facts.map(({ text, evidenceIds }) => ({ text, evidenceIds })),
    recommendation: {
      ...value.recommendation,
      brief: { ...value.recommendation.brief, preEditQuestions: answers },
    },
    stages: value.stages,
  };
  const parsed = seoModelReviewOutputSchema.parse(model);
  const stored = modelSeoReviewToStored(parsed);
  if (stored.recommendation.kind !== "change") throw Error("fixture");
  expect(stored.recommendation.brief.preEditQuestions).toHaveLength(15);
  expect(stored.recommendation.brief.preEditQuestions[0].question).toBe(
    "Why did the measured result change?",
  );
  expect(stored.recommendation.brief.preEditQuestions[14].question).toBe(
    "Who reviews it, and when?",
  );
  expect(
    seoModelReviewOutputSchema.safeParse({ ...model, facts: value.facts })
      .success,
  ).toBe(false);
  expect(
    seoModelReviewOutputSchema.safeParse({
      ...model,
      recommendation: value.recommendation,
    }).success,
  ).toBe(false);
  const current = input();
  current.skill.policyVersion = "pedicule-seo.2";
  expect(() =>
    validateSeoReviewOutput(
      {
        facts: value.facts,
        recommendation: value.recommendation,
        stages: value.stages,
      },
      current,
      evidence,
      allowed,
    ),
  ).toThrow("fifteen");
  expect(
    validateSeoReviewOutput(stored, input(), evidence, allowed).recommendation
      .kind,
  ).toBe("change");
});

test("stage completion requires matching observed evidence and actual capability", () => {
  const value = review();
  const result = validateSeoReviewOutput(
    {
      facts: value.facts,
      recommendation: value.recommendation,
      stages: value.stages.map((stage) => ({
        ...stage,
        status: "verified",
        evidenceIds: ["repo_faq"],
      })),
    },
    input(),
    evidence,
    allowed,
  );
  expect(result.stages.find((stage) => stage.stage === 3)?.status).toBe(
    "verified",
  );
  for (const stage of [
    2, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 19, 20, 21,
  ])
    expect(result.stages.find((item) => item.stage === stage)?.status).toBe(
      "pending",
    );
  const uncited = validateSeoReviewOutput(
    {
      facts: value.facts,
      recommendation: value.recommendation,
      stages: value.stages.map((stage) => ({ ...stage, status: "verified" })),
    },
    input(),
    evidence,
    allowed,
  );
  expect(uncited.stages.every((stage) => stage.status === "pending")).toBe(
    true,
  );
});

test("structured research saves actual sources and unknown estimates while rejecting uninspected competitors", async () => {
  const { createSeoResearchStore, seoResearchRecordsSchema } =
    await import("../../src/lib/seo/research");
  const source: SeoEvidence = {
    id: "research_rival",
    kind: "research",
    title: "Useful competing answer",
    url: "https://rival.example/guide",
    observedAt: "2026-12-08T00:00:00Z",
    summary: JSON.stringify({
      status: 200,
      text: "Readers ask how to export a screenshot.",
    }),
  };
  const store = createSeoResearchStore({
    websiteUrl: "https://example.com",
    countryCode: "US",
    languageCode: "en",
    evidence: () => [source],
  });
  const keyword = {
    term: "export a screenshot",
    buyerIntent: "use",
    ownedPage: "https://example.com/faq",
    sourceEvidenceIds: [source.id],
    marketVolume: null,
  };
  const saved = store.saveResearch({
    keywords: [keyword],
    customerQuestions: [
      {
        question: "How can I export a screenshot?",
        buyerIntent: "use",
        ownedPage: null,
        sourceEvidenceIds: [source.id],
      },
    ],
  });
  expect(saved.keywords[0]).toMatchObject({
    countryCode: "US",
    languageCode: "en",
    marketVolume: null,
    observedAt: source.observedAt,
  });
  expect(() =>
    store.saveResearch({
      keywords: [{ ...keyword, marketVolume: 1000 }],
      customerQuestions: [],
    }),
  ).toThrow();
  expect(() =>
    store.saveResearch({
      keywords: [{ ...keyword, sourceEvidenceIds: ["invented"] }],
      customerQuestions: [],
    }),
  ).toThrow();
  const opportunity = {
    kind: "improve",
    customerQuestionIds: [saved.customerQuestions[0].id],
    keywordIds: [saved.keywords[0].id],
    competitorUrls: ["https://rival.example/other"],
    ownedPage: "https://example.com/faq",
    contribution:
      "Explain the actual export step with supported product facts.",
    estimate: null,
    sourceEvidenceIds: [source.id],
  };
  expect(() => store.saveOpportunities([opportunity])).toThrow(
    "exact competitor URL",
  );
  store.saveOpportunities([{ ...opportunity, competitorUrls: [source.url] }]);
  store.saveResearch({ keywords: [keyword], customerQuestions: [] });
  const records = seoResearchRecordsSchema.parse(store.snapshot());
  expect(records.keywords).toHaveLength(1);
  expect(records.opportunities[0].estimate).toBeNull();
  expect(records.opportunities[0].sourceEvidenceIds).toEqual([source.id]);
  const privateSample = createSeoResearchStore({
    websiteUrl: "https://example.com",
    countryCode: "US",
    languageCode: "en",
    evidence: () => [{ ...source, kind: "ai_sample" }],
  });
  expect(() =>
    privateSample.saveResearch({ keywords: [keyword], customerQuestions: [] }),
  ).toThrow("API answers");
});

test("research owned pages accept canonical www aliases and HTTPS upgrades only", async () => {
  const { createSeoResearchStore } = await import("../../src/lib/seo/research");
  const source: SeoEvidence = {
    id: "owned_source",
    kind: "website",
    title: "Public answer",
    url: "https://www.example.com/",
    observedAt: "2026-12-08T00:00:00Z",
    summary: JSON.stringify({ status: 200, text: "The actual public answer." }),
  };
  const store = createSeoResearchStore({
    websiteUrl: "http://example.com",
    countryCode: "US",
    languageCode: "en",
    evidence: () => [source],
  });
  const keyword = {
    term: "public answer",
    buyerIntent: "learn",
    sourceEvidenceIds: [source.id],
    marketVolume: null,
  };
  expect(
    store.saveResearch({
      keywords: [{ ...keyword, ownedPage: "https://www.example.com/faq" }],
      customerQuestions: [],
    }).keywords,
  ).toHaveLength(1);
  for (const ownedPage of [
    "https://private.example.com/faq",
    "https://example.com.evil.test/faq",
    "https://name:secret@example.com/faq",
    "https://example.com:444/faq",
  ])
    expect(() =>
      store.saveResearch({
        keywords: [{ ...keyword, ownedPage }],
        customerQuestions: [],
      }),
    ).toThrow("canonical");
  const secure = createSeoResearchStore({
    websiteUrl: "https://example.com",
    countryCode: "US",
    languageCode: "en",
    evidence: () => [source],
  });
  expect(() =>
    secure.saveResearch({
      keywords: [{ ...keyword, ownedPage: "http://www.example.com/faq" }],
      customerQuestions: [],
    }),
  ).toThrow("canonical");
});

function currentQuotedReview() {
  const request = input();
  request.skill.policyVersion = "pedicule-seo.2";
  const source: SeoEvidence = {
    id: "public_product",
    kind: "website",
    title: "Acme",
    url: "https://example.com/faq",
    observedAt: "2026-12-08T00:00:00Z",
    summary: JSON.stringify({
      status: 200,
      title: "Acme",
      text: "Acme exports a screenshot. New accounts include two free exports.",
    }),
  };
  const value = {
    stages: review().stages,
    facts: [
      {
        id: "ignored",
        text: "Acme exports a screenshot.",
        evidenceIds: [source.id],
      },
    ],
    recommendation: {
      kind: "no_change" as const,
      title: "Keep the answer",
      summary: "The public export answer is present.",
      reason: "The public export answer is present.",
      evidenceIds: [source.id],
      limitations: [],
    },
  };
  return { request, source, value };
}

test("current-policy facts quote captured product text instead of borrowing an unrelated citation", () => {
  const { request, source, value } = currentQuotedReview();
  expect(
    validateSeoReviewOutput(value, request, [source], allowed).facts[0].text,
  ).toBe("Acme exports a screenshot.");
  expect(
    validateSeoReviewOutput(
      {
        ...value,
        facts: [{ ...value.facts[0], text: "Acme exports\n a screenshot." }],
      },
      request,
      [source],
      allowed,
    ).facts,
  ).toHaveLength(1);
  for (const text of [
    "SEO performance shows low impressions and clicks.",
    "Acme can export any image format.",
    "public_product",
  ])
    expect(() =>
      validateSeoReviewOutput(
        { ...value, facts: [{ ...value.facts[0], text }] },
        request,
        [source],
        allowed,
      ),
    ).toThrow("verbatim");
  const failed = {
    ...source,
    summary: JSON.stringify({
      status: 404,
      text: "Acme exports a screenshot.",
    }),
  };
  expect(() =>
    validateSeoReviewOutput(value, request, [failed], allowed),
  ).toThrow("Product facts");
});

test("current-policy repository facts use observed literal wording and never provenance headers or code identifiers", () => {
  const { request, value } = currentQuotedReview();
  const source: SeoEvidence = {
    ...evidence[0],
    summary: `Pinned Git blob ${"c".repeat(40)}. Public content source lib/research/faq.ts.\nexport const actualPublicAnswer = 'Acme exports a screenshot.';`,
  };
  const facts = [{ ...value.facts[0], evidenceIds: [source.id] }];
  const recommendation = { ...value.recommendation, evidenceIds: [source.id] };
  expect(
    validateSeoReviewOutput(
      { ...value, facts, recommendation },
      request,
      [source],
      allowed,
    ).facts,
  ).toHaveLength(1);
  for (const text of [
    "actualPublicAnswer",
    `Pinned Git blob ${"c".repeat(40)}.`,
  ])
    expect(() =>
      validateSeoReviewOutput(
        { ...value, facts: [{ ...facts[0], text }], recommendation },
        request,
        [source],
        allowed,
      ),
    ).toThrow("verbatim");
});

test("current-policy changes need an opportunity mapped to the exact target and saved buyer question", async () => {
  const { createSeoResearchStore } = await import("../../src/lib/seo/research");
  const { SEO_PRE_EDIT_QUESTIONS } =
    await import("../../src/lib/seo/workflow-policy");
  const { request, source, value } = currentQuotedReview();
  const target = "https://example.com/faq",
    question = "How do I export a screenshot?",
    contribution =
      "Explain how to export a screenshot using the supported action.";
  const recommendation = { ...review().recommendation };
  if (recommendation.kind !== "change") throw Error("fixture");
  const proposed = {
    ...value,
    recommendation: {
      ...recommendation,
      evidenceIds: [source.id],
      brief: {
        ...recommendation.brief,
        targetUrl: target,
        buyerNeed: question,
        contribution,
        preEditQuestions: SEO_PRE_EDIT_QUESTIONS.map(({ question }) => ({
          question,
          answer: "Unknown unless supported by an observed source.",
        })),
      },
    },
  };
  const store = createSeoResearchStore({
    ...request.source,
    evidence: () => [source],
  });
  const saved = store.saveResearch({
    keywords: [
      {
        term: "export a screenshot",
        buyerIntent: "use",
        ownedPage: target,
        sourceEvidenceIds: [source.id],
        marketVolume: null,
      },
    ],
    customerQuestions: [
      {
        question,
        buyerIntent: "use",
        ownedPage: target,
        sourceEvidenceIds: [source.id],
      },
    ],
  });
  expect(() =>
    validateSeoReviewOutput(
      proposed,
      request,
      [source],
      allowed,
      {},
      store.snapshot(),
    ),
  ).toThrow("opportunity");
  const opportunity = {
    kind: "improve",
    customerQuestionIds: [saved.customerQuestions[0].id],
    keywordIds: [saved.keywords[0].id],
    competitorUrls: [],
    ownedPage: target,
    contribution,
    estimate: null,
    sourceEvidenceIds: [source.id],
  };
  store.saveOpportunities([opportunity]);
  expect(
    validateSeoReviewOutput(
      proposed,
      request,
      [source],
      allowed,
      {},
      store.snapshot(),
    ).recommendation.kind,
  ).toBe("change");
  const pages = ["app/faq/page.tsx", "app/pricing/page.tsx"].map((path) => ({
    ...request.source.repository.files[0],
    path,
  }));
  request.source.repository.files.push(...pages);
  const expanded = {
    ...proposed,
    recommendation: {
      ...proposed.recommendation,
      brief: {
        ...proposed.recommendation.brief,
        writeScope: pages.map((page) => page.path),
      },
    },
  };
  expect(() =>
    validateSeoReviewOutput(
      expanded,
      request,
      [source],
      (path) => allowed(path) || pages.some((page) => page.path === path),
      {},
      store.snapshot(),
    ),
  ).toThrow("affected public page");
  expect(() =>
    validateSeoReviewOutput(
      {
        ...proposed,
        recommendation: {
          ...proposed.recommendation,
          brief: {
            ...proposed.recommendation.brief,
            targetUrl: "https://example.com/other",
          },
        },
      },
      request,
      [source],
      allowed,
      {},
      store.snapshot(),
    ),
  ).toThrow("opportunity");
  expect(() =>
    validateSeoReviewOutput(
      {
        ...proposed,
        recommendation: {
          ...proposed.recommendation,
          brief: {
            ...proposed.recommendation.brief,
            buyerNeed:
              "Increase visibility and engagement through SEO enhancements.",
          },
        },
      },
      request,
      [source],
      allowed,
      {},
      store.snapshot(),
    ),
  ).toThrow("opportunity");
  const genericQuestion =
    "How can I increase visibility and engagement through SEO enhancements?";
  const genericContribution = "Improve website SEO visibility and engagement.";
  const genericStore = createSeoResearchStore({
    ...request.source,
    evidence: () => [source],
  });
  const genericSaved = genericStore.saveResearch({
    keywords: [],
    customerQuestions: [
      {
        question: genericQuestion,
        buyerIntent: "learn",
        ownedPage: target,
        sourceEvidenceIds: [source.id],
      },
    ],
  });
  expect(() =>
    genericStore.saveOpportunities([
      {
        ...opportunity,
        keywordIds: [],
        customerQuestionIds: [genericSaved.customerQuestions[0].id],
        contribution: genericContribution,
      },
    ]),
  ).toThrow("Generic visibility");
  expect(() =>
    validateSeoReviewOutput(
      {
        ...proposed,
        recommendation: {
          ...proposed.recommendation,
          brief: {
            ...proposed.recommendation.brief,
            buyerNeed: genericQuestion,
            contribution: genericContribution,
          },
        },
      },
      request,
      [source],
      allowed,
      {},
      genericStore.snapshot(),
    ),
  ).toThrow("Generic visibility");
  expect(
    validateSeoReviewOutput(
      {
        ...value,
        facts: [],
        recommendation: {
          kind: "gather",
          title: "Collect evidence",
          summary: "Missing buyer evidence.",
          missingEvidence: ["Collect a relevant buyer question."],
          evidenceIds: [source.id],
          limitations: [],
        },
      },
      request,
      [source],
      allowed,
    ).recommendation.kind,
  ).toBe("gather");
});

test("owned content produces labelled research candidates rather than measured customer demand", async () => {
  const { createSeoResearchStore } = await import("../../src/lib/seo/research");
  const { request, source } = currentQuotedReview();
  const store = createSeoResearchStore({
    ...request.source,
    evidence: () => [source],
  });
  const saved = store.saveResearch({
    keywords: [
      {
        term: "export a screenshot",
        buyerIntent: "use",
        ownedPage: "https://example.com/faq",
        sourceEvidenceIds: [source.id],
        marketVolume: null,
      },
    ],
    customerQuestions: [
      {
        question: "How do I export a screenshot?",
        buyerIntent: "use",
        ownedPage: "https://example.com/faq",
        sourceEvidenceIds: [source.id],
      },
    ],
  });
  expect(saved.customerQuestions[0]).toHaveProperty(
    "basis",
    "candidate_from_owned_content",
  );
  expect(saved.keywords[0]).toHaveProperty(
    "basis",
    "candidate_from_owned_content",
  );
});
