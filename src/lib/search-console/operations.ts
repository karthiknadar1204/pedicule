import "server-only";
import { z } from "zod";
import { getOnboardingData } from "@/lib/connections";
import {
  assertAccount,
  ConnectionError,
  inspectSearchConsoleUrl,
  querySearchConsole,
  readSearchConsoleSitemaps,
  searchConsolePermission,
  submitSearchConsoleSitemap,
  type GoogleAuthMode,
} from "@/lib/composio";
import type { UserId } from "@/lib/domain/ids";
import {
  canonicalSitemapUrl,
  isWebsiteUrlAlias,
  propertyCoversUrl,
  searchAnalyticsRequestSchema,
} from "./query";

export type SearchConsoleOperationSource = {
  websiteUrl: string;
  connectionId: string;
  externalAccountId: string;
  connectionRevision: string;
  siteUrl: string;
  authMode: GoogleAuthMode;
};
async function selectedSource(
  ownerId: UserId,
  expected?: SearchConsoleOperationSource,
) {
  const { project, connections } = await getOnboardingData(ownerId);
  const connection = connections.find(
    (entry) => entry.provider === "google_search_console",
  );
  if (
    !project ||
    !connection ||
    connection.status !== "ready" ||
    !connection.verifiedAt ||
    !connection.externalAccountId ||
    !connection.resourceId
  )
    throw new ConnectionError(
      expected ? "source_changed" : "connection_pending",
    );
  if (!propertyCoversUrl(connection.resourceId, project.websiteUrl))
    throw new ConnectionError(
      expected ? "source_changed" : "property_mismatch",
    );
  const source: SearchConsoleOperationSource = {
    websiteUrl: project.websiteUrl,
    connectionId: connection.id,
    externalAccountId: connection.externalAccountId,
    connectionRevision: connection.updatedAt.toISOString(),
    siteUrl: connection.resourceId,
    authMode: connection.authMode,
  };
  if (
    expected &&
    (source.websiteUrl !== expected.websiteUrl ||
      source.connectionId !== expected.connectionId ||
      source.externalAccountId !== expected.externalAccountId ||
      source.connectionRevision !== expected.connectionRevision ||
      source.siteUrl !== expected.siteUrl ||
      source.authMode !== expected.authMode)
  )
    throw new ConnectionError("source_changed");
  return {
    project,
    connection,
    accountId: connection.externalAccountId,
    siteUrl: connection.resourceId,
    source,
  };
}
async function verifiedSource(
  ownerId: UserId,
  expected?: SearchConsoleOperationSource,
) {
  const selected = await selectedSource(ownerId, expected);
  await assertAccount(
    "google_search_console",
    selected.accountId,
    ownerId,
    selected.connection.authMode,
  );
  await searchConsolePermission(
    selected.accountId,
    ownerId,
    selected.siteUrl,
    selected.connection.authMode,
  );
  return selected;
}
export async function querySearchConsoleForOwner(
  ownerId: UserId,
  rawQuery: unknown,
  expectedSource?: SearchConsoleOperationSource,
) {
  const query = searchAnalyticsRequestSchema.parse(rawQuery);
  const source = await verifiedSource(ownerId, expectedSource);
  const result = await querySearchConsole({
    ownerId,
    accountId: source.accountId,
    siteUrl: source.siteUrl,
    query,
  });
  await selectedSource(ownerId, source.source);
  return result;
}
const inspectionSchema = z.object({
  inspectionResult: z.object({
    inspectionResultLink: z.url().optional(),
    indexStatusResult: z
      .object({
        verdict: z.string().optional(),
        coverageState: z.string().optional(),
        robotsTxtState: z.string().optional(),
        indexingState: z.string().optional(),
        lastCrawlTime: z.string().optional(),
        pageFetchState: z.string().optional(),
        googleCanonical: z.string().optional(),
        userCanonical: z.string().optional(),
        sitemap: z.array(z.string()).max(1000).optional(),
        referringUrls: z.array(z.string()).max(1000).optional(),
      })
      .optional(),
  }),
});
export async function inspectSearchConsoleUrlForOwner(
  ownerId: UserId,
  rawUrl: unknown,
  expectedSource?: SearchConsoleOperationSource,
) {
  const inspectionUrl = z.url().max(2048).parse(rawUrl);
  const source = await verifiedSource(ownerId, expectedSource);
  if (
    !propertyCoversUrl(source.siteUrl, inspectionUrl) ||
    !isWebsiteUrlAlias(inspectionUrl, source.project.websiteUrl)
  )
    throw new ConnectionError("property_mismatch");
  const result = inspectionSchema.parse(
    await inspectSearchConsoleUrl({
      ownerId,
      accountId: source.accountId,
      siteUrl: source.siteUrl,
      inspectionUrl,
    }),
  ).inspectionResult;
  await selectedSource(ownerId, source.source);
  return result;
}
const sitemapSchema = z.object({
  path: z.url(),
  lastSubmitted: z.string().optional(),
  lastDownloaded: z.string().optional(),
  isPending: z.boolean().optional(),
  isSitemapsIndex: z.boolean().optional(),
  type: z.string().optional(),
  warnings: z.string().optional(),
  errors: z.string().optional(),
  contents: z
    .array(
      z.object({
        type: z.string().optional(),
        submitted: z.string().optional(),
        indexed: z.string().optional(),
      }),
    )
    .max(100)
    .optional(),
});
export async function listSearchConsoleSitemapsForOwner(
  ownerId: UserId,
  expectedSource?: SearchConsoleOperationSource,
) {
  const source = await verifiedSource(ownerId, expectedSource);
  const result =
    z.object({ sitemap: z.array(sitemapSchema).max(1000).optional() }).parse(
      await readSearchConsoleSitemaps({
        ownerId,
        accountId: source.accountId,
        siteUrl: source.siteUrl,
      }),
    ).sitemap ?? [];
  await selectedSource(ownerId, source.source);
  return result;
}
export async function getSearchConsoleSitemapForOwner(
  ownerId: UserId,
  rawUrl: unknown,
  expectedSource?: SearchConsoleOperationSource,
) {
  const source = await verifiedSource(ownerId, expectedSource);
  const sitemapUrl = canonicalSitemapUrl(
    rawUrl,
    source.project.websiteUrl,
    source.siteUrl,
  );
  const result = sitemapSchema.parse(
    await readSearchConsoleSitemaps({
      ownerId,
      accountId: source.accountId,
      siteUrl: source.siteUrl,
      sitemapUrl,
    }),
  );
  await selectedSource(ownerId, source.source);
  return result;
}
export async function submitSearchConsoleSitemapForOwner(
  ownerId: UserId,
  rawUrl: unknown,
  expectedSource?: SearchConsoleOperationSource,
) {
  const source = await verifiedSource(ownerId, expectedSource);
  if (source.connection.authMode !== "management")
    throw new ConnectionError("management_authorization_required");
  const sitemapUrl = canonicalSitemapUrl(
    rawUrl,
    source.project.websiteUrl,
    source.siteUrl,
  );
  await selectedSource(ownerId, source.source);
  await submitSearchConsoleSitemap({
    ownerId,
    accountId: source.accountId,
    siteUrl: source.siteUrl,
    sitemapUrl,
  });
  return { siteUrl: source.siteUrl, sitemapUrl };
}
