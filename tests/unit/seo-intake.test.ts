import { describe, expect, mock, test } from "bun:test";
import { createHash } from "node:crypto";
import type { ConnectionId } from "../../src/lib/domain/ids";
import type { SeoRepositoryFile } from "../../src/lib/seo/types";
import type {
  SeoIntakeCheckpoint,
  SeoIntakeSource,
} from "../../src/lib/seo/intake-types";
import type { PublicResponse } from "../../src/lib/seo/network";
mock.module("server-only", () => ({}));
const {
  createSeoIntakeCheckpoint,
  collectSeoIntakeBatch,
  snapshotSeoIntake,
  hydrateSeoReviewSource,
} = await import("../../src/lib/seo/intake");
const {
  readableSeoRepositoryPath,
  repositoryRoutes,
  repositoryDependencies,
  verifySeoRepositoryFile,
} = await import("../../src/lib/seo/inventory");

const website = "https://example.com/";
const publicSource = (): SeoIntakeSource => ({
  websiteUrl: website,
  countryCode: "US",
  languageCode: "en",
  github: null,
  repository: null,
});
function blob(
  path: string,
  content: string,
  preloaded = false,
): SeoRepositoryFile {
  const bytes = Buffer.from(content);
  return {
    path,
    mode: "100644",
    sha: createHash("sha1")
      .update(`blob ${bytes.length}\0`)
      .update(bytes)
      .digest("hex"),
    size: bytes.length,
    content: preloaded ? content : null,
  };
}
function connection(value: string): ConnectionId {
  const valid = (input: string): input is ConnectionId =>
    /^[a-f0-9-]{36}$/.test(input);
  if (!valid(value)) throw new Error("Invalid fixture connection.");
  return value;
}
function repositorySource(files: SeoRepositoryFile[]): SeoIntakeSource {
  return {
    ...publicSource(),
    github: {
      connectionId: connection("11111111-2222-4333-8444-555555555555"),
      externalAccountId: "account",
      connectionRevision: "2026-12-08",
      repository: "example/site",
    },
    repository: {
      repository: "example/site",
      defaultBranch: "main",
      baseSha: "1".repeat(40),
      treeSha: "2".repeat(40),
      truncated: false,
      files,
    },
  };
}
function response(
  url: string,
  body: string,
  contentType = "text/html",
  status = 200,
): PublicResponse {
  return {
    url,
    status,
    headers: { "content-type": contentType },
    body: Buffer.from(body),
  };
}
function fixture(
  pages: Record<
    string,
    { body: string; type?: string; status?: number; finalUrl?: string }
  >,
) {
  const reads: string[] = [];
  return {
    reads,
    fetchPublic: async (raw: string | URL) => {
      const url = String(raw);
      reads.push(url);
      const entry = pages[new URL(url).pathname];
      return entry
        ? response(
            entry.finalUrl ?? url,
            entry.body,
            entry.type ?? "text/html",
            entry.status ?? 200,
          )
        : response(url, "Missing", "text/plain", 404);
    },
  };
}
async function drain(
  source: SeoIntakeSource,
  fetchPublic: ReturnType<typeof fixture>["fetchPublic"],
  options: { readRepositoryBlob?: (sha: string) => Promise<Uint8Array> } = {},
) {
  let checkpoint = createSeoIntakeCheckpoint(source);
  for (let batch = 0; batch < 50; batch++) {
    checkpoint = await collectSeoIntakeBatch({
      source,
      checkpoint,
      options: { fetchPublic, ...options },
    });
    if (checkpoint.status !== "paused") return checkpoint;
  }
  throw new Error("The deterministic fixture did not converge.");
}

describe("public SEO intake", () => {
  test("discovers nested sitemap cycles, llms Markdown and all internal public content", async () => {
    const publicPages = fixture({
      "/robots.txt": {
        body: "User-agent: *\nDisallow: /private\nSitemap: https://example.com/nested-index.xml",
        type: "text/plain",
      },
      "/": {
        body: '<html><head><title>Product</title><meta name="description" content="A useful product"><meta name="robots" content="index,follow"></head><body><main><h1>Public product information</h1><a href="/pricing?utm_source=x#plans">Pricing</a><a href="/privacy">Privacy</a><a href="/faq">FAQ</a><a href="/docs/start">Documentation</a><a href="/blog/post">Blog</a><a href="/filter?sort=asc">Trap</a><a href="/filter?sort=desc">Trap</a><a href="/private/data">Private</a><a href="/api/export">API</a><a href="/image.png">Asset</a><a href="https://evil.example/">External</a></main></body></html>',
      },
      "/sitemap.xml": {
        body: "<sitemapindex><sitemap><loc>https://example.com/nested-index.xml</loc></sitemap></sitemapindex>",
        type: "application/xml",
      },
      "/nested-index.xml": {
        body: "<sitemapindex><sitemap><loc>https://example.com/sitemap.xml</loc></sitemap><sitemap><loc>https://example.com/leaf.xml</loc></sitemap></sitemapindex>",
        type: "application/xml",
      },
      "/leaf.xml": {
        body: "<urlset><url><loc>https://example.com/legal/terms</loc></url><url><loc>https://example.com/pricing</loc></url></urlset>",
        type: "application/xml",
      },
      "/llms.txt": {
        body: "# Product\n[Guide](/guide.md)\n[Home](/index.md)",
        type: "text/plain",
      },
      "/guide.md": {
        body: "# Complete guide\nThis is a public Markdown guide.",
        type: "text/markdown",
      },
      "/index.md": {
        body: "# Public product information\nA public product.",
        type: "text/markdown",
      },
      ...Object.fromEntries(
        [
          "/pricing",
          "/privacy",
          "/faq",
          "/docs/start",
          "/blog/post",
          "/legal/terms",
        ].map((path) => [
          path,
          {
            body: `<html><body><main><h1>${path} public information</h1>Useful public content.</main></body></html>`,
          },
        ]),
      ),
    });
    const checkpoint = await drain(publicSource(), publicPages.fetchPublic);
    expect(checkpoint.status).toBe("exhausted");
    expect(new Set(publicPages.reads).size).toBe(publicPages.reads.length);
    for (const path of [
      "/legal/terms",
      "/pricing",
      "/privacy",
      "/faq",
      "/docs/start",
      "/blog/post",
      "/guide.md",
    ])
      expect(publicPages.reads).toContain(website.slice(0, -1) + path);
    expect(
      publicPages.reads.some((url) =>
        /sort=|\/private|\/api\/|image\.png|evil/.test(url),
      ),
    ).toBe(false);
    expect(checkpoint.coverage.gaps.map((gap) => gap.reason)).toContain(
      "query",
    );
    expect(checkpoint.coverage.gaps.map((gap) => gap.reason)).toContain(
      "private",
    );
    expect(checkpoint.coverage.formats.sitemap).toBe(3);
    const home = checkpoint.publicInventory.find(
      (entry) => entry.url === website,
    );
    expect(home?.title).toBe("Product");
    expect(home?.description).toBe("A useful product");
    expect(home?.indexControls).toEqual(["index,follow"]);
    expect(home?.headings).toEqual(["Public product information"]);
    expect(checkpoint.coverage.limitations.join(" ")).toContain(
      "Browser rendering",
    );
  });

  test("preserves discovered trailing and repeated slashes before any server redirect", async () => {
    const pages = fixture({
      "/robots.txt": {
        body: "User-agent: *\nDisallow: /docs$\nAllow: /docs/",
        type: "text/plain",
      },
      "/": {
        body: '<html><body><a href="/docs/">Guide</a><a href="/double//path">Other</a></body></html>',
      },
      "/docs/": {
        body: "<html><body><h1>A complete public guide</h1></body></html>",
      },
      "/double//path": {
        body: "<html><body>A distinct public resource.</body></html>",
      },
    });
    const checkpoint = await drain(publicSource(), pages.fetchPublic);
    expect(pages.reads).toContain("https://example.com/docs/");
    expect(pages.reads).not.toContain("https://example.com/docs");
    expect(pages.reads).toContain("https://example.com/double//path");
    expect(
      checkpoint.publicInventory.find(
        (entry) => entry.url === "https://example.com/docs/",
      )?.status,
    ).toBe(200);
  });

  test("normalizes the exact www redirect and tracking aliases without widening origin", async () => {
    const reads: string[] = [];
    const fetchPublic = async (
      raw: string | URL,
      options?: { allowUrl?: (url: URL) => boolean },
    ) => {
      const url = new URL(raw);
      reads.push(url.href);
      expect(options?.allowUrl?.(new URL("https://other.example/"))).toBe(
        false,
      );
      expect(options?.allowUrl?.(new URL("https://sub.example.com/"))).toBe(
        false,
      );
      expect(options?.allowUrl?.(new URL("http://example.com/"))).toBe(false);
      const final = new URL(url.pathname, "https://www.example.com").href;
      if (url.pathname === "/robots.txt")
        return response(final, "User-agent: *", "text/plain");
      if (url.pathname === "/")
        return response(
          final,
          '<html><body><a href="https://example.com/pricing?utm_campaign=a#x">A</a><a href="https://www.example.com/pricing#y">B</a><a href="https://example.com/%2570rivate/data">Private</a></body></html>',
        );
      return response(final, "Missing", "text/plain", 404);
    };
    const checkpoint = await drain(publicSource(), fetchPublic);
    expect(checkpoint.canonicalOrigin).toBe("https://www.example.com");
    expect(
      reads.filter((url) => new URL(url).pathname === "/pricing"),
    ).toHaveLength(1);
    expect(
      reads.some((url) => url.includes("private") || url.includes("%25")),
    ).toBe(false);
  });

  test("does not expand XML entities and retains the actual response status", async () => {
    const publicPages = fixture({
      "/robots.txt": { body: "User-agent: *", type: "text/plain" },
      "/sitemap.xml": {
        body: '<!DOCTYPE urlset [<!ENTITY leak SYSTEM "file:///etc/passwd">]><urlset><url><loc>&leak;</loc></url></urlset>',
        type: "application/xml",
      },
    });
    const checkpoint = await drain(publicSource(), publicPages.fetchPublic);
    expect(publicPages.reads.some((url) => /passwd|leak/.test(url))).toBe(
      false,
    );
    const sitemap = checkpoint.publicInventory.find((entry) =>
      entry.url.endsWith("/sitemap.xml"),
    );
    expect(sitemap?.status).toBe(200);
    expect(sitemap?.outcome).toBe("failed");
    expect(sitemap?.detail).toContain("entities");
    expect(checkpoint.coverage.complete).toBe(false);
  });

  test("preserves frontier across JSON persistence and resumes a larger explicit budget", async () => {
    const publicPages = fixture({
      "/robots.txt": { body: "User-agent: *", type: "text/plain" },
      "/": { body: '<html><body><a href="/pricing">Pricing</a></body></html>' },
    });
    const source = publicSource(),
      original = createSeoIntakeCheckpoint(source);
    const first = await collectSeoIntakeBatch({
      source,
      checkpoint: original,
      options: {
        fetchPublic: publicPages.fetchPublic,
        limits: { publicRequests: 2 },
      },
    });
    expect(first.status).toBe("limited");
    expect(first.frontier.public.length).toBeGreaterThan(0);
    expect(original.publicInventory).toHaveLength(0);
    expect(original.coverage.publicRequests).toBe(0);
    let resumed: SeoIntakeCheckpoint = JSON.parse(JSON.stringify(first));
    while (resumed.status !== "exhausted")
      resumed = await collectSeoIntakeBatch({
        source,
        checkpoint: resumed,
        options: {
          fetchPublic: publicPages.fetchPublic,
          limits: { publicRequests: 100 },
        },
      });
    expect(new Set(publicPages.reads).size).toBe(publicPages.reads.length);
    expect(
      publicPages.reads.filter((url) => url.endsWith("/robots.txt")),
    ).toHaveLength(1);
  });

  test("keeps empty, denied, oversized and JavaScript responses outside verified scope", async () => {
    const publicPages = fixture({
      "/robots.txt": {
        body: "User-agent: *\nDisallow: /denied",
        type: "text/plain",
      },
      "/": {
        body: '<html><body><script src="/bundle.js"></script><a href="/empty">Empty</a><a href="/denied">Denied</a><a href="/large">Large</a></body></html>',
      },
      "/empty": { body: "", type: "text/html" },
      "/large": { body: "x".repeat(2000), type: "text/plain" },
    });
    let checkpoint = createSeoIntakeCheckpoint(publicSource());
    do {
      checkpoint = await collectSeoIntakeBatch({
        source: publicSource(),
        checkpoint,
        options: {
          fetchPublic: publicPages.fetchPublic,
          limits: { responseBytes: 1000 },
        },
      });
    } while (checkpoint.status === "paused");
    expect(publicPages.reads).not.toContain("https://example.com/denied");
    expect(
      checkpoint.publicInventory.find((entry) => entry.url.endsWith("/empty"))
        ?.status,
    ).toBe(200);
    expect(
      checkpoint.publicInventory.find((entry) => entry.url.endsWith("/large"))
        ?.outcome,
    ).toBe("failed");
    expect(
      checkpoint.publicInventory.find((entry) => entry.url === website)
        ?.javascriptShell,
    ).toBe(true);
    expect(
      snapshotSeoIntake(publicSource(), checkpoint).coverage.complete,
    ).toBe(false);
  });

  test("an unreadable robots policy preserves remaining work without claiming completion", async () => {
    const publicPages = fixture({
      "/robots.txt": { body: "Unavailable", status: 503, type: "text/plain" },
    });
    const checkpoint = await drain(publicSource(), publicPages.fetchPublic);
    expect(checkpoint.status).toBe("limited");
    expect(publicPages.reads).toEqual(["https://example.com/robots.txt"]);
    expect(checkpoint.frontier.public.length).toBeGreaterThan(0);
    expect(checkpoint.coverage.complete).toBe(false);
  });

  test("HTML fallbacks cannot generate repeated Markdown suffixes or count as public Markdown", async () => {
    const reads: string[] = [];
    const fetchPublic = async (raw: string | URL) => {
      const url = String(raw),
        path = new URL(url).pathname;
      reads.push(url);
      if (path === "/robots.txt")
        return response(url, "User-agent: *", "text/plain");
      if (path === "/llms.txt")
        return response(
          url,
          "<!DOCTYPE html><html><body>SPA fallback</body></html>",
          "text/plain",
        );
      return response(
        url,
        "<html><body><main><h1>Generic HTML fallback</h1></main></body></html>",
      );
    };
    const checkpoint = await drain(publicSource(), fetchPublic);
    expect(checkpoint.status).toBe("exhausted");
    expect(reads.some((url) => url.includes(".md.md"))).toBe(false);
    expect(checkpoint.coverage.formats.markdown).toBe(0);
    expect(
      checkpoint.publicInventory.find((entry) =>
        entry.url.endsWith("/llms.txt"),
      )?.outcome,
    ).toBe("skipped");
  });

  test("rejects a final cross-origin response and records a content parity gap", async () => {
    const publicPages = fixture({
      "/robots.txt": { body: "User-agent: *", type: "text/plain" },
      "/": {
        body: "<html><body><main><h1>Useful public information</h1></main></body></html>",
      },
      "/llms.txt": {
        body: "Secret external content",
        type: "text/plain",
        finalUrl: "https://other.example/llms.txt",
      },
    });
    const checkpoint = await drain(publicSource(), publicPages.fetchPublic);
    expect(
      checkpoint.evidence.some((entry) =>
        entry.summary.includes("Secret external content"),
      ),
    ).toBe(false);
    expect(
      snapshotSeoIntake(publicSource(), checkpoint).coverage.gaps.some(
        (gap) => gap.reason === "parity" && gap.target === "/",
      ),
    ).toBe(true);
  });

  test("reports content and root index parity gaps using actual captured responses", async () => {
    const publicPages = fixture({
      "/robots.txt": { body: "User-agent: *", type: "text/plain" },
      "/": {
        body: "<html><body><main><h1>The current public product</h1></main></body></html>",
      },
      "/index.md": {
        body: "# A stale and different product",
        type: "text/markdown",
      },
      "/llms.txt": {
        body: "# Product\nNo linked public Markdown.",
        type: "text/plain",
      },
    });
    const checkpoint = await drain(publicSource(), publicPages.fetchPublic);
    const before = JSON.stringify(checkpoint);
    const snapshot = snapshotSeoIntake(publicSource(), checkpoint);
    expect(
      snapshot.coverage.gaps.some((gap) =>
        gap.detail.includes("leading public headings"),
      ),
    ).toBe(true);
    expect(
      snapshot.coverage.gaps.some((gap) =>
        gap.detail.includes("llms.txt did not link"),
      ),
    ).toBe(true);
    expect(
      snapshot.coverage.gaps.some((gap) =>
        gap.detail.includes("sitemap listed"),
      ),
    ).toBe(true);
    expect(JSON.stringify(checkpoint)).toBe(before);
  });
});

describe("pinned repository intake", () => {
  test("discovers configured aliases even when config is captured after an importing page", async () => {
    const page = blob(
      "app/page.tsx",
      'import copy from "@copy/home"; export default function Page(){return <main>{copy}</main>}',
    );
    const config = blob(
      "tsconfig.json",
      JSON.stringify({
        compilerOptions: { paths: { "@copy/*": ["shared/*"] } },
      }),
    );
    const shared = blob(
      "shared/home.ts",
      'export default "A complete public product description";',
    );
    const source = repositorySource([page, config, shared]);
    const checkpoint = createSeoIntakeCheckpoint(source);
    checkpoint.frontier.repository = [page.path, config.path];
    const content = new Map(
      [page, config, shared].map((file) => [
        file.sha,
        Buffer.from(
          file.path === page.path
            ? 'import copy from "@copy/home"; export default function Page(){return <main>{copy}</main>}'
            : file.path === config.path
              ? JSON.stringify({
                  compilerOptions: { paths: { "@copy/*": ["shared/*"] } },
                })
              : 'export default "A complete public product description";',
        ),
      ]),
    );
    let result = checkpoint;
    for (let i = 0; i < 20; i++) {
      result = await collectSeoIntakeBatch({
        source,
        checkpoint: result,
        options: {
          fetchPublic: fixture({}).fetchPublic,
          readRepositoryBlob: async (sha) => {
            const bytes = content.get(sha);
            if (!bytes) throw Error("Missing fixture");
            return bytes;
          },
          limits: { batchRepositoryReads: 1 },
        },
      });
      if (result.status !== "paused") break;
    }
    expect(result.capturedRepositoryFiles.map((file) => file.path)).toContain(
      "shared/home.ts",
    );
  });
  test("discovers route files and transitive public dependencies beyond preloaded paths", async () => {
    const content = new Map([
      ["package.json", '{"name":"site"}'],
      [
        "src/app/(marketing)/page.tsx",
        'import { Hero } from "@/components/hero"; export default Hero;',
      ],
      [
        "src/app/pricing/page.tsx",
        'export default function Pricing() { return "Pricing"; }',
      ],
      [
        "src/app/blog/[slug]/page.tsx",
        'import { posts } from "@/content/posts"; export default posts;',
      ],
      [
        "src/components/hero.tsx",
        'import { label } from "./copy"; export const Hero = label;',
      ],
      ["src/components/copy.ts", 'export const label = "Useful product";'],
      [
        "src/content/posts.ts",
        'export const posts = [{ href: "/blog/real-post" }];',
      ],
      [
        "src/app/api/export/route.ts",
        'export const customerRecords = "private";',
      ],
      [".env.local", "PRIVATE=secret"],
    ]);
    const files = [...content].map(([path, value]) => blob(path, value));
    const source = repositorySource(files),
      frozen = JSON.stringify(source),
      reads: string[] = [];
    const publicPages = fixture({
      "/robots.txt": { body: "User-agent: *", type: "text/plain" },
    });
    const checkpoint = await drain(source, publicPages.fetchPublic, {
      readRepositoryBlob: async (sha) => {
        const file = files.find((entry) => entry.sha === sha);
        if (!file) throw new Error("Unexpected blob.");
        reads.push(file.path);
        return Buffer.from(content.get(file.path) ?? "");
      },
    });
    expect(reads).toContain("src/components/copy.ts");
    expect(reads).not.toContain("src/app/api/export/route.ts");
    expect(reads).not.toContain(".env.local");
    expect(new Set(reads).size).toBe(reads.length);
    expect(checkpoint.coverage.repositoryRoutes).toContainEqual({
      path: "/blog/[slug]",
      repositoryPath: "src/app/blog/[slug]/page.tsx",
      kind: "dynamic",
    });
    expect(publicPages.reads).toContain("https://example.com/blog/real-post");
    expect(publicPages.reads.some((url) => /\[|%5B/.test(url))).toBe(false);
    const snapshot = snapshotSeoIntake(source, checkpoint),
      hydrated = hydrateSeoReviewSource(source, snapshot);
    expect(
      hydrated.repository.files.find(
        (file) => file.path === "src/components/copy.ts",
      )?.content,
    ).toBe('export const label = "Useful product";');
    expect(JSON.stringify(source)).toBe(frozen);
    hydrated.repository.files[0].content = "changed copy";
    expect(JSON.stringify(source)).toBe(frozen);
  });

  test("repository byte limits pause and resume without rereading captured blobs", async () => {
    const files = [
      blob("src/app/page.tsx", "public home"),
      blob("src/app/pricing/page.tsx", "public pricing"),
    ];
    const source = repositorySource(files),
      reads: string[] = [];
    const publicPages = fixture({
      "/robots.txt": { body: "User-agent: *", type: "text/plain" },
    });
    const readRepositoryBlob = async (sha: string) => {
      reads.push(sha);
      return Buffer.from(
        sha === files[0].sha ? "public home" : "public pricing",
      );
    };
    const first = await collectSeoIntakeBatch({
      source,
      checkpoint: createSeoIntakeCheckpoint(source),
      options: {
        fetchPublic: publicPages.fetchPublic,
        readRepositoryBlob,
        limits: { repositoryBytes: 12 },
      },
    });
    expect(first.status).toBe("limited");
    expect(first.capturedRepositoryFiles).toHaveLength(1);
    let second = await collectSeoIntakeBatch({
      source,
      checkpoint: JSON.parse(JSON.stringify(first)),
      options: {
        fetchPublic: publicPages.fetchPublic,
        readRepositoryBlob,
        limits: { repositoryBytes: 100 },
      },
    });
    while (second.status === "paused")
      second = await collectSeoIntakeBatch({
        source,
        checkpoint: second,
        options: {
          fetchPublic: publicPages.fetchPublic,
          readRepositoryBlob,
          limits: { repositoryBytes: 100 },
        },
      });
    expect(second.capturedRepositoryFiles).toHaveLength(2);
    expect(reads).toEqual(files.map((file) => file.sha));
  });

  test("rejects stale pinned blobs, sizes, encodings, secrets and changed source snapshots", async () => {
    const file = blob("src/app/page.tsx", "Original public content"),
      source = repositorySource([file]);
    const publicPages = fixture({
      "/robots.txt": { body: "User-agent: *", type: "text/plain" },
    });
    const checkpoint = await drain(source, publicPages.fetchPublic, {
      readRepositoryBlob: async () => Buffer.from("Changed public content!"),
    });
    expect(checkpoint.capturedRepositoryFiles).toHaveLength(0);
    expect(
      checkpoint.coverage.gaps.some((gap) => gap.reason === "repository_read"),
    ).toBe(true);
    expect(() =>
      verifySeoRepositoryFile(
        { ...file, size: file.size + 1 },
        Buffer.from("Original public content"),
      ),
    ).toThrow();
    const secret = 'export const apiKey = "abcdefghijklmnopqrstuvxyz";';
    expect(() =>
      verifySeoRepositoryFile(
        blob("src/lib/config.ts", secret),
        Buffer.from(secret),
      ),
    ).toThrow();
    expect(readableSeoRepositoryPath("src/data/customers.json")).toBe(false);
    expect(readableSeoRepositoryPath("src/db/schema.ts")).toBe(false);
    expect(readableSeoRepositoryPath("public/avatar.png")).toBe(false);
    const changed = { ...source, websiteUrl: "https://changed.example/" };
    await expect(
      collectSeoIntakeBatch({ source: changed, checkpoint }),
    ).rejects.toThrow();
    const snapshot = snapshotSeoIntake(source, checkpoint);
    snapshot.capturedRepositoryFiles.push({
      ...file,
      content: "Changed public content!",
    });
    expect(() => hydrateSeoReviewSource(source, snapshot)).toThrow();
  });

  test("validates every captured path against the original tree during hydration", async () => {
    const source = repositorySource([blob("src/app/page.tsx", "Home", true)]);
    const publicPages = fixture({
      "/robots.txt": { body: "User-agent: *", type: "text/plain" },
    });
    const checkpoint = await drain(source, publicPages.fetchPublic);
    const snapshot = snapshotSeoIntake(source, checkpoint);
    snapshot.capturedRepositoryFiles.push({
      ...blob("src/app/new/page.tsx", "Unpinned", true),
    });
    expect(() => hydrateSeoReviewSource(source, snapshot)).toThrow();
    expect(source.repository?.files).toHaveLength(1);
    expect(
      repositoryRoutes([
        blob("src/pages/docs/index.astro", "docs"),
        blob("src/routes/legal/+page.svelte", "legal"),
        blob("src/app/(group)/faq/page.tsx", "faq"),
      ]).map((route) => route.path),
    ).toEqual(["/docs", "/faq", "/legal"]);
  });

  test("resolves static configured aliases and emitted JS imports while preserving original UTF8 bytes", () => {
    const config = blob(
      "tsconfig.json",
      '{"compilerOptions":{"baseUrl":".","paths":{"$content/*":["src/content/*"]}}}',
      true,
    );
    const file = blob(
      "src/app/page.tsx",
      'import { posts } from "$content/posts.js"; import "../styles.css";',
      true,
    );
    const files = [
      config,
      file,
      blob("src/content/posts.ts", "export const posts = [];"),
      blob("src/styles.css", "body {}"),
    ];
    expect(repositoryDependencies(file, files)).toEqual([
      "src/content/posts.ts",
      "src/styles.css",
    ]);
    const bom = "\uFEFFpublic text\r\n";
    expect(
      verifySeoRepositoryFile(blob("public/index.md", bom), Buffer.from(bom))
        .content,
    ).toBe(bom);
    const invalid = Buffer.from([255, 254]);
    const invalidFile = {
      ...blob("public/invalid.md", ""),
      size: invalid.length,
      sha: createHash("sha1")
        .update(`blob ${invalid.length}\0`)
        .update(invalid)
        .digest("hex"),
    };
    expect(() => verifySeoRepositoryFile(invalidFile, invalid)).toThrow();
    expect(
      repositoryRoutes([
        blob("src/app/docs.md/route.ts", "markdown"),
        blob("public/blog.md", "blog"),
      ]).map((route) => route.path),
    ).toEqual(["/blog.md", "/docs.md"]);
  });

  test("discovers multiline public imports and literal modules without treating comments or strings as dependencies", () => {
    const file = blob(
      "lib/markdown/registry.ts",
      `import { absoluteUrl } from "@/lib/site-config";
import {
  homeContent,
} from "@/lib/public-content";
export {
  renderFaqMarkdown,
} from "./renderers";
import format = require("./format");
const accept = require("./accept");
const http = import(
  "./http"
);
const computed = import("./" + moduleName);
const example = 'import { fake } from "./not-a-module"';
// import { fake } from "./commented-module";
import { privateRecords } from "../private/records";
`,
      true,
    );
    const paths = [
      "lib/site-config.ts",
      "lib/public-content.ts",
      "lib/markdown/renderers.ts",
      "lib/markdown/format.ts",
      "lib/markdown/accept.ts",
      "lib/markdown/http.ts",
      "lib/markdown/not-a-module.ts",
      "lib/markdown/commented-module.ts",
      "lib/private/records.ts",
    ];
    expect(
      repositoryDependencies(file, [
        file,
        ...paths.map((path) => blob(path, "export {};")),
      ]),
    ).toEqual(paths.slice(0, 6));
    expect(
      repositoryDependencies(
        blob("app/styles.css", '@import "../styles/theme.css";', true),
        [blob("styles/theme.css", "body {}")],
      ),
    ).toEqual(["styles/theme.css"]);
    expect(
      repositoryDependencies(
        blob(
          "components/page.vue",
          '<script>import {\n value\n} from "../lib/value";</script>',
          true,
        ),
        [blob("lib/value.ts", "export const value = 1;")],
      ),
    ).toEqual(["lib/value.ts"]);
  });

  test("source identity survives JSON object reordering and independently loaded file content", () => {
    const source = repositorySource([
      blob("src/app/page.tsx", "Home", true),
      blob("src/app/docs/page.tsx", "Docs", true),
    ]);
    if (!source.repository || !source.github)
      throw new Error("Repository fixture missing.");
    const reordered: SeoIntakeSource = {
      ...source,
      github: {
        repository: source.github.repository,
        connectionRevision: source.github.connectionRevision,
        externalAccountId: source.github.externalAccountId,
        connectionId: source.github.connectionId,
      },
      repository: {
        truncated: false,
        files: [...source.repository.files]
          .reverse()
          .map((file) => ({ ...file, content: null })),
        treeSha: source.repository.treeSha,
        baseSha: source.repository.baseSha,
        defaultBranch: source.repository.defaultBranch,
        repository: source.repository.repository,
      },
    };
    const checkpoint = createSeoIntakeCheckpoint(source);
    expect(createSeoIntakeCheckpoint(reordered).sourceKey).toBe(
      checkpoint.sourceKey,
    );
    expect(() =>
      hydrateSeoReviewSource(reordered, snapshotSeoIntake(source, checkpoint)),
    ).not.toThrow();
  });
});
