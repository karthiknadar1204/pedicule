import { z } from "zod";

export const searchTypeSchema = z.enum([
  "web",
  "image",
  "video",
  "news",
  "discover",
  "googleNews",
  "webMultimodal",
]);
export type SearchConsoleSearchType = z.infer<typeof searchTypeSchema>;
const filterSchema = z
  .object({
    dimension: z.enum([
      "query",
      "page",
      "country",
      "device",
      "searchAppearance",
    ]),
    operator: z.enum([
      "equals",
      "notEquals",
      "contains",
      "notContains",
      "includingRegex",
      "excludingRegex",
    ]),
    expression: z.string().min(1).max(1024),
  })
  .strict()
  .superRefine((filter, ctx) => {
    if (filter.dimension === "country" || filter.dimension === "device") {
      if (!["equals", "notEquals"].includes(filter.operator))
        ctx.addIssue({
          code: "custom",
          message: "Country and device filters require equals or notEquals.",
        });
      const valid =
        filter.dimension === "country"
          ? /^[A-Za-z]{3}$/.test(filter.expression)
          : ["DESKTOP", "MOBILE", "TABLET"].includes(filter.expression);
      if (!valid)
        ctx.addIssue({
          code: "custom",
          message: "Choose a valid country or device.",
        });
    }
  });
export const filterGroupsSchema = z
  .array(
    z
      .object({
        groupType: z.literal("and"),
        filters: z.array(filterSchema).min(1).max(10),
      })
      .strict(),
  )
  .max(5)
  .refine(
    (groups) =>
      groups.reduce((count, group) => count + group.filters.length, 0) <= 20,
    "Use at most 20 filters.",
  );
export type SearchConsoleFilterGroup = z.infer<
  typeof filterGroupsSchema
>[number];
export const cohortSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    filterGroups: filterGroupsSchema,
  })
  .strict();
export type SearchConsoleCohort = z.infer<typeof cohortSchema>;
export const dateRangeSchema = z
  .object({ startDate: z.iso.date(), endDate: z.iso.date() })
  .superRefine((range, ctx) => {
    const days =
      (Date.parse(range.endDate) - Date.parse(range.startDate)) / 86400000 + 1;
    if (days < 1 || days > 180)
      ctx.addIssue({
        code: "custom",
        message: "Choose a date range of 1 to 180 days.",
      });
  });
export const searchAnalyticsRequestSchema = z
  .object({
    startDate: z.iso.date(),
    endDate: z.iso.date(),
    type: searchTypeSchema,
    dataState: z.literal("final"),
    dimensions: z
      .array(z.enum(["date", "query", "page", "country", "device"]))
      .max(5)
      .refine((values) => new Set(values).size === values.length),
    aggregationType: z.enum(["byProperty", "byPage"]),
    rowLimit: z.number().int().min(1).max(1000),
    startRow: z.number().int().min(0).max(9000),
    dimensionFilterGroups: filterGroupsSchema.optional(),
  })
  .strict()
  .superRefine((query, ctx) => {
    if (
      !dateRangeSchema.safeParse({
        startDate: query.startDate,
        endDate: query.endDate,
      }).success
    )
      ctx.addIssue({
        code: "custom",
        message: "Choose a valid reporting range.",
      });
    const pageFiltered = query.dimensionFilterGroups?.some((group) =>
      group.filters.some((filter) => filter.dimension === "page"),
    );
    if (
      query.aggregationType === "byProperty" &&
      (pageFiltered ||
        query.dimensions.includes("page") ||
        query.type === "discover" ||
        query.type === "googleNews")
    )
      ctx.addIssue({
        code: "custom",
        message: "Page filters and this search type require page aggregation.",
      });
  });
export function propertyCoversUrl(siteUrl: string, value: string): boolean {
  try {
    const url = new URL(value);
    if (!/^https?:$/.test(url.protocol) || url.username || url.password)
      return false;
    if (siteUrl.startsWith("sc-domain:")) {
      const domain = siteUrl.slice(10).toLowerCase();
      return Boolean(
        domain &&
        !domain.includes("/") &&
        (url.hostname === domain || url.hostname.endsWith(`.${domain}`)),
      );
    }
    const property = new URL(siteUrl);
    return (
      property.origin === url.origin &&
      url.pathname.startsWith(property.pathname) &&
      !property.search &&
      !property.hash
    );
  } catch {
    return false;
  }
}
export function isWebsiteUrlAlias(value: string, websiteUrl: string): boolean {
  try {
    const url = new URL(value),
      website = new URL(websiteUrl);
    return (
      /^https?:$/.test(url.protocol) &&
      /^https?:$/.test(website.protocol) &&
      (url.protocol === website.protocol ||
        (website.protocol === "http:" && url.protocol === "https:")) &&
      !url.username &&
      !url.password &&
      !url.port &&
      !website.port &&
      url.hostname.toLowerCase().replace(/^www\./, "") ===
        website.hostname.toLowerCase().replace(/^www\./, "")
    );
  } catch {
    return false;
  }
}
export function canonicalSitemapUrl(
  value: unknown,
  websiteUrl: string,
  siteUrl: string,
): string {
  const parsed = z.string().max(2048).parse(value);
  const url = new URL(parsed);
  if (
    url.href !== parsed ||
    !isWebsiteUrlAlias(url.href, websiteUrl) ||
    url.username ||
    url.password ||
    url.hash ||
    url.search ||
    !/^https?:$/.test(url.protocol) ||
    !propertyCoversUrl(siteUrl, url.href)
  )
    throw new Error(
      "Choose a canonical sitemap URL on the selected website and property.",
    );
  return url.href;
}

export const reportOptionsSchema = z
  .object({
    searchType: searchTypeSchema.default("web"),
    filterGroups: filterGroupsSchema.default([]),
    cohortName: z.string().trim().min(1).max(80).optional(),
    current: dateRangeSchema.optional(),
  })
  .strict()
  .default({ searchType: "web", filterGroups: [] })
  .superRefine((options, ctx) => {
    if (
      options.current &&
      (Date.parse(options.current.endDate) -
        Date.parse(options.current.startDate)) /
        86400000 >=
        90
    )
      ctx.addIssue({
        code: "custom",
        message: "Saved comparison reports support at most 90 days.",
      });
  });
export type SearchConsoleReportOptions = z.infer<typeof reportOptionsSchema>;
export function reportOptionsFromForm(form: {
  get(name: string): unknown;
}): SearchConsoleReportOptions {
  const filters: SearchConsoleFilterGroup["filters"] = [];
  const add = (
    name: string,
    dimension: SearchConsoleFilterGroup["filters"][number]["dimension"],
    operator: "contains" | "equals",
  ) => {
    const value = form.get(name);
    if (typeof value === "string" && value.trim())
      filters.push({ dimension, operator, expression: value.trim() });
  };
  add("queryContains", "query", "contains");
  add("pageContains", "page", "contains");
  add("country", "country", "equals");
  add("device", "device", "equals");
  const startDate = form.get("startDate"),
    endDate = form.get("endDate"),
    cohortName = form.get("cohortName");
  const type = form.get("searchType");
  return reportOptionsSchema.parse({
    searchType: typeof type === "string" && type ? type : "web",
    filterGroups: filters.length ? [{ groupType: "and", filters }] : [],
    ...(typeof cohortName === "string" && cohortName.trim()
      ? { cohortName }
      : {}),
    ...(startDate || endDate ? { current: { startDate, endDate } } : {}),
  });
}
export function reportSelectionKey(
  days: number,
  options: SearchConsoleReportOptions,
): string {
  return JSON.stringify({
    days,
    searchType: options.searchType,
    filterGroups: options.filterGroups,
    cohortName: options.cohortName ?? null,
    current: options.current ?? null,
  });
}
