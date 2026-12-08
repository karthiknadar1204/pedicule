import type {
  SeoEvidence,
  SeoGithubIdentity,
  SeoRepositoryFile,
  SeoRepositorySnapshot,
} from "./types";

export type SeoIntakeSource = {
  websiteUrl: string;
  countryCode: string;
  languageCode: string;
  github: SeoGithubIdentity | null;
  repository: SeoRepositorySnapshot | null;
};
export type SeoIntakeStatus = "pending" | "paused" | "limited" | "exhausted";
export type SeoPublicDocumentKind =
  | "html"
  | "markdown"
  | "robots"
  | "sitemap"
  | "llms"
  | "unknown";
export type SeoPublicTask = {
  url: string;
  discoveredFrom: string;
  kind: SeoPublicDocumentKind;
};
export type SeoPublicInventoryEntry = SeoPublicTask & {
  finalUrl: string | null;
  outcome: "captured" | "failed" | "skipped";
  status: number | null;
  contentType: string | null;
  bytes: number;
  title: string | null;
  description: string | null;
  canonical: string | null;
  indexControls: string[];
  headings: string[];
  text: string;
  textTruncated: boolean;
  links: string[];
  linksTruncated: boolean;
  javascriptShell: boolean;
  detail: string | null;
  observedAt: string;
};
export type SeoRepositoryRoute = {
  path: string;
  repositoryPath: string;
  kind: "static" | "dynamic";
};
export type SeoIntakeGap = {
  target: string;
  reason:
    | "private"
    | "asset"
    | "query"
    | "cross_origin"
    | "dynamic"
    | "robots"
    | "response"
    | "unsupported"
    | "file_limit"
    | "repository_read"
    | "tree_truncated"
    | "rendering"
    | "parity"
    | "budget";
  detail: string;
};
export type SeoIntakeCoverage = {
  status: SeoIntakeStatus;
  complete: boolean;
  publicRequests: number;
  publicBytes: number;
  repositoryReads: number;
  repositoryBytes: number;
  pendingPublic: number;
  pendingRepository: number;
  formats: Record<SeoPublicDocumentKind, number>;
  repositoryRoutes: SeoRepositoryRoute[];
  gaps: SeoIntakeGap[];
  limitations: string[];
};
export type SeoIntakeCheckpoint = {
  version: 1;
  sourceKey: string;
  startedAt: string;
  updatedAt: string;
  canonicalOrigin: string;
  status: SeoIntakeStatus;
  frontier: { public: SeoPublicTask[]; repository: string[] };
  publicInventory: SeoPublicInventoryEntry[];
  capturedRepositoryFiles: SeoRepositoryFile[];
  repositoryAttempts: string[];
  robots: { state: "pending" | "available" | "absent" | "unavailable"; text: string };
  evidence: SeoEvidence[];
  coverage: SeoIntakeCoverage;
};
export type SeoIntakeSnapshot = Pick<
  SeoIntakeCheckpoint,
  | "version"
  | "sourceKey"
  | "startedAt"
  | "updatedAt"
  | "canonicalOrigin"
  | "coverage"
  | "publicInventory"
  | "capturedRepositoryFiles"
  | "evidence"
>;
