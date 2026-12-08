import "server-only";
import { safePublicFetch, publicUrl, type PublicResponse } from "./network";
import { robotsAllow } from "./tools";
import {
  allowedIntakeUrl,
  classifyPublicPath,
  initialSeoRepositoryPaths,
  intakeIdentity,
  normalizeIntakeUrl,
  publicResponseInventory,
  repositoryDependencyDiscovery,
  repositoryPublicLinks,
  repositoryRoutes,
  readableSeoRepositoryPath,
  verifySeoRepositoryFile,
} from "./inventory";
import type {
  SeoIntakeCheckpoint,
  SeoIntakeCoverage,
  SeoIntakeGap,
  SeoIntakeSnapshot,
  SeoIntakeSource,
  SeoPublicInventoryEntry,
  SeoPublicTask,
} from "./intake-types";
import type { SeoSourceSnapshot } from "./types";

export type SeoIntakeLimits = {
  batchPublicRequests: number;
  batchRepositoryReads: number;
  batchMilliseconds: number;
  publicRequests: number;
  publicBytes: number;
  responseBytes: number;
  repositoryReads: number;
  repositoryBytes: number;
  repositoryFileBytes: number;
};
export type SeoIntakeOptions = {
  fetchPublic?: typeof safePublicFetch;
  readRepositoryBlob?: (sha: string) => Promise<Uint8Array>;
  now?: () => Date;
  limits?: Partial<SeoIntakeLimits>;
};
const defaultLimits: SeoIntakeLimits = {
  batchPublicRequests: 8,
  batchRepositoryReads: 8,
  batchMilliseconds: 40_000,
  publicRequests: 200,
  publicBytes: 12_000_000,
  responseBytes: 1_000_000,
  repositoryReads: 150,
  repositoryBytes: 2_000_000,
  repositoryFileBytes: 150_000,
};
const renderingLimitation =
  "Public inspection captures signed-out HTTP text. Browser rendering and mandatory product use were not performed. JavaScript-only content needs a separate browser follow-up.";

function sourceKey(source: SeoIntakeSource) {
  publicUrl(source.websiteUrl);
  if (Boolean(source.github) !== Boolean(source.repository))
    throw new Error(
      "GitHub identity and pinned repository must be supplied together.",
    );
  if (
    source.repository &&
    source.github?.repository.toLowerCase() !==
      source.repository.repository.toLowerCase()
  )
    throw new Error(
      "The pinned repository does not match the selected GitHub identity.",
    );
  return intakeIdentity(
    "intake",
    JSON.stringify({
      websiteUrl: source.websiteUrl,
      countryCode: source.countryCode,
      languageCode: source.languageCode,
      github: source.github
        ? {
            connectionId: source.github.connectionId,
            externalAccountId: source.github.externalAccountId,
            connectionRevision: source.github.connectionRevision,
            repository: source.github.repository,
          }
        : null,
      repository: source.repository
        ? {
            repository: source.repository.repository,
            defaultBranch: source.repository.defaultBranch,
            baseSha: source.repository.baseSha,
            treeSha: source.repository.treeSha,
            truncated: source.repository.truncated,
            files: [...source.repository.files]
              .sort((a, b) => a.path.localeCompare(b.path))
              .map(({ path, sha, mode, size }) => ({ path, sha, mode, size })),
          }
        : null,
    }),
  );
}

function addGap(checkpoint: SeoIntakeCheckpoint, gap: SeoIntakeGap) {
  if (
    !checkpoint.coverage.gaps.some(
      (existing) =>
        existing.target === gap.target &&
        existing.reason === gap.reason &&
        existing.detail === gap.detail,
    )
  )
    checkpoint.coverage.gaps.push(gap);
}

function enqueuePublic(
  checkpoint: SeoIntakeCheckpoint,
  source: SeoIntakeSource,
  task: SeoPublicTask,
) {
  let url: URL;
  try {
    const resolved = new URL(
      task.url,
      task.discoveredFrom.startsWith("http")
        ? task.discoveredFrom
        : source.websiteUrl,
    );
    if (!allowedIntakeUrl(resolved, source.websiteUrl)) {
      addGap(checkpoint, {
        target: task.url,
        reason: "cross_origin",
        detail:
          "The discovered URL is outside the selected website and its exact www alias.",
      });
      return;
    }
    url = normalizeIntakeUrl(
      resolved.href,
      source.websiteUrl,
      checkpoint.canonicalOrigin,
    );
    publicUrl(url);
  } catch {
    addGap(checkpoint, {
      target: task.url,
      reason: "unsupported",
      detail: "The discovered link is not a safe public HTTP URL.",
    });
    return;
  }
  const reason = url.search ? "query" : classifyPublicPath(url.pathname);
  if (reason) {
    addGap(checkpoint, {
      target: url.href,
      reason,
      detail:
        reason === "query"
          ? "Unrecognized query parameters were excluded to avoid search, pagination, filtering and session traps."
          : `The discovered path was classified as ${reason}.`,
    });
    return;
  }
  const key = url.href;
  const normalize = (value: string) =>
    normalizeIntakeUrl(value, source.websiteUrl, checkpoint.canonicalOrigin)
      .href;
  if (
    checkpoint.publicInventory.some(
      (entry) =>
        normalize(entry.url) === key ||
        (entry.finalUrl !== null && normalize(entry.finalUrl) === key),
    ) ||
    checkpoint.frontier.public.some((entry) => normalize(entry.url) === key)
  )
    return;
  checkpoint.frontier.public.push({ ...task, url: key });
}

function refreshCoverage(checkpoint: SeoIntakeCheckpoint) {
  const coverage = checkpoint.coverage;
  coverage.status = checkpoint.status;
  coverage.pendingPublic = checkpoint.frontier.public.length;
  coverage.pendingRepository = checkpoint.frontier.repository.length;
  for (const kind of Object.keys(coverage.formats)) {
    if (
      kind === "html" ||
      kind === "markdown" ||
      kind === "robots" ||
      kind === "sitemap" ||
      kind === "llms" ||
      kind === "unknown"
    )
      coverage.formats[kind] = checkpoint.publicInventory.filter(
        (entry) =>
          entry.kind === kind &&
          entry.outcome === "captured" &&
          entry.status !== null &&
          entry.status >= 200 &&
          entry.status < 300 &&
          entry.text.trim(),
      ).length;
  }
  coverage.complete =
    checkpoint.status === "exhausted" &&
    !coverage.gaps.some(
      (gap) =>
        !["private", "asset", "query", "cross_origin"].includes(gap.reason),
    );
}

export function createSeoIntakeCheckpoint(
  source: SeoIntakeSource,
): SeoIntakeCheckpoint {
  const key = sourceKey(source),
    now = new Date().toISOString();
  const coverage: SeoIntakeCoverage = {
    status: "pending",
    complete: false,
    publicRequests: 0,
    publicBytes: 0,
    repositoryReads: 0,
    repositoryBytes: 0,
    pendingPublic: 0,
    pendingRepository: 0,
    formats: {
      html: 0,
      markdown: 0,
      robots: 0,
      sitemap: 0,
      llms: 0,
      unknown: 0,
    },
    repositoryRoutes: repositoryRoutes(source.repository?.files ?? []),
    gaps: [],
    limitations: [renderingLimitation],
  };
  const checkpoint: SeoIntakeCheckpoint = {
    version: 1,
    sourceKey: key,
    startedAt: now,
    updatedAt: now,
    canonicalOrigin: new URL(source.websiteUrl).origin,
    status: "pending",
    frontier: {
      public: [],
      repository: initialSeoRepositoryPaths(source.repository?.files ?? []),
    },
    publicInventory: [],
    capturedRepositoryFiles: [],
    repositoryAttempts: [],
    robots: { state: "pending", text: "" },
    evidence: [],
    coverage,
  };
  for (const [path, kind] of [
    ["/robots.txt", "robots"],
    [source.websiteUrl, "html"],
    ["/sitemap.xml", "sitemap"],
    ["/sitemap_index.xml", "sitemap"],
    ["/llms.txt", "llms"],
    ["/index.md", "markdown"],
  ] satisfies [string, SeoPublicTask["kind"]][])
    enqueuePublic(checkpoint, source, {
      url: new URL(path, source.websiteUrl).href,
      kind,
      discoveredFrom: source.websiteUrl,
    });
  for (const route of coverage.repositoryRoutes) {
    if (route.kind === "dynamic")
      addGap(checkpoint, {
        target: route.path,
        reason: "dynamic",
        detail: `Dynamic route ${route.repositoryPath} needs concrete public URLs from sitemaps, links or its content registry.`,
      });
    else
      enqueuePublic(checkpoint, source, {
        url: new URL(route.path, source.websiteUrl).href,
        kind: "html",
        discoveredFrom: `repository:${route.repositoryPath}`,
      });
  }
  if (source.repository?.truncated)
    addGap(checkpoint, {
      target: source.repository.repository,
      reason: "tree_truncated",
      detail:
        "The pinned repository tree is truncated. Repository discovery cannot establish complete coverage.",
    });
  refreshCoverage(checkpoint);
  return checkpoint;
}

export async function collectSeoIntakeBatch({
  source,
  checkpoint: previous,
  options = {},
}: {
  source: SeoIntakeSource;
  checkpoint: SeoIntakeCheckpoint;
  options?: SeoIntakeOptions;
}): Promise<SeoIntakeCheckpoint> {
  if (previous.version !== 1 || previous.sourceKey !== sourceKey(source))
    throw new Error(
      "The intake checkpoint belongs to a different frozen source.",
    );
  const checkpoint = structuredClone(previous);
  const limits = { ...defaultLimits, ...options.limits };
  for (const value of Object.values(limits))
    if (!Number.isSafeInteger(value) || value <= 0)
      throw new Error("Intake limits must be positive safe integers.");
  const clock = options.now ?? (() => new Date());
  const deadline = Date.now() + Math.min(55_000, limits.batchMilliseconds);
  const fetchPublic = options.fetchPublic ?? safePublicFetch;
  checkpoint.coverage.gaps = checkpoint.coverage.gaps.filter(
    (gap) => gap.reason !== "budget" && gap.reason !== "parity",
  );
  let publicReads = 0,
    repositoryReads = 0,
    limited = false;

  while (
    checkpoint.frontier.public.length &&
    publicReads < limits.batchPublicRequests &&
    Date.now() < deadline
  ) {
    const task = checkpoint.frontier.public[0];
    if (
      checkpoint.coverage.publicRequests >= limits.publicRequests ||
      checkpoint.coverage.publicBytes >= limits.publicBytes
    ) {
      limited = true;
      addGap(checkpoint, {
        target: "public",
        reason: "budget",
        detail:
          "The cumulative public request or byte budget was reached. Pending URLs remain in the checkpoint and can resume with larger explicit limits.",
      });
      break;
    }
    if (task.kind !== "robots" && checkpoint.robots.state === "unavailable") {
      limited = true;
      addGap(checkpoint, {
        target: task.url,
        reason: "robots",
        detail:
          "The robots policy was unavailable. Further public requests were withheld.",
      });
      break;
    }
    checkpoint.frontier.public.shift();
    task.url = normalizeIntakeUrl(
      task.url,
      source.websiteUrl,
      checkpoint.canonicalOrigin,
    ).href;
    if (
      checkpoint.publicInventory.some(
        (entry) =>
          normalizeIntakeUrl(
            entry.url,
            source.websiteUrl,
            checkpoint.canonicalOrigin,
          ).href === task.url ||
          (entry.finalUrl &&
            normalizeIntakeUrl(
              entry.finalUrl,
              source.websiteUrl,
              checkpoint.canonicalOrigin,
            ).href === task.url),
      )
    )
      continue;
    if (
      task.kind !== "robots" &&
      !robotsAllow(checkpoint.robots.text, new URL(task.url).pathname)
    ) {
      const observedAt = clock().toISOString();
      checkpoint.publicInventory.push({
        ...task,
        finalUrl: null,
        outcome: "skipped",
        status: null,
        contentType: null,
        bytes: 0,
        title: null,
        description: null,
        canonical: null,
        indexControls: [],
        headings: [],
        text: "",
        textTruncated: false,
        links: [],
        linksTruncated: false,
        javascriptShell: false,
        detail: "The robots policy disallows this path.",
        observedAt,
      });
      addGap(checkpoint, {
        target: task.url,
        reason: "robots",
        detail: "The robots policy disallows this path.",
      });
      continue;
    }
    publicReads++;
    checkpoint.coverage.publicRequests++;
    let received: PublicResponse | null = null;
    try {
      const fetchOptions = {
        maxBytes: Math.min(
          limits.responseBytes,
          limits.publicBytes - checkpoint.coverage.publicBytes,
        ),
        timeoutMs: Math.max(1, Math.min(10_000, deadline - Date.now())),
        allowUrl: (url: URL) => allowedIntakeUrl(url, source.websiteUrl),
      };
      const response = await fetchPublic(task.url, fetchOptions);
      received = response;
      if (!allowedIntakeUrl(response.url, source.websiteUrl))
        throw new Error(
          "The response redirected outside the selected website.",
        );
      checkpoint.coverage.publicBytes += response.body.length;
      if (response.body.length > fetchOptions.maxBytes)
        throw new Error("The response exceeded the declared byte limit.");
      const observedAt = clock().toISOString();
      const observation = publicResponseInventory(task, response, observedAt);
      checkpoint.publicInventory.push(observation);
      if (
        response.status >= 200 &&
        response.status < 300 &&
        (task.kind === "robots" ||
          new URL(task.url).pathname === new URL(source.websiteUrl).pathname)
      )
        checkpoint.canonicalOrigin = new URL(response.url).origin;
      if (task.kind === "robots") {
        checkpoint.robots =
          response.status >= 200 &&
          response.status < 300 &&
          observation.kind === "robots" &&
          !observation.textTruncated
            ? { state: "available", text: observation.text }
            : response.status === 404 || response.status === 410
              ? { state: "absent", text: "" }
              : { state: "unavailable", text: "" };
      }
      checkpoint.evidence.push({
        id: intakeIdentity("website", task.url),
        kind: "website",
        title: observation.title ?? new URL(task.url).pathname,
        url: response.url,
        observedAt,
        summary: JSON.stringify(observation),
      });
      if (
        response.status < 200 ||
        response.status >= 300 ||
        (!observation.text.trim() && task.kind !== "robots") ||
        observation.outcome !== "captured"
      )
        addGap(checkpoint, {
          target: task.url,
          reason:
            observation.outcome === "skipped" ? "unsupported" : "response",
          detail: `The actual response was HTTP ${response.status}, ${observation.contentType || "no MIME type"}, ${response.body.length} bytes. It does not establish usable public content.`,
        });
      if (observation.textTruncated || observation.linksTruncated)
        addGap(checkpoint, {
          target: task.url,
          reason: "unsupported",
          detail:
            "Stored extracted text or links are an explicitly truncated excerpt of the response.",
        });
      if (
        ["robots", "sitemap", "llms", "markdown"].includes(task.kind) &&
        task.kind !== observation.kind
      )
        addGap(checkpoint, {
          target: task.url,
          reason: "unsupported",
          detail: `The requested ${task.kind} document returned a ${observation.kind} representation.`,
        });
      if (observation.javascriptShell)
        addGap(checkpoint, {
          target: task.url,
          reason: "rendering",
          detail:
            "The response resembles a JavaScript application shell. Browser rendering is required to establish its visible content.",
        });
      if (
        observation.outcome === "captured" &&
        response.status >= 200 &&
        response.status < 300
      ) {
        for (const link of observation.links)
          enqueuePublic(checkpoint, source, {
            url: link,
            kind: /\.xml(?:$|\?)/i.test(link)
              ? "sitemap"
              : /\.md(?:$|\?)/i.test(link)
                ? "markdown"
                : "unknown",
            discoveredFrom: response.url,
          });
        if (observation.canonical)
          enqueuePublic(checkpoint, source, {
            url: observation.canonical,
            kind: "html",
            discoveredFrom: response.url,
          });
        if (
          observation.kind === "html" &&
          task.kind !== "markdown" &&
          !/\.md$/i.test(new URL(response.url).pathname)
        ) {
          const path = new URL(response.url).pathname;
          enqueuePublic(checkpoint, source, {
            url: new URL(
              path === "/" ? "/index.md" : `${path.replace(/\/$/, "")}.md`,
              response.url,
            ).href,
            kind: "markdown",
            discoveredFrom: response.url,
          });
        }
      }
    } catch (error) {
      const detail =
        error instanceof Error
          ? error.message
          : "The public response could not be inspected.";
      if (task.kind === "robots")
        checkpoint.robots = { state: "unavailable", text: "" };
      const failed: SeoPublicInventoryEntry = {
        ...task,
        finalUrl: received?.url ?? null,
        outcome: "failed",
        status: received?.status ?? null,
        contentType: received?.headers["content-type"] ?? null,
        bytes: received?.body.length ?? 0,
        title: null,
        description: null,
        canonical: null,
        indexControls: [],
        headings: [],
        text: "",
        textTruncated: false,
        links: [],
        linksTruncated: false,
        javascriptShell: false,
        detail,
        observedAt: clock().toISOString(),
      };
      checkpoint.publicInventory.push(failed);
      if (received)
        checkpoint.evidence.push({
          id: intakeIdentity("website", task.url),
          kind: "website",
          title: new URL(task.url).pathname,
          url: task.url,
          observedAt: failed.observedAt,
          summary: JSON.stringify(failed),
        });
      addGap(checkpoint, { target: task.url, reason: "response", detail });
    }
  }

  while (
    checkpoint.frontier.repository.length &&
    repositoryReads < limits.batchRepositoryReads &&
    Date.now() < deadline
  ) {
    const path = checkpoint.frontier.repository[0];
    const file = source.repository?.files.find((entry) => entry.path === path);
    if (!file || checkpoint.repositoryAttempts.includes(path)) {
      checkpoint.frontier.repository.shift();
      continue;
    }
    if (
      file.size > limits.repositoryFileBytes ||
      checkpoint.coverage.repositoryBytes + file.size >
        limits.repositoryBytes ||
      checkpoint.coverage.repositoryReads >= limits.repositoryReads
    ) {
      limited = true;
      addGap(checkpoint, {
        target: path,
        reason: "budget",
        detail:
          "A pinned file exceeds the current per-file, aggregate byte or repository read budget. The path remains pending for explicit continuation with larger limits.",
      });
      break;
    }
    if (file.content === null && !options.readRepositoryBlob) {
      limited = true;
      addGap(checkpoint, {
        target: path,
        reason: "budget",
        detail:
          "A pinned repository blob reader was not supplied. Pending paths remain available for a connected continuation.",
      });
      break;
    }
    checkpoint.frontier.repository.shift();
    checkpoint.repositoryAttempts.push(path);
    repositoryReads++;
    checkpoint.coverage.repositoryReads++;
    try {
      const bytes =
        file.content !== null
          ? Buffer.from(file.content, "utf8")
          : await options.readRepositoryBlob?.(file.sha);
      if (!bytes)
        throw new Error("The pinned blob reader did not return file bytes.");
      checkpoint.coverage.repositoryBytes += bytes.byteLength;
      if (
        bytes.byteLength > limits.repositoryFileBytes ||
        checkpoint.coverage.repositoryBytes > limits.repositoryBytes
      )
        throw new Error(
          "The pinned blob reader exceeded the explicit file or aggregate byte budget.",
        );
      const captured = verifySeoRepositoryFile(file, bytes);
      checkpoint.capturedRepositoryFiles.push(captured);
      const observedAt = clock().toISOString();
      checkpoint.evidence.push({
        id: intakeIdentity(
          "repository",
          `${source.repository?.baseSha}:${path}`,
        ),
        kind: "repository",
        title: path,
        url: `https://github.com/${source.repository?.repository}/blob/${source.repository?.baseSha}/${path.split("/").map(encodeURIComponent).join("/")}`,
        observedAt,
        summary: `Verified pinned Git blob ${file.sha}, ${file.size} bytes. Full source is retained in capturedRepositoryFiles.\n${captured.content?.slice(0, 16_000)}${(captured.content?.length ?? 0) > 16_000 ? "\n[Evidence excerpt truncated. Full verified file is retained.]" : ""}`,
      });
      const capturedByPath = new Map(
        checkpoint.capturedRepositoryFiles.map((entry) => [entry.path, entry]),
      );
      const availableFiles = (source.repository?.files ?? []).map(
        (entry) => capturedByPath.get(entry.path) ?? entry,
      );
      const dependencySources = /(?:^|\/)tsconfig\.json$/.test(path)
        ? checkpoint.capturedRepositoryFiles
        : [captured];
      for (const dependencySource of dependencySources) {
        const imports = repositoryDependencyDiscovery(
          dependencySource,
          availableFiles,
        );
        const gapPrefix = `${dependencySource.path}:`;
        checkpoint.coverage.gaps = checkpoint.coverage.gaps.filter(
          (gap) =>
            !(
              gap.reason === "unsupported" &&
              gap.target.startsWith(gapPrefix) &&
              !imports.unresolved.includes(gap.target.slice(gapPrefix.length))
            ),
        );
        for (const dependency of imports.paths)
          if (
            !checkpoint.repositoryAttempts.includes(dependency) &&
            !checkpoint.frontier.repository.includes(dependency)
          )
            checkpoint.frontier.repository.push(dependency);
        for (const specifier of imports.unresolved)
          addGap(checkpoint, {
            target: `${dependencySource.path}:${specifier}`,
            reason: "unsupported",
            detail:
              "A static local import could not be resolved to a permitted file in the frozen tree. Computed imports and runtime-generated routes are not executed.",
          });
      }
      for (const link of repositoryPublicLinks(captured))
        enqueuePublic(checkpoint, source, {
          url: new URL(link, source.websiteUrl).href,
          kind: /\.md$/.test(link) ? "markdown" : "unknown",
          discoveredFrom: `repository:${path}`,
        });
    } catch (error) {
      addGap(checkpoint, {
        target: path,
        reason: "repository_read",
        detail:
          error instanceof Error
            ? error.message
            : "The pinned repository file could not be verified.",
      });
    }
  }
  checkpoint.status = limited
    ? "limited"
    : checkpoint.frontier.public.length || checkpoint.frontier.repository.length
      ? "paused"
      : "exhausted";
  checkpoint.updatedAt = clock().toISOString();
  refreshCoverage(checkpoint);
  return checkpoint;
}

export function snapshotSeoIntake(
  source: SeoIntakeSource,
  checkpoint: SeoIntakeCheckpoint,
): SeoIntakeSnapshot {
  if (checkpoint.sourceKey !== sourceKey(source))
    throw new Error(
      "The intake checkpoint belongs to a different frozen source.",
    );
  const snapshot = structuredClone({
    version: checkpoint.version,
    sourceKey: checkpoint.sourceKey,
    startedAt: checkpoint.startedAt,
    updatedAt: checkpoint.updatedAt,
    canonicalOrigin: checkpoint.canonicalOrigin,
    coverage: checkpoint.coverage,
    publicInventory: checkpoint.publicInventory,
    capturedRepositoryFiles: checkpoint.capturedRepositoryFiles,
    evidence: checkpoint.evidence,
  });
  const html = snapshot.publicInventory.filter(
    (entry) =>
      entry.kind === "html" && entry.status === 200 && entry.text.trim(),
  );
  for (const page of html) {
    const path = new URL(page.finalUrl ?? page.url).pathname;
    const markdownPath =
      path === "/" ? "/index.md" : `${path.replace(/\/$/, "")}.md`;
    const markdown = snapshot.publicInventory.find(
      (entry) =>
        new URL(entry.finalUrl ?? entry.url).pathname === markdownPath &&
        entry.kind === "markdown" &&
        entry.status === 200 &&
        entry.text.trim(),
    );
    if (!markdown)
      snapshot.coverage.gaps.push({
        target: path,
        reason: "parity",
        detail: `No usable signed-out Markdown representation was captured at ${markdownPath}.`,
      });
    else {
      const comparable = (value: string) =>
        value
          .toLowerCase()
          .replace(/[^\p{L}\p{N}\s]/gu, "")
          .replace(/\s+/g, " ")
          .trim();
      const markers = page.headings
        .slice(0, 3)
        .map(comparable)
        .filter((value) => value.length >= 12);
      if (markers.some((marker) => !comparable(markdown.text).includes(marker)))
        snapshot.coverage.gaps.push({
          target: markdownPath,
          reason: "parity",
          detail:
            "The captured Markdown did not contain the corresponding page's leading public headings. Full content parity needs review.",
        });
      const llms = snapshot.publicInventory.find(
        (entry) => entry.kind === "llms" && entry.status === 200,
      );
      if (
        !llms?.links.some((link) => {
          try {
            return (
              new URL(link, llms.finalUrl ?? llms.url).pathname === markdownPath
            );
          } catch {
            return false;
          }
        })
      )
        snapshot.coverage.gaps.push({
          target: markdownPath,
          reason: "parity",
          detail:
            "The captured root llms.txt did not link this Markdown representation.",
        });
    }
    const sitemaps = snapshot.publicInventory.filter(
      (entry) =>
        entry.kind === "sitemap" &&
        entry.outcome === "captured" &&
        entry.status === 200,
    );
    if (
      !sitemaps.some((entry) =>
        entry.links.some((link) => {
          try {
            return new URL(link, entry.finalUrl ?? entry.url).pathname === path;
          } catch {
            return false;
          }
        }),
      )
    )
      snapshot.coverage.gaps.push({
        target: path,
        reason: "parity",
        detail: "No captured successful sitemap listed this public HTML path.",
      });
  }
  if (snapshot.coverage.gaps.some((gap) => gap.reason === "parity"))
    snapshot.coverage.complete = false;
  return snapshot;
}

export function hydrateSeoReviewSource(
  source: SeoIntakeSource,
  snapshot: SeoIntakeSnapshot,
): SeoSourceSnapshot {
  if (snapshot.sourceKey !== sourceKey(source))
    throw new Error(
      "The intake snapshot belongs to a different frozen source.",
    );
  if (!source.github || !source.repository)
    throw new Error(
      "Connect and pin a website repository before preparing a repository-backed SEO review.",
    );
  const captured = new Map<string, string>();
  for (const file of snapshot.capturedRepositoryFiles) {
    const pinned = source.repository.files.find(
      (entry) => entry.path === file.path,
    );
    if (
      !pinned ||
      pinned.sha !== file.sha ||
      pinned.mode !== file.mode ||
      pinned.size !== file.size ||
      file.content === null ||
      captured.has(file.path)
    )
      throw new Error(
        "Captured repository files do not match the original pinned tree.",
      );
    const verified = verifySeoRepositoryFile(
      pinned,
      Buffer.from(file.content, "utf8"),
    );
    if (verified.content === null)
      throw new Error("A verified repository file has no content.");
    captured.set(file.path, verified.content);
  }
  return {
    websiteUrl: source.websiteUrl,
    countryCode: source.countryCode,
    languageCode: source.languageCode,
    github: { ...source.github },
    repository: {
      ...source.repository,
      files: source.repository.files.map((file) => {
        const content = captured.get(file.path) ?? file.content;
        return {
          ...file,
          content:
            !readableSeoRepositoryPath(file.path) || content === null
              ? null
              : verifySeoRepositoryFile(file, Buffer.from(content, "utf8"))
                  .content,
        };
      }),
    },
  };
}
