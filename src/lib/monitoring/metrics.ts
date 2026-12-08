import type { monitoringAnswers } from "@/db/schema";
import type { RunSnapshot } from "./types";
import { isOwnedDomain } from "./detection";

type Answer = Pick<
  typeof monitoringAnswers.$inferSelect,
  | "id"
  | "questionId"
  | "engineKey"
  | "status"
  | "grounding"
  | "mentions"
  | "sources"
  | "analysisStatus"
  | "actualModel"
>;

export function wilsonInterval(successes: number, total: number) {
  if (total === 0) return null;
  const z = 1.959963984540054;
  const p = successes / total;
  const denominator = 1 + (z * z) / total;
  const midpoint = (p + (z * z) / (2 * total)) / denominator;
  const radius =
    (z * Math.sqrt((p * (1 - p)) / total + (z * z) / (4 * total * total))) /
    denominator;
  return {
    low: Math.max(0, midpoint - radius),
    high: Math.min(1, midpoint + radius),
  };
}

function summarize(snapshot: RunSnapshot, answers: Answer[]) {
  const questions = new Map(snapshot.questions.map((q) => [q.id, q]));
  const engines = new Map(snapshot.engines.map((e) => [e.key, e]));
  const succeeded = answers.filter((a) => a.status === "succeeded");
  const eligible = succeeded.filter(
    (a) =>
      questions.get(a.questionId)?.kind === "neutral" &&
      (!engines.get(a.engineKey)?.webSearch || a.grounding === "confirmed"),
  );
  const brandKey = snapshot.entities.find(
    (entity) => entity.kind === "brand",
  )?.key;
  const brandAnswers = eligible.filter((a) =>
    a.mentions.some((m) => m.entityKey === brandKey),
  );
  const allMentions = eligible.flatMap((a) => a.mentions);
  const brandMentions = allMentions.filter((m) => m.entityKey === brandKey);
  const occurrences = allMentions.reduce((total, m) => total + m.count, 0);
  const brandOccurrences = brandMentions.reduce(
    (total, m) => total + m.count,
    0,
  );
  const judged = eligible
    .filter((a) => a.analysisStatus === "complete")
    .flatMap((a) => a.mentions)
    .filter((m) => m.entityKey === brandKey);
  const sentimentKnown = judged.filter((m) => m.sentiment !== null);
  const recommendationKnown = judged.filter((m) => m.recommended !== null);
  const ownedDomain = new URL(snapshot.websiteUrl).hostname;
  const ownedAnswers = eligible.filter((a) =>
    a.sources.some((s) => isOwnedDomain(s.domain, ownedDomain)),
  );
  return {
    total: answers.length,
    succeeded: succeeded.length,
    failed: answers.filter((a) => a.status === "failed").length,
    pending: answers.filter(
      (a) => a.status === "pending" || a.status === "running",
    ).length,
    eligible: eligible.length,
    excludedUngrounded: succeeded.filter(
      (a) => engines.get(a.engineKey)?.webSearch && a.grounding !== "confirmed",
    ).length,
    branded: succeeded.filter(
      (a) => questions.get(a.questionId)?.kind === "branded",
    ).length,
    brandAnswers: brandAnswers.length,
    visibility: eligible.length ? brandAnswers.length / eligible.length : null,
    visibilityInterval: wilsonInterval(brandAnswers.length, eligible.length),
    occurrences,
    brandOccurrences,
    shareOfVoice: occurrences ? brandOccurrences / occurrences : null,
    ownedCitations: ownedAnswers.length,
    ownedCitationRate: eligible.length
      ? ownedAnswers.length / eligible.length
      : null,
    ownedCitationInterval: wilsonInterval(ownedAnswers.length, eligible.length),
    averageProminence: brandMentions.length
      ? brandMentions.reduce((sum, m) => sum + m.prominence, 0) /
        brandMentions.length
      : null,
    sentiment: {
      positive: sentimentKnown.filter((m) => m.sentiment === "positive").length,
      neutral: sentimentKnown.filter((m) => m.sentiment === "neutral").length,
      negative: sentimentKnown.filter((m) => m.sentiment === "negative").length,
      known: sentimentKnown.length,
      unknown: brandMentions.length - sentimentKnown.length,
    },
    recommendations: {
      yes: recommendationKnown.filter((m) => m.recommended).length,
      known: recommendationKnown.length,
      unknown: brandMentions.length - recommendationKnown.length,
      rate: recommendationKnown.length
        ? recommendationKnown.filter((m) => m.recommended).length /
          recommendationKnown.length
        : null,
    },
    guidance:
      eligible.length === 0
        ? "No eligible neutral answers yet."
        : eligible.length < 30
          ? "Small sample. Treat differences as directional and review the interval."
          : "Compare only runs with the same questions, model, route, and search mode.",
  };
}

export function calculateMetrics(snapshot: RunSnapshot, answers: Answer[]) {
  const eligible = answers.filter(
    (a) =>
      a.status === "succeeded" &&
      snapshot.questions.some(
        (q) => q.id === a.questionId && q.kind === "neutral",
      ) &&
      (!snapshot.engines.find((e) => e.key === a.engineKey)?.webSearch ||
        a.grounding === "confirmed"),
  );
  const allOccurrences = eligible
    .flatMap((a) => a.mentions)
    .reduce((sum, m) => sum + m.count, 0);
  const sourceGroups = new Map<
    string,
    { domain: string; citations: number; answers: Set<string>; owned: boolean }
  >();
  for (const answer of eligible)
    for (const source of answer.sources) {
      const row = sourceGroups.get(source.domain) ?? {
        domain: source.domain,
        citations: 0,
        answers: new Set<string>(),
        owned: isOwnedDomain(
          source.domain,
          new URL(snapshot.websiteUrl).hostname,
        ),
      };
      row.citations += 1;
      row.answers.add(answer.id);
      sourceGroups.set(source.domain, row);
    }
  const actualGroups = new Map<string, Answer[]>();
  for (const answer of answers) {
    const engine = snapshot.engines.find((e) => e.key === answer.engineKey);
    const key = JSON.stringify([
      engine?.provider,
      engine?.model,
      answer.actualModel,
      engine?.route,
      engine?.webSearch,
    ]);
    actualGroups.set(key, [...(actualGroups.get(key) ?? []), answer]);
  }
  return {
    ...summarize(snapshot, answers),
    engines: [...actualGroups.values()].map((rows) => {
      const first = rows[0];
      const engine = snapshot.engines.find((e) => e.key === first?.engineKey);
      return {
        engineKey: first?.engineKey ?? "",
        provider: engine?.provider,
        requestedModel: engine?.model,
        actualModel: first?.actualModel ?? null,
        route: engine?.route,
        webSearch: engine?.webSearch,
        ...summarize(snapshot, rows),
      };
    }),
    topics: [...new Set(snapshot.questions.map((q) => q.topicId))].map(
      (id) => ({
        id,
        name: snapshot.questions.find((q) => q.topicId === id)?.topicName ?? "",
        ...summarize(
          snapshot,
          answers.filter((a) =>
            snapshot.questions.some(
              (q) => q.id === a.questionId && q.topicId === id,
            ),
          ),
        ),
      }),
    ),
    questions: snapshot.questions.map((q) => ({
      id: q.id,
      text: q.text,
      kind: q.kind,
      ...summarize(
        snapshot,
        answers.filter((a) => a.questionId === q.id),
      ),
    })),
    competitors: snapshot.entities
      .filter((e) => e.kind === "competitor")
      .map((entity) => {
        const mentions = eligible
          .flatMap((a) => a.mentions)
          .filter((m) => m.entityKey === entity.key);
        const occurrences = mentions.reduce((sum, m) => sum + m.count, 0);
        const answerCount = eligible.filter((a) =>
          a.mentions.some((m) => m.entityKey === entity.key),
        ).length;
        return {
          ...entity,
          occurrences,
          answers: answerCount,
          visibility: eligible.length ? answerCount / eligible.length : null,
          shareOfVoice: allOccurrences ? occurrences / allOccurrences : null,
        };
      }),
    sources: [...sourceGroups.values()]
      .map(({ answers, ...row }) => ({ ...row, answers: answers.size }))
      .sort((a, b) => b.answers - a.answers),
  };
}
