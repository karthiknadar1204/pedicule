import { createHash } from "node:crypto";
import { z } from "zod";
import type { SeoEvidence, SeoPageBrief } from "./types";
import { allowedIntakeUrl } from "./inventory";

export class SeoResearchValidationError extends Error {}

const text = z.string().trim().min(1).max(1600);
const sources = z.array(z.string().min(1).max(240)).min(1).max(12);
const buyerIntent = z.enum(["learn", "compare", "buy", "use", "unknown"]);
const ownedPage = z.string().url().max(2048).nullable();
const provenance = {
  basis: z
    .enum([
      "candidate_from_owned_content",
      "candidate_from_public_research",
      "candidate_from_search_console",
    ])
    .optional(),
  id: z.string().regex(/^[a-z]+_[a-f0-9]{20}$/),
  sourceEvidenceIds: sources,
  observedAt: z.iso.datetime({ offset: true }),
  countryCode: z.string().min(2).max(3),
  languageCode: z.string().min(2).max(20),
};
export const seoKeywordInputSchema = z
  .object({
    term: text,
    buyerIntent,
    ownedPage,
    sourceEvidenceIds: sources,
    marketVolume: z.null(),
  })
  .strict();
export const seoCustomerQuestionInputSchema = z
  .object({
    question: text,
    buyerIntent,
    ownedPage,
    sourceEvidenceIds: sources,
  })
  .strict();
export const seoOpportunityInputSchema = z
  .object({
    kind: z.enum(["improve", "create", "repair", "research", "distribution"]),
    customerQuestionIds: z.array(z.string().max(100)).max(16),
    keywordIds: z.array(z.string().max(100)).max(16),
    competitorUrls: z.array(z.string().url().max(2048)).max(8),
    ownedPage,
    contribution: text,
    estimate: z.null(),
    sourceEvidenceIds: sources,
  })
  .strict();
export const seoKeywordRecordSchema = seoKeywordInputSchema.extend(provenance);
export const seoCustomerQuestionRecordSchema =
  seoCustomerQuestionInputSchema.extend(provenance);
export const seoOpportunityRecordSchema =
  seoOpportunityInputSchema.extend(provenance);
export const seoResearchRecordsSchema = z
  .object({
    keywords: z.array(seoKeywordRecordSchema).max(32),
    customerQuestions: z.array(seoCustomerQuestionRecordSchema).max(32),
    opportunities: z.array(seoOpportunityRecordSchema).max(16),
  })
  .strict();
export type SeoKeywordRecord = z.infer<typeof seoKeywordRecordSchema>;
export type SeoCustomerQuestionRecord = z.infer<
  typeof seoCustomerQuestionRecordSchema
>;
export type SeoOpportunityRecord = z.infer<typeof seoOpportunityRecordSchema>;
export type SeoResearchRecords = z.infer<typeof seoResearchRecordsSchema>;
export type SeoChangeOption = {
  opportunityId: string;
  action: "improve" | "create" | "repair";
  targetUrl: string;
  buyerNeed: string;
  contribution: string;
  evidenceIds: string[];
};
const id = (kind: string, value: unknown) =>
  `${kind}_${createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 20)}`;
function readableResearchEvidence(item: SeoEvidence) {
  if (item.kind === "search_console") return true;
  if (item.kind !== "website" && item.kind !== "research") return false;
  try {
    return z
      .object({ status: z.literal(200), text: z.string().trim().min(1) })
      .safeParse(JSON.parse(item.summary)).success;
  } catch {
    return false;
  }
}
export function createSeoResearchStore({
  websiteUrl,
  countryCode,
  languageCode,
  evidence,
}: {
  websiteUrl: string;
  countryCode: string;
  languageCode: string;
  evidence: () => SeoEvidence[];
}) {
  const records: SeoResearchRecords = {
    keywords: [],
    customerQuestions: [],
    opportunities: [],
  };
  const provenanceFor = (sourceEvidenceIds: string[], page: string | null) => {
    const known = new Map(evidence().map((item) => [item.id, item]));
    const selected = sourceEvidenceIds.map((key) => {
      const item = known.get(key);
      if (!item || !readableResearchEvidence(item))
        throw new SeoResearchValidationError(
          "Research must cite observed public sources or actual Search Console evidence. API answers are not market demand evidence.",
        );
      return item;
    });
    if (page && !allowedIntakeUrl(page, websiteUrl))
      throw new SeoResearchValidationError(
        "The owned page must use the selected canonical website.",
      );
    const basis: NonNullable<SeoKeywordRecord["basis"]> = selected.some(
      (item) => item.kind === "search_console",
    )
      ? "candidate_from_search_console"
      : selected.some((item) => item.kind === "research")
        ? "candidate_from_public_research"
        : "candidate_from_owned_content";
    return {
      basis,
      sourceEvidenceIds: [...new Set(sourceEvidenceIds)].sort(),
      countryCode,
      languageCode,
      observedAt:
        selected
          .map((item) => item.observedAt)
          .sort()
          .at(-1) ?? new Date().toISOString(),
    };
  };
  const add = <T extends { id: string }>(
    list: T[],
    record: T,
    maximum: number,
  ) => {
    const existing = list.find((item) => item.id === record.id);
    if (existing) return existing;
    if (list.length >= maximum)
      throw new SeoResearchValidationError(
        "The structured research record limit was reached.",
      );
    list.push(record);
    return record;
  };
  return {
    snapshot: (): SeoResearchRecords => structuredClone(records),
    saveResearch: (value: unknown) => {
      const input = z
        .object({
          keywords: z.array(seoKeywordInputSchema).max(12),
          customerQuestions: z.array(seoCustomerQuestionInputSchema).max(12),
        })
        .strict()
        .parse(value);
      const keywords = input.keywords.map((item) => {
        const record = {
          ...item,
          ...provenanceFor(item.sourceEvidenceIds, item.ownedPage),
        };
        return { ...record, id: id("keyword", record) };
      });
      const customerQuestions = input.customerQuestions.map((item) => {
        const record = {
          ...item,
          ...provenanceFor(item.sourceEvidenceIds, item.ownedPage),
        };
        return { ...record, id: id("question", record) };
      });
      if (
        new Set([...records.keywords, ...keywords].map((record) => record.id))
          .size > 32 ||
        new Set(
          [...records.customerQuestions, ...customerQuestions].map(
            (record) => record.id,
          ),
        ).size > 32
      )
        throw new SeoResearchValidationError(
          "The structured research record limit was reached.",
        );
      return {
        keywords: keywords.map((record) => add(records.keywords, record, 32)),
        customerQuestions: customerQuestions.map((record) =>
          add(records.customerQuestions, record, 32),
        ),
      };
    },
    saveOpportunities: (value: unknown) => {
      const input = z.array(seoOpportunityInputSchema).max(8).parse(value);
      const opportunities = input.map((item) => {
        if (
          item.keywordIds.some(
            (key) => !records.keywords.some((record) => record.id === key),
          ) ||
          item.customerQuestionIds.some(
            (key) =>
              !records.customerQuestions.some((record) => record.id === key),
          )
        )
          throw new SeoResearchValidationError(
            "Opportunities must reference saved keyword and customer-question record IDs.",
          );
        const observedUrls = new Set(
          evidence()
            .filter(
              (source) =>
                source.kind === "research" && readableResearchEvidence(source),
            )
            .map((source) => source.url),
        );
        if (item.competitorUrls.some((url) => !observedUrls.has(url)))
          throw new SeoResearchValidationError(
            "Inspect each exact competitor URL before saving it as an opportunity source.",
          );
        const record = {
          ...item,
          ...provenanceFor(item.sourceEvidenceIds, item.ownedPage),
        };
        const saved = { ...record, id: id("opportunity", record) };
        if (
          ["improve", "create", "repair"].includes(saved.kind) &&
          !seoChangeOptions({ ...records, opportunities: [saved] }).length
        )
          throw new SeoResearchValidationError(
            "A content opportunity needs a linked saved buyer question or keyword mapped to this exact owned page and a contribution answering that specific task. Save research records first and use their returned IDs. Generic visibility or engagement goals do not qualify; use research for an unresolved candidate.",
          );
        return saved;
      });
      if (
        new Set(
          [...records.opportunities, ...opportunities].map(
            (record) => record.id,
          ),
        ).size > 16
      )
        throw new SeoResearchValidationError(
          "The structured opportunity limit was reached.",
        );
      return opportunities.map((record) =>
        add(records.opportunities, record, 16),
      );
    },
  };
}

const topicStopWords = new Set(
  "a an and are as be been boost boosting by can click clicks content could did do does engagement enhance enhancement enhancements enhancing for from has have how i improve improvement improvements improving in increase increasing impression impressions is it its my of on or our page pages performance rank ranking rankings search seo should site that the their these they this those through to traffic visibility we website websites what when where which why will with would you your optimization optimisation optimize optimise optimizing optimising".split(
    " ",
  ),
);
function topicWords(text: string) {
  return [
    ...new Set(text.toLocaleLowerCase("en").match(/[\p{L}\p{N}]{2,}/gu) ?? []),
  ].filter((word) => !topicStopWords.has(word));
}
const normalized = (value: string) =>
  value.normalize("NFC").replace(/\s+/g, " ").trim();
export function seoChangeOptions(
  records: SeoResearchRecords,
): SeoChangeOption[] {
  return records.opportunities.flatMap((candidate) => {
    const action = candidate.kind;
    if (
      (action !== "improve" && action !== "create" && action !== "repair") ||
      !candidate.ownedPage
    )
      return [];
    const targetUrl = candidate.ownedPage;
    const buyerNeeds = [
      ...records.customerQuestions
        .filter(
          (question) =>
            candidate.customerQuestionIds.includes(question.id) &&
            question.ownedPage === candidate.ownedPage,
        )
        .map((question) => question.question),
      ...records.keywords
        .filter(
          (keyword) =>
            candidate.keywordIds.includes(keyword.id) &&
            keyword.ownedPage === candidate.ownedPage,
        )
        .map((keyword) => keyword.term),
    ];
    return [...new Set(buyerNeeds)].flatMap((buyerNeed) => {
      const topics = topicWords(buyerNeed);
      if (
        !topics.length ||
        !topics.some((topic) =>
          topicWords(candidate.contribution).includes(topic),
        )
      )
        return [];
      return [
        {
          opportunityId: candidate.id,
          action,
          targetUrl,
          buyerNeed,
          contribution: candidate.contribution,
          evidenceIds: candidate.sourceEvidenceIds,
        },
      ];
    });
  });
}
export function requireSeoOpportunityForBrief(
  brief: SeoPageBrief,
  evidenceIds: string[],
  records?: SeoResearchRecords,
) {
  const opportunity =
    records &&
    seoChangeOptions(records).find(
      (candidate) =>
        candidate.action === brief.action &&
        candidate.targetUrl === brief.targetUrl &&
        normalized(candidate.buyerNeed) === normalized(brief.buyerNeed) &&
        normalized(candidate.contribution) === normalized(brief.contribution) &&
        candidate.evidenceIds.every((id) => evidenceIds.includes(id)),
    );
  if (!opportunity)
    throw new SeoResearchValidationError(
      "A content change requires a saved source-backed opportunity for this exact target URL. Match its contribution and a linked saved buyer question or keyword exactly in the brief, cite its source IDs, and describe the specific reader task. Generic visibility or engagement improvements do not qualify. Save the missing records, or finish with gather, observe or no_change.",
    );
}
