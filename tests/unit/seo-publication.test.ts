import { z } from "zod";
import type { ConnectionId } from "../../src/lib/domain/ids";
import { expect, test } from "bun:test";
import { createPublicationVerifier } from "../../src/lib/seo/tools";
import type { safePublicFetch } from "../../src/lib/seo/network";
import type {
  SeoRevisionResult,
  SeoSourceSnapshot,
} from "../../src/lib/seo/types";
const source: SeoSourceSnapshot = {
  websiteUrl: "https://example.com/",
  countryCode: "US",
  languageCode: "en",
  github: {
    connectionId: z
      .custom<ConnectionId>((value) => z.uuid().safeParse(value).success)
      .parse(crypto.randomUUID()),
    externalAccountId: "fixture",
    connectionRevision: "2026-12-08T00:00:00Z",
    repository: "acme/site",
  },
  repository: {
    repository: "acme/site",
    defaultBranch: "main",
    baseSha: "a".repeat(40),
    treeSha: "b".repeat(40),
    files: [],
    truncated: false,
  },
};
const revision: SeoRevisionResult = {
  title: "Public answer",
  summary: "A supported answer",
  files: [
    {
      path: "public/faq.md",
      before: null,
      after: "A newly supported public answer",
    },
  ],
  publicRoutes: [
    {
      htmlPath: "/faq",
      markdownPath: "/faq.md",
      expectedTexts: ["A newly supported public answer"],
    },
  ],
  limitations: [],
  digest: "c".repeat(64),
  diff: "",
  checks: [],
  preview: {
    sourcePath: "public/faq.md",
    format: "markdown",
    content: "A newly supported public answer",
  },
};
function fetcher(
  options: {
    canonical?: string;
    noindex?: boolean;
    sitemap?: string;
    index?: string;
  } = {},
): typeof safePublicFetch {
  return async (raw) => {
    const path = new URL(raw).pathname;
    const text = "A newly supported public answer";
    return {
      url: new URL(path, "https://www.example.com").href,
      status: 200,
      headers: {
        "content-type": path.endsWith(".xml")
          ? "application/xml"
          : path === "/faq"
            ? "text/html"
            : "text/plain",
      },
      body: Buffer.from(
        path === "/faq"
          ? `<html><head><link rel="canonical" href="${options.canonical ?? "https://www.example.com/faq"}">${options.noindex ? '<meta name="robots" content="noindex">' : ""}</head><body><main>${text}</main></body></html>`
          : path === "/faq.md"
            ? text
            : path === "/llms.txt"
              ? `# Public pages\n- [FAQ](${options.index ?? "/faq.md"})\nMaintained public product answers.`
              : (options.sitemap ??
                '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://www.example.com/faq</loc></url></urlset>'),
      ),
    };
  };
}
const input = {
  source,
  revision,
  mergedCommitSha: "e".repeat(40),
  policyVersion: "pedicule-seo.2",
};
test("current publication proves canonical revised content and actual sitemap membership", async () => {
  const result = await createPublicationVerifier(fetcher())(input);
  expect(result.verified).toBe(true);
  expect(result.checks.find((x) => x.id === "sitemap_0")?.status).toBe(
    "passed",
  );
  expect(
    result.checks.find((x) => x.id === "inventory_scope")?.details,
  ).toContain("Unchanged pages");
});
test("publication blocks wrong canonical, noindex, sitemap omission and lookalike llms links", async () => {
  for (const options of [
    { canonical: "https://foreign.example/faq" },
    { noindex: true },
    {
      sitemap:
        "<urlset><url><loc>https://www.example.com/other</loc></url></urlset>",
    },
    { index: "/faq.md-extra" },
  ]) {
    expect(
      (await createPublicationVerifier(fetcher(options))(input)).verified,
    ).toBe(false);
  }
});

test("malformed sitemap XML never establishes verified publication", async () => {
  const result = await createPublicationVerifier(
    fetcher({ sitemap: "<urlset><url><loc>https://www.example.com/faq</loc>" }),
  )(input);
  expect(result.verified).toBe(false);
  expect(result.checks.find((x) => x.id === "sitemap_0")?.status).toBe(
    "failed",
  );
});
