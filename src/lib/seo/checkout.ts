import "server-only";
import { execFile } from "node:child_process";
import { chmod, mkdir, mkdtemp, open, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";
import { createGunzip } from "node:zlib";
import { extract } from "tar-stream";
import { z } from "zod";
import { assertAccount } from "@/lib/composio";
import type { UserId } from "@/lib/domain/ids";
import type { SeoFileChange, SeoSourceSnapshot } from "./types";
import {
  gitBlobSha,
  requestSeoGitHub,
  safeRepositoryPath,
  SeoGitHubError,
} from "./github";
import { safePublicFetch } from "./network";

const exec = promisify(execFile);
export const CHECKOUT_MAX_BYTES = 50_000_000;
export const CHECKOUT_MAX_FILES = 2000;
const archiveSchema = z.object({
  url: z.url(),
  content_type: z.string(),
  size: z.number().int().positive().max(20_000_000),
});
export type SeoCheckout = {
  directory: string;
  fileCount: number;
  bytes: number;
  cleanup: () => Promise<void>;
};
function skipped(path: string) {
  return path
    .split("/")
    .map((part) => part.toLowerCase())
    .some(
      (part) =>
        part === ".git" ||
        part === "node_modules" ||
        part === ".next" ||
        part === ".npmrc" ||
        part === "bunfig.toml" ||
        part.startsWith(".env"),
    );
}
export async function extractSeoArchive(
  bytes: Buffer,
  source: SeoSourceSnapshot["repository"],
): Promise<SeoCheckout> {
  if (bytes.length > 20_000_000 || bytes[0] !== 0x1f || bytes[1] !== 0x8b)
    throw new SeoGitHubError(
      "The repository archive is invalid or too large.",
      "limit",
    );
  const directory = await mkdtemp(join(tmpdir(), "pedicule-seo-"));
  await chmod(directory, 0o700);
  const expected = new Map(source.files.map((file) => [file.path, file]));
  const seen = new Set<string>();
  let root: string | undefined,
    total = 0,
    count = 0;
  const extractor = extract();
  const limiter = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      total += chunk.length;
      callback(
        total > CHECKOUT_MAX_BYTES
          ? new SeoGitHubError(
              "The expanded repository exceeds the checkout limit.",
              "limit",
            )
          : null,
        chunk,
      );
    },
  });
  extractor.on("entry", (header, stream, next) => {
    void (async () => {
      const name = header.name.replace(/\/$/, "");
      if (!safeRepositoryPath(name))
        throw new SeoGitHubError(
          "The repository archive contains an unsafe path.",
        );
      const parts = name.split("/");
      root ??= parts[0];
      if (parts[0] !== root)
        throw new SeoGitHubError(
          "The repository archive has inconsistent roots.",
        );
      const path = parts.slice(1).join("/");
      if (header.type !== "file" && header.type !== "directory")
        throw new SeoGitHubError(
          "Repository symlinks and linked files are not supported.",
        );
      if (!path) {
        if (header.type !== "directory")
          throw new SeoGitHubError(
            "The repository archive has an invalid root.",
          );
        stream.resume();
        next();
        return;
      }
      if (!safeRepositoryPath(path))
        throw new SeoGitHubError(
          "The repository archive contains an unsafe path.",
        );
      if (header.type === "directory" || skipped(path)) {
        stream.resume();
        next();
        return;
      }
      if (++count > CHECKOUT_MAX_FILES || header.size > 5_000_000)
        throw new SeoGitHubError(
          "The repository exceeds the file checkout limit.",
          "limit",
        );
      const target = expected.get(path);
      if (
        !target ||
        !["100644", "100755"].includes(target.mode) ||
        seen.has(path) ||
        target.size !== header.size
      )
        throw new SeoGitHubError(
          "The repository archive differs from its pinned file inventory.",
          "source_changed",
        );
      seen.add(path);
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of stream) {
        const value = Buffer.isBuffer(chunk)
          ? chunk
          : typeof chunk === "string"
            ? Buffer.from(chunk)
            : chunk instanceof Uint8Array
              ? Buffer.from(chunk)
              : null;
        if (!value)
          throw new SeoGitHubError(
            "The repository archive returned invalid bytes.",
          );
        size += value.length;
        if (size > 5_000_000)
          throw new SeoGitHubError(
            "The repository contains a file above the checkout limit.",
            "limit",
          );
        chunks.push(value);
      }
      const content = Buffer.concat(chunks);
      if (content.length !== target.size || gitBlobSha(content) !== target.sha)
        throw new SeoGitHubError(
          "A checkout file differs from its pinned Git blob.",
          "source_changed",
        );
      const destination = resolve(directory, path);
      if (!destination.startsWith(`${directory}${sep}`))
        throw new SeoGitHubError(
          "The repository archive escapes its checkout.",
        );
      await mkdir(dirname(destination), { recursive: true });
      const file = await open(
        destination,
        "wx",
        target.mode === "100755" ? 0o700 : 0o600,
      );
      try {
        await file.writeFile(content);
      } finally {
        await file.close();
      }
      next();
    })().catch((error) =>
      extractor.destroy(
        error instanceof Error
          ? error
          : new Error("Repository extraction failed."),
      ),
    );
  });
  try {
    await pipeline(Readable.from(bytes), createGunzip(), limiter, extractor);
    for (const path of expected.keys())
      if (!skipped(path) && !seen.has(path))
        throw new SeoGitHubError(
          "The repository archive omitted a pinned source file.",
          "source_changed",
        );
    return {
      directory,
      fileCount: count,
      bytes: total,
      cleanup: () => rm(directory, { recursive: true, force: true }),
    };
  } catch (error) {
    await rm(directory, { recursive: true, force: true });
    throw error;
  }
}
export async function materializeSeoCheckout(
  ownerId: UserId,
  source: SeoSourceSnapshot,
): Promise<SeoCheckout> {
  await assertAccount("github", source.github.externalAccountId, ownerId);
  const response = await requestSeoGitHub(ownerId, source.github, {
    kind: "archive",
    sha: source.repository.baseSha,
  });
  const parsed = archiveSchema.safeParse(response?.binaryData);
  if (!parsed.success)
    throw new SeoGitHubError(
      "Composio did not return a bounded downloadable repository archive.",
    );
  const url = new URL(parsed.data.url);
  if (
    url.protocol !== "https:" ||
    !/(^|\.)r2\.cloudflarestorage\.com$|(^|\.)composio\.dev$/.test(url.hostname)
  )
    throw new SeoGitHubError(
      "The repository archive used an unsupported storage host.",
    );
  const download = await safePublicFetch(url.href, {
    maxBytes: 20_000_000,
    maxRedirects: 2,
    timeoutMs: 30_000,
  });
  if (download.status !== 200 || download.body.length !== parsed.data.size)
    throw new SeoGitHubError("The repository archive download was incomplete.");
  return extractSeoArchive(download.body, source.repository);
}
function gitEnvironment(directory: string): NodeJS.ProcessEnv {
  return {
    NODE_ENV: "test",
    PATH: process.env.PATH ?? "/usr/bin:/bin",
    HOME: directory,
    LC_ALL: "C",
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_AUTHOR_NAME: "Pedicule",
    GIT_AUTHOR_EMAIL: "automation@pedicule.local",
    GIT_COMMITTER_NAME: "Pedicule",
    GIT_COMMITTER_EMAIL: "automation@pedicule.local",
    GIT_TERMINAL_PROMPT: "0",
  };
}
export async function checkoutGit(directory: string, args: string[]) {
  const result = await exec(
    "git",
    [
      "-c",
      "core.hooksPath=/dev/null",
      "-c",
      "core.fsmonitor=false",
      "-c",
      "core.autocrlf=false",
      ...args,
    ],
    {
      cwd: directory,
      env: gitEnvironment(directory),
      timeout: 20_000,
      maxBuffer: 500_000,
      encoding: "utf8",
    },
  );
  return result.stdout;
}
export async function applySeoCheckoutChanges(
  directory: string,
  files: SeoFileChange[],
) {
  await checkoutGit(directory, ["init", "--quiet"]);
  await checkoutGit(directory, ["add", "--force", "--all", "--", "."]);
  await checkoutGit(directory, [
    "commit",
    "--no-verify",
    "--quiet",
    "-m",
    "Review baseline",
  ]);
  for (const change of files) {
    if (!safeRepositoryPath(change.path) || skipped(change.path))
      throw new SeoGitHubError("The draft contains an unsafe checkout path.");
    const target = resolve(directory, change.path);
    if (!target.startsWith(`${directory}${sep}`))
      throw new SeoGitHubError("The draft escapes its checkout.");
    let before: string | null = null;
    try {
      before = await readFile(target, "utf8");
    } catch (error) {
      if (!(
        error instanceof Error &&
        "code" in error &&
        error.code === "ENOENT"
      ))
        throw error;
    }
    if (before !== change.before)
      throw new SeoGitHubError(
        "The draft no longer matches its checked source bytes.",
        "source_changed",
      );
    if (change.after === null) await rm(target);
    else {
      await mkdir(dirname(target), { recursive: true });
      await Bun.write(target, change.after);
      if (change.before === null)
        await checkoutGit(directory, [
          "add",
          "--intent-to-add",
          "--force",
          "--",
          change.path,
        ]);
    }
  }
  await checkoutGit(directory, ["diff", "--check"]);
  return checkoutGit(directory, [
    "diff",
    "--no-ext-diff",
    "--no-textconv",
    "--binary",
    "--",
    ...files.map((file) => file.path),
  ]);
}
