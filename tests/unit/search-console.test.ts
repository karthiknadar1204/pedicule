import {
  afterAll,
  afterEach,
  beforeEach,
  expect,
  mock,
  spyOn,
  test,
} from "bun:test";
import { z } from "zod";
import { parseUserId, type ConnectionId } from "../../src/lib/domain/ids";
import {
  parseSearchConsoleDays,
  searchConsoleRanges,
  searchConsoleMetricChanges,
} from "../../src/lib/search-console/metrics";
import type { SearchConsoleInput } from "../../src/lib/search-console/types";
mock.module("server-only", () => ({}));
const { collectSearchConsoleReport, SearchConsoleProviderError } =
  await import("../../src/lib/search-console/provider");
const ownerId = parseUserId("gsc-unit-owner");
const input: SearchConsoleInput = {
  days: 28,
  websiteUrl: "https://acme.test/",
  connectionId: z
    .custom<ConnectionId>(
      (v) => typeof v === "string" && z.uuid().safeParse(v).success,
    )
    .parse(crypto.randomUUID()),
  externalAccountId: "ca_test",
  connectionRevision: "2026-12-08T00:00:00.000Z",
  siteUrl: "sc-domain:acme.test",
  searchType: "web",
  dataState: "final",
  timezone: "America/Los_Angeles",
  current: { startDate: "2026-11-07", endDate: "2026-12-04" },
  previous: { startDate: "2026-10-10", endDate: "2026-11-06" },
};
const metric = { clicks: 2, impressions: 10, ctr: 0.2, position: 4 };
const originalKey = process.env.COMPOSIO_API_KEY,
  originalConfig = process.env.COMPOSIO_SEARCH_CONSOLE_AUTH_CONFIG_ID;
let fetchSpy: ReturnType<typeof spyOn<typeof globalThis, "fetch">>;
beforeEach(() => {
  process.env.COMPOSIO_API_KEY = "unit-key";
  process.env.COMPOSIO_SEARCH_CONSOLE_AUTH_CONFIG_ID = "ac_test";
  fetchSpy = spyOn(globalThis, "fetch");
});
afterEach(() => fetchSpy.mockRestore());
afterAll(() => {
  if (originalKey === undefined) delete process.env.COMPOSIO_API_KEY;
  else process.env.COMPOSIO_API_KEY = originalKey;
  if (originalConfig === undefined)
    delete process.env.COMPOSIO_SEARCH_CONSOLE_AUTH_CONFIG_ID;
  else process.env.COMPOSIO_SEARCH_CONSOLE_AUTH_CONFIG_ID = originalConfig;
});
function upstream(
  handler: (query: Record<string, unknown>) => unknown,
  searchType = "web",
) {
  fetchSpy.mockImplementation(
    Object.assign(
      async (
        url: Parameters<typeof fetch>[0],
        init?: Parameters<typeof fetch>[1],
      ) => {
        if (String(url).includes("/connected_accounts/"))
          return Response.json({
            id: "ca_test",
            user_id: ownerId,
            auth_config: { id: "ac_test" },
            toolkit: { slug: "google_search_console" },
            status: "ACTIVE",
          });
        const body = JSON.parse(String(init?.body));
        expect(body.connected_account_id).toBe("ca_test");
        expect(body.user_id).toBe(ownerId);
        if (String(body.endpoint).endsWith("/sites"))
          return Response.json({
            status: 200,
            data: {
              siteEntry: [
                { siteUrl: input.siteUrl, permissionLevel: "siteOwner" },
              ],
            },
          });
        if (!body.body.aggregationType)
          return Response.json({ status: 200, data: { rows: [] } });
        expect(body.endpoint).toBe(
          "https://www.googleapis.com/webmasters/v3/sites/sc-domain%3Aacme.test/searchAnalytics/query",
        );
        expect(body.body.type).toBe(searchType);
        expect(body.body.dataState).toBe("final");
        return Response.json({ status: 200, data: handler(body.body) });
      },
      { preconnect: () => {} },
    ),
  );
}
test("Pacific calendar windows stay inclusive and adjacent across midnight and DST", () => {
  expect(searchConsoleRanges(28, new Date("2026-12-08T04:00:00Z"))).toEqual({
    current: { startDate: "2026-11-07", endDate: "2026-12-04" },
    previous: { startDate: "2026-10-10", endDate: "2026-11-06" },
  });
  expect(searchConsoleRanges(7, new Date("2026-03-09T06:59:00Z"))).toEqual({
    current: { startDate: "2026-02-27", endDate: "2026-03-05" },
    previous: { startDate: "2026-02-20", endDate: "2026-02-26" },
  });
  expect(searchConsoleRanges(7, new Date("2026-03-09T07:01:00Z"))).toEqual({
    current: { startDate: "2026-02-28", endDate: "2026-03-06" },
    previous: { startDate: "2026-02-21", endDate: "2026-02-27" },
  });
  expect(parseSearchConsoleDays("90")).toBe(90);
  expect(() => parseSearchConsoleDays("90days")).toThrow();
});
test("comparisons keep zero baselines unknown and use percentage points and position differences", () => {
  expect(
    searchConsoleMetricChanges(
      { clicks: 3, impressions: 20, ctr: 0.15, position: 5 },
      { clicks: 0, impressions: 10, ctr: 0, position: 8 },
    ),
  ).toEqual({ clicks: null, impressions: 1, ctr: 0.15, position: -3 });
  expect(searchConsoleMetricChanges(null, metric)).toEqual({
    clicks: null,
    impressions: null,
    ctr: null,
    position: null,
  });
});
test("headlines use separate Google property totals, not query sums or mean daily positions", async () => {
  upstream((q) => {
    const dimensions = q.dimensions;
    if (Array.isArray(dimensions) && dimensions.length === 0)
      return {
        rows: [
          q.startDate === input.current.startDate
            ? {
                clicks: 0,
                impressions: 14,
                ctr: 0,
                position: 31.642857142857142,
              }
            : metric,
        ],
        responseAggregationType: "byProperty",
      };
    if (Array.isArray(dimensions) && dimensions[0] === "date")
      return {
        rows: [{ ...metric, keys: [input.current.startDate] }],
        responseAggregationType: "byProperty",
      };
    return { rows: [], responseAggregationType: q.aggregationType };
  });
  const result = await collectSearchConsoleReport(ownerId, input);
  expect(result.totals.current).toEqual({
    clicks: 0,
    impressions: 14,
    ctr: 0,
    position: 31.642857142857142,
  });
  expect(result.queries.rows).toEqual([]);
  expect(result.daily[0]?.position).toBe(4);
  expect(result.pages.aggregation).toBe("byPage");
});
test("successful empty responses stay empty with no fabricated totals", async () => {
  upstream((q) => ({ responseAggregationType: q.aggregationType }));
  const report = await collectSearchConsoleReport(ownerId, input);
  expect(report.totals).toEqual({ current: null, previous: null });
  expect(report.daily).toEqual([]);
  expect(report.queries).toEqual({
    rows: [],
    limited: false,
    aggregation: "byProperty",
  });
});
test("report pagination collects later query rows and marks a bounded result", async () => {
  upstream((q) => {
    const dimension = Array.isArray(q.dimensions) ? q.dimensions[0] : null;
    if (dimension !== "query")
      return { rows: [], responseAggregationType: q.aggregationType };
    const offset = Number(q.startRow);
    return {
      rows: Array.from({ length: 1000 }, (_, i) => ({
        ...metric,
        keys: [`query-${offset + i}`],
      })),
      responseAggregationType: "byProperty",
    };
  });
  const report = await collectSearchConsoleReport(ownerId, input);
  expect(report.queries.rows).toHaveLength(10000);
  expect(report.queries.rows[1000]?.key).toBe("query-1000");
  expect(report.queries.limited).toBe(true);
});
test("malformed numbers, dimensions, aggregation and daily dates reject the whole report", async () => {
  for (const invalid of [
    { rows: [{ ...metric, clicks: -1 }] },
    { rows: [{ ...metric, ctr: "0.2" }] },
    { rows: [{ ...metric, keys: ["extra"] }] },
    { rows: [], responseAggregationType: "byPage" },
  ]) {
    upstream(() => invalid);
    await expect(
      collectSearchConsoleReport(ownerId, input),
    ).rejects.toBeInstanceOf(SearchConsoleProviderError);
  }
  upstream((q) => ({
    rows:
      Array.isArray(q.dimensions) && q.dimensions[0] === "date"
        ? [{ ...metric, keys: ["2026-02-31"] }]
        : [],
    responseAggregationType: q.aggregationType,
  }));
  await expect(
    collectSearchConsoleReport(ownerId, input),
  ).rejects.toBeInstanceOf(SearchConsoleProviderError);
});
test("another user's connected account never reaches a reporting request", async () => {
  fetchSpy.mockResolvedValue(
    Response.json({
      id: "ca_test",
      user_id: "other-owner",
      auth_config: { id: "ac_test" },
      toolkit: { slug: "google_search_console" },
      status: "ACTIVE",
    }),
  );
  await expect(
    collectSearchConsoleReport(ownerId, input),
  ).rejects.toMatchObject({ code: "connection_revoked" });
  expect(fetchSpy).toHaveBeenCalledTimes(1);
});
test("a failed breakdown rejects the report instead of publishing partial totals", async () => {
  upstream((q) => {
    if (Array.isArray(q.dimensions) && q.dimensions[0] === "page")
      return { rows: "invalid" };
    return { rows: [], responseAggregationType: q.aggregationType };
  });
  await expect(
    collectSearchConsoleReport(ownerId, input),
  ).rejects.toBeInstanceOf(SearchConsoleProviderError);
});

test("page cohorts and alternate search types preserve filters across totals, dates and all breakdowns", async () => {
  const cohort: SearchConsoleInput = {
    ...input,
    searchType: "image",
    cohortName: "Docs images",
    filterGroups: [
      {
        groupType: "and",
        filters: [
          { dimension: "page", operator: "contains", expression: "/docs/" },
          { dimension: "device", operator: "equals", expression: "MOBILE" },
        ],
      },
    ],
  };
  const requests: Record<string, unknown>[] = [];
  upstream((query) => {
    requests.push(query);
    expect(query.dimensionFilterGroups).toEqual(cohort.filterGroups);
    expect(query.aggregationType).toBe("byPage");
    return { responseAggregationType: "byPage", rows: [] };
  }, "image");
  const result = await collectSearchConsoleReport(ownerId, cohort);
  expect(result.aggregation).toBe("byPage");
  expect(result.queries.aggregation).toBe("byPage");
  expect(requests).toHaveLength(7);
  expect(requests[0]?.startDate).toBe("2026-11-07");
  expect(requests[1]?.startDate).toBe("2026-10-10");
});
