import "server-only";
import { z } from "zod";
import {
  querySearchConsole,
  verifyResource,
  type SearchAnalyticsRequest,
} from "@/lib/composio";
import type { UserId } from "@/lib/domain/ids";
import type {
  SearchConsoleDateRange,
  SearchConsoleDimension,
  SearchConsoleDimensionReport,
  SearchConsoleInput,
  SearchConsoleMetrics,
  SearchConsoleReport,
} from "./types";

export class SearchConsoleProviderError extends Error {}
const metricSchema = z.object({
  clicks: z.number().finite().int().nonnegative(),
  impressions: z.number().finite().int().nonnegative(),
  ctr: z.number().finite().min(0).max(1),
  position: z.number().finite().nonnegative(),
});
const responseSchema = z.object({
  rows: z
    .array(metricSchema.extend({ keys: z.array(z.string().min(1)).optional() }))
    .max(1000)
    .optional(),
  responseAggregationType: z.enum(["byProperty", "byPage"]).optional(),
});
function parseResponse(value: unknown, query: SearchAnalyticsRequest) {
  const parsed = responseSchema.safeParse(value);
  if (!parsed.success)
    throw new SearchConsoleProviderError(
      "Google returned an invalid Search Console report. Try syncing again.",
    );
  const data = parsed.data;
  if (
    data.responseAggregationType &&
    data.responseAggregationType !== query.aggregationType
  )
    throw new SearchConsoleProviderError(
      "Google returned an unexpected report aggregation. Try syncing again.",
    );
  const rows = data.rows ?? [];
  if (
    rows.length > query.rowLimit ||
    rows.some(
      (row) =>
        (row.keys?.length ?? 0) !== query.dimensions.length ||
        row.clicks > row.impressions,
    )
  )
    throw new SearchConsoleProviderError(
      "Google returned inconsistent Search Console rows. Try syncing again.",
    );
  return rows;
}
function metrics(row: SearchConsoleMetrics): SearchConsoleMetrics {
  return {
    clicks: row.clicks,
    impressions: row.impressions,
    ctr: row.impressions ? row.clicks / row.impressions : 0,
    position: row.position,
  };
}
export async function collectSearchConsoleReport(
  ownerId: UserId,
  input: SearchConsoleInput,
): Promise<SearchConsoleReport> {
  await verifyResource(
    "google_search_console",
    input.externalAccountId,
    ownerId,
    input.siteUrl,
    input.authMode ?? "reporting",
  );
  const pageAggregation =
    input.searchType === "discover" ||
    input.searchType === "googleNews" ||
    input.filterGroups?.some((group) =>
      group.filters.some((filter) => filter.dimension === "page"),
    );
  const query = (
    range: SearchConsoleDateRange,
    dimensions: SearchAnalyticsRequest["dimensions"],
    aggregationType: SearchAnalyticsRequest["aggregationType"],
    startRow = 0,
    rowLimit = 1000,
  ): SearchAnalyticsRequest => ({
    ...range,
    dimensions,
    aggregationType: pageAggregation ? "byPage" : aggregationType,
    ...(input.filterGroups?.length
      ? { dimensionFilterGroups: input.filterGroups }
      : {}),
    startRow,
    rowLimit,
    type: input.searchType,
    dataState: input.dataState,
  });
  const deadline = Date.now() + 4 * 60_000;
  async function read(request: SearchAnalyticsRequest) {
    if (Date.now() > deadline)
      throw new SearchConsoleProviderError(
        "The report took too long to collect. Your last saved report is unchanged. Try syncing again.",
      );
    return parseResponse(
      await querySearchConsole({
        ownerId,
        accountId: input.externalAccountId,
        siteUrl: input.siteUrl,
        query: request,
      }),
      request,
    );
  }
  async function totals(range: SearchConsoleDateRange) {
    const rows = await read(query(range, [], "byProperty", 0, 1));
    const row = rows[0];
    return row ? metrics(row) : null;
  }
  const current = await totals(input.current);
  const previous = await totals(input.previous);
  const dailyRows = await read(
    query(
      { startDate: input.previous.startDate, endDate: input.current.endDate },
      ["date"],
      "byProperty",
    ),
  );
  const seenDates = new Set<string>();
  const daily = dailyRows
    .map((row) => {
      const date = row.keys?.[0];
      if (
        !date ||
        !z.iso.date().safeParse(date).success ||
        date < input.previous.startDate ||
        date > input.current.endDate ||
        seenDates.has(date)
      )
        throw new SearchConsoleProviderError(
          "Google returned invalid daily Search Console data. Try syncing again.",
        );
      seenDates.add(date);
      return { ...metrics(row), date };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
  if (daily.length > input.days * 2)
    throw new SearchConsoleProviderError(
      "Google returned too many daily rows. Try syncing again.",
    );
  async function dimension(
    name: SearchConsoleDimension,
  ): Promise<SearchConsoleDimensionReport> {
    const aggregation =
      name === "page" || pageAggregation ? "byPage" : "byProperty";
    const rows: SearchConsoleDimensionReport["rows"] = [];
    const seen = new Set<string>();
    for (let offset = 0; offset < 10_000; offset += 1000) {
      const page = await read(
        query(input.current, [name], aggregation, offset),
      );
      for (const row of page) {
        const key = row.keys?.[0];
        if (!key || seen.has(key))
          throw new SearchConsoleProviderError(
            "Google returned duplicate report rows. Try syncing again.",
          );
        if (name === "page") {
          let url: URL;
          try {
            url = new URL(key);
          } catch {
            throw new SearchConsoleProviderError(
              "Google returned an invalid page URL. Try syncing again.",
            );
          }
          if (!/^https?:$/.test(url.protocol) || url.username || url.password)
            throw new SearchConsoleProviderError(
              "Google returned an invalid page URL. Try syncing again.",
            );
        }
        seen.add(key);
        rows.push({ ...metrics(row), key });
      }
      if (page.length < 1000) return { rows, limited: false, aggregation };
    }
    return { rows, limited: true, aggregation };
  }
  return {
    aggregation: pageAggregation ? "byPage" : "byProperty",
    totals: { current, previous },
    daily,
    queries: await dimension("query"),
    pages: await dimension("page"),
    countries: await dimension("country"),
    devices: await dimension("device"),
  };
}
