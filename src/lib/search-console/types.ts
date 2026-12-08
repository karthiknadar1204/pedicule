import type { ConnectionId } from "@/lib/domain/ids";

export type SearchConsoleDays = 7 | 28 | 90;
export type SearchConsoleDateRange = { startDate: string; endDate: string };
export type SearchConsoleMetrics = {
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
};
export type SearchConsoleDimension = "query" | "page" | "country" | "device";
export type SearchConsoleDimensionReport = {
  rows: (SearchConsoleMetrics & { key: string })[];
  limited: boolean;
  aggregation: "byProperty" | "byPage";
};
export type SearchConsoleInput = {
  days: SearchConsoleDays;
  websiteUrl: string;
  connectionId: ConnectionId;
  externalAccountId: string;
  connectionRevision: string;
  siteUrl: string;
  searchType: "web";
  dataState: "final";
  timezone: "America/Los_Angeles";
  current: SearchConsoleDateRange;
  previous: SearchConsoleDateRange;
};
export type SearchConsoleReport = {
  totals: {
    current: SearchConsoleMetrics | null;
    previous: SearchConsoleMetrics | null;
  };
  daily: (SearchConsoleMetrics & { date: string })[];
  queries: SearchConsoleDimensionReport;
  pages: SearchConsoleDimensionReport;
  countries: SearchConsoleDimensionReport;
  devices: SearchConsoleDimensionReport;
};
export type SearchConsoleSyncSummary = {
  id: string;
  status: "queued" | "running" | "completed" | "failed";
  days: SearchConsoleDays;
  createdAt: string;
  finishedAt: string | null;
  error: string | null;
  dispatchError: string | null;
};
export type SearchConsoleDashboard = {
  project: { name: string; websiteUrl: string } | null;
  days: SearchConsoleDays;
  connection: {
    state: "missing" | "ready" | "needs_attention";
    siteUrl: string | null;
  };
  latestSync: SearchConsoleSyncSummary | null;
  activeSync: SearchConsoleSyncSummary | null;
  report: {
    sync: SearchConsoleSyncSummary;
    input: SearchConsoleInput;
    data: SearchConsoleReport;
  } | null;
  history: SearchConsoleSyncSummary[];
};
export type SyncSummary = SearchConsoleSyncSummary;
