import "server-only";
import { createHash } from "node:crypto";
import { parseHTML } from "linkedom";
import { allowedIntakeUrl, sitemapLinks } from "./inventory";
import type { SeoIntakeSnapshot } from "./intake-types";
import { z } from "zod";
import { safePublicFetch, type PublicResponse } from "./network";
import { safePublicPath, sameWebsiteUrl } from "./prompt";
import type { UserId } from "@/lib/domain/ids";
import type {
  SeoCheck,
  SeoEvidence,
  SeoPublicationResult,
  SeoReviewInput,
  SeoRevisionResult,
  SeoSourceSnapshot,
} from "./types";

export type WebsiteObservation = {
  url: string;
  status: number;
  contentType: string;
  title: string | null;
  description: string | null;
  canonical: string | null;
  robots: string | null;
  headings: string[];
  links: string[];
  text: string;
};
export type SeoCollectedContext = {
  evidence: SeoEvidence[];
  website: WebsiteObservation[];
  gaps: string[];
};
const normalize = (value: string) => value.replace(/\s+/g, " ").trim();
const identity = (kind: string, value: string) =>
  `${kind}_${createHash("sha256").update(value).digest("hex").slice(0, 20)}`;
const htmlType = (value: string) =>
  /^(text\/html|application\/xhtml\+xml)(?:;|$)/i.test(value);
const textType = (value: string) =>
  /^text\/(plain|markdown|x-markdown)(?:;|$)/i.test(value);

export function inspectPublicResponse(
  response: PublicResponse,
): WebsiteObservation {
  const contentType = response.headers["content-type"] ?? "";
  const body = response.body.toString("utf8");
  if (htmlType(contentType)) {
    const { document } = parseHTML(body);
    document
      .querySelectorAll("script,style,noscript,template")
      .forEach((node) => node.remove());
    const title =
      normalize(document.querySelector("title")?.textContent ?? "") || null;
    const text = normalize(
      (document.querySelector("main") ?? document.body)?.textContent ?? "",
    );
    const canonicalValue = document
      .querySelector('link[rel="canonical"]')
      ?.getAttribute("href");
    let canonical: string | null = null;
    try {
      if (canonicalValue)
        canonical = new URL(canonicalValue, response.url).href;
    } catch {}
    const links = [
      ...new Set(
        Array.from(document.querySelectorAll("a[href]")).flatMap((node) => {
          try {
            const url = new URL(node.getAttribute("href") ?? "", response.url);
            return sameWebsiteUrl(url.href, response.url) &&
              safePublicPath(url.pathname) &&
              !url.search
              ? [url.href.split("#")[0]]
              : [];
          } catch {
            return [];
          }
        }),
      ),
    ].slice(0, 40);
    return {
      url: response.url,
      status: response.status,
      contentType,
      title,
      description:
        document
          .querySelector('meta[name="description"]')
          ?.getAttribute("content") ?? null,
      canonical,
      robots:
        document
          .querySelector('meta[name="robots"]')
          ?.getAttribute("content") ?? null,
      headings: Array.from(document.querySelectorAll("h1,h2,h3"))
        .map((node) => normalize(node.textContent ?? ""))
        .filter(Boolean)
        .slice(0, 30),
      links,
      text: text.slice(0, 18_000),
    };
  }
  return {
    url: response.url,
    status: response.status,
    contentType,
    title: null,
    description: null,
    canonical: null,
    robots: null,
    headings: [],
    links: [],
    text: body.slice(0, 18_000),
  };
}

export function robotsAllow(robots: string, path: string) {
  const groups: {
    agents: string[];
    rules: { allow: boolean; pattern: string }[];
  }[] = [];
  let current:
    | { agents: string[]; rules: { allow: boolean; pattern: string }[] }
    | undefined;
  for (const raw of robots.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim(),
      colon = line.indexOf(":");
    if (colon < 0) continue;
    const key = line.slice(0, colon).trim().toLowerCase(),
      value = line.slice(colon + 1).trim();
    if (key === "user-agent") {
      if (!current || current.rules.length) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
    } else if (current && (key === "allow" || key === "disallow") && value)
      current.rules.push({ allow: key === "allow", pattern: value });
  }
  const named = groups.filter((group) =>
    group.agents.some(
      (agent) => agent !== "*" && "pedicule-seo-review".startsWith(agent),
    ),
  );
  const selected = named.length
    ? named
    : groups.filter((group) => group.agents.includes("*"));
  const matched = selected
    .flatMap((group) => group.rules)
    .filter((rule) => {
      const escaped = rule.pattern
        .replace(/[.+?^{}()|[\]\\]/g, "\\$&")
        .replace(/\*/g, ".*");
      return new RegExp(`^${escaped}`).test(path);
    })
    .sort(
      (a, b) =>
        b.pattern.length - a.pattern.length ||
        Number(b.allow) - Number(a.allow),
    );
  return matched[0]?.allow ?? true;
}

export async function collectWebsiteContext(
  input: SeoReviewInput,
): Promise<SeoCollectedContext> {
  const evidence: SeoEvidence[] = [],
    website: WebsiteObservation[] = [],
    gaps: string[] = [];
  const base = new URL(input.source.websiteUrl),
    deadline = Date.now() + 65_000;
  let remainingBytes = 5_000_000,
    reads = 0;
  async function read(url: string, kind: "website" | "research" = "website") {
    if (++reads > 10 || remainingBytes <= 0 || Date.now() >= deadline)
      return null;
    try {
      const response = await safePublicFetch(url, {
        maxBytes: Math.min(750_000, remainingBytes),
        timeoutMs: Math.max(1, Math.min(12_000, deadline - Date.now())),
      });
      remainingBytes -= response.body.length;
      const observation = inspectPublicResponse(response);
      website.push(observation);
      evidence.push({
        id: identity(kind, observation.url),
        kind,
        title: observation.title ?? new URL(url).pathname,
        url: observation.url,
        observedAt: new Date().toISOString(),
        summary: JSON.stringify(observation).slice(0, 20_000),
      });
      if (response.status !== 200)
        gaps.push(`${new URL(url).pathname} returned HTTP ${response.status}.`);
      return observation;
    } catch {
      gaps.push(
        `${new URL(url).pathname} could not be read within the public network limits.`,
      );
      return null;
    }
  }
  const robots = await read(new URL("/robots.txt", base).href);
  const robotsBody = robots?.status === 200 ? robots.text : "";
  const home = robotsAllow(robotsBody, base.pathname)
    ? await read(base.href)
    : null;
  if (!home)
    gaps.push(
      "The homepage was unavailable or its robots policy did not allow this inspection.",
    );
  const candidates = [
    "/sitemap.xml",
    "/llms.txt",
    "/index.md",
    "/faq",
    "/faq.md",
  ];
  const publicLinks = (home?.links ?? [])
    .filter(
      (url) =>
        sameWebsiteUrl(url, base.href) &&
        /^\/(faq|research|features|pricing|help|docs)(\/|$)/.test(
          new URL(url).pathname,
        ),
    )
    .slice(0, 2);
  for (const candidate of [...candidates, ...publicLinks]) {
    const url = new URL(candidate, base);
    if (
      website.some((page) => new URL(page.url).pathname === url.pathname) ||
      !robotsAllow(robotsBody, url.pathname)
    )
      continue;
    await read(url.href);
  }
  if (
    !website.some(
      (page) =>
        new URL(page.url).pathname === "/llms.txt" &&
        page.status === 200 &&
        textType(page.contentType) &&
        !/^\s*</.test(page.text),
    )
  )
    gaps.push("A usable root llms.txt response was not verified.");
  return { evidence, website, gaps };
}

export function collectRepositoryEvidence(
  input: SeoReviewInput,
): SeoEvidence[] {
  const observedAt = new Date().toISOString();
  return input.source.repository.files
    .filter(
      (file) =>
        file.content !== null &&
        file.path !== "AGENTS.md" &&
        file.path !== "README.md",
    )
    .slice(0, 20)
    .map((file) => ({
      id: identity("repo", file.path),
      kind: "repository",
      title: file.path,
      url: `https://github.com/${input.source.repository.repository}/blob/${input.source.repository.baseSha}/${file.path.split("/").map(encodeURIComponent).join("/")}`,
      observedAt,
      summary: `Pinned Git blob ${file.sha}. Public content source ${file.path}.\n${file.content?.slice(0, 14_000)}${(file.content?.length ?? 0) > 14_000 ? "\n[Source excerpt truncated for review context.]" : ""}`,
    }));
}

export function collectBaselineEvidence(input: SeoReviewInput): SeoEvidence[] {
  const evidence: SeoEvidence[] = [];
  const gsc = input.baseline.searchConsole,
    ai = input.baseline.monitoring;
  if (gsc)
    evidence.push({
      id: `gsc_${gsc.syncId}`,
      kind: "search_console",
      title: "Saved Search Console property report",
      url: null,
      observedAt: gsc.capturedAt,
      summary: JSON.stringify({
        ...gsc,
        queries: gsc.queries.slice(0, 25),
        pages: gsc.pages.slice(0, 25),
        limitations:
          "Final Web search property data. Query/page lists are independent top rows; do not join them. Low volume, anonymization and reporting limits apply. This is private baseline evidence, not approved public copy.",
      }),
    });
  if (ai)
    evidence.push({
      id: `ai_${ai.runId}`,
      kind: "ai_sample",
      title: "Saved model API answer sample",
      url: null,
      observedAt: ai.capturedAt,
      summary: JSON.stringify({
        ...ai,
        answers: ai.answers.slice(0, 10),
        limitations:
          "Bounded API answer sample, not consumer chats, Google AI Overviews, market share or referral data.",
      }),
    });
  return evidence;
}

const pairResponse = z.object({
  responseAggregationType: z.literal("byPage").optional(),
  rows: z
    .array(
      z.object({
        keys: z.tuple([z.string().max(2000), z.string().url().max(2048)]),
        clicks: z.number().finite().int().nonnegative(),
        impressions: z.number().finite().int().nonnegative(),
        ctr: z.number().finite().min(0).max(1),
        position: z.number().finite().nonnegative(),
      }),
    )
    .max(1000)
    .optional(),
});
export async function collectSearchConsolePairs(
  ownerId: UserId,
  input: SeoReviewInput,
): Promise<SeoEvidence | null> {
  const baseline = input.baseline.searchConsole;
  if (
    !baseline?.source ||
    baseline.source.websiteUrl !== input.source.websiteUrl
  )
    return null;
  try {
    const { querySearchConsoleForOwner } =
      await import("@/lib/search-console/operations");
    const data = pairResponse.parse(
      await querySearchConsoleForOwner(
        ownerId,
        {
          startDate: baseline.startDate,
          endDate: baseline.endDate,
          type: "web",
          dataState: "final",
          dimensions: ["query", "page"],
          aggregationType: "byPage",
          rowLimit: 1000,
          startRow: 0,
        },
        baseline.source,
      ),
    );
    return {
      id: `gsc_pairs_${baseline.syncId}`,
      kind: "search_console",
      title: "Fresh Search Console query and landing-page pairs",
      url: null,
      observedAt: new Date().toISOString(),
      summary: JSON.stringify({
        siteUrl: baseline.siteUrl,
        startDate: baseline.startDate,
        endDate: baseline.endDate,
        aggregation: "byPage",
        searchType: "web",
        dataState: "final",
        returnedRows: data.rows?.length ?? 0,
        limited: (data.rows?.length ?? 0) === 1000,
        rows: (data.rows ?? []).slice(0, 50),
        limitations:
          "Actual joint query/page rows. Anonymization and API top-row limits apply. This fresh read is separate from the older saved property totals. Only first50rows appear in model context. Private evidence, not approved public content.",
      }),
    };
  } catch {
    return null;
  }
}

export function createPublicationVerifier(
  fetchPublic: typeof safePublicFetch = safePublicFetch,
) {
  return async function verifyPublicRevision({
    source,
    revision,
    mergedCommitSha,
    policyVersion,
    intake,
  }: {
    source: SeoSourceSnapshot;
    revision: SeoRevisionResult;
    mergedCommitSha: string;
    policyVersion?: string;
    intake?: SeoIntakeSnapshot;
  }): Promise<SeoPublicationResult> {
    const checks: SeoCheck[] = [];
    const checkedAt = new Date().toISOString();
    if (!/^[a-f0-9]{40}$/.test(mergedCommitSha))
      return {
        verified: false,
        checkedAt,
        checks: [
          {
            id: "merge_identity",
            label: "Merged revision identity",
            status: "failed",
            details:
              "A confirmed merged commit is required before live verification.",
            required: true,
          },
        ],
      };
    const currentPolicy = policyVersion === "pedicule-seo.2";
    const allowUrl = (url: URL) => allowedIntakeUrl(url, source.websiteUrl);
    let llms: string | null = null;
    try {
      const response = await fetchPublic(
        new URL("/llms.txt", source.websiteUrl),
        { maxBytes: 500_000, allowUrl },
      );
      const body = response.body.toString("utf8");
      const good =
        response.status === 200 &&
        sameWebsiteUrl(response.url, source.websiteUrl) &&
        textType(response.headers["content-type"] ?? "") &&
        !/^\s*</.test(body) &&
        body.trim().length > 30;
      if (good) llms = body;
      checks.push({
        id: "llms",
        label: "Live root llms.txt",
        status: good ? "passed" : "failed",
        details: good
          ? "The canonical website returned a readable text index."
          : "The root index did not return usable text with a successful status.",
        required: true,
      });
    } catch {
      checks.push({
        id: "llms",
        label: "Live root llms.txt",
        status: "failed",
        details: "The canonical root index could not be read securely.",
        required: true,
      });
    }
    for (const [index, route] of revision.publicRoutes.entries()) {
      if (
        !safePublicPath(route.htmlPath) ||
        !route.markdownPath ||
        !safePublicPath(route.markdownPath)
      ) {
        checks.push({
          id: `route_${index}`,
          label: "Affected public route",
          status: "failed",
          details:
            "The revision does not provide safe HTML and Markdown destinations.",
          required: true,
        });
        continue;
      }
      const novel = route.expectedTexts.filter(
        (text) =>
          revision.files.some((file) => file.after?.includes(text)) &&
          !revision.files.some((file) => file.before?.includes(text)),
      );
      if (!novel.length)
        checks.push({
          id: `novel_${index}`,
          label: "Distinct revised content",
          status: "not_run",
          details:
            "No distinct new public text marker was recorded for this change. Content availability alone cannot verify that this revision deployed.",
          required: true,
        });
      for (const [format, path] of [
        ["html", route.htmlPath],
        ["markdown", route.markdownPath],
      ] satisfies ["html" | "markdown", string][]) {
        try {
          const response = await fetchPublic(new URL(path, source.websiteUrl), {
            maxBytes: 1_000_000,
            allowUrl,
          });
          const body = response.body.toString("utf8"),
            type = response.headers["content-type"] ?? "";
          const observation = inspectPublicResponse(response);
          const searchable = normalize(
            format === "html"
              ? `${observation.title ?? ""} ${observation.description ?? ""} ${observation.text}`
              : body,
          );
          const good =
            response.status === 200 &&
            sameWebsiteUrl(response.url, source.websiteUrl) &&
            (format === "html"
              ? htmlType(type)
              : textType(type) && !/^\s*</.test(body)) &&
            route.expectedTexts.every((text) =>
              searchable.includes(normalize(text)),
            ) &&
            novel.every((text) => searchable.includes(normalize(text))) &&
            (!currentPolicy ||
              format !== "html" ||
              !/noindex|none/i.test(
                `${response.headers["x-robots-tag"] ?? ""} ${observation.robots ?? ""}`,
              )) &&
            (!currentPolicy ||
              format !== "html" ||
              Boolean(
                observation.canonical &&
                allowedIntakeUrl(
                  new URL(observation.canonical),
                  source.websiteUrl,
                ) &&
                new URL(observation.canonical).pathname.replace(/\/$/, "") ===
                  new URL(response.url).pathname.replace(/\/$/, ""),
              ));
          checks.push({
            id: `${format}_${index}`,
            label: `Live ${format} ${path}`,
            status: good ? "passed" : "failed",
            details: good
              ? `Expected revised content is present at ${response.url}.`
              : `The expected revised ${format} response or text was not verified at ${path}.`,
            required: true,
          });
        } catch {
          checks.push({
            id: `${format}_${index}`,
            label: `Live ${format} ${path}`,
            status: "failed",
            details:
              "The public content could not be read within the network limits.",
            required: true,
          });
        }
      }
      const linked = [
        ...(llms ?? "").matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g),
      ].some((match) => {
        try {
          const url = new URL(match[1], source.websiteUrl);
          return (
            allowedIntakeUrl(url, source.websiteUrl) &&
            url.pathname === route.markdownPath &&
            !url.search &&
            !url.hash
          );
        } catch {
          return false;
        }
      });
      checks.push({
        id: `index_${index}`,
        label: "Root index links the public representation",
        status: linked ? "passed" : "failed",
        details: linked
          ? `The root index includes ${route.markdownPath}.`
          : "The root index did not include the required Markdown representation.",
        required: true,
      });
    }
    if (currentPolicy) {
      const frontier = [
        new URL("/sitemap.xml", source.websiteUrl).href,
        ...(intake?.publicInventory
          .filter((entry) => entry.kind === "sitemap" && entry.status === 200)
          .map((entry) => entry.finalUrl ?? entry.url) ?? []),
      ];
      const visited = new Set<string>(),
        listed = new Set<string>();
      let budget = 2_000_000;
      while (frontier.length && visited.size < 12 && budget > 0) {
        const url = frontier.shift();
        if (!url || visited.has(url) || !allowUrl(new URL(url))) continue;
        visited.add(url);
        try {
          const response = await fetchPublic(url, {
            maxBytes: Math.min(500_000, budget),
            allowUrl,
            timeoutMs: 8000,
          });
          budget -= response.body.length;
          if (
            response.status !== 200 ||
            !allowUrl(new URL(response.url)) ||
            !/^(?:(?:application|text)\/(?:[\w.+-]*\+)?xml|text\/plain)(?:;|$)/i.test(
              response.headers["content-type"] ?? "",
            )
          )
            continue;
          const entries = sitemapLinks(response.body.toString("utf8"));
          if (!entries) continue;
          for (const entry of entries.links) {
            const target = new URL(entry, response.url);
            if (!allowUrl(target) || target.search || target.hash) continue;
            if (entries.index) frontier.push(target.href);
            else listed.add(target.pathname.replace(/\/$/, "") || "/");
          }
        } catch {}
      }
      for (const [index, route] of revision.publicRoutes.entries()) {
        const found = listed.has(route.htmlPath.replace(/\/$/, "") || "/");
        checks.push({
          id: `sitemap_${index}`,
          label: `Live sitemap includes ${route.htmlPath}`,
          status: found ? "passed" : "failed",
          details: found
            ? "A signed-out successful canonical sitemap lists the affected HTML path. This does not establish Google indexing."
            : "The affected HTML path was not found in the bounded canonical sitemap reads.",
          required: true,
        });
      }
      checks.push({
        id: "inventory_scope",
        label: "Verification coverage",
        status: "passed",
        details: `Verified affected routes and their declared revised text. ${intake?.publicInventory.length ?? 0} earlier inventory observations remain historical. Unchanged pages, full render equivalence and indexing are not established by this check.`,
        required: false,
      });
    }
    return {
      verified:
        checks.length > 0 &&
        checks.every((check) => !check.required || check.status === "passed"),
      checkedAt,
      checks,
    };
  };
}
export const verifyPublicRevision = createPublicationVerifier();
