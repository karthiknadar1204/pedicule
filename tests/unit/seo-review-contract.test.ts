import { expect, mock, test } from "bun:test";
import { z } from "zod";
import { parseUserId, type ConnectionId } from "../../src/lib/domain/ids";
import type { SeoEvidence, SeoReviewInput } from "../../src/lib/seo/types";

mock.module("server-only", () => ({}));
const { createSeoReviewTools, seoInitialIntakeContext } =
  await import("../../src/lib/seo/agent");
const { createSeoResearchStore, requireSeoOpportunityForBrief } =
  await import("../../src/lib/seo/research");
const { CURRENT_SEO_POLICY_VERSION } =
  await import("../../src/lib/seo/workflow-policy");

const target = "https://example.com/faq";
const source: SeoEvidence = {
  id: "website_product",
  kind: "website",
  title: "Public product information",
  url: target,
  observedAt: "2026-12-08T00:00:00Z",
  summary: JSON.stringify({
    status: 200,
    text: "Acme exports a screenshot. New accounts receive two free exports.",
    description: "Acme exports a screenshot.",
  }),
};
const question = "How do I export a screenshot?";
const contribution =
  "Explain how to export a screenshot with the supported action.";
const questionInput = {
  question,
  buyerIntent: "use",
  ownedPage: target,
  sourceEvidenceIds: [source.id],
};
const opportunityInput = {
  kind: "improve",
  customerQuestionIds: [],
  keywordIds: [],
  competitorUrls: [],
  ownedPage: target,
  contribution,
  estimate: null,
  sourceEvidenceIds: [source.id],
};
const store = () =>
  createSeoResearchStore({
    websiteUrl: "https://example.com/",
    countryCode: "US",
    languageCode: "en",
    evidence: () => [source],
  });
function connectionId(value: string): ConnectionId {
  const valid = (input: string): input is ConnectionId =>
    /^[a-f0-9-]{36}$/.test(input);
  if (!valid(value)) throw Error("Invalid fixture connection");
  return value;
}
function fixture(): SeoReviewInput {
  return {
    source: {
      websiteUrl: "https://example.com/",
      countryCode: "US",
      languageCode: "en",
      github: {
        connectionId: connectionId("11111111-1111-4111-8111-111111111111"),
        externalAccountId: "ca_contract",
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
          "app/faq/page.tsx",
          "lib/research/faq.ts",
          "src/db/schema.ts",
        ].map((path) => ({
          path,
          sha: "c".repeat(40),
          mode: "100644",
          size: 10,
          content: null,
        })),
      },
    },
    skill: {
      version: "contract-test",
      manifestHash: "d".repeat(64),
      policyVersion: CURRENT_SEO_POLICY_VERSION,
    },
    baseline: { monitoring: null, searchConsole: null },
    intake: {
      version: 1,
      sourceKey: "contract-source",
      startedAt: source.observedAt,
      updatedAt: source.observedAt,
      canonicalOrigin: "https://example.com",
      publicInventory: [],
      capturedRepositoryFiles: [],
      evidence: [source],
      coverage: {
        status: "exhausted",
        complete: true,
        publicRequests: 1,
        publicBytes: 100,
        repositoryReads: 0,
        repositoryBytes: 0,
        pendingPublic: 0,
        pendingRepository: 0,
        formats: {
          html: 1,
          markdown: 0,
          robots: 0,
          sitemap: 0,
          llms: 0,
          unknown: 0,
        },
        repositoryRoutes: [
          { path: "/faq", repositoryPath: "app/faq/page.tsx", kind: "static" },
        ],
        gaps: [],
        limitations: [],
      },
    },
  };
}
const context = {
  round: 1,
  deadline: Date.now() + 10000,
  journal: { assertCurrent: async () => {}, append: async () => {} },
};
function tools() {
  return createSeoReviewTools({
    ownerId: parseUserId("contract-owner"),
    input: fixture(),
    stages: [],
    research: async () => {
      throw Error("No live model call in contract tests");
    },
  });
}
const explanation = {
  purpose: "Save observed buyer-task evidence.",
  evidenceIds: [source.id],
};

test("unlinked content opportunities fail at save time instead of unlocking impossible changes", () => {
  const research = store();
  expect(() => research.saveOpportunities([opportunityInput])).toThrow(
    "linked",
  );
  expect(research.snapshot().opportunities).toEqual([]);
});

test("content opportunities require a linked buyer task for the exact owned page", () => {
  const research = store();
  const saved = research.saveResearch({
    keywords: [],
    customerQuestions: [
      { ...questionInput, ownedPage: "https://example.com/other" },
    ],
  });
  expect(() =>
    research.saveOpportunities([
      {
        ...opportunityInput,
        customerQuestionIds: [saved.customerQuestions[0].id],
      },
    ]),
  ).toThrow("exact");
  expect(research.snapshot().opportunities).toEqual([]);
});

test("generic visibility goals are rejected before an opportunity is reported as saved", () => {
  const research = store();
  const saved = research.saveResearch({
    keywords: [],
    customerQuestions: [
      {
        ...questionInput,
        question: "How can I improve SEO visibility and engagement?",
      },
    ],
  });
  expect(() =>
    research.saveOpportunities([
      {
        ...opportunityInput,
        contribution: "Improve SEO visibility and engagement.",
        customerQuestionIds: [saved.customerQuestions[0].id],
      },
    ]),
  ).toThrow("Generic visibility");
});

test("the initial review context includes real writable paths, route mapping and literal fact candidates", () => {
  const initial = seoInitialIntakeContext(fixture());
  expect(initial).toMatchObject({
    repository: {
      writablePaths: ["app/faq/page.tsx", "lib/research/faq.ts"],
      routes: [
        { path: "/faq", repositoryPath: "app/faq/page.tsx", kind: "static" },
      ],
      truncated: false,
    },
    factCandidates: expect.arrayContaining([
      { text: "Acme exports a screenshot.", evidenceIds: [source.id] },
    ]),
  });
  expect(JSON.stringify(initial)).not.toContain("src/db/schema.ts");
});

test("technical robots and sitemap observations never become suggested product facts", () => {
  const input = fixture();
  if (!input.intake) throw Error("Missing fixture intake");
  const text = "User-agent: GPTBot. Disallow: /";
  input.intake.evidence.unshift({
    ...source,
    id: "website_robots",
    url: "https://example.com/robots.txt",
    title: "/robots.txt",
    summary: JSON.stringify({ status: 200, text }),
  });
  const initial = seoInitialIntakeContext(input);
  expect(
    initial.factCandidates.some((fact) => fact.text.includes("GPTBot")),
  ).toBe(false);
  expect(initial.evidence.some((item) => item.id === "website_robots")).toBe(
    true,
  );
});

test("large public observations retain literal metadata before navigation-heavy body fragments", () => {
  const input = fixture();
  if (!input.intake) throw Error("Missing fixture intake");
  const description =
    "Acme exports a screenshot without installing an application.";
  const headings = ["Export screenshots", "Choose a format"];
  input.intake.evidence = [
    {
      ...source,
      summary: JSON.stringify({
        status: 200,
        title: "Screenshot exports | Acme",
        description,
        headings,
        text: "NavigationAccountPricing.Choose a task before continuing. ".repeat(
          100,
        ),
      }),
    },
  ];
  const initial = seoInitialIntakeContext(input);
  const observed = z
    .object({
      description: z.string(),
      headings: z.array(z.string()),
      text: z.string(),
      truncated: z.literal(true),
    })
    .parse(JSON.parse(initial.evidence[0].summary));
  expect(observed.description).toBe(description);
  expect(observed.headings).toEqual(headings);
  expect(observed.text.length).toBeLessThanOrEqual(2500);
  expect(initial.factCandidates.slice(0, 4)).toContainEqual({
    text: description,
    evidenceIds: [source.id],
  });
  expect(initial.factCandidates.slice(0, 4)).toContainEqual({
    text: headings[0],
    evidenceIds: [source.id],
  });
});

test("the final opportunity gate requires the saved action as well as the exact buyer task", () => {
  const research = store();
  const saved = research.saveResearch({
    keywords: [],
    customerQuestions: [questionInput],
  });
  research.saveOpportunities([
    {
      ...opportunityInput,
      customerQuestionIds: [saved.customerQuestions[0].id],
    },
  ]);
  const brief = {
    action: "create" as const,
    targetUrl: target,
    buyerNeed: question,
    contribution,
    writeScope: ["lib/research/faq.ts"],
    publicRoutes: [],
    verification: [],
    preEditQuestions: [],
  };
  expect(() =>
    requireSeoOpportunityForBrief(brief, [source.id], research.snapshot()),
  ).toThrow("opportunity");
  expect(() =>
    requireSeoOpportunityForBrief(
      { ...brief, action: "improve" },
      [source.id],
      research.snapshot(),
    ),
  ).not.toThrow();
});

test("the provider scope schema rejects prose while supporting actual and new public content paths", async () => {
  const finish = tools().find((tool) => tool.name === "finish_review");
  if (!finish) throw Error("Missing finish tool");
  const patterns: string[] = [];
  const visit = (value: z.infer<ReturnType<typeof z.json>>) => {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) return value.forEach(visit);
    if (value.writeScope) {
      const scope = z
        .object({ items: z.object({ pattern: z.string() }) })
        .parse(value.writeScope);
      patterns.push(scope.items.pattern);
    }
    Object.values(value).forEach(visit);
  };
  const selected = tools();
  const saveResearch = selected.find(
    (tool) => tool.name === "save_research_records",
  );
  const saveOpportunity = selected.find(
    (tool) => tool.name === "save_opportunities",
  );
  const selectedFinish = selected.find((tool) => tool.name === "finish_review");
  if (!saveResearch || !saveOpportunity || !selectedFinish)
    throw Error("Missing tools");
  const saved = await saveResearch.execute(
    { ...explanation, keywords: [], customerQuestions: [questionInput] },
    context,
  );
  if (saved.kind !== "observation") throw Error("Missing research observation");
  const questionRecord = z
    .object({ customerQuestions: z.array(z.object({ id: z.string() })) })
    .parse(saved.observation).customerQuestions[0];
  await saveOpportunity.execute(
    {
      ...explanation,
      opportunities: [
        { ...opportunityInput, customerQuestionIds: [questionRecord.id] },
      ],
    },
    context,
  );
  visit(z.json().parse(selectedFinish.parameters()));
  expect(patterns.length).toBeGreaterThan(0);
  expect(
    patterns.every((pattern) => !new RegExp(pattern).test("Improve")),
  ).toBe(true);
  expect(
    patterns.some((pattern) => new RegExp(pattern).test("lib/research/faq.ts")),
  ).toBe(true);
  expect(
    patterns.some((pattern) =>
      new RegExp(pattern).test("content/new-guide.md"),
    ),
  ).toBe(true);
});

test("saved opportunities advertise only the exact qualified buyer task and contribution", async () => {
  const selected = tools();
  const saveResearch = selected.find(
    (tool) => tool.name === "save_research_records",
  );
  const saveOpportunity = selected.find(
    (tool) => tool.name === "save_opportunities",
  );
  const finish = selected.find((tool) => tool.name === "finish_review");
  if (!saveResearch || !saveOpportunity || !finish)
    throw Error("Missing tools");
  const saved = await saveResearch.execute(
    { ...explanation, keywords: [], customerQuestions: [questionInput] },
    context,
  );
  if (saved.kind !== "observation") throw Error("Missing research observation");
  const questionRecord = z
    .object({ customerQuestions: z.array(z.object({ id: z.string() })) })
    .parse(saved.observation).customerQuestions[0];
  const opportunity = await saveOpportunity.execute(
    {
      ...explanation,
      opportunities: [
        { ...opportunityInput, customerQuestionIds: [questionRecord.id] },
      ],
    },
    context,
  );
  if (opportunity.kind !== "observation")
    throw Error("Missing opportunity observation");
  expect(opportunity.observation).toMatchObject({
    changeOptions: [
      expect.objectContaining({
        targetUrl: target,
        buyerNeed: question,
        contribution,
        evidenceIds: [source.id],
      }),
    ],
  });
  expect(JSON.stringify(finish.parameters())).toContain(question);
  expect(JSON.stringify(finish.parameters())).toContain(contribution);
});
