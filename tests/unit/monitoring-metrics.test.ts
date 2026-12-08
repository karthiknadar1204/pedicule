import { expect, test } from "bun:test";
import {
  calculateMetrics,
  wilsonInterval,
} from "../../src/lib/monitoring/metrics";
import { detectMentions } from "../../src/lib/monitoring/detection";
import type { RunSnapshot } from "../../src/lib/monitoring/types";

const snapshot: RunSnapshot = {
  version: 1,
  brandName: "Acme",
  description: "",
  websiteUrl: "https://acme.example",
  countryCode: "US",
  languageCode: "en",
  replicates: 1,
  questions: [
    {
      id: "neutral",
      topicId: "topic",
      topicName: "Tools",
      text: "Which tools?",
      specificity: "general",
      kind: "neutral",
      targetUrl: null,
    },
    {
      id: "branded",
      topicId: "topic",
      topicName: "Tools",
      text: "Is Acme good?",
      specificity: "general",
      kind: "branded",
      targetUrl: null,
    },
  ],
  entities: [
    {
      key: "brand",
      kind: "brand",
      name: "Acme",
      aliases: [],
      domain: "acme.example",
    },
    {
      key: "rival",
      kind: "competitor",
      name: "Rival",
      aliases: [],
      domain: null,
    },
  ],
  engines: [
    {
      key: "openai",
      instructions: "Saved instructions",
      provider: "openai",
      model: "gpt-4o",
      webSearch: true,
      route: "direct",
      funding: "trial",
      credentialId: null,
    },
  ],
};
type Answer = Parameters<typeof calculateMetrics>[1][number];
function answer(id: string, patch: Partial<Answer> = {}): Answer {
  return {
    id,
    questionId: "neutral",
    engineKey: "openai",
    status: "succeeded",
    grounding: "confirmed",
    mentions: [],
    sources: [],
    analysisStatus: "not_needed",
    actualModel: "gpt-4o-actual",
    ...patch,
  };
}
test("primary visibility excludes branded, failed, and unconfirmed search answers", () => {
  const mentions = detectMentions("Acme Acme Rival", snapshot.entities);
  const metrics = calculateMetrics(snapshot, [
    answer("1", {
      mentions,
      analysisStatus: "failed",
      sources: [
        {
          domain: "docs.acme.example",
          url: "https://docs.acme.example",
          title: null,
        },
      ],
    }),
    answer("2"),
    answer("3", { mentions, questionId: "branded" }),
    answer("4", { mentions, grounding: "unconfirmed" }),
    answer("5", { status: "failed" }),
  ]);
  expect(metrics.eligible).toBe(2);
  expect(metrics.visibility).toBe(0.5);
  expect(metrics.shareOfVoice).toBe(2 / 3);
  expect(metrics.ownedCitationRate).toBe(0.5);
  expect(metrics.sentiment).toEqual({
    positive: 0,
    neutral: 0,
    negative: 0,
    known: 0,
    unknown: 1,
  });
  expect(metrics.recommendations.rate).toBeNull();
  expect(metrics.failed).toBe(1);
  expect(metrics.branded).toBe(1);
  expect(metrics.excludedUngrounded).toBe(1);
  expect(metrics.engines[0]?.actualModel).toBe("gpt-4o-actual");
});
test("no data stays unavailable while a measured absence is zero", () => {
  expect(calculateMetrics(snapshot, []).visibility).toBeNull();
  expect(calculateMetrics(snapshot, []).ownedCitationRate).toBeNull();
  expect(calculateMetrics(snapshot, [answer("1")]).visibility).toBe(0);
  expect(
    calculateMetrics(snapshot, [answer("1")]).visibilityInterval?.high,
  ).toBeGreaterThan(0);
});
test("Wilson intervals retain uncertainty at zero and complete success", () => {
  expect(wilsonInterval(0, 0)).toBeNull();
  expect(wilsonInterval(0, 10)?.high).toBeCloseTo(0.27753, 4);
  expect(wilsonInterval(10, 10)?.low).toBeCloseTo(0.72247, 4);
});
test("actual model variants remain separate comparable engine groups", () => {
  const metrics = calculateMetrics(snapshot, [
    answer("1"),
    answer("2", { actualModel: "another-version" }),
  ]);
  expect(metrics.engines).toHaveLength(2);
});
