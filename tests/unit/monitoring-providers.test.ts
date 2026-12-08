import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  mock,
  spyOn,
  test,
} from "bun:test";
import type { EngineSelection } from "../../src/lib/monitoring/types";

mock.module("server-only", () => ({}));
const {
  classifyMentions,
  generateQuestions,
  requestAnswer,
  suggestCompetitors,
  verifyCredential,
} = await import("../../src/lib/monitoring/providers");
const { DEFAULT_ENGINES, isSupportedEngine } =
  await import("../../src/lib/monitoring/catalog");

function fetchHandler(
  handler: (...args: Parameters<typeof fetch>) => ReturnType<typeof fetch>,
) {
  return Object.assign(handler, { preconnect: () => {} });
}
const originalKey = process.env.OPENAI_API_KEY;
const originalModel = process.env.ANALYSIS_MODEL;
let fetchSpy: ReturnType<typeof spyOn<typeof globalThis, "fetch">>;
beforeEach(() => {
  process.env.OPENAI_API_KEY = "unit-app-key-not-real";
  delete process.env.ANALYSIS_MODEL;
  fetchSpy = spyOn(globalThis, "fetch");
});
afterEach(() => fetchSpy.mockRestore());
afterAll(() => {
  if (originalKey === undefined) delete process.env.OPENAI_API_KEY;
  else process.env.OPENAI_API_KEY = originalKey;
  if (originalModel === undefined) delete process.env.ANALYSIS_MODEL;
  else process.env.ANALYSIS_MODEL = originalModel;
});

function responseAnswer(text = "Acme is an option.", extra: object = {}) {
  return {
    status: "completed",
    model: "gpt-4o-2024-08-06",
    output: [
      {
        type: "message",
        role: "assistant",
        status: "completed",
        content: [{ type: "output_text", text }],
      },
    ],
    usage: { input_tokens: 100, output_tokens: 20 },
    ...extra,
  };
}
function request(
  engine: EngineSelection = {
    provider: "openai",
    model: "gpt-4o",
    webSearch: true,
  },
) {
  return requestAnswer({
    engine,
    apiKey: "unit-owner-key-not-real",
    route: "direct",
    prompt: "Which tools suit a small team?",
    countryCode: "IN",
    languageCode: "en",
  });
}
function wireBody(call = 0) {
  return JSON.parse(String(fetchSpy.mock.calls[call]?.[1]?.body));
}

describe("monitoring provider boundary", () => {
  test("keeps the configured default model and rejects unsupported selections before sending", async () => {
    expect(DEFAULT_ENGINES).toEqual([
      { provider: "openai", model: "gpt-4o", webSearch: true },
    ]);
    expect(
      isSupportedEngine({
        provider: "perplexity",
        model: "openai/gpt-6-luna",
        webSearch: false,
      }),
    ).toBe(false);
    await expect(
      request({ provider: "openai", model: "invented-model", webSearch: true }),
    ).rejects.toThrow("not supported");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  test("forces OpenAI native search, retains native and inline sources, and records the returned model", async () => {
    fetchSpy.mockResolvedValue(
      Response.json(
        responseAnswer(
          "<think>hidden https://hidden.test</think>Acme is suitable. See https://acme.test/docs.",
          {
            output: [
              {
                type: "web_search_call",
                status: "completed",
                action: {
                  sources: [
                    {
                      url: "https://www.acme.test/docs#part",
                      title: "Acme docs",
                    },
                  ],
                },
              },
              {
                type: "message",
                role: "assistant",
                status: "completed",
                content: [
                  {
                    type: "output_text",
                    text: "<think>hidden https://hidden.test</think>Acme is suitable. See https://acme.test/docs.",
                    annotations: [
                      {
                        type: "url_citation",
                        url: "https://docs.test/guide",
                        title: "Guide",
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ),
      ),
    );
    const result = await request();
    expect(String(fetchSpy.mock.calls[0]?.[0])).toBe(
      "https://api.openai.com/v1/responses",
    );
    expect(wireBody()).toMatchObject({
      model: "gpt-4o",
      tool_choice: "required",
      include: ["web_search_call.action.sources"],
      max_tool_calls: 2,
    });
    expect(wireBody().tools[0]).toMatchObject({
      type: "web_search",
      user_location: { country: "IN" },
    });
    expect(result).toMatchObject({
      actualModel: "gpt-4o-2024-08-06",
      grounding: "confirmed",
      inputTokens: 100,
      outputTokens: 20,
    });
    expect(result.text).not.toContain("hidden");
    expect(result.sources).toEqual([
      {
        url: "https://www.acme.test/docs",
        title: "Acme docs",
        domain: "acme.test",
      },
      { url: "https://docs.test/guide", title: "Guide", domain: "docs.test" },
      { url: "https://acme.test/docs", title: null, domain: "acme.test" },
    ]);
  });

  test("replays the system instructions captured with a run", async () => {
    fetchSpy.mockResolvedValue(Response.json(responseAnswer()));
    await requestAnswer({
      engine: { provider: "openai", model: "gpt-4o", webSearch: false },
      apiKey: "unit-owner-key-not-real",
      route: "direct",
      prompt: "Saved question",
      instructions: "The immutable instructions captured at run creation.",
      countryCode: "IN",
      languageCode: "en",
    });
    expect(wireBody().instructions).toBe(
      "The immutable instructions captured at run creation.",
    );
    expect(wireBody().input).toBe("Saved question");
  });

  test("does not claim inline URLs are proof of search and records disabled search", async () => {
    fetchSpy.mockImplementation(
      fetchHandler(async () =>
        Response.json(
          responseAnswer("Use https://acme.test. Also javascript:alert(1)."),
        ),
      ),
    );
    expect((await request()).grounding).toBe("unconfirmed");
    const disabled = await request({
      provider: "openai",
      model: "gpt-4o",
      webSearch: false,
    });
    expect(disabled.grounding).toBe("disabled");
    expect(wireBody(1).tools).toBeUndefined();
    expect(disabled.sources).toEqual([
      { url: "https://acme.test/", title: null, domain: "acme.test" },
    ]);
  });

  test("rejects incomplete, refused, malformed, and empty OpenAI answers", async () => {
    for (const value of [
      responseAnswer("partial", {
        status: "incomplete",
        incomplete_details: { reason: "max_output_tokens" },
      }),
      responseAnswer("partial", {
        output: [
          {
            type: "message",
            status: "incomplete",
            content: [{ type: "output_text", text: "partial" }],
          },
        ],
      }),
      responseAnswer("", {
        output: [
          {
            type: "message",
            content: [{ type: "refusal", refusal: "declined" }],
          },
        ],
      }),
      responseAnswer("<think>Only thought</think>"),
      responseAnswer("<think>unfinished"),
      { status: "completed", output: [] },
      responseAnswer("answer", { error: { code: "provider_error" } }),
    ]) {
      fetchSpy.mockImplementation(
        fetchHandler(async () => Response.json(value)),
      );
      await expect(request()).rejects.toThrow();
    }
    expect(fetchSpy).toHaveBeenCalledTimes(7);
  });

  test("uses Anthropic's native tool and parses its citations while excluding thinking", async () => {
    fetchSpy.mockResolvedValue(
      Response.json({
        model: "claude-sonnet-4-6",
        stop_reason: "end_turn",
        content: [
          { type: "thinking", thinking: "private" },
          {
            type: "web_search_tool_result",
            content: [
              {
                type: "web_search_result",
                url: "https://acme.test",
                title: "Acme",
              },
            ],
          },
          {
            type: "text",
            text: "Acme is worth comparing.",
            citations: [
              {
                type: "web_search_result_location",
                url: "https://acme.test",
                title: "Acme",
              },
            ],
          },
        ],
        usage: { input_tokens: 120, output_tokens: 30 },
      }),
    );
    const result = await request({
      provider: "anthropic",
      model: "claude-sonnet-4-6",
      webSearch: true,
    });
    expect(String(fetchSpy.mock.calls[0]?.[0])).toBe(
      "https://api.anthropic.com/v1/messages",
    );
    expect(wireBody()).toMatchObject({
      tool_choice: { type: "tool", name: "web_search" },
      tools: [
        {
          type: "web_search_20250305",
          name: "web_search",
          max_uses: 2,
          user_location: { type: "approximate", country: "IN" },
        },
      ],
    });
    expect(result).toMatchObject({
      text: "Acme is worth comparing.",
      actualModel: "claude-sonnet-4-6",
      grounding: "confirmed",
      inputTokens: 120,
      outputTokens: 30,
    });
    expect(result.sources).toEqual([
      { url: "https://acme.test/", title: "Acme", domain: "acme.test" },
    ]);
  });

  test("rejects a failed Anthropic search and a paused or truncated answer", async () => {
    for (const stopReason of ["max_tokens", "pause_turn", "tool_use"]) {
      fetchSpy.mockImplementation(
        fetchHandler(async () =>
          Response.json({
            model: "claude-sonnet-4-6",
            stop_reason: stopReason,
            content: [{ type: "text", text: "partial" }],
            usage: {},
          }),
        ),
      );
      await expect(
        request({
          provider: "anthropic",
          model: "claude-sonnet-4-6",
          webSearch: true,
        }),
      ).rejects.toThrow();
    }
    fetchSpy.mockImplementation(
      fetchHandler(async () =>
        Response.json({
          model: "claude-sonnet-4-6",
          stop_reason: "end_turn",
          content: [
            {
              type: "web_search_tool_result",
              content: {
                type: "web_search_tool_result_error",
                error_code: "max_uses_exceeded",
              },
            },
            { type: "text", text: "answer" },
          ],
          usage: {},
        }),
      ),
    );
    await expect(
      request({
        provider: "anthropic",
        model: "claude-sonnet-4-6",
        webSearch: true,
      }),
    ).rejects.toThrow("web search failed");
  });

  test("requests Gemini Search and honestly distinguishes grounded and unconfirmed responses", async () => {
    fetchSpy.mockResolvedValueOnce(
      Response.json({
        modelVersion: "gemini-3.8-flash",
        candidates: [
          {
            finishReason: "STOP",
            content: {
              parts: [
                { thought: true, text: "private" },
                { text: "Acme is available." },
              ],
            },
            groundingMetadata: {
              groundingChunks: [
                { web: { uri: "https://acme.test", title: "Acme" } },
              ],
            },
          },
        ],
        usageMetadata: { promptTokenCount: 90, candidatesTokenCount: 25 },
      }),
    );
    const engine: EngineSelection = {
      provider: "google",
      model: "gemini-3.8-flash",
      webSearch: true,
    };
    expect(await request(engine)).toMatchObject({
      text: "Acme is available.",
      actualModel: "gemini-3.8-flash",
      grounding: "confirmed",
      inputTokens: 90,
      outputTokens: 25,
    });
    expect(String(fetchSpy.mock.calls[0]?.[0])).toEndWith(
      "models/gemini-3.8-flash:generateContent",
    );
    expect(wireBody().tools).toEqual([{ google_search: {} }]);
    fetchSpy.mockResolvedValueOnce(
      Response.json({
        modelVersion: "gemini-3.8-flash",
        candidates: [
          {
            finishReason: "STOP",
            content: { parts: [{ text: "Acme https://acme.test" }] },
          },
        ],
      }),
    );
    expect((await request(engine)).grounding).toBe("unconfirmed");
    fetchSpy.mockResolvedValueOnce(
      Response.json({
        modelVersion: "gemini-3.8-flash",
        candidates: [
          {
            finishReason: "MAX_TOKENS",
            content: { parts: [{ text: "partial" }] },
          },
        ],
      }),
    );
    await expect(request(engine)).rejects.toThrow();
  });

  test("uses the Perplexity Agent API and requires native search results", async () => {
    fetchSpy.mockResolvedValueOnce(
      Response.json(
        responseAnswer("Acme is a candidate [1].", {
          model: "openai/gpt-6-luna",
          output: [
            {
              type: "search_results",
              queries: ["small team tools"],
              results: [
                {
                  id: 1,
                  url: "https://acme.test",
                  title: "Acme",
                  source: "web",
                },
              ],
            },
            {
              type: "message",
              role: "assistant",
              content: [
                { type: "output_text", text: "Acme is a candidate [1]." },
              ],
            },
          ],
        }),
      ),
    );
    const engine: EngineSelection = {
      provider: "perplexity",
      model: "openai/gpt-6-luna",
      webSearch: true,
    };
    const result = await request(engine);
    expect(String(fetchSpy.mock.calls[0]?.[0])).toBe(
      "https://api.perplexity.ai/v1/agent",
    );
    expect(wireBody()).toMatchObject({
      model: "openai/gpt-6-luna",
      tool_choice: "required",
      max_steps: 2,
      tools: [
        {
          type: "web_search",
          search_type: "fast",
          max_tokens: 3000,
          max_results: 5,
        },
      ],
    });
    expect(result).toMatchObject({
      actualModel: "openai/gpt-6-luna",
      grounding: "confirmed",
      sources: [
        { url: "https://acme.test/", title: "Acme", domain: "acme.test" },
      ],
    });
    fetchSpy.mockResolvedValueOnce(
      Response.json(
        responseAnswer("See https://acme.test", { model: "openai/gpt-6-luna" }),
      ),
    );
    await expect(request(engine)).rejects.toThrow("no evidence");
  });

  test("pins Concentrate's provider route and explicitly requires native search", async () => {
    fetchSpy.mockResolvedValue(
      Response.json(
        responseAnswer("Acme", {
          model: "ai-studio/gemini-3.8-flash",
          output: [
            { type: "web_search_call", status: "completed" },
            {
              type: "message",
              content: [{ type: "output_text", text: "Acme" }],
            },
          ],
        }),
      ),
    );
    const result = await requestAnswer({
      engine: {
        provider: "google",
        model: "gemini-3.8-flash",
        webSearch: true,
      },
      apiKey: "unit-gateway-key",
      route: "concentrate",
      prompt: "Which tools?",
      countryCode: "US",
      languageCode: "en",
    });
    expect(String(fetchSpy.mock.calls[0]?.[0])).toBe(
      "https://api.concentrate.ai/v1/responses",
    );
    expect(wireBody()).toMatchObject({
      model: "ai-studio/gemini-3.8-flash",
      routing: {
        model: { fallbacks: [] },
        provider: { whitelist: ["ai-studio"], fallbacks: [] },
      },
      tools: [{ type: "web_search", engine: { type: "native" } }],
      tool_choice: "required",
    });
    expect(result.actualModel).toBe("ai-studio/gemini-3.8-flash");
    expect(result.grounding).toBe("confirmed");
  });

  test("verifies only gateway providers that demonstrate native search", async () => {
    fetchSpy.mockImplementation(
      fetchHandler(async (_url, init) => {
        const body = JSON.parse(String(init?.body));
        if (body.model.startsWith("anthropic/"))
          return Response.json(
            { error: { code: "unsupported_tool" } },
            { status: 400 },
          );
        return Response.json(
          responseAnswer("https://iana.org", {
            model: body.model,
            output: [
              ...(body.model.startsWith("openai/")
                ? [{ type: "web_search_call", status: "completed" }]
                : []),
              {
                type: "message",
                content: [{ type: "output_text", text: "https://iana.org" }],
              },
            ],
          }),
        );
      }),
    );
    expect(
      await verifyCredential({
        provider: "concentrate",
        apiKey: "unit-gateway-key",
      }),
    ).toEqual({ searchVerified: ["openai"] });
    expect(fetchSpy).toHaveBeenCalledTimes(3);
    for (const call of fetchSpy.mock.calls) {
      const body = JSON.parse(String(call[1]?.body));
      expect(body.tools[0].engine.type).toBe("native");
      expect(body.max_output_tokens).toBe(512);
      expect(body.model).not.toStartWith("perplexity/");
    }
  });

  test("stops credential verification on a rejected gateway key", async () => {
    fetchSpy.mockImplementation(
      fetchHandler(async () =>
        Response.json({ error: { code: "invalid_api_key" } }, { status: 401 }),
      ),
    );
    await expect(
      verifyCredential({ provider: "concentrate", apiKey: "unit-invalid-key" }),
    ).rejects.toThrow("rejected");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  test("stops gateway verification immediately when its credits are exhausted", async () => {
    fetchSpy.mockImplementation(
      fetchHandler(async () =>
        Response.json(
          { error: { code: "credit_balance_exhausted" } },
          { status: 429 },
        ),
      ),
    );
    await expect(
      verifyCredential({
        provider: "concentrate",
        apiKey: "unit-unfunded-key",
      }),
    ).rejects.toMatchObject({ code: "billing_exhausted" });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  test("does not retry billing exhaustion, invalid keys, or ambiguous timeouts", async () => {
    for (const code of ["insufficient_quota", "credit_balance_exhausted"]) {
      fetchSpy.mockReset();
      fetchSpy.mockImplementation(
        fetchHandler(async () =>
          Response.json({ error: { code } }, { status: 429 }),
        ),
      );
      await expect(request()).rejects.toThrow("Add credits");
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    }
    for (const status of [400, 401, 402, 403, 504]) {
      fetchSpy.mockReset();
      fetchSpy.mockImplementation(
        fetchHandler(async () =>
          Response.json({ error: { code: "rejected" } }, { status }),
        ),
      );
      await expect(request()).rejects.toThrow();
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    }
    fetchSpy.mockReset();
    fetchSpy.mockImplementation(
      fetchHandler(async () => {
        throw new DOMException("Timed out", "TimeoutError");
      }),
    );
    await expect(request()).rejects.toThrow("not retried");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  test("stops gateway verification after an ambiguous server error", async () => {
    fetchSpy.mockResolvedValue(
      Response.json({ error: { code: "server_error" } }, { status: 503 }),
    );
    await expect(
      verifyCredential({
        provider: "concentrate",
        apiKey: "unit-gateway-key",
      }),
    ).rejects.toMatchObject({
      status: 503,
      message: expect.stringContaining("Review the provider's usage"),
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  test("does not repeat a paid request when the provider disconnects before capture", async () => {
    let processedPaidRequests = 0;
    const capturedAnswers: Awaited<ReturnType<typeof request>>[] = [];
    fetchSpy.mockImplementation(
      fetchHandler(async () => {
        processedPaidRequests++;
        if (processedPaidRequests === 1)
          throw new TypeError("response reset after processing");
        return Response.json(responseAnswer());
      }),
    );
    await expect(
      request().then((answer) => capturedAnswers.push(answer)),
    ).rejects.toMatchObject({
      name: "ProviderError",
      message: expect.stringContaining("may have been billed"),
    });
    expect(processedPaidRequests).toBe(1);
    expect(capturedAnswers).toEqual([]);
  });

  test("does not repeat a paid request after an ambiguous server error", async () => {
    let processedPaidRequests = 0;
    const capturedAnswers: Awaited<ReturnType<typeof request>>[] = [];
    fetchSpy.mockImplementation(
      fetchHandler(async () => {
        processedPaidRequests++;
        if (processedPaidRequests === 1)
          return Response.json(
            { error: { code: "server_error" } },
            { status: 503 },
          );
        return Response.json(responseAnswer());
      }),
    );
    await expect(
      request().then((answer) => capturedAnswers.push(answer)),
    ).rejects.toMatchObject({
      name: "ProviderError",
      status: 503,
      message: expect.stringContaining("may have been billed"),
    });
    expect(processedPaidRequests).toBe(1);
    expect(capturedAnswers).toEqual([]);
  });

  test("bounds retries for rate limits without changing models", async () => {
    fetchSpy.mockImplementation(
      fetchHandler(async () =>
        Response.json(
          { error: { code: "rate_limit_exceeded" } },
          { status: 429 },
        ),
      ),
    );
    await expect(request()).rejects.toThrow("HTTP 429");
    expect(fetchSpy).toHaveBeenCalledTimes(3);
    expect(
      fetchSpy.mock.calls.map(
        (call) => JSON.parse(String(call[1]?.body)).model,
      ),
    ).toEqual(["gpt-4o", "gpt-4o", "gpt-4o"]);
    fetchSpy.mockReset();
    fetchSpy.mockResolvedValueOnce(
      Response.json(
        { error: { code: "rate_limit_exceeded" } },
        { status: 429 },
      ),
    );
    fetchSpy.mockResolvedValueOnce(
      Response.json({ error: { code: "server_error" } }, { status: 500 }),
    );
    await expect(request()).rejects.toThrow("HTTP 500");
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});

describe("app-funded analysis utilities", () => {
  test("uses only the server analysis key, a bounded answer, strict JSON, and no search", async () => {
    process.env.ANALYSIS_MODEL = "configured-analysis-model";
    fetchSpy.mockResolvedValue(
      Response.json(
        responseAnswer(
          JSON.stringify({
            mentions: [
              { entityKey: "brand", sentiment: "positive", recommended: false },
            ],
          }),
        ),
      ),
    );
    const result = await classifyMentions({
      question: "Which tools?",
      answer: "Acme ".repeat(2000),
      entities: [
        {
          key: "brand",
          name: "Acme",
          aliases: [],
          domain: null,
          kind: "brand",
        },
      ],
    });
    expect(result).toEqual([
      { entityKey: "brand", sentiment: "positive", recommended: false },
    ]);
    expect(fetchSpy.mock.calls[0]?.[1]?.headers).toMatchObject({
      Authorization: "Bearer unit-app-key-not-real",
    });
    const body = wireBody();
    expect(body).toMatchObject({
      model: "configured-analysis-model",
      max_output_tokens: 1500,
      text: { format: { type: "json_schema", strict: true } },
    });
    expect(body.tools).toBeUndefined();
    expect(JSON.parse(body.input).answer.length).toBe(6000);
  });

  test("rejects coerced booleans, unknown entity keys, duplicate classifications, and invalid JSON", async () => {
    for (const text of [
      JSON.stringify({
        mentions: [
          { entityKey: "brand", sentiment: "positive", recommended: "false" },
        ],
      }),
      JSON.stringify({
        mentions: [
          { entityKey: "other", sentiment: "positive", recommended: false },
        ],
      }),
      JSON.stringify({
        mentions: [
          { entityKey: "brand", sentiment: "positive", recommended: false },
          { entityKey: "brand", sentiment: "positive", recommended: true },
        ],
      }),
      "not json",
    ]) {
      fetchSpy.mockImplementation(
        fetchHandler(async () => Response.json(responseAnswer(text))),
      );
      await expect(
        classifyMentions({
          question: "Which tools?",
          answer: "Acme is fine.",
          entities: [
            {
              key: "brand",
              name: "Acme",
              aliases: [],
              domain: null,
              kind: "brand",
            },
          ],
        }),
      ).rejects.toThrow();
    }
  });

  test("requires the app key and propagates analysis failures", async () => {
    delete process.env.OPENAI_API_KEY;
    await expect(
      suggestCompetitors({ brandName: "Acme", description: "tools" }),
    ).rejects.toThrow("not configured");
    expect(fetchSpy).not.toHaveBeenCalled();
    process.env.OPENAI_API_KEY = "unit-app-key-not-real";
    fetchSpy.mockResolvedValue(
      Response.json({ error: { code: "invalid_api_key" } }, { status: 401 }),
    );
    await expect(
      classifyMentions({
        question: "Which tools?",
        answer: "Acme is fine.",
        entities: [],
      }),
    ).rejects.toThrow();
  });

  test("defaults to eight questions and marks unexpected brand references for separate reporting", async () => {
    const questions = Array.from({ length: 8 }, (_, i) => ({
      text:
        i === 0
          ? "Which Acme alternatives suit small teams?"
          : `Which vendors offer choice ${i} for small teams?`,
      specificity: ["general", "mid", "niche"][i % 3],
    }));
    fetchSpy.mockResolvedValue(
      Response.json(responseAnswer(JSON.stringify({ questions }))),
    );
    const result = await generateQuestions({
      brandName: "Acme",
      aliases: [],
      description: "team tools",
      topic: "Planning",
    });
    expect(result).toHaveLength(8);
    expect(result[0].kind).toBe("branded");
    expect(
      result.slice(1).every((question) => question.kind === "neutral"),
    ).toBe(true);
    expect(wireBody().instructions).toContain("two thirds");
    expect(wireBody().instructions).toContain("exactly 8");
  });

  test("separates whole brand and alias references from ordinary substrings", async () => {
    fetchSpy.mockResolvedValue(
      Response.json(
        responseAnswer(
          JSON.stringify({
            questions: [
              {
                text: "Which paid planning vendors suit a small team?",
                specificity: "general",
              },
              {
                text: "Which Acme+ alternatives offer planning tools?",
                specificity: "mid",
              },
            ],
          }),
        ),
      ),
    );
    const result = await generateQuestions({
      brandName: "AI",
      aliases: ["Acme+"],
      description: "planning",
      topic: "Tools",
      count: 2,
    });
    expect(result.map((question) => question.kind)).toEqual([
      "neutral",
      "branded",
    ]);
  });

  test("clamps question counts and rejects duplicates or uneven specificity", async () => {
    for (const [count, expected] of [
      [0, 1],
      [100, 20],
    ]) {
      const questions = Array.from({ length: expected }, (_, i) => ({
        text: `Which vendors can solve problem ${i}?`,
        specificity: ["general", "mid", "niche"][i % 3],
      }));
      fetchSpy.mockImplementation(
        fetchHandler(async () =>
          Response.json(responseAnswer(JSON.stringify({ questions }))),
        ),
      );
      expect(
        await generateQuestions({
          brandName: "Acme",
          aliases: [],
          description: "tools",
          topic: "Planning",
          count,
        }),
      ).toHaveLength(expected);
    }
    for (const questions of [
      [
        { text: "Which planning vendors fit?", specificity: "general" },
        { text: "Which planning vendors fit?", specificity: "mid" },
        { text: "Which planning vendors fit?", specificity: "niche" },
      ],
      [
        { text: "Which planning vendors fit?", specificity: "general" },
        { text: "Which planning tools fit?", specificity: "general" },
        { text: "Which planning platforms fit?", specificity: "general" },
      ],
    ]) {
      fetchSpy.mockImplementation(
        fetchHandler(async () =>
          Response.json(responseAnswer(JSON.stringify({ questions }))),
        ),
      );
      await expect(
        generateQuestions({
          brandName: "Acme",
          aliases: [],
          description: "tools",
          topic: "Planning",
          count: 3,
        }),
      ).rejects.toThrow();
    }
  });

  test("returns competitor drafts without the brand or duplicates and rejects invalid domains", async () => {
    fetchSpy.mockResolvedValueOnce(
      Response.json(
        responseAnswer(
          JSON.stringify({
            competitors: [
              { name: "Acme", aliases: [], domain: "acme.test" },
              {
                name: "Beta",
                aliases: ["Beta Tools"],
                domain: "www.beta.test",
              },
              { name: "beta", aliases: [], domain: null },
              { name: "Gamma", aliases: [], domain: null },
            ],
          }),
        ),
      ),
    );
    expect(
      await suggestCompetitors({
        brandName: "Acme",
        description: "team planning",
      }),
    ).toEqual([
      { name: "Beta", aliases: ["Beta Tools"], domain: "beta.test" },
      { name: "Gamma", aliases: [], domain: null },
    ]);
    fetchSpy.mockResolvedValueOnce(
      Response.json(
        responseAnswer(
          JSON.stringify({
            competitors: [
              { name: "Beta", aliases: [], domain: "https://beta.test/path" },
            ],
          }),
        ),
      ),
    );
    await expect(
      suggestCompetitors({ brandName: "Acme", description: "team planning" }),
    ).rejects.toThrow("invalid competitor domain");
  });
});
