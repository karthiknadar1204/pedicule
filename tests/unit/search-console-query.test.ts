import type { SearchAnalyticsRequest } from "../../src/lib/composio";
import { expect, test } from "bun:test";
import {
  canonicalSitemapUrl,
  isWebsiteUrlAlias,
  cohortSchema,
  filterGroupsSchema,
  propertyCoversUrl,
  reportOptionsFromForm,
  reportOptionsSchema,
  reportSelectionKey,
  searchAnalyticsRequestSchema,
} from "../../src/lib/search-console/query";

test("property coverage preserves scheme, host, prefix and domain boundaries", () => {
  expect(
    propertyCoversUrl("sc-domain:example.com", "https://shop.example.com/a"),
  ).toBe(true);
  expect(
    propertyCoversUrl("sc-domain:example.com", "https://evil-example.com/a"),
  ).toBe(false);
  expect(
    propertyCoversUrl(
      "sc-domain:example.com",
      "https://example.com.evil.test/",
    ),
  ).toBe(false);
  expect(
    propertyCoversUrl(
      "https://example.com/blog/",
      "https://example.com/blog/post",
    ),
  ).toBe(true);
  for (const url of [
    "http://example.com/blog/",
    "https://www.example.com/blog/",
    "https://example.com/blogger/",
    "https://user@example.com/blog/",
  ])
    expect(propertyCoversUrl("https://example.com/blog/", url)).toBe(false);
});
test("sitemap targets require the canonical same-website URL within the selected property", () => {
  expect(
    canonicalSitemapUrl(
      "https://example.com/sitemap.xml",
      "https://example.com/",
      "sc-domain:example.com",
    ),
  ).toBe("https://example.com/sitemap.xml");
  for (const url of [
    "https://other.example.com/sitemap.xml",
    "https://example.com/a/../sitemap.xml",
    "https://example.com/sitemap.xml#x",
    "https://example.com/sitemap.xml?v=1",
    "https://user@example.com/sitemap.xml",
  ])
    expect(() =>
      canonicalSitemapUrl(url, "https://example.com/", "sc-domain:example.com"),
    ).toThrow();
});
const query: SearchAnalyticsRequest = {
  startDate: "2026-11-01",
  endDate: "2026-11-28",
  type: "web",
  dataState: "final",
  dimensions: ["query"],
  aggregationType: "byProperty",
  rowLimit: 1000,
  startRow: 0,
};
test("bounded filter groups reject unsupported OR and invalid country/device selectors", () => {
  const filter = {
    dimension: "query",
    operator: "includingRegex",
    expression: "brand|product",
  };
  expect(
    cohortSchema.parse({
      name: "Brand",
      filterGroups: [{ groupType: "and", filters: [filter] }],
    }).name,
  ).toBe("Brand");
  expect(
    filterGroupsSchema.safeParse([{ groupType: "or", filters: [filter] }])
      .success,
  ).toBe(false);
  expect(
    filterGroupsSchema.safeParse([
      { groupType: "and", filters: Array.from({ length: 11 }, () => filter) },
    ]).success,
  ).toBe(false);
  for (const filter of [
    { dimension: "country", operator: "contains", expression: "US" },
    { dimension: "device", operator: "equals", expression: "phone" },
    { dimension: "query", operator: "contains", expression: "x".repeat(1025) },
  ])
    expect(
      filterGroupsSchema.safeParse([{ groupType: "and", filters: [filter] }])
        .success,
    ).toBe(false);
});
test("report requests bound dates, rows and dimensions and require page aggregation when needed", () => {
  expect(searchAnalyticsRequestSchema.parse(query)).toEqual(query);
  for (const change of [
    { startDate: "2026-02-30" },
    { endDate: "2026-10-01" },
    { rowLimit: 1001 },
    { startRow: 10000 },
    { dimensions: ["query", "query"] },
    { type: "discover" },
    { endpoint: "https://evil.test" },
  ])
    expect(
      searchAnalyticsRequestSchema.safeParse({ ...query, ...change }).success,
    ).toBe(false);
  const dimensionFilterGroups = [
    {
      groupType: "and",
      filters: [
        { dimension: "page", operator: "contains", expression: "/docs/" },
      ],
    },
  ];
  expect(
    searchAnalyticsRequestSchema.safeParse({ ...query, dimensionFilterGroups })
      .success,
  ).toBe(false);
  expect(
    searchAnalyticsRequestSchema.safeParse({
      ...query,
      dimensionFilterGroups,
      aggregationType: "byPage",
    }).success,
  ).toBe(true);
});
test("cohorts and explicit dates produce distinct immutable report selections", () => {
  const form = new FormData();
  form.set("searchType", "image");
  form.set("queryContains", " brand ");
  form.set("country", "USA");
  form.set("cohortName", "Brand images");
  form.set("startDate", "2026-11-01");
  form.set("endDate", "2026-11-15");
  const options = reportOptionsFromForm(form);
  expect(options.filterGroups[0]?.filters).toEqual([
    { dimension: "query", operator: "contains", expression: "brand" },
    { dimension: "country", operator: "equals", expression: "USA" },
  ]);
  expect(options.current).toEqual({
    startDate: "2026-11-01",
    endDate: "2026-11-15",
  });
  expect(reportSelectionKey(28, options)).not.toBe(
    reportSelectionKey(28, reportOptionsSchema.parse(undefined)),
  );
  expect(
    reportOptionsSchema.safeParse({
      current: { startDate: "2026-01-01", endDate: "2026-12-01" },
    }).success,
  ).toBe(false);
});

test("website aliases allow www canonical URLs and HTTPS upgrade while rejecting other hosts and ports", () => {
  expect(
    isWebsiteUrlAlias("https://www.example.com/docs", "https://example.com/"),
  ).toBe(true);
  expect(
    isWebsiteUrlAlias("https://example.com/docs", "http://www.example.com/"),
  ).toBe(true);
  for (const url of [
    "http://example.com/docs",
    "https://app.example.com/docs",
    "https://evil-example.com/docs",
    "https://example.com:3000/docs",
    "https://user@example.com/docs",
  ])
    expect(isWebsiteUrlAlias(url, "https://example.com/")).toBe(false);
  expect(
    canonicalSitemapUrl(
      "https://www.example.com/sitemap.xml",
      "https://example.com/",
      "sc-domain:example.com",
    ),
  ).toBe("https://www.example.com/sitemap.xml");
  expect(() =>
    canonicalSitemapUrl(
      "https://www.example.com/sitemap.xml",
      "https://example.com/",
      "https://example.com/",
    ),
  ).toThrow();
});
