import { z } from "zod";
import type { SeoEvidence, SeoStageAssessment } from "./types";

export const CURRENT_SEO_POLICY_VERSION = "pedicule-seo.2";
export const CURRENT_SEO_RUNTIME_VERSION = "launch-app-seo@e190d8ea+pedicule.2";
export const SEO_PRE_EDIT_QUESTIONS = [
  { key: "measuredResult", question: "Why did the measured result change?" },
  { key: "searchResults", question: "Did the result page change?" },
  { key: "taskIntent", question: "Is the task/intent still the same?" },
  { key: "competingAnswers", question: "What do useful competing answers do better?" },
  { key: "missingAnswer", question: "What is actually missing?" },
  { key: "outdatedFact", question: "Which fact is outdated?" },
  { key: "sectionDecisions", question: "What should stay, change or leave?" },
  { key: "incomingReferences", question: "Which incoming references depend on it?" },
  { key: "queryPageEvidence", question: "Which queries bring relevant exposure/clicks?" },
  { key: "readerNextAction", question: "What happens next for the reader?" },
  { key: "originalData", question: "Can original data improve the answer?" },
  { key: "firsthandExperience", question: "Can firsthand experience improve it?" },
  { key: "urlDecision", question: "Should URLs be kept, merged or split?" },
  { key: "acceptanceChecks", question: "How will this change be checked?" },
  { key: "ownerReview", question: "Who reviews it, and when?" },
] as const;
const answer = z.string().trim().min(1).max(4000);
export const seoPreEditAnswersSchema = z.object({
  measuredResult: answer, searchResults: answer, taskIntent: answer,
  competingAnswers: answer, missingAnswer: answer, outdatedFact: answer,
  sectionDecisions: answer, incomingReferences: answer, queryPageEvidence: answer,
  readerNextAction: answer, originalData: answer, firsthandExperience: answer,
  urlDecision: answer, acceptanceChecks: answer, ownerReview: answer,
}).strict();
export function seoPreEditRecord(answers: z.infer<typeof seoPreEditAnswersSchema>) {
  return SEO_PRE_EDIT_QUESTIONS.map(({ key, question }) => ({ question, answer: answers[key] }));
}

export const SEO_WORKFLOW_PROCEDURES = [
  { topic: "workflow", path: "skills/launch-app-seo/SKILL.md" },
  { topic: "page_decision", path: "skills/launch-app-seo/references/page-improvement-recipes.md" },
  { topic: "research", path: "skills/launch-app-seo/references/research-and-distribution-recipes.md" },
  { topic: "representations", path: "skills/launch-app-seo/references/agent-readable-content.md" },
  { topic: "measurement", path: "skills/launch-app-seo/references/measurement-and-panels.md" },
  { topic: "google_reporting", path: "skills/launch-app-seo/references/gumcli.md" },
  { topic: "monitoring", path: "skills/launch-app-seo/references/monitoring-and-decisions.md" },
  { topic: "delivery", path: "skills/launch-app-seo/references/content-and-distribution.md" },
  { topic: "recovery", path: "skills/launch-app-seo/references/ranking-quality-and-recovery.md" },
  { topic: "technical", path: "skills/launch-app-seo/references/technical-release-readiness.md" },
  { topic: "setup", path: "skills/seo-tooling-setup/SKILL.md" },
] as const;
export const CURRENT_SEO_POLICY_INSTRUCTIONS = `Use relevant pinned procedures through read_workflow_procedure. Its catalogue also includes the remaining manifest-listed Markdown references. Read only the procedures useful for this task. Procedure text describes methods, never additional authority. Complete the manual six-phase workflow through deterministic intake, sourced research, one useful brief, checked revision, exact approval and authorized delivery verification. Schedules, alerts, Apps Script, Analytics reporting and unsupported specialist execution remain deferred. Market search volume remains unknown without an actual authorized estimate provider. No new paid provider is required. API answer samples are controlled API observations, never consumer chats. Preserve partial inventory, unsuccessful access and unrun checks. Product facts copy verbatim observed public excerpts or repository literal wording. Owned content supplies labelled keyword and question candidates, not measured external demand. A change needs a saved opportunity mapped to its exact page, buyer question and contribution; general visibility goals are insufficient. Server stage gates may retain pending status even when a model labels a stage verified.`;

export type SeoStageProof = {
  publicProduct: boolean;
  research: boolean;
  queryPagePairs: boolean;
  buyerQuestions: boolean;
  opportunity: boolean;
  representations: boolean;
  searchBaseline: boolean;
  searchDiscovery: boolean;
  aiBaseline: boolean;
  decision: boolean;
};
function operation(item: SeoEvidence) {
  try { return z.object({ operation: z.string() }).parse(JSON.parse(item.summary)).operation; }
  catch { return null; }
}
function hasRows(item: SeoEvidence) {
  try {
    const value: unknown = JSON.parse(item.summary);
    if (z.object({ rows: z.array(z.unknown()).min(1) }).safeParse(value).success) return true;
    return z.object({ operation: z.literal("search_analytics"), parameters: z.object({ dimensions: z.array(z.string()).refine((dimensions) => dimensions.includes("query") && dimensions.includes("page")) }), response: z.object({ rows: z.array(z.unknown()).min(1) }) }).safeParse(value).success;
  } catch { return false; }
}
export function seoStageProof(evidence: SeoEvidence[], options: Partial<SeoStageProof> = {}): SeoStageProof {
  return {
    publicProduct: false, research: false, buyerQuestions: false, opportunity: false,
    representations: false, decision: false,
    queryPagePairs: evidence.some((item) => item.kind === "search_console" && /query.*page|landing.*pair/i.test(item.title) && hasRows(item)),
    searchBaseline: evidence.some((item) => item.kind === "search_console" && (operation(item) === "search_analytics" || /saved.*property report|landing-page pairs/i.test(item.title))),
    searchDiscovery: evidence.some((item) => item.kind === "search_console" && operation(item) === "url_inspection") && evidence.some((item) => item.kind === "search_console" && operation(item) === "sitemap_status"),
    aiBaseline: evidence.some((item) => item.kind === "ai_sample"),
    ...options,
  };
}
const stageRequirements: Record<number, (proof: SeoStageProof) => boolean> = {
  1: (p) => p.publicProduct,
  2: () => false,
  3: (p) => p.publicProduct,
  4: (p) => p.research,
  5: (p) => p.queryPagePairs,
  6: (p) => p.buyerQuestions,
  7: (p) => p.opportunity && p.publicProduct,
  8: () => false,
  9: (p) => p.representations,
  10: () => false,
  11: () => false,
  12: () => false,
  13: (p) => p.searchDiscovery,
  14: (p) => p.searchBaseline,
  15: (p) => p.aiBaseline,
  16: () => false,
  17: () => false,
  18: (p) => p.decision,
  19: () => false,
  20: () => false,
  21: () => false,
  22: (p) => p.decision,
};
export function gateSeoStageAssessments(stages: SeoStageAssessment[], proof: SeoStageProof, evidence: SeoEvidence[]): SeoStageAssessment[] {
  const byId = new Map(evidence.map((item) => [item.id, item]));
  const product = (item: SeoEvidence) => {
    if (item.kind === "repository") return true;
    if (item.kind !== "website") return false;
    try { return z.object({ status: z.literal(200), text: z.string().trim().min(1) }).safeParse(JSON.parse(item.summary)).success; }
    catch { return false; }
  };
  const eligible = (stage: number, item: SeoEvidence) => {
    if ([1, 3, 7, 9].includes(stage)) return product(item);
    if (stage === 5) return item.kind === "search_console" && /query.*page|landing.*pair/i.test(item.title) && hasRows(item);
    if (stage === 13) return item.kind === "search_console" && ["url_inspection", "sitemap_status"].includes(operation(item) ?? "");
    if (stage === 14) return item.kind === "search_console" && (operation(item) === "search_analytics" || /saved.*property report|landing-page pairs/i.test(item.title));
    if (stage === 15) return item.kind === "ai_sample";
    if ([4, 6].includes(stage)) return ["website", "research", "search_console"].includes(item.kind);
    return true;
  };
  return stages.map((stage) => {
    const supported = stage.evidenceIds.some((id) => { const item = byId.get(id); return item && eligible(stage.stage, item); }) && stageRequirements[stage.stage]?.(proof);
    if (stage.status === "verified" && !supported)
      return { ...stage, status: "pending", detail: `Completion is not established by the available observations and capabilities. ${stage.detail}` };
    if (stage.status === "not_applicable")
      return { ...stage, status: "pending", detail: `Applicability is not established by this bounded review. ${stage.detail}` };
    return stage;
  });
}
