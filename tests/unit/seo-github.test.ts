import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  mock,
  spyOn,
  test,
} from "bun:test";
import { parseUserId, type ConnectionId } from "../../src/lib/domain/ids";
import type {
  SeoDeliveryRemote,
  SeoDeliverySnapshot,
} from "../../src/lib/seo/types";
mock.module("server-only", () => ({}));
const {
  createSeoDraftPullRequest,
  refreshSeoPullRequest,
  seoRevisionDigest,
  gitBlobSha,
  SeoGitHubError,
} = await import("../../src/lib/seo/github");
function parseConnectionId(value: string): ConnectionId {
  const valid = (input: string): input is ConnectionId =>
    /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(
      input,
    );
  if (!valid(value)) throw new Error("Invalid fixture connection");
  return value;
}
const ownerId = parseUserId("seo-github-owner"),
  account = "ca_seo",
  repo = "example/site",
  base = "1".repeat(40),
  baseTree = "2".repeat(40),
  tree = "3".repeat(40),
  commit = "4".repeat(40),
  revisionId = "11111111-2222-4333-8444-555555555555";
const before = "export const answer = 'Old public answer';\n",
  after = "export const answer = 'A useful public answer';\n";
function snapshot(): SeoDeliverySnapshot {
  const files = [{ path: "lib/research/faq.ts", before, after }];
  const digest = seoRevisionDigest(base, files);
  return {
    revisionId,
    reviewId: "22222222-2222-4222-8222-222222222222",
    approvalId: "33333333-3333-4333-8333-333333333333",
    digest,
    createdAt: "2026-12-08T00:00:00.000Z",
    source: {
      websiteUrl: "https://example.com/",
      countryCode: "US",
      languageCode: "en",
      github: {
        connectionId: parseConnectionId("44444444-4444-4444-8444-444444444444"),
        externalAccountId: account,
        connectionRevision: "2026-12-08T00:00:00.000Z",
        repository: repo,
      },
      repository: {
        repository: repo,
        defaultBranch: "main",
        baseSha: base,
        treeSha: baseTree,
        files: [
          {
            path: files[0].path,
            sha: gitBlobSha(before),
            mode: "100644",
            size: Buffer.byteLength(before),
            content: before,
          },
        ],
        truncated: false,
      },
    },
    revision: {
      title: "Improve the public FAQ",
      summary: "Answer the supported editing question.",
      files,
      publicRoutes: [
        {
          htmlPath: "/faq",
          markdownPath: "/faq.md",
          expectedTexts: ["A useful public answer"],
        },
      ],
      limitations: [],
      digest,
      diff: "diff",
      checks: [
        {
          id: "scope",
          label: "Scope",
          status: "passed",
          required: true,
          details: "Scoped",
        },
      ],
      preview: { sourcePath: files[0].path, format: "text", content: after },
    },
  };
}
const emptyRemote = (): SeoDeliveryRemote => ({
  branch: `pedicule/seo-${revisionId}`,
  treeSha: null,
  commitSha: null,
  pullRequestNumber: null,
  pullRequestUrl: null,
  headSha: null,
});
const originalKey = process.env.COMPOSIO_API_KEY,
  originalConfig = process.env.COMPOSIO_GITHUB_AUTH_CONFIG_ID;
let fetchSpy: ReturnType<typeof spyOn<typeof globalThis, "fetch">>;
let operations: { method: string; path: string; body: unknown }[] = [];
let branchHead: string | null = null,
  pull: ReturnType<typeof makePull> | null = null,
  mainHead = base;
let disconnectAfterPull = false,
  changedFile = false;
let checkRuns: { name: string; status: string; conclusion: string | null }[] =
  [];
let writeEvents: string[] = [];
function makePull() {
  return {
    number: 7,
    html_url: `https://github.com/${repo}/pull/7`,
    state: "open",
    draft: true,
    merged: false,
    merged_at: null,
    merge_commit_sha: null,
    body: `<!-- pedicule-seo:${revisionId}:${snapshot().digest} -->`,
    head: {
      ref: `pedicule/seo-${revisionId}`,
      sha: branchHead ?? commit,
      repo: { full_name: repo },
    },
    base: { ref: "main", sha: base, repo: { full_name: repo } },
  };
}
function reply(status: number, data: unknown) {
  return Response.json({ status, data });
}
beforeEach(() => {
  process.env.COMPOSIO_API_KEY = "test-key";
  process.env.COMPOSIO_GITHUB_AUTH_CONFIG_ID = "ac_seo";
  operations = [];
  branchHead = null;
  pull = null;
  mainHead = base;
  disconnectAfterPull = false;
  changedFile = false;
  checkRuns = [];
  writeEvents = [];
  fetchSpy = spyOn(globalThis, "fetch");
  fetchSpy.mockImplementation(
    Object.assign(
      async (
        url: Parameters<typeof fetch>[0],
        init?: Parameters<typeof fetch>[1],
      ) => {
        if (String(url).includes("/connected_accounts/"))
          return Response.json({
            id: account,
            user_id: ownerId,
            auth_config: { id: "ac_seo" },
            toolkit: { slug: "github" },
            status: "ACTIVE",
          });
        const request = JSON.parse(String(init?.body));
        expect(request.connected_account_id).toBe(account);
        expect(request.user_id).toBe(ownerId);
        expect(
          request.endpoint.startsWith(`https://api.github.com/repos/${repo}`),
        ).toBe(true);
        const endpoint = new URL(request.endpoint),
          path = endpoint.pathname.replace(`/repos/${repo}`, "");
        operations.push({ method: request.method, path, body: request.body });
        if (request.method === "POST") writeEvents.push(`mutation:${path}`);
        if (!path)
          return reply(200, {
            full_name: repo,
            default_branch: "main",
            archived: false,
            permissions: { push: true },
          });
        if (path === "/git/ref/heads/main")
          return reply(200, {
            ref: "refs/heads/main",
            object: { sha: mainHead, type: "commit" },
          });
        if (path.startsWith("/git/ref/heads/pedicule/"))
          return branchHead
            ? reply(200, {
                ref: `refs/heads/pedicule/seo-${revisionId}`,
                object: { sha: branchHead, type: "commit" },
              })
            : reply(404, {});
        if (path === "/git/trees" && request.method === "POST")
          return reply(201, { sha: tree });
        if (path === "/git/commits" && request.method === "POST")
          return reply(201, { sha: commit });
        if (path.startsWith("/git/commits/"))
          return reply(200, {
            sha: path.split("/").at(-1),
            tree: { sha: tree },
            parents: [{ sha: base }],
          });
        if (path.startsWith("/compare/"))
          return reply(200, {
            status: "ahead",
            ahead_by: 1,
            behind_by: 0,
            files: [
              {
                filename: "lib/research/faq.ts",
                status: "modified",
                sha: gitBlobSha(changedFile ? "unapproved" : after),
              },
            ],
          });
        if (path === "/git/refs" && request.method === "POST") {
          branchHead = request.body.sha;
          return reply(201, {
            ref: request.body.ref,
            object: { sha: branchHead, type: "commit" },
          });
        }
        if (path === "/pulls" && request.method === "GET")
          return reply(200, pull ? [pull] : []);
        if (path === "/pulls" && request.method === "POST") {
          pull = makePull();
          if (disconnectAfterPull) {
            disconnectAfterPull = false;
            throw new TypeError("Connection lost after acceptance");
          }
          return reply(201, pull);
        }
        if (path === "/pulls/7") return reply(200, pull);
        if (path.endsWith("/status"))
          return reply(200, { state: "pending", total_count: 0 });
        if (path.endsWith("/check-runs"))
          return reply(200, {
            total_count: checkRuns.length,
            check_runs: checkRuns,
          });
        throw Error(
          `Unexpected fixed GitHub operation ${request.method} ${path}`,
        );
      },
      { preconnect: () => {} },
    ),
  );
});
afterEach(() => fetchSpy.mockRestore());
afterAll(() => {
  if (originalKey === undefined) delete process.env.COMPOSIO_API_KEY;
  else process.env.COMPOSIO_API_KEY = originalKey;
  if (originalConfig === undefined)
    delete process.env.COMPOSIO_GITHUB_AUTH_CONFIG_ID;
  else process.env.COMPOSIO_GITHUB_AUTH_CONFIG_ID = originalConfig;
});
function delivery(remote = emptyRemote()) {
  let progress = remote;
  return {
    run: () =>
      createSeoDraftPullRequest({
        ownerId,
        snapshot: snapshot(),
        remote: progress,
        assertCurrent: async () => {},
        onIntent: async () => {
          writeEvents.push("intent");
        },
        onProgress: async (value) => {
          writeEvents.push("receipt");
          progress = value;
        },
      }),
    get: () => progress,
  };
}
describe("approved GitHub delivery", () => {
  test("each external mutation has a persisted intent followed by a confirmed receipt", async () => {
    await delivery().run();
    expect(writeEvents).toEqual([
      "intent",
      "mutation:/git/trees",
      "receipt",
      "intent",
      "mutation:/git/commits",
      "receipt",
      "intent",
      "mutation:/git/refs",
      "receipt",
      "intent",
      "mutation:/pulls",
      "receipt",
    ]);
  });
  test.each([1, 2, 3, 4])(
    "a failed durable intent prevents mutation %i",
    async (stopAt) => {
      let intents = 0;
      await expect(
        createSeoDraftPullRequest({
          ownerId,
          snapshot: snapshot(),
          remote: emptyRemote(),
          assertCurrent: async () => {},
          onIntent: async () => {
            if (++intents === stopAt)
              throw new Error("Intent could not be persisted");
          },
          onProgress: async () => {},
        }),
      ).rejects.toThrow("Intent could not be persisted");
      expect(
        operations.filter((operation) => operation.method === "POST"),
      ).toHaveLength(stopAt - 1);
    },
  );
  test("creates exact scoped bytes and resumes the same branch and draft PR", async () => {
    const task = delivery();
    const result = await task.run();
    expect(result.pullRequestNumber).toBe(7);
    expect(result.headSha).toBe(commit);
    const creation = operations.find(
      (op) => op.path === "/git/trees" && op.method === "POST",
    );
    expect(creation?.body).toEqual({
      base_tree: baseTree,
      tree: [
        {
          path: "lib/research/faq.ts",
          mode: "100644",
          type: "blob",
          content: after,
        },
      ],
    });
    expect(await task.run()).toEqual(result);
    expect(
      operations.filter((op) => op.path === "/pulls" && op.method === "POST"),
    ).toHaveLength(1);
    expect(
      operations.some(
        (op) =>
          op.method === "PATCH" ||
          op.method === "PUT" ||
          op.path.includes("merge"),
      ),
    ).toBe(false);
  });
  test("recovers an accepted PR after an ambiguous transport disconnect", async () => {
    disconnectAfterPull = true;
    const result = await delivery().run();
    expect(result.pullRequestNumber).toBe(7);
    expect(
      operations.filter((op) => op.path === "/pulls" && op.method === "POST"),
    ).toHaveLength(1);
  });
  test("a moved base or withdrawn approval prevents all writes", async () => {
    mainHead = "5".repeat(40);
    await expect(delivery().run()).rejects.toBeInstanceOf(SeoGitHubError);
    expect(operations.every((op) => op.method === "GET")).toBe(true);
    mainHead = base;
    operations = [];
    await expect(
      createSeoDraftPullRequest({
        ownerId,
        snapshot: snapshot(),
        remote: emptyRemote(),
        assertCurrent: async () => {
          throw new Error("approval withdrawn");
        },
        onIntent: async () => {},
        onProgress: async () => {},
      }),
    ).rejects.toThrow("approval withdrawn");
    expect(operations.every((op) => op.method === "GET")).toBe(true);
  });
  test("an unexpected branch or changed file cannot be reused", async () => {
    branchHead = commit;
    changedFile = true;
    await expect(delivery().run()).rejects.toBeInstanceOf(SeoGitHubError);
    expect(operations.every((op) => op.method === "GET")).toBe(true);
  });
  test("a closed PR cannot cause another draft to be created", async () => {
    branchHead = commit;
    pull = makePull();
    pull.state = "closed";
    await expect(delivery().run()).rejects.toBeInstanceOf(SeoGitHubError);
    expect(
      operations.filter((op) => op.path === "/pulls" && op.method === "POST"),
    ).toHaveLength(0);
  });
  test("tampered bytes and failed required checks fail before network writes", async () => {
    const altered = snapshot();
    altered.revision.files[0].after = "unapproved";
    await expect(
      createSeoDraftPullRequest({
        ownerId,
        snapshot: altered,
        remote: emptyRemote(),
        assertCurrent: async () => {},
        onIntent: async () => {},
        onProgress: async () => {},
      }),
    ).rejects.toBeInstanceOf(SeoGitHubError);
    expect(operations).toHaveLength(0);
  });
  test("empty repository CI stays not run rather than passing", async () => {
    const task = delivery();
    const remote = await task.run();
    const state = await refreshSeoPullRequest({
      ownerId,
      snapshot: snapshot(),
      remote,
    });
    expect(state.state).toBe("draft_pr");
    expect(state.checks).toHaveLength(1);
    expect(state.checks[0]?.status).toBe("not_run");
    expect(state.mergedCommitSha).toBeNull();
  });
  test("another app owner cannot use the connected account", async () => {
    await expect(
      createSeoDraftPullRequest({
        ownerId: parseUserId("another-owner"),
        snapshot: snapshot(),
        remote: emptyRemote(),
        assertCurrent: async () => {},
        onIntent: async () => {},
        onProgress: async () => {},
      }),
    ).rejects.toThrow();
    expect(operations).toHaveLength(0);
  });
  test("skipped, neutral and unfinished CI are not reported as passed", async () => {
    const remote = await delivery().run();
    checkRuns = [
      { name: "TypeScript", status: "completed", conclusion: "success" },
      { name: "Skipped build", status: "completed", conclusion: "skipped" },
      { name: "Neutral check", status: "completed", conclusion: "neutral" },
      { name: "Still running", status: "in_progress", conclusion: null },
      { name: "Failed test", status: "completed", conclusion: "failure" },
    ];
    const state = await refreshSeoPullRequest({
      ownerId,
      snapshot: snapshot(),
      remote,
    });
    expect(
      state.checks
        .filter((check) => check.id !== "github-statuses")
        .map((check) => ({ label: check.label, status: check.status })),
    ).toEqual([
      { label: "TypeScript", status: "passed" },
      { label: "Skipped build", status: "not_run" },
      { label: "Neutral check", status: "not_run" },
      { label: "Still running", status: "not_run" },
      { label: "Failed test", status: "failed" },
    ]);
  });
});
