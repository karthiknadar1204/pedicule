import { DOMParser } from "linkedom";
import {
  canonicalSitemapUrl,
  isWebsiteUrlAlias,
  propertyCoversUrl,
} from "@/lib/search-console/query";
import type { SearchConsoleOperationSource } from "@/lib/search-console/operations";
import { safePublicFetch } from "./network";
import type { SeoPublicRoute } from "./types";

export class SeoSitemapError extends Error {}
export function assertSupportedXml(xml: string) {
  if (/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(xml))
    throw new SeoSitemapError(
      "XML document types and entities are not allowed.",
    );
  const tags: string[] = [];
  const token =
    /<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\/?[A-Za-z_][\w:.-]*(?:\s+[A-Za-z_][\w:.-]*\s*=\s*(?:"[^"]*"|'[^']*'))*\s*\/?>|[^<]+/gy;
  let cursor = 0,
    roots = 0;
  for (let match = token.exec(xml); match; match = token.exec(xml)) {
    if (match.index !== cursor)
      throw new SeoSitemapError("The sitemap XML is malformed.");
    cursor = token.lastIndex;
    const value = match[0];
    if (value.startsWith("<?") || value.startsWith("<!")) continue;
    if (!value.startsWith("<")) {
      if (!tags.length && value.trim())
        throw new SeoSitemapError(
          "The sitemap XML has content outside its root.",
        );
      continue;
    }
    const name = /^<\/?([A-Za-z_][\w:.-]*)/.exec(value)?.[1];
    if (!name) throw new SeoSitemapError("The sitemap XML is malformed.");
    if (value.startsWith("</")) {
      if (tags.pop() !== name)
        throw new SeoSitemapError("The sitemap XML has unmatched tags.");
    } else {
      if (!tags.length && ++roots !== 1)
        throw new SeoSitemapError("The sitemap XML has multiple roots.");
      if (!value.endsWith("/>")) tags.push(name);
    }
  }
  if (cursor !== xml.length || tags.length || roots !== 1)
    throw new SeoSitemapError("The sitemap XML is incomplete.");
}
export async function verifyLiveSeoSitemap({
  source,
  sitemapUrl,
  routes,
  fetchPublic = safePublicFetch,
}: {
  source: Pick<SearchConsoleOperationSource, "websiteUrl" | "siteUrl">;
  sitemapUrl: string;
  routes: SeoPublicRoute[];
  fetchPublic?: typeof safePublicFetch;
}) {
  const target = canonicalSitemapUrl(
    sitemapUrl,
    source.websiteUrl,
    source.siteUrl,
  );
  const queue = [target],
    visited = new Set<string>(),
    pages = new Set<string>();
  let bytes = 0;
  const deadline = Date.now() + 30_000;
  while (queue.length) {
    const url = queue.shift();
    if (!url || visited.has(url)) continue;
    if (visited.size >= 8 || Date.now() >= deadline)
      throw new SeoSitemapError(
        "The sitemap index exceeded the verification allowance. Check and submit its child sitemaps manually.",
      );
    visited.add(url);
    const response = await fetchPublic(url, {
      maxBytes: Math.min(750_000, 2_000_000 - bytes),
      timeoutMs: Math.max(1, Math.min(10_000, deadline - Date.now())),
      allowUrl: (candidate) =>
        isWebsiteUrlAlias(candidate.href, source.websiteUrl) &&
        propertyCoversUrl(source.siteUrl, candidate.href),
    });
    bytes += response.body.byteLength;
    const finalUrl = canonicalSitemapUrl(
      response.url,
      source.websiteUrl,
      source.siteUrl,
    );
    if (url === target && finalUrl !== target)
      throw new SeoSitemapError(
        "The sitemap redirects to a different URL. Inspect the website again to capture its canonical sitemap before submitting it.",
      );
    if (
      response.status !== 200 ||
      bytes > 2_000_000 ||
      !/(?:application|text)\/(?:[a-z.+-]*\+)?xml(?:;|$)/i.test(
        response.headers["content-type"] ?? "",
      )
    )
      throw new SeoSitemapError(
        "The live sitemap did not return successful XML. Check the website before submitting it.",
      );
    const xml = new TextDecoder("utf-8", { fatal: true }).decode(response.body);
    if (/<!DOCTYPE|<!ENTITY/i.test(xml))
      throw new SeoSitemapError(
        "The sitemap contains unsupported XML declarations.",
      );
    assertSupportedXml(xml);
    const root = new DOMParser().parseFromString(
      xml,
      "text/xml",
    ).documentElement;
    if (!root || !["urlset", "sitemapindex"].includes(root.localName))
      throw new SeoSitemapError(
        "The live response is not a sitemap or sitemap index.",
      );
    const locations = Array.from(root.querySelectorAll("loc"));
    if (!locations.length || locations.length > 10_000)
      throw new SeoSitemapError(
        "The sitemap location list is empty or exceeds its verification allowance.",
      );
    for (const location of locations) {
      const value = location.textContent?.trim();
      if (!value)
        throw new SeoSitemapError("The sitemap contains an empty location.");
      const entry = canonicalSitemapUrl(
        value,
        source.websiteUrl,
        source.siteUrl,
      );
      if (root.localName === "sitemapindex") {
        if (!visited.has(entry) && !queue.includes(entry)) queue.push(entry);
      } else pages.add(new URL(entry).pathname.replace(/\/$/, "") || "/");
    }
  }
  if (
    !routes.length ||
    routes.some((route) => !pages.has(route.htmlPath.replace(/\/$/, "") || "/"))
  )
    throw new SeoSitemapError(
      "The live sitemap does not list every changed public HTML page. Publish the sitemap update before submitting it.",
    );
  return { sitemapUrl: target, documents: visited.size, pages: pages.size };
}
export function seoSitemapReceiptMatches({
  receipt,
  sitemapUrl,
  requestedAt,
}: {
  receipt: { path: string; lastSubmitted?: string };
  sitemapUrl: string;
  requestedAt: Date;
}) {
  const submitted = receipt.lastSubmitted
    ? Date.parse(receipt.lastSubmitted)
    : NaN;
  return (
    receipt.path === sitemapUrl &&
    Number.isFinite(submitted) &&
    submitted >= requestedAt.getTime()
  );
}
