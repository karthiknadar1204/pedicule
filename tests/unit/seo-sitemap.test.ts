import { expect, mock, test } from "bun:test";
mock.module("server-only", () => ({}));
const { verifyLiveSeoSitemap, seoSitemapReceiptMatches } =
  await import("../../src/lib/seo/sitemap-policy");
import type { safePublicFetch } from "../../src/lib/seo/network";
const source = {
  websiteUrl: "https://example.com/",
  siteUrl: "sc-domain:example.com",
};
const routes = [
  {
    htmlPath: "/guide",
    markdownPath: "/guide.md",
    expectedTexts: ["A useful guide"],
  },
];
const target = "https://www.example.com/sitemap.xml";
const xml = (
  body: string,
  url = target,
  status = 200,
  type = "application/xml",
) => ({
  url,
  status,
  headers: { "content-type": type },
  body: Buffer.from(body),
});
test("live sitemap verification follows bounded nested indexes and proves changed HTML paths", async () => {
  const reads: string[] = [];
  const fetchPublic: typeof safePublicFetch = async (raw, options) => {
    const url = String(raw);
    reads.push(url);
    expect(options?.allowUrl?.(new URL(url))).toBe(true);
    return url === target
      ? xml(
          "<sitemapindex><sitemap><loc>https://www.example.com/pages.xml</loc></sitemap></sitemapindex>",
        )
      : xml(
          "<urlset><url><loc>https://www.example.com/guide</loc></url></urlset>",
          url,
        );
  };
  expect(
    await verifyLiveSeoSitemap({
      source,
      sitemapUrl: target,
      routes,
      fetchPublic,
    }),
  ).toEqual({ sitemapUrl: target, documents: 2, pages: 1 });
  expect(reads).toHaveLength(2);
});
test("HTTP errors, HTML fallbacks, foreign redirects and missing changed pages never pass", async () => {
  for (const response of [
    xml("<urlset><url><loc>https://www.example.com/guide</loc></urlset>"),
    xml(
      "<urlset><url><loc>https://www.example.com/guide</loc></url></urlset>",
      target,
      404,
    ),
    xml("<html>Fallback</html>", target, 200, "text/html"),
    xml("<urlset><url><loc>https://evil.example/guide</loc></url></urlset>"),
    xml("<urlset><url><loc>https://www.example.com/old</loc></url></urlset>"),
    xml(
      "<urlset><url><loc>https://www.example.com/guide</loc></url></urlset>",
      "https://other.example/sitemap.xml",
    ),
  ]) {
    await expect(
      verifyLiveSeoSitemap({
        source,
        sitemapUrl: target,
        routes,
        fetchPublic: async () => response,
      }),
    ).rejects.toThrow();
  }
});
test("the submitted canonical target cannot redirect and XML declarations cannot fetch entities", async () => {
  await expect(
    verifyLiveSeoSitemap({
      source,
      sitemapUrl: target,
      routes,
      fetchPublic: async () =>
        xml(
          "<urlset><url><loc>https://www.example.com/guide</loc></url></urlset>",
          "https://example.com/sitemap.xml",
        ),
    }),
  ).rejects.toThrow("redirects");
  await expect(
    verifyLiveSeoSitemap({
      source,
      sitemapUrl: target,
      routes,
      fetchPublic: async () =>
        xml(
          '<!DOCTYPE urlset [<!ENTITY x SYSTEM "file:///etc/passwd">]><urlset><url><loc>&x;</loc></url></urlset>',
        ),
    }),
  ).rejects.toThrow("declarations");
});
test("ambiguous submission reconciliation requires the exact URL and a new valid Google timestamp", () => {
  const requestedAt = new Date("2026-12-08T10:00:00Z"),
    sitemapUrl = target;
  expect(
    seoSitemapReceiptMatches({
      sitemapUrl,
      requestedAt,
      receipt: { path: target, lastSubmitted: "2026-12-08T10:00:01Z" },
    }),
  ).toBe(true);
  for (const receipt of [
    { path: target },
    { path: target, lastSubmitted: "invalid" },
    { path: target, lastSubmitted: "2026-12-07T10:00:00Z" },
    {
      path: "https://other.example/sitemap.xml",
      lastSubmitted: "2026-12-08T10:00:01Z",
    },
  ])
    expect(seoSitemapReceiptMatches({ sitemapUrl, requestedAt, receipt })).toBe(
      false,
    );
});
