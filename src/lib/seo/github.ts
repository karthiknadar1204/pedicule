import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import {
  assertAccount,
  executeGitHubOperation,
  type GitHubOperation,
} from "@/lib/composio";
import type { UserId } from "@/lib/domain/ids";
import type {
  SeoCheck,
  SeoDeliveryRemote,
  SeoDeliverySnapshot,
  SeoGithubIdentity,
  SeoPullRequestState,
  SeoRepositorySnapshot,
  SeoFileChange,
} from "./types";

export class SeoGitHubError extends Error {
  constructor(
    message: string,
    public readonly code:
      | "unavailable"
      | "source_changed"
      | "needs_review"
      | "limit" = "unavailable",
  ) {
    super(message);
  }
}
const shaSchema = z.string().regex(/^[a-f0-9]{40}$/);
const branchSchema = z
  .string()
  .min(1)
  .max(200)
  .refine(
    (value) =>
      !value.startsWith("/") &&
      !value.endsWith("/") &&
      !value.includes("..") &&
      !/[\s~^:?*\[\\\x00-\x1f]|@\{/.test(value),
  );
const repositorySchema = z.object({
  full_name: z.string(),
  default_branch: branchSchema,
  archived: z.boolean(),
  disabled: z.boolean().optional(),
  permissions: z.object({ push: z.boolean().optional() }).optional(),
});
const referenceSchema = z.object({
  ref: z.string(),
  object: z.object({ sha: shaSchema, type: z.literal("commit") }),
});
const commitSchema = z.object({
  sha: shaSchema,
  tree: z.object({ sha: shaSchema }),
  parents: z.array(z.object({ sha: shaSchema })),
});
const treeSchema = z.object({
  sha: shaSchema,
  truncated: z.boolean(),
  tree: z
    .array(
      z.object({
        path: z.string(),
        mode: z.string(),
        type: z.enum(["blob", "tree", "commit"]),
        sha: shaSchema,
        size: z.number().int().nonnegative().optional(),
      }),
    )
    .max(2000),
});
const blobSchema = z.object({
  sha: shaSchema,
  encoding: z.literal("base64"),
  size: z.number().int().nonnegative().max(5_000_000),
  content: z.string().max(7_000_000),
});
const pullSchema = z.object({
  number: z.number().int().positive(),
  html_url: z.url(),
  state: z.enum(["open", "closed"]),
  draft: z.boolean(),
  merged: z.boolean().optional(),
  merged_at: z.string().nullable().optional(),
  merge_commit_sha: shaSchema.nullable().optional(),
  body: z.string().nullable(),
  head: z.object({
    ref: z.string(),
    sha: shaSchema,
    repo: z.object({ full_name: z.string() }).nullable(),
  }),
  base: z.object({
    ref: z.string(),
    sha: shaSchema,
    repo: z.object({ full_name: z.string() }),
  }),
});
const compareSchema = z.object({
  status: z.string(),
  ahead_by: z.number().int(),
  behind_by: z.number().int(),
  files: z
    .array(
      z.object({ filename: z.string(), status: z.string(), sha: shaSchema }),
    )
    .max(300),
});

export function gitBlobSha(content: string | Uint8Array) {
  const bytes =
    typeof content === "string"
      ? Buffer.from(content, "utf8")
      : Buffer.from(content);
  return createHash("sha1")
    .update(`blob ${bytes.length}\0`)
    .update(bytes)
    .digest("hex");
}
export function seoRevisionDigest(baseSha: string, files: SeoFileChange[]) {
  return createHash("sha256")
    .update(
      JSON.stringify({
        baseSha,
        files: [...files]
          .sort((a, b) => a.path.localeCompare(b.path))
          .map(({ path, before, after }) => ({ path, before, after })),
      }),
    )
    .digest("hex");
}
export function safeRepositoryPath(path: string) {
  return (
    path.length > 0 &&
    path.length <= 500 &&
    !path.startsWith("/") &&
    !path.includes("\\") &&
    !/[\x00-\x1f\x7f]/.test(path) &&
    path
      .split("/")
      .every((segment) => segment !== "" && segment !== "." && segment !== "..")
  );
}
function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success)
    throw new SeoGitHubError(
      "GitHub returned an invalid repository response. Try again.",
    );
  return result.data;
}
export async function requestSeoGitHub(
  ownerId: UserId,
  identity: SeoGithubIdentity,
  operation: GitHubOperation,
  allowMissing = false,
) {
  const response = await executeGitHubOperation({
    ownerId,
    accountId: identity.externalAccountId,
    repository: identity.repository,
    operation,
  });
  if (allowMissing && response.status === 404) return null;
  if (response.status < 200 || response.status >= 300)
    throw new SeoGitHubError(
      response.status === 401 || response.status === 403
        ? "GitHub access needs attention. Verify the selected repository in Connections."
        : "GitHub could not complete this operation. Retry to recover its actual state.",
    );
  return response;
}
async function repositoryMetadata(
  ownerId: UserId,
  identity: SeoGithubIdentity,
) {
  const response = await requestSeoGitHub(ownerId, identity, {
    kind: "repository",
  });
  const metadata = parse(repositorySchema, response?.data);
  if (
    metadata.full_name.toLowerCase() !== identity.repository.toLowerCase() ||
    metadata.archived ||
    metadata.disabled
  )
    throw new SeoGitHubError(
      "The selected repository changed or is unavailable. Verify it in Connections.",
      "source_changed",
    );
  return metadata;
}
export async function readSeoRepositoryBlob(
  ownerId: UserId,
  identity: SeoGithubIdentity,
  sha: string,
) {
  const response = await requestSeoGitHub(ownerId, identity, {
    kind: "blob",
    sha: shaSchema.parse(sha),
  });
  const blob = parse(blobSchema, response?.data);
  const normalized = blob.content.replace(/\s/g, "");
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(normalized))
    throw new SeoGitHubError("GitHub returned an invalid file encoding.");
  const bytes = Buffer.from(normalized, "base64");
  if (
    bytes.length !== blob.size ||
    blob.sha !== sha ||
    gitBlobSha(bytes) !== sha
  )
    throw new SeoGitHubError(
      "The repository file did not match its pinned version.",
      "source_changed",
    );
  return bytes;
}
export async function inspectSeoRepository(
  ownerId: UserId,
  identity: SeoGithubIdentity,
): Promise<SeoRepositorySnapshot> {
  await assertAccount("github", identity.externalAccountId, ownerId);
  const metadata = await repositoryMetadata(ownerId, identity);
  const refResponse = await requestSeoGitHub(ownerId, identity, {
    kind: "reference",
    branch: metadata.default_branch,
  });
  const reference = parse(referenceSchema, refResponse?.data);
  const commitResponse = await requestSeoGitHub(ownerId, identity, {
    kind: "commit",
    sha: reference.object.sha,
  });
  const commit = parse(commitSchema, commitResponse?.data);
  const treeResponse = await requestSeoGitHub(ownerId, identity, {
    kind: "tree",
    sha: commit.tree.sha,
  });
  const tree = parse(treeSchema, treeResponse?.data);
  if (
    tree.truncated ||
    tree.tree.some(
      (entry) =>
        !safeRepositoryPath(entry.path) ||
        entry.type === "commit" ||
        entry.mode === "120000",
    )
  )
    throw new SeoGitHubError(
      "This repository is too large or contains unsupported linked files. Choose a repository without submodules or symlinks.",
      "limit",
    );
  if (tree.sha !== commit.tree.sha || commit.sha !== reference.object.sha)
    throw new SeoGitHubError(
      "The repository changed during inspection. Start a new review.",
      "source_changed",
    );
  const files: SeoRepositorySnapshot["files"] = tree.tree
    .filter((entry) => entry.type === "blob")
    .map((entry) => ({
      path: entry.path,
      sha: entry.sha,
      mode: entry.mode,
      size: entry.size ?? 0,
      content: null,
    }));
  const priorities = [
    "package.json",
    "AGENTS.md",
    "README.md",
    "lib/public-content.ts",
    "lib/site-config.ts",
    "lib/public-metadata.ts",
    "lib/markdown/registry.ts",
    "lib/markdown/renderers.ts",
    "lib/markdown/site-files.ts",
    "lib/research/faq.ts",
    "lib/research/editing-options.ts",
    "app/page.tsx",
    "app/faq/page.tsx",
    "app/research/page.tsx",
    "app/sitemap.ts",
    "src/app/page.tsx",
    "public/llms.txt",
  ];
  let bytesRead = 0;
  for (const path of priorities) {
    const file = files.find((entry) => entry.path === path);
    if (!file || file.size > 45_000 || bytesRead + file.size > 220_000)
      continue;
    const bytes = await readSeoRepositoryBlob(ownerId, identity, file.sha);
    try {
      file.content = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      continue;
    }
    bytesRead += bytes.length;
  }
  return {
    repository: metadata.full_name,
    defaultBranch: metadata.default_branch,
    baseSha: reference.object.sha,
    treeSha: tree.sha,
    files,
    truncated: false,
  };
}
function branchFor(revisionId: string) {
  return `pedicule/seo-${z.uuid().parse(revisionId)}`;
}
function marker(snapshot: SeoDeliverySnapshot) {
  return `<!-- pedicule-seo:${snapshot.revisionId}:${snapshot.digest} -->`;
}
function assertRevision(snapshot: SeoDeliverySnapshot) {
  if (
    snapshot.digest !== snapshot.revision.digest ||
    seoRevisionDigest(
      snapshot.source.repository.baseSha,
      snapshot.revision.files,
    ) !== snapshot.digest
  )
    throw new SeoGitHubError(
      "The approved file bytes no longer match this revision. Review it again.",
      "needs_review",
    );
  if (
    !snapshot.revision.checks.length ||
    snapshot.revision.checks.some(
      (check) => check.required && check.status !== "passed",
    )
  )
    throw new SeoGitHubError(
      "Required checks must pass for this exact revision before delivery.",
      "needs_review",
    );
}
async function assertBase(
  ownerId: UserId,
  snapshot: SeoDeliverySnapshot,
  requireWrite: boolean,
) {
  const metadata = await repositoryMetadata(ownerId, snapshot.source.github);
  if (
    metadata.default_branch !== snapshot.source.repository.defaultBranch ||
    (requireWrite && metadata.permissions?.push !== true)
  )
    throw new SeoGitHubError(
      "The repository branch or write access changed. Start a new review.",
      "source_changed",
    );
  const response = await requestSeoGitHub(ownerId, snapshot.source.github, {
    kind: "reference",
    branch: metadata.default_branch,
  });
  if (
    parse(referenceSchema, response?.data).object.sha !==
    snapshot.source.repository.baseSha
  )
    throw new SeoGitHubError(
      "The base branch changed after this draft was checked. Prepare and approve a new revision.",
      "source_changed",
    );
}
async function verifyRemoteCommit(
  ownerId: UserId,
  snapshot: SeoDeliverySnapshot,
  sha: string,
) {
  const identity = snapshot.source.github;
  const commitResponse = await requestSeoGitHub(ownerId, identity, {
    kind: "commit",
    sha,
  });
  const commit = parse(commitSchema, commitResponse?.data);
  if (
    commit.parents.length !== 1 ||
    commit.parents[0]?.sha !== snapshot.source.repository.baseSha
  )
    throw new SeoGitHubError(
      "The draft branch changed outside this revision. Review it again.",
      "needs_review",
    );
  const compareResponse = await requestSeoGitHub(ownerId, identity, {
    kind: "compare",
    base: snapshot.source.repository.baseSha,
    head: sha,
  });
  const comparison = parse(compareSchema, compareResponse?.data);
  const files = snapshot.revision.files;
  if (
    comparison.ahead_by !== 1 ||
    comparison.behind_by !== 0 ||
    comparison.files.length !== files.length
  )
    throw new SeoGitHubError(
      "The remote changes differ from the approved revision.",
      "needs_review",
    );
  for (const file of files) {
    const remote = comparison.files.find(
      (entry) => entry.filename === file.path,
    );
    const expectedStatus =
      file.after === null
        ? "removed"
        : file.before === null
          ? "added"
          : "modified";
    if (
      !remote ||
      remote.status !== expectedStatus ||
      (file.after !== null && remote.sha !== gitBlobSha(file.after))
    )
      throw new SeoGitHubError(
        "The remote file bytes differ from the approved revision.",
        "needs_review",
      );
  }
  return commit.tree.sha;
}
function checkedPull(
  value: unknown,
  snapshot: SeoDeliverySnapshot,
  branch: string,
  headSha: string,
  allowMerged: boolean,
) {
  const pull = parse(pullSchema, value);
  const expected = snapshot.source.repository;
  const url = new URL(pull.html_url);
  if (
    url.protocol !== "https:" ||
    url.hostname !== "github.com" ||
    url.pathname !== `/${expected.repository}/pull/${pull.number}` ||
    pull.head.repo?.full_name.toLowerCase() !==
      expected.repository.toLowerCase() ||
    pull.base.repo.full_name.toLowerCase() !==
      expected.repository.toLowerCase() ||
    pull.head.ref !== branch ||
    pull.base.ref !== expected.defaultBranch ||
    pull.head.sha !== headSha ||
    !pull.body?.includes(marker(snapshot))
  )
    throw new SeoGitHubError(
      "The pull request no longer matches this approved revision.",
      "needs_review",
    );
  if (!allowMerged && (pull.state !== "open" || !pull.draft))
    throw new SeoGitHubError(
      "This pull request was closed or changed. Review its current state before continuing.",
      "needs_review",
    );
  return pull;
}
export async function createSeoDraftPullRequest({
  ownerId,
  snapshot,
  remote,
  assertCurrent,
  onIntent,
  onProgress,
}: {
  ownerId: UserId;
  snapshot: SeoDeliverySnapshot;
  remote: SeoDeliveryRemote;
  assertCurrent: () => Promise<void>;
  onIntent: () => Promise<void>;
  onProgress: (remote: SeoDeliveryRemote) => Promise<void>;
}): Promise<SeoDeliveryRemote> {
  assertRevision(snapshot);
  await assertAccount(
    "github",
    snapshot.source.github.externalAccountId,
    ownerId,
  );
  const branch = branchFor(snapshot.revisionId);
  if (remote.branch && remote.branch !== branch)
    throw new SeoGitHubError(
      "The delivery branch does not match its revision.",
      "needs_review",
    );
  const identity = snapshot.source.github;
  let progress: SeoDeliveryRemote = { ...remote, branch };
  const remember = async (update: Partial<SeoDeliveryRemote>) => {
    progress = { ...progress, ...update };
    await onProgress(progress);
  };
  await assertCurrent();
  await assertBase(ownerId, snapshot, true);
  const existingRef = await requestSeoGitHub(
    ownerId,
    identity,
    { kind: "reference", branch },
    true,
  );
  if (existingRef) {
    const ref = parse(referenceSchema, existingRef.data);
    const treeSha = await verifyRemoteCommit(ownerId, snapshot, ref.object.sha);
    if (remote.commitSha && remote.commitSha !== ref.object.sha)
      throw new SeoGitHubError(
        "The draft branch head changed. Review it again.",
        "needs_review",
      );
    await remember({
      commitSha: ref.object.sha,
      headSha: ref.object.sha,
      treeSha,
    });
  } else {
    if (remote.pullRequestNumber)
      throw new SeoGitHubError(
        "The recorded draft branch was removed. Review it again.",
        "needs_review",
      );
    let treeSha = progress.treeSha;
    if (!treeSha) {
      await assertCurrent();
      await assertBase(ownerId, snapshot, true);
      const entries = snapshot.revision.files.map((file) =>
        file.after === null
          ? {
              path: file.path,
              mode: "100644" as const,
              type: "blob" as const,
              sha: null,
            }
          : {
              path: file.path,
              mode: "100644" as const,
              type: "blob" as const,
              content: file.after,
            },
      );
      await onIntent();
      const response = await requestSeoGitHub(ownerId, identity, {
        kind: "create_tree",
        baseTree: snapshot.source.repository.treeSha,
        entries,
      });
      treeSha = parse(z.object({ sha: shaSchema }), response?.data).sha;
      await remember({ treeSha });
    }
    let commitSha = progress.commitSha;
    if (!commitSha) {
      await assertCurrent();
      await assertBase(ownerId, snapshot, true);
      await onIntent();
      const response = await requestSeoGitHub(ownerId, identity, {
        kind: "create_commit",
        tree: treeSha,
        parent: snapshot.source.repository.baseSha,
        message: `${snapshot.revision.title}\n\n${marker(snapshot)}`,
        date: z.iso.datetime({ offset: true }).parse(snapshot.createdAt),
      });
      commitSha = parse(z.object({ sha: shaSchema }), response?.data).sha;
      await remember({ commitSha });
    }
    const verifiedTree = await verifyRemoteCommit(ownerId, snapshot, commitSha);
    if (verifiedTree !== treeSha)
      throw new SeoGitHubError(
        "The generated commit did not contain the approved tree.",
        "needs_review",
      );
    await assertCurrent();
    await assertBase(ownerId, snapshot, true);
    await onIntent();
    try {
      await requestSeoGitHub(ownerId, identity, {
        kind: "create_reference",
        branch,
        sha: commitSha,
      });
    } catch (error) {
      const recovered = await requestSeoGitHub(
        ownerId,
        identity,
        { kind: "reference", branch },
        true,
      );
      if (
        !recovered ||
        parse(referenceSchema, recovered.data).object.sha !== commitSha
      )
        throw error;
    }
    await remember({ headSha: commitSha });
  }
  const headSha = progress.headSha;
  if (!headSha)
    throw new SeoGitHubError("The draft branch could not be verified.");
  const prior = await requestSeoGitHub(ownerId, identity, {
    kind: "pull_requests",
    branch,
    base: snapshot.source.repository.defaultBranch,
  });
  const pulls = parse(z.array(pullSchema).max(100), prior?.data);
  if (pulls.length > 1)
    throw new SeoGitHubError(
      "Multiple pull requests use this draft branch. Review them in GitHub.",
      "needs_review",
    );
  let pull: ReturnType<typeof checkedPull>;
  if (pulls[0]) pull = checkedPull(pulls[0], snapshot, branch, headSha, false);
  else {
    await assertCurrent();
    await assertBase(ownerId, snapshot, true);
    const body = `${snapshot.revision.summary}\n\n## Validation\n${snapshot.revision.checks.map((check) => `- ${check.label}: ${check.status}. ${check.details}`).join("\n")}\n\nThis draft was approved for the exact file revision. Merge and deployment require the repository owner's review.\n\n${marker(snapshot)}`;
    await onIntent();
    try {
      const response = await requestSeoGitHub(ownerId, identity, {
        kind: "create_pull_request",
        title: snapshot.revision.title,
        body,
        branch,
        base: snapshot.source.repository.defaultBranch,
      });
      pull = checkedPull(response?.data, snapshot, branch, headSha, false);
    } catch (error) {
      const recovered = await requestSeoGitHub(ownerId, identity, {
        kind: "pull_requests",
        branch,
        base: snapshot.source.repository.defaultBranch,
      });
      const candidates = parse(z.array(pullSchema).max(100), recovered?.data);
      if (candidates.length !== 1) throw error;
      pull = checkedPull(candidates[0], snapshot, branch, headSha, false);
    }
  }
  if (pull.base.sha !== snapshot.source.repository.baseSha)
    throw new SeoGitHubError(
      "The base branch changed during delivery. Review the draft against the new base.",
      "source_changed",
    );
  await remember({
    pullRequestNumber: pull.number,
    pullRequestUrl: pull.html_url,
    headSha: pull.head.sha,
  });
  await assertCurrent();
  await assertBase(ownerId, snapshot, true);
  return progress;
}
export async function refreshSeoPullRequest({
  ownerId,
  snapshot,
  remote,
}: {
  ownerId: UserId;
  snapshot: SeoDeliverySnapshot;
  remote: SeoDeliveryRemote;
}): Promise<SeoPullRequestState> {
  assertRevision(snapshot);
  await assertAccount(
    "github",
    snapshot.source.github.externalAccountId,
    ownerId,
  );
  if (!remote.pullRequestNumber || !remote.headSha)
    throw new SeoGitHubError(
      "No verified pull request is recorded for this delivery.",
    );
  const response = await requestSeoGitHub(ownerId, snapshot.source.github, {
    kind: "pull_request",
    number: remote.pullRequestNumber,
  });
  let pull: ReturnType<typeof checkedPull>;
  try {
    pull = checkedPull(
      response?.data,
      snapshot,
      branchFor(snapshot.revisionId),
      remote.headSha,
      true,
    );
  } catch (error) {
    if (error instanceof SeoGitHubError && error.code === "needs_review")
      return {
        state: "needs_review",
        remote,
        checks: [],
        mergedCommitSha: null,
        detail: error.message,
      };
    throw error;
  }
  await verifyRemoteCommit(ownerId, snapshot, pull.head.sha);
  const statusResponse = await requestSeoGitHub(
    ownerId,
    snapshot.source.github,
    { kind: "status", sha: pull.head.sha },
  );
  const checksResponse = await requestSeoGitHub(
    ownerId,
    snapshot.source.github,
    { kind: "checks", sha: pull.head.sha },
  );
  const status = parse(
    z.object({
      state: z.enum(["pending", "success", "failure", "error"]),
      total_count: z.number().int().nonnegative(),
    }),
    statusResponse?.data,
  );
  const checkRuns = parse(
    z.object({
      total_count: z.number().int().nonnegative(),
      check_runs: z
        .array(
          z.object({
            name: z.string(),
            status: z.string(),
            conclusion: z.string().nullable(),
          }),
        )
        .max(100),
    }),
    checksResponse?.data,
  );
  const checks: SeoCheck[] = [];
  checks.push({
    id: "github-statuses",
    label: "Repository commit statuses",
    required: false,
    status:
      status.total_count === 0
        ? "not_run"
        : status.state === "success"
          ? "passed"
          : status.state === "pending"
            ? "not_run"
            : "failed",
    details:
      status.total_count === 0
        ? "No repository commit statuses were reported."
        : `${status.total_count} status checks: ${status.state}.`,
  });
  for (const run of checkRuns.check_runs)
    checks.push({
      id: `github-check-${checks.length}`,
      label: run.name,
      required: false,
      status:
        run.status !== "completed" ||
        run.conclusion === null ||
        run.conclusion === "neutral" ||
        run.conclusion === "skipped"
          ? "not_run"
          : run.conclusion === "success"
            ? "passed"
            : "failed",
      details:
        run.status !== "completed"
          ? "Repository check is still running."
          : `GitHub conclusion: ${run.conclusion ?? "unknown"}.`,
    });
  if (checkRuns.total_count > checkRuns.check_runs.length)
    checks.push({
      id: "github-check-coverage",
      label: "Repository check coverage",
      required: false,
      status: "not_run",
      details:
        "GitHub reported additional checks beyond this bounded response. Review all checks in GitHub.",
    });
  const merged = Boolean(pull.merged || pull.merged_at);
  if (merged)
    return {
      state: "deployment_pending",
      remote: { ...remote, headSha: pull.head.sha },
      checks,
      mergedCommitSha: pull.merge_commit_sha ?? null,
      detail:
        "GitHub confirms this revision was merged. Production deployment and live content still need verification.",
    };
  if (pull.state !== "open" || !pull.draft)
    return {
      state: "needs_review",
      remote,
      checks,
      mergedCommitSha: null,
      detail:
        "The pull request was closed or changed from its draft state. Review it in GitHub.",
    };
  return {
    state: "draft_pr",
    remote,
    checks,
    mergedCommitSha: null,
    detail:
      "This exact revision is still a draft pull request. It has not been published.",
  };
}
