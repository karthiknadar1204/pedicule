import type { ConnectionId } from "@/lib/domain/ids";
import type {
  SearchConsoleInput,
  SearchConsoleMetrics,
} from "@/lib/search-console/types";
import type { SeoActivityEntry } from "./activity-types";
import type { SeoIntakeSnapshot } from "./intake-types";
import type { SeoResearchRecords } from "./research";

export type SeoWorkKind = "review" | "revision" | "delivery" | "verification";
export type SeoWorkStatus = "queued" | "running" | "ready" | "failed";
export type SeoDecisionKind = "approve" | "reject" | "request_changes";
export type SeoDeliveryStatus =
  | "queued"
  | "running"
  | "draft_pr"
  | "failed"
  | "needs_review"
  | "merged"
  | "deployment_pending"
  | "live_verified";

export type SeoGithubIdentity = {
  connectionId: ConnectionId;
  externalAccountId: string;
  connectionRevision: string;
  repository: string;
};
export type SeoRepositoryFile = {
  path: string;
  sha: string;
  mode: string;
  size: number;
  content: string | null;
};
export type SeoRepositorySnapshot = {
  repository: string;
  defaultBranch: string;
  baseSha: string;
  treeSha: string;
  files: SeoRepositoryFile[];
  truncated: boolean;
};
export type SeoSourceSnapshot = {
  websiteUrl: string;
  countryCode: string;
  languageCode: string;
  github: SeoGithubIdentity;
  repository: SeoRepositorySnapshot;
};
export type SeoSkillSnapshot = {
  version: string;
  manifestHash: string;
  policyVersion?: string;
};
export type SeoEvidence = {
  id: string;
  kind: "website" | "repository" | "search_console" | "ai_sample" | "research";
  title: string;
  url: string | null;
  observedAt: string;
  summary: string;
};
export type SeoFact = { id: string; text: string; evidenceIds: string[] };
export type SeoStageAssessment = {
  stage: number;
  status: "verified" | "stale" | "pending" | "not_applicable";
  detail: string;
  evidenceIds: string[];
};
export type SeoPageBrief = {
  action: "improve" | "create" | "consolidate" | "repair";
  targetUrl: string;
  buyerNeed: string;
  contribution: string;
  writeScope: string[];
  publicRoutes: SeoPublicRoute[];
  verification: string[];
  preEditQuestions: { question: string; answer: string }[];
};
type SeoRecommendationBase = {
  title: string;
  summary: string;
  evidenceIds: string[];
  limitations: string[];
};
export type SeoRecommendation =
  | (SeoRecommendationBase & { kind: "change"; brief: SeoPageBrief })
  | (SeoRecommendationBase & { kind: "gather"; missingEvidence: string[] })
  | (SeoRecommendationBase & { kind: "observe"; nextReviewTrigger: string })
  | (SeoRecommendationBase & { kind: "no_change"; reason: string });
export type SeoBaseline = {
  monitoring: {
    runId: string;
    capturedAt: string;
    eligibleAnswers: number;
    brandMentionRate: number | null;
    answers: {
      question: string;
      kind: "neutral" | "branded";
      model: string | null;
      excerpt: string;
      sources: string[];
    }[];
  } | null;
  searchConsole: {
    source?: Pick<
      SearchConsoleInput,
      | "websiteUrl"
      | "connectionId"
      | "externalAccountId"
      | "connectionRevision"
      | "siteUrl"
    > & { authMode: "reporting" | "management" };
    syncId: string;
    capturedAt: string;
    siteUrl: string;
    startDate: string;
    endDate: string;
    totals: SearchConsoleMetrics | null;
    queries: (SearchConsoleMetrics & { key: string })[];
    pages: (SearchConsoleMetrics & { key: string })[];
  } | null;
};
export type SeoReviewInput = {
  source: SeoSourceSnapshot;
  skill: SeoSkillSnapshot;
  baseline: SeoBaseline;
  intake?: SeoIntakeSnapshot;
};
export type SeoReviewResult = {
  completion?: { kind: "bounded_partial"; detail: string };
  facts: SeoFact[];
  evidence: SeoEvidence[];
  recommendation: SeoRecommendation;
  stages: SeoStageAssessment[];
  research?: SeoResearchRecords;
};
export type SeoRevisionInput = {
  reviewId: string;
  number: number;
  factsVersion: number;
  facts: SeoFact[];
  review: SeoReviewInput;
  result: SeoReviewResult;
  instructions: string;
};
export type SeoFileChange = {
  path: string;
  before: string | null;
  after: string | null;
};
export type SeoPublicRoute = {
  htmlPath: string;
  markdownPath: string | null;
  expectedTexts: string[];
};
export type SeoCheck = {
  id: string;
  label: string;
  status: "passed" | "failed" | "not_run";
  details: string;
  required: boolean;
};
export type SeoPreview = {
  sourcePath: string;
  format: "markdown" | "html" | "text";
  content: string;
};
export type SeoDraft = {
  title: string;
  summary: string;
  files: SeoFileChange[];
  publicRoutes: SeoPublicRoute[];
  limitations: string[];
};
export type SeoRevisionResult = SeoDraft & {
  digest: string;
  diff: string;
  checks: SeoCheck[];
  preview: SeoPreview;
};
export type SeoDeliveryRemote = {
  branch: string;
  treeSha: string | null;
  commitSha: string | null;
  pullRequestNumber: number | null;
  pullRequestUrl: string | null;
  headSha: string | null;
};
export type SeoDeliverySnapshot = {
  policyVersion?: string;
  intake?: SeoIntakeSnapshot;
  revisionId: string;
  reviewId: string;
  approvalId: string;
  digest: string;
  source: SeoSourceSnapshot;
  revision: SeoRevisionResult;
  createdAt: string;
};
export type SeoPullRequestState = {
  state: "draft_pr" | "needs_review" | "merged" | "deployment_pending";
  remote: SeoDeliveryRemote;
  checks: SeoCheck[];
  mergedCommitSha: string | null;
  detail: string;
};
export type SeoPublicationResult = {
  verified: boolean;
  checkedAt: string;
  checks: SeoCheck[];
};
export type SeoWorkSummary = {
  id: string;
  status: SeoWorkStatus;
  createdAt: string;
  finishedAt: string | null;
  error: string | null;
  dispatchError: string | null;
};
export type SeoRevisionSummary = SeoWorkSummary & {
  reviewId: string;
  number: number;
  digest: string | null;
  factsVersion: number;
  title: string | null;
  decision: SeoDecisionKind | null;
};
export type SeoReviewSummary = SeoWorkSummary & {
  title: string | null;
  decision: SeoRecommendation["kind"] | null;
  factsVersion: number;
  currentRevisionNumber: number;
  factsConfirmed: boolean;
};
export type SeoDeliverySummary = Omit<SeoWorkSummary, "status"> & {
  outcomeUnknown: boolean;
  status: SeoDeliveryStatus;
  revisionId: string;
  digest: string;
  remote: SeoDeliveryRemote;
  operation: "delivery" | "verification";
  pullRequestState: SeoPullRequestState | null;
  publication: SeoPublicationResult | null;
};
export type SeoDecisionSummary = {
  id: string;
  revisionId: string;
  digest: string;
  decision: SeoDecisionKind;
  notes: string;
  createdAt: string;
};
export type SeoReviewDetail = {
  activity: SeoActivityEntry[];
  review: SeoReviewSummary;
  input: SeoReviewInput;
  result: SeoReviewResult | null;
  confirmedFacts: SeoFact[];
  sourceCurrent: boolean;
  revisions: SeoRevisionSummary[];
  decisions: SeoDecisionSummary[];
  deliveries: SeoDeliverySummary[];
};
export type SeoRevisionDetail = {
  activity: SeoActivityEntry[];
  revision: SeoRevisionSummary;
  input: SeoRevisionInput;
  result: SeoRevisionResult | null;
  sourceCurrent: boolean;
  decisions: SeoDecisionSummary[];
  deliveries: SeoDeliverySummary[];
};
export type SeoWorkspace = {
  analysisUsedToday: number;
  analysisLimit: number;
  project: { name: string; websiteUrl: string } | null;
  githubReady: boolean;
  reviews: SeoReviewSummary[];
  revisions: SeoRevisionSummary[];
  deliveries: SeoDeliverySummary[];
  activeWork: { kind: SeoWorkKind; id: string } | null;
  reviewsUsedToday: number;
  reviewLimit: number;
};
