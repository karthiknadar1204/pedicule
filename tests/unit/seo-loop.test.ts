import { createHash } from "node:crypto";
import { expect, mock, spyOn, test } from "bun:test";
import { z } from "zod";
import { parseUserId, type ConnectionId } from "../../src/lib/domain/ids";
import type {
  SeoAgentEvent,
  SeoAgentJournal,
} from "../../src/lib/seo/activity-types";
import type {
  SeoRevisionInput,
  SeoRevisionResult,
} from "../../src/lib/seo/types";
mock.module("server-only", () => ({}));
const { defineSeoTool, runSeoToolLoop, toolExplanation, boundedObservation } =
  await import("../../src/lib/seo/loop");
const modelModule = await import("../../src/lib/seo/model");
const { createSeoModelClient, SeoBudgetError } = modelModule;
const { createSeoRevisionTools, createSeoReviewTools, runSeoReview } =
  await import("../../src/lib/seo/agent");
const ownerId = parseUserId("loop-test-owner");
function journal() {
  const events: SeoAgentEvent[] = [];
  return {
    events,
    append: async (event: SeoAgentEvent) => {
      events.push(event);
    },
    assertCurrent: async () => {},
  };
}
const args = (extra: object = {}) => ({
  purpose: "Inspect actual evidence for the next action.",
  evidenceIds: [],
  ...extra,
});
function response(name: string, extra: object = {}, id = crypto.randomUUID()) {
  const call = { callId: id, name, arguments: JSON.stringify(args(extra)) };
  return {
    model: "scripted-test",
    calls: [call],
    output: [
      { type: "function_call", call_id: id, name, arguments: call.arguments },
    ],
    inputTokens: 10,
    outputTokens: 5,
  };
}
function simpleTools(read = async () => ({ value: 0 })) {
  return [
    defineSeoTool({
      name: "read",
      description: "Read the actual value",
      schema: z.object(toolExplanation).strict(),
      execute: async () => ({
        kind: "observation",
        observation: await read(),
        evidenceIds: ["observed_value"],
      }),
    }),
    defineSeoTool({
      name: "finish",
      description: "Finish using the result",
      schema: z.object({ ...toolExplanation, result: z.string() }).strict(),
      finish: true,
      execute: async ({ result }) => ({
        kind: "finish",
        result,
        summary: result,
        evidenceIds: ["observed_value"],
      }),
    }),
  ];
}
const base = {
  ownerId,
  mode: "review",
  runtimeVersion: "test.1",
  instructions: "Use actual evidence.",
  initial: { task: "Decide from the result." },
} satisfies {
  ownerId: typeof ownerId;
  mode: "review";
  runtimeVersion: string;
  instructions: string;
  initial: object;
};

test("the next requested action consumes the actual tool result, with observations and concise decisions retained", async () => {
  const log = journal();
  let rounds = 0;
  const result = await runSeoToolLoop({
    ...base,
    tools: simpleTools(),
    journal: log,
    model: async (request) => {
      if (++rounds === 1) {
        expect(JSON.stringify(request.tools[0]?.parameters)).toContain(
          '"maxItems":0',
        );
        return response("read");
      }
      expect(JSON.stringify(request.tools[0]?.parameters)).toContain(
        '"enum":["observed_value"]',
      );
      expect(JSON.stringify(request.input.at(-1))).toContain('\\"value\\":0');
      return response("finish", {
        result: "Gather more evidence because the observed value is zero.",
        evidenceIds: ["observed_value"],
      });
    },
  });
  expect(result).toContain("zero");
  expect(rounds).toBe(2);
  expect(
    log.events.filter((event) => event.kind === "tool_completed"),
  ).toHaveLength(2);
  expect(log.events.find((event) => event.kind === "decision")).toMatchObject({
    summary: result,
    evidenceIds: ["observed_value"],
  });
});

test("a failed operation feeds the next round and does not fabricate an observation", async () => {
  const log = journal();
  let reads = 0,
    round = 0;
  const result = await runSeoToolLoop({
    ...base,
    tools: simpleTools(async () => {
      if (++reads === 1) throw Error("secret transport detail");
      return { value: 3 };
    }),
    journal: log,
    model: async (request) => {
      if (++round === 1) return response("read");
      if (round === 2) {
        expect(JSON.stringify(request.input.at(-1))).toContain("error");
        return response("finish", { result: "Gather missing source access." });
      }
      throw Error("unexpected round");
    },
  });
  expect(result).toBe("Gather missing source access.");
  expect(reads).toBe(1);
  expect(JSON.stringify(log.events)).not.toContain("secret transport detail");
  expect(log.events.some((event) => event.kind === "tool_failed")).toBe(true);
});

test("unadvertised tools and invented action citations never execute", async () => {
  let reads = 0,
    round = 0;
  const log = journal();
  const result = await runSeoToolLoop({
    ...base,
    tools: simpleTools(async () => ({ value: ++reads })),
    journal: log,
    model: async () => {
      round++;
      if (round === 1) return response("publish_to_github");
      if (round === 2) return response("read", { evidenceIds: ["invented"] });
      return response("finish", {
        result: "No authorized evidence was collected.",
      });
    },
  });
  expect(result).toContain("No authorized");
  expect(reads).toBe(0);
  expect(
    log.events.filter((event) => event.kind === "tool_failed"),
  ).toHaveLength(2);
});

test("duplicate operations reuse receipts and stop when repetition makes no progress", async () => {
  let reads = 0;
  const log = journal();
  await expect(
    runSeoToolLoop({
      ...base,
      tools: simpleTools(async () => ({ value: ++reads })),
      journal: log,
      model: async () => response("read"),
    }),
  ).rejects.toThrow("repeated");
  expect(reads).toBe(1);
  expect(log.events.at(-1)).toMatchObject({
    kind: "agent_stopped",
    reason: "no_progress",
  });
});

test("the final round removes all tools except completion", async () => {
  let round = 0;
  const log = journal();
  const result = await runSeoToolLoop({
    ...base,
    mode: "revision",
    tools: simpleTools(),
    journal: log,
    limits: { rounds: 2 },
    model: async (request) => {
      if (++round === 1) return response("read");
      expect(request.final).toBe(true);
      expect(request.tools.map((tool) => tool.name)).toEqual(["finish"]);
      return response("finish", {
        result: "Observed, with the remaining limits explicit.",
      });
    },
  });
  expect(result).toContain("limits");
});

for (const boundary of ["requests", "rounds", "tools"]) {
  test(`review completion reserves one validation correction within the ${boundary} limit`, async () => {
    const log = journal();
    let requests = 0,
      finishes = 0;
    const allowance = boundary === "requests" ? 3 : 14;
    const result = await runSeoToolLoop({
      ...base,
      tools: simpleTools(),
      journal: log,
      remainingRequests: () => allowance - requests,
      limits: {
        rounds: boundary === "rounds" ? 3 : 10,
        toolCalls: boundary === "tools" ? 3 : 20,
      },
      model: async (request) => {
        requests++;
        if (!request.final) return response("read");
        expect(request.tools.map((tool) => tool.name)).toEqual(["finish"]);
        if (++finishes === 1) return response("finish", { result: 42 });
        expect(JSON.stringify(request.input)).toContain("Validation failed");
        return response("finish", {
          result: "Observe the source and retain its limitations.",
          evidenceIds: ["observed_value"],
        });
      },
    });
    expect(result).toBe("Observe the source and retain its limitations.");
    expect(requests).toBe(3);
    expect(finishes).toBe(2);
    expect(
      log.events.filter((event) => event.kind === "tool_failed"),
    ).toHaveLength(1);
    expect(log.events.at(-1)?.kind).toBe("agent_finished");
  });
}

test("revision preparation retains noncompletion tools with two requests left", async () => {
  let requests = 0;
  const result = await runSeoToolLoop({
    ...base,
    mode: "revision",
    tools: simpleTools(),
    journal: journal(),
    limits: { rounds: 3 },
    remainingRequests: () => 3 - requests,
    model: async (request) => {
      requests++;
      if (requests < 3) {
        expect(request.final).toBe(false);
        expect(request.tools.some((tool) => tool.name === "read")).toBe(true);
        return response("read");
      }
      expect(request.final).toBe(true);
      return response("finish", { result: "Finish the checked revision." });
    },
  });
  expect(result).toBe("Finish the checked revision.");
  expect(requests).toBe(3);
});

test("exhausted tool calls stop before paying for another completion attempt", async () => {
  let requests = 0;
  await expect(
    runSeoToolLoop({
      ...base,
      tools: simpleTools(),
      journal: journal(),
      limits: { toolCalls: 3 },
      model: async (request) => {
        requests++;
        return request.final
          ? response("finish", { result: 42 })
          : response("read");
      },
    }),
  ).rejects.toThrow("tool-call limit");
  expect(requests).toBe(3);
});

test("a stale lease or failed journal stops before the next tool action", async () => {
  let reads = 0,
    assertions = 0;
  const log = journal();
  log.assertCurrent = async () => {
    if (++assertions >= 2) throw Error("old lease");
  };
  await expect(
    runSeoToolLoop({
      ...base,
      tools: simpleTools(async () => ({ value: ++reads })),
      journal: log,
      model: async () => response("read"),
    }),
  ).rejects.toThrow("lease");
  expect(reads).toBe(0);
  const broken: SeoAgentJournal = {
    assertCurrent: async () => {},
    append: async () => {
      throw Error("database write failed");
    },
  };
  await expect(
    runSeoToolLoop({
      ...base,
      tools: simpleTools(async () => ({ value: ++reads })),
      journal: broken,
      model: async () => response("read"),
    }),
  ).rejects.toThrow("journal");
  expect(reads).toBe(0);
});

test("provider continuation items stay in memory and never enter the activity event payload", async () => {
  let round = 0;
  const log = journal();
  await runSeoToolLoop({
    ...base,
    tools: simpleTools(),
    journal: log,
    model: async (request) => {
      if (++round === 1) {
        const r = response("read");
        return {
          ...r,
          output: [
            {
              type: "reasoning",
              encrypted_content: "OPAQUE_PRIVATE_CONTINUATION",
            },
            ...r.output,
          ],
        };
      }
      expect(JSON.stringify(request.input)).toContain(
        "OPAQUE_PRIVATE_CONTINUATION",
      );
      return response("finish", { result: "Use the observed result." });
    },
  });
  expect(JSON.stringify(log.events)).not.toContain(
    "OPAQUE_PRIVATE_CONTINUATION",
  );
  expect(boundedObservation({ text: "é".repeat(100000) })).toMatchObject({
    truncated: true,
  });
  expect(
    Buffer.byteLength(
      JSON.stringify(boundedObservation({ text: "é".repeat(100000) })),
    ),
  ).toBeLessThan(61000);
});

test("actual model requests journal intents and receipts before returning native tool calls", async () => {
  const previous = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "unit-placeholder";
  try {
    const log = journal();
    let reservations = 0;
    const client = createSeoModelClient({
      reserve: async () => {
        reservations++;
      },
      request: async (_url, init) => {
        expect(log.events.at(-1)).toMatchObject({
          kind: "model_started",
          round: 1,
        });
        const body = JSON.parse(String(init.body));
        expect(body).toMatchObject({
          store: false,
          parallel_tool_calls: false,
          tool_choice: "required",
        });
        return Response.json({
          status: "completed",
          model: "returned-model",
          usage: { input_tokens: 77, output_tokens: 12 },
          output: [
            {
              type: "function_call",
              status: "completed",
              call_id: "call_1",
              name: "read",
              arguments: JSON.stringify(args()),
            },
          ],
        });
      },
    });
    const round = await client.round({
      ...base,
      input: [],
      tools: [],
      journal: log,
      round: 1,
      deadline: Date.now() + 10000,
      final: false,
    });
    expect(round.calls[0].name).toBe("read");
    expect(reservations).toBe(1);
    expect(log.events.at(-1)).toMatchObject({
      kind: "model_completed",
      model: "returned-model",
      inputTokens: 77,
      outputTokens: 12,
    });
  } finally {
    if (previous === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = previous;
  }
});

test("a lost paid response records its unknown outcome and is not replayed", async () => {
  const previous = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "unit-placeholder";
  try {
    const log = journal();
    let calls = 0;
    const client = createSeoModelClient({
      reserve: async () => {},
      request: async () => {
        calls++;
        throw Error("sensitive upstream detail");
      },
    });
    await expect(
      client.round({
        ...base,
        input: [],
        tools: [],
        journal: log,
        round: 1,
        deadline: Date.now() + 10000,
        final: false,
      }),
    ).rejects.toThrow("not replayed");
    expect(calls).toBe(1);
    expect(log.events.at(-1)).toMatchObject({
      kind: "model_failed",
      outcome: "unknown",
    });
    expect(JSON.stringify(log.events)).not.toContain("sensitive upstream");
  } finally {
    if (previous === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = previous;
  }
});

function fixture(): SeoRevisionInput {
  const id = "11111111-1111-4111-8111-111111111111";
  const isConnection = (value: string): value is ConnectionId => value === id;
  if (!isConnection(id)) throw Error("fixture");
  const facts = [
    {
      id: "fact",
      text: "The public FAQ explains the supported capability.",
      evidenceIds: ["repo"],
    },
  ];
  return {
    reviewId: id,
    number: 1,
    factsVersion: 1,
    facts,
    instructions: "",
    review: {
      source: {
        websiteUrl: "https://example.com/",
        countryCode: "US",
        languageCode: "en",
        github: {
          connectionId: id,
          externalAccountId: "ca_test",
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
              sha: createHash("sha1")
                .update(
                  `blob ${Buffer.byteLength("export const faq = 'old';")}\0`,
                )
                .update("export const faq = 'old';")
                .digest("hex"),
              mode: "100644",
              size: 25,
              content: "export const faq = 'old';",
            },
          ],
        },
      },
      skill: { version: "test", manifestHash: "d".repeat(64) },
      baseline: { monitoring: null, searchConsole: null },
    },
    result: {
      facts,
      evidence: [],
      stages: [],
      recommendation: {
        kind: "change",
        title: "Clarify FAQ",
        summary: "Make the supported answer clear.",
        evidenceIds: ["repo"],
        limitations: [],
        brief: {
          action: "improve",
          targetUrl: "https://example.com/faq",
          buyerNeed: "Understand the public feature",
          contribution: "A supported clear answer",
          writeScope: ["lib/research/faq.ts"],
          publicRoutes: [
            {
              htmlPath: "/faq",
              markdownPath: "/faq.md",
              expectedTexts: ["A supported revised answer"],
            },
          ],
          verification: ["Read the HTML and Markdown"],
          preEditQuestions: [],
        },
      },
    },
  };
}

test("draft repair consumes actual checks and can finish only the latest checked bytes", async () => {
  const input = fixture();
  let checks = 0;
  const tools = createSeoRevisionTools({
    ownerId,
    input,
    check: async ({ draft }) => ({
      ...draft,
      digest: String(++checks).repeat(64),
      diff: "actual server diff",
      checks: [
        {
          id: "build",
          label: "Build",
          status: checks === 1 ? "failed" : "passed",
          details:
            checks === 1
              ? "A source syntax issue was found."
              : "Build completed.",
          required: true,
        },
      ],
      preview: {
        sourcePath: draft.files[0].path,
        format: "text",
        content: draft.files[0].after ?? "",
      },
    }),
  });
  const tool = (name: string) => {
    const selected = tools.find((tool) => tool.name === name);
    if (!selected) throw Error("fixture tool");
    return selected;
  };
  const context = {
    journal: journal(),
    round: 1,
    deadline: Date.now() + 10000,
  };
  const draft = (text: string) => ({
    title: "Clarify FAQ",
    summary: "Explain the confirmed feature",
    files: [
      { path: "lib/research/faq.ts", after: `export const faq = '${text}';` },
    ],
    publicRoutes: [
      {
        htmlPath: "/faq",
        markdownPath: "/faq.md",
        expectedTexts: ["A supported revised answer"],
      },
    ],
    limitations: [],
  });
  await tool("propose_candidate").execute(
    args({ draft: draft("first revision") }),
    context,
  );
  const failed = await tool("run_candidate_checks").execute(
    args({ candidateId: "candidate_1" }),
    context,
  );
  expect(failed).toMatchObject({
    observation: { requiredPassed: false, checks: [{ status: "failed" }] },
  });
  await tool("propose_candidate").execute(
    args({ draft: draft("repaired revision") }),
    context,
  );
  await expect(
    tool("finish_revision").execute(
      args({ candidateId: "candidate_1" }),
      context,
    ),
  ).rejects.toThrow("latest");
  await expect(
    tool("finish_revision").execute(
      args({ candidateId: "candidate_2" }),
      context,
    ),
  ).rejects.toThrow("checked");
  await tool("run_candidate_checks").execute(
    args({ candidateId: "candidate_2" }),
    context,
  );
  const done = await tool("finish_revision").execute(
    args({ candidateId: "candidate_2" }),
    context,
  );
  expect(done.kind).toBe("finish");
  if (done.kind !== "finish") throw Error("fixture finish");
  const result: SeoRevisionResult = done.result;
  expect(result.digest).toBe("2".repeat(64));
  expect(result.files[0].after).toContain("repaired revision");
  expect(result.checks[0].status).toBe("passed");
  await tool("propose_candidate").execute(
    args({ draft: draft("unchecked third revision") }),
    context,
  );
  await expect(
    tool("finish_revision").execute(
      args({ candidateId: "candidate_2" }),
      context,
    ),
  ).rejects.toThrow("latest");
  await expect(
    tool("propose_candidate").execute(
      args({ draft: draft("fourth revision") }),
      context,
    ),
  ).rejects.toThrow("limit");
  expect(checks).toBe(2);
});

test("quota refusal creates no unresolved provider intent and HTTP5xx remains unknown", async () => {
  const previous = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "unit-placeholder";
  try {
    const log = journal();
    let dispatched = 0;
    const quota = createSeoModelClient({
      reserve: async () => {
        throw Error("quota exhausted");
      },
      request: async () => {
        dispatched++;
        return Response.json({});
      },
    });
    await expect(
      quota.round({
        ...base,
        input: [],
        tools: [],
        journal: log,
        round: 1,
        deadline: Date.now() + 10000,
        final: false,
      }),
    ).rejects.toThrow("quota");
    expect(log.events).toEqual([]);
    expect(dispatched).toBe(0);
    const server = createSeoModelClient({
      reserve: async () => {},
      request: async () => {
        dispatched++;
        return Response.json(
          { error: { code: "server_error" } },
          { status: 503 },
        );
      },
    });
    await expect(
      server.round({
        ...base,
        input: [],
        tools: [],
        journal: log,
        round: 1,
        deadline: Date.now() + 10000,
        final: false,
      }),
    ).rejects.toThrow("not replayed");
    expect(log.events.at(-1)).toMatchObject({
      kind: "model_failed",
      outcome: "unknown",
    });
    expect(dispatched).toBe(1);
  } finally {
    if (previous === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = previous;
  }
});

test("provider tool schemas use supported nested unions while server validation stays strict", async () => {
  const { createSeoReviewTools } = await import("../../src/lib/seo/agent");
  const tools = createSeoReviewTools({
    ownerId,
    input: fixture().review,
    stages: [],
    research: async () => {
      throw Error("No live call");
    },
  });
  const finish = tools.find((tool) => tool.name === "finish_review");
  if (!finish) throw Error("fixture");
  const serialized = JSON.stringify(finish.parameters());
  expect(serialized).toContain('"anyOf"');
  expect(serialized).not.toContain('"oneOf"');
  expect(serialized).not.toContain('"format":"uri"');
  expect(finish.parameters()).toMatchObject({
    type: "object",
    additionalProperties: false,
  });
});

test("repository readers keep safe discovery separate from write permission and reject paths outside the frozen tree", async () => {
  const input = fixture().review;
  const tools = createSeoReviewTools({
    ownerId,
    input,
    stages: [],
    research: async () => {
      throw Error("No live call");
    },
  });
  const read = tools.find((tool) => tool.name === "read_repository_file");
  if (!read) throw Error("Missing repository reader");
  const context = { journal: journal(), round: 1, deadline: Date.now() + 1000 };
  await expect(
    read.execute(args({ path: "README.md" }), context),
  ).rejects.toThrow();
  await expect(
    read.execute(args({ path: "../private.env" }), context),
  ).rejects.toThrow();
  const snapshot = JSON.stringify(input);
  const observed = await read.execute(
    args({ path: "lib/research/faq.ts" }),
    context,
  );
  expect(observed.kind).toBe("observation");
  expect(observed.evidenceIds).toHaveLength(1);
  expect(JSON.stringify(input)).toBe(snapshot);
});

test("a review repairs product citations using observed source IDs and returns a consistent no-change decision", async () => {
  const input = fixture().review;
  const tools = createSeoReviewTools({
    ownerId,
    input,
    stages: [],
    research: async () => {
      throw Error("No live call");
    },
  });
  const log = journal();
  let round = 0;
  let productId = "";
  const review = (citation: string) => ({
    facts: [
      {
        text: "The public FAQ explains a supported feature.",
        evidenceIds: [citation],
      },
    ],
    recommendation: {
      kind: "no_change",
      title: "Improve website SEO",
      summary: "Rewrite metadata immediately.",
      reason:
        "The inspected public answer already explains this supported feature.",
      evidenceIds: [citation],
      limitations: ["Search demand remains unproven."],
    },
    stages: Array.from({ length: 22 }, (_, index) => ({
      stage: index + 1,
      status: "pending",
      detail: "No independent completion check was performed for this stage.",
      evidenceIds: [],
    })),
  });
  const result = await runSeoToolLoop({
    ...base,
    tools,
    journal: log,
    model: async (request) => {
      round++;
      if (round === 1) {
        const finish = request.tools.find(
          (tool) => tool.name === "finish_review",
        );
        expect(JSON.stringify(finish?.parameters)).not.toContain('"no_change"');
        return response("read_project_context");
      }
      if (round === 2)
        return response("read_repository_file", {
          path: "lib/research/faq.ts",
          evidenceIds: ["project_context"],
        });
      if (round === 3) {
        const event = log.events.findLast(
          (event) =>
            event.kind === "tool_completed" &&
            event.tool === "read_repository_file",
        );
        if (event?.kind !== "tool_completed" || !event.evidenceIds[0])
          throw Error("Missing observed product source");
        productId = event.evidenceIds[0];
        return response("finish_review", {
          result: review("project_context"),
          evidenceIds: ["project_context"],
        });
      }
      expect(JSON.stringify(request.input.at(-1))).toContain(
        "facts.0.evidenceIds.0",
      );
      expect(JSON.stringify(request.input.at(-1))).toContain(productId);
      return response("finish_review", {
        result: review(productId),
        evidenceIds: [productId],
      });
    },
  });
  expect(round).toBe(4);
  expect(result.facts).toHaveLength(1);
  expect(result.facts[0]?.evidenceIds).toEqual([productId]);
  expect(result.recommendation).toMatchObject({
    kind: "no_change",
    title: "No change proposed",
    summary:
      "The inspected public answer already explains this supported feature.",
  });
  expect(
    log.events.filter((event) => event.kind === "tool_failed"),
  ).toHaveLength(1);
  expect(
    JSON.stringify(log.events.filter((event) => event.kind === "tool_started")),
  ).toContain("Rewrite metadata immediately.");
  expect(
    log.events.findLast((event) => event.kind === "decision"),
  ).toMatchObject({
    summary:
      "The inspected public answer already explains this supported feature.",
  });
});

test("a low funded allowance reserves completion requests and excludes nested model spending", async () => {
  let remaining = 3;
  const log = journal();
  const paid = defineSeoTool({
    name: "paid_research",
    description: "Costs another model request",
    usesModel: true,
    schema: z.object(toolExplanation).strict(),
    execute: async () => {
      throw new Error("Nested spending must not execute.");
    },
  });
  const result = await runSeoToolLoop({
    ...base,
    tools: [...simpleTools(), paid],
    journal: log,
    remainingRequests: () => remaining,
    model: async (request) => {
      expect(request.tools.some((tool) => tool.name === "paid_research")).toBe(
        false,
      );
      remaining--;
      if (remaining === 2) return response("read");
      expect(request.final).toBe(true);
      expect(request.tools.map((tool) => tool.name)).toEqual(["finish"]);
      return response("finish", {
        result: "Observe the captured evidence until the allowance renews.",
        evidenceIds: ["observed_value"],
      });
    },
  });
  expect(result).toContain("allowance");
  expect(remaining).toBe(1);
  expect(log.events.find((event) => event.kind === "decision")).toMatchObject({
    summary: expect.stringContaining("at most 3 funded requests"),
  });
});

test("hidden paid tools cannot execute and allowance changes during a model round are enforced", async () => {
  for (const initialRemaining of [2, 5]) {
    let remaining = initialRemaining,
      rounds = 0,
      executed = 0;
    const paid = defineSeoTool({
      name: "paid",
      description: "Nested model",
      usesModel: true,
      schema: z.object(toolExplanation).strict(),
      execute: async () => {
        executed++;
        return { kind: "observation", observation: {}, evidenceIds: [] };
      },
    });
    const finish = defineSeoTool({
      name: "finish",
      description: "Finish with a limitation",
      finish: true,
      schema: z.object({ ...toolExplanation, result: z.string() }).strict(),
      execute: async ({ result }) => ({
        kind: "finish",
        result,
        summary: result,
        evidenceIds: [],
      }),
    });
    const result = await runSeoToolLoop({
      ...base,
      tools: [paid, finish],
      journal: journal(),
      remainingRequests: () => remaining,
      model: async (request) => {
        if (++rounds === 1) {
          expect(request.tools.some((tool) => tool.name === "paid")).toBe(
            initialRemaining === 5,
          );
          remaining = 1;
          return response("paid");
        }
        return response("finish", {
          result: "Research was unavailable within the remaining allowance.",
        });
      },
    });
    expect(executed).toBe(0);
    expect(result).toContain("unavailable");
  }
});

test("intake evidence becomes citable only when actually supplied or returned by a stored-observation read", async () => {
  const { seoInitialIntakeContext } = await import("../../src/lib/seo/agent");
  const input = fixture().review;
  const evidence = Array.from({ length: 8 }, (_, index) => ({
    id: `intake_${index}`,
    kind: "website" as const,
    title: `Captured page ${index}`,
    url: `https://example.com/page-${index}`,
    observedAt: "2026-12-08T00:00:00Z",
    summary: JSON.stringify({
      status: 200,
      text: "A supported public product answer.",
    }),
  }));
  input.intake = {
    version: 1,
    sourceKey: "source",
    startedAt: "2026-12-08T00:00:00Z",
    updatedAt: "2026-12-08T00:00:00Z",
    canonicalOrigin: "https://example.com",
    publicInventory: [],
    capturedRepositoryFiles: [],
    evidence,
    coverage: {
      status: "limited",
      complete: false,
      publicRequests: 8,
      publicBytes: 1000,
      repositoryReads: 0,
      repositoryBytes: 0,
      pendingPublic: 1,
      pendingRepository: 0,
      formats: {
        html: 8,
        markdown: 0,
        robots: 0,
        sitemap: 0,
        llms: 0,
        unknown: 0,
      },
      repositoryRoutes: [],
      gaps: [],
      limitations: ["Remaining crawl evidence is pending."],
    },
  };
  const initial = seoInitialIntakeContext(input);
  expect(initial.evidence.map((item) => item.id)).toEqual(
    evidence.slice(0, 6).map((item) => item.id),
  );
  expect(JSON.stringify(initial).length).toBeLessThan(15_000);
  const tools = createSeoReviewTools({
    ownerId,
    input,
    stages: [],
    research: async () => {
      throw Error("No live call");
    },
  });
  const selected = (name: string) => {
    const tool = tools.find((entry) => entry.name === name);
    if (!tool) throw Error("fixture");
    return tool;
  };
  const context = { journal: journal(), round: 1, deadline: Date.now() + 1000 };
  const result = {
    facts: [
      {
        text: "The public site provides a supported answer.",
        evidenceIds: ["intake_6"],
      },
    ],
    recommendation: {
      kind: "no_change",
      title: "Keep the answer",
      summary: "The existing answer is supported.",
      reason: "The existing public answer is supported.",
      evidenceIds: ["intake_6"],
      limitations: [],
    },
    stages: Array.from({ length: 22 }, (_, index) => ({
      stage: index + 1,
      status: "pending",
      detail: "No completion observation.",
      evidenceIds: [],
    })),
  };
  expect(() =>
    selected("finish_review").execute(args({ result }), context),
  ).toThrow();
  const before = JSON.stringify(input);
  const read = await selected("read_stored_observations").execute(
    args({ cursor: 6, limit: 1 }),
    context,
  );
  expect(read.evidenceIds).toEqual(["intake_6"]);
  const finished = await selected("finish_review").execute(
    args({ result }),
    context,
  );
  expect(finished.kind).toBe("finish");
  expect(JSON.stringify(input)).toBe(before);
});

test("read-only Google tools preserve exact cohort parameters, frozen source and returned provenance", async () => {
  const input = fixture().review;
  input.baseline.searchConsole = {
    syncId: "sync",
    capturedAt: "2026-12-08T00:00:00Z",
    siteUrl: "sc-domain:example.com",
    startDate: "2026-11-01",
    endDate: "2026-11-28",
    totals: null,
    queries: [],
    pages: [],
    source: {
      websiteUrl: input.source.websiteUrl,
      connectionId: input.source.github.connectionId,
      externalAccountId: "google-account",
      connectionRevision: "2026-12-08T00:00:00Z",
      siteUrl: "sc-domain:example.com",
      authMode: "reporting",
    },
  };
  const context = { journal: journal(), round: 1, deadline: Date.now() + 1000 };
  let queries = 0,
    inspections = 0,
    sitemaps = 0;
  const tools = createSeoReviewTools({
    ownerId,
    input,
    stages: [],
    research: async () => {
      throw Error("No live call");
    },
    google: {
      querySearchConsoleForOwner: async (owner, query, expected) => {
        queries++;
        expect(owner).toBe(ownerId);
        expect(expected).toEqual(input.baseline.searchConsole?.source);
        expect(query).toMatchObject({
          dimensions: ["query", "page"],
          type: "image",
          aggregationType: "byPage",
          rowLimit: 100,
          startRow: 0,
          dimensionFilterGroups: [
            {
              filters: [
                { operator: "excludingRegex", expression: "brand|brand name" },
              ],
            },
          ],
        });
        return {
          rows: [
            {
              keys: ["actual buyer question", "https://example.com/faq"],
              clicks: 1,
              impressions: 4,
              ctr: 0.25,
              position: 3,
            },
          ],
        };
      },
      inspectSearchConsoleUrlForOwner: async (_owner, url, expected) => {
        inspections++;
        expect(url).toBe("https://example.com/faq");
        expect(expected?.connectionRevision).toBe("2026-12-08T00:00:00Z");
        return {
          indexStatusResult: {
            verdict: "PASS",
            coverageState: "Submitted and indexed",
          },
        };
      },
      listSearchConsoleSitemapsForOwner: async (_owner, expected) => {
        sitemaps++;
        expect(expected?.authMode).toBe("reporting");
        return [{ path: "https://example.com/sitemap.xml", isPending: false }];
      },
    },
  });
  const selected = (name: string) => {
    const tool = tools.find((entry) => entry.name === name);
    if (!tool) throw Error("fixture");
    return tool;
  };
  const query = await selected("read_search_cohort").execute(
    args({
      startDate: "2026-11-01",
      endDate: "2026-11-28",
      searchType: "image",
      dimensions: ["query", "page"],
      aggregation: "byPage",
      filterGroups: [
        {
          groupType: "and",
          filters: [
            {
              dimension: "query",
              operator: "excludingRegex",
              expression: "brand|brand name",
            },
          ],
        },
      ],
    }),
    context,
  );
  expect(query.evidenceIds).toHaveLength(1);
  expect(JSON.stringify(query)).toContain("actual buyer question");
  expect(JSON.stringify(query)).toContain('\\"search_analytics\\"');
  expect(JSON.stringify(query)).not.toContain("google-account");
  const inspection = await selected("inspect_search_url").execute(
    args({ path: "/faq" }),
    context,
  );
  expect(JSON.stringify(inspection)).toContain("Submitted and indexed");
  await selected("read_search_sitemaps").execute(args(), context);
  await expect(
    selected("inspect_search_url").execute(
      args({ path: "/api/private" }),
      context,
    ),
  ).rejects.toThrow("public path");
  expect([queries, inspections, sitemaps]).toEqual([1, 1, 1]);
  expect(
    tools.some((tool) => /submit|request_index|publish/.test(tool.name)),
  ).toBe(false);
});

test("Google tools reject a missing frozen baseline identity before selecting any provider", async () => {
  const input = fixture().review;
  let reads = 0;
  const tools = createSeoReviewTools({
    ownerId,
    input,
    stages: [],
    research: async () => {
      throw Error("No live call");
    },
    google: {
      querySearchConsoleForOwner: async () => {
        reads++;
        return {};
      },
      inspectSearchConsoleUrlForOwner: async () => {
        reads++;
        return {};
      },
      listSearchConsoleSitemapsForOwner: async () => {
        reads++;
        return [];
      },
    },
  });
  const context = { journal: journal(), round: 1, deadline: Date.now() + 1000 };
  const selected = tools.find((tool) => tool.name === "read_search_sitemaps");
  if (!selected) throw Error("fixture");
  await expect(selected.execute(args(), context)).rejects.toThrow(
    "frozen Search Console",
  );
  expect(reads).toBe(0);
});

async function capturedReviewInput(current = true) {
  const { loadSeoRuntime, CURRENT_SEO_POLICY_VERSION } =
    await import("../../src/lib/seo/runtime");
  const runtime = await loadSeoRuntime({
    mode: "review",
    policyVersion: current ? CURRENT_SEO_POLICY_VERSION : undefined,
  });
  const input = fixture().review;
  input.skill = {
    version: runtime.version,
    manifestHash: runtime.manifestHash,
    ...(current ? { policyVersion: CURRENT_SEO_POLICY_VERSION } : {}),
  };
  input.intake = {
    version: 1,
    sourceKey: "fixture-source",
    startedAt: "2026-12-08T00:00:00Z",
    updatedAt: "2026-12-08T00:00:00Z",
    canonicalOrigin: "https://example.com",
    publicInventory: [],
    capturedRepositoryFiles: [],
    evidence: Array.from({ length: 8 }, (_, index) => ({
      id: `initial_${index}`,
      kind: "website",
      title: `Observed public page ${index}`,
      url: `https://example.com/page-${index}`,
      observedAt: "2026-12-08T00:00:00Z",
      summary: JSON.stringify({
        status: 200,
        text: "A supported public product answer.",
      }),
    })),
    coverage: {
      status: "limited",
      complete: false,
      publicRequests: 8,
      publicBytes: 5000,
      repositoryReads: 0,
      repositoryBytes: 0,
      pendingPublic: 2,
      pendingRepository: 0,
      formats: {
        html: 8,
        markdown: 0,
        robots: 0,
        sitemap: 0,
        llms: 0,
        unknown: 0,
      },
      repositoryRoutes: [],
      gaps: [],
      limitations: ["The crawl reached its collection allowance."],
    },
  };
  return input;
}
function controlledReviewModel({
  ambiguous = false,
  reserve = async () => {},
}: { ambiguous?: boolean; reserve?: () => Promise<void> } = {}) {
  let requests = 0;
  const client = createSeoModelClient({
    maxRequests: 3,
    reserve,
    request: async () => {
      requests++;
      if (ambiguous && requests === 2)
        throw Error("Unknown paid transport outcome");
      const call = response(
        requests === 1 ? "read_project_context" : "finish_review",
        requests === 1 ? {} : { result: null },
      );
      return Response.json({
        status: "completed",
        model: call.model,
        output: call.output,
        usage: { input_tokens: 10, output_tokens: 5 },
      });
    },
  });
  return { client, requests: () => requests };
}
async function withControlledReview<T>(
  client: ReturnType<typeof createSeoModelClient>,
  work: () => Promise<T>,
) {
  const previous = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "unit-placeholder";
  const modelSpy = spyOn(
    modelModule,
    "createFundedSeoModelClient",
  ).mockImplementation(async () => client);
  try {
    return await work();
  } finally {
    modelSpy.mockRestore();
    if (previous === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = previous;
  }
}

test("an exhausted current-policy review retains an explicitly partial evidence report without proposing a change", async () => {
  const input = await capturedReviewInput(),
    log = journal(),
    model = controlledReviewModel();
  const result = await withControlledReview(model.client, () =>
    runSeoReview({ ownerId, input, journal: log }),
  );
  expect(result.completion).toMatchObject({
    kind: "bounded_partial",
    detail: expect.stringContaining("No qualified change"),
  });
  expect(result.facts).toEqual([]);
  expect(result.recommendation).toMatchObject({
    kind: "gather",
    title: "Evidence saved; analysis needs follow-up",
  });
  expect(result.evidence.map((item) => item.id)).toEqual(
    input.intake?.evidence.slice(0, 6).map((item) => item.id) ?? [],
  );
  expect(result.evidence.map((item) => item.id)).not.toContain("initial_6");
  expect(result.stages).toHaveLength(22);
  expect(result.stages.every((stage) => stage.status === "pending")).toBe(true);
  expect(
    log.events.some(
      (event) =>
        event.kind === "tool_completed" &&
        event.tool === "read_project_context",
    ),
  ).toBe(true);
  expect(
    log.events.some(
      (event) => event.kind === "tool_failed" && event.tool === "finish_review",
    ),
  ).toBe(true);
  expect(
    log.events.some(
      (event) => event.kind === "agent_stopped" && event.reason === "budget",
    ),
  ).toBe(true);
  expect(log.events.at(-1)).toMatchObject({
    kind: "agent_finished",
    summary: expect.stringContaining("partial"),
  });
  expect(model.requests()).toBe(3);
});

test("startup quota refusal and an uncompleted model request cannot become a partial review", async () => {
  const input = await capturedReviewInput(),
    log = journal();
  const refused = spyOn(
    modelModule,
    "createFundedSeoModelClient",
  ).mockRejectedValueOnce(new SeoBudgetError("Startup allowance exhausted"));
  try {
    await expect(
      runSeoReview({ ownerId, input, journal: log }),
    ).rejects.toThrow("Startup allowance");
    expect(log.events).toEqual([]);
  } finally {
    refused.mockRestore();
  }
  const model = controlledReviewModel({
    reserve: async () => {
      throw new SeoBudgetError("No completed request");
    },
  });
  await withControlledReview(model.client, async () => {
    await expect(
      runSeoReview({ ownerId, input, journal: log }),
    ).rejects.toThrow("No completed request");
    expect(log.events.some((event) => event.kind === "model_completed")).toBe(
      false,
    );
    expect(model.requests()).toBe(0);
  });
});

test("ambiguous paid outcomes remain failures after an earlier completed observation", async () => {
  const input = await capturedReviewInput(),
    log = journal(),
    model = controlledReviewModel({ ambiguous: true });
  await withControlledReview(model.client, async () => {
    await expect(
      runSeoReview({ ownerId, input, journal: log }),
    ).rejects.toThrow("may have been billed");
    expect(log.events.some((event) => event.kind === "tool_completed")).toBe(
      true,
    );
    expect(
      log.events.some(
        (event) => event.kind === "model_failed" && event.outcome === "unknown",
      ),
    ).toBe(true);
    expect(log.events.some((event) => event.kind === "agent_finished")).toBe(
      false,
    );
    expect(model.requests()).toBe(2);
  });
});

test("stale sources and failed journals cannot publish partial evidence reports", async () => {
  const input = await capturedReviewInput();
  for (const failure of ["source", "journal"]) {
    const log = journal(),
      model = controlledReviewModel();
    const guarded: SeoAgentJournal = {
      assertCurrent: async () => {
        if (
          failure === "source" &&
          log.events.some((event) => event.kind === "tool_completed")
        )
          throw Error("Source changed");
      },
      append: async (event) => {
        if (failure === "journal" && event.kind === "agent_stopped")
          throw Error("Journal stopped");
        await log.append(event);
      },
    };
    await withControlledReview(model.client, async () => {
      await expect(
        runSeoReview({ ownerId, input, journal: guarded }),
      ).rejects.toThrow();
      expect(log.events.some((event) => event.kind === "agent_finished")).toBe(
        false,
      );
    });
  }
});

test("legacy reviews and reviews without captured intake evidence retain their exhaustion failure", async () => {
  for (const scenario of ["legacy", "no_intake", "empty_intake"]) {
    const input = await capturedReviewInput(scenario !== "legacy");
    if (scenario === "no_intake") delete input.intake;
    else if (scenario === "empty_intake" && input.intake)
      input.intake.evidence = [];
    const log = journal(),
      model = controlledReviewModel();
    await withControlledReview(model.client, async () => {
      await expect(
        runSeoReview({ ownerId, input, journal: log }),
      ).rejects.toThrow("allowance");
      expect(log.events.some((event) => event.kind === "agent_finished")).toBe(
        false,
      );
    });
  }
});
