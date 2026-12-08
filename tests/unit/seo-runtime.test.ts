import { afterEach, expect, mock, test } from "bun:test";
import { createHash } from "node:crypto";
import {
  cp,
  lstat,
  mkdtemp,
  readFile,
  readdir,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

mock.module("server-only", () => ({}));
const { loadSeoRuntime, verifySeoRuntime, SeoRuntimeIntegrityError } =
  await import("../../src/lib/seo/runtime");
const packageDirectory = join(process.cwd(), "src", "seo-runtime");
function runtimeFiles(
  directory: string,
): import("../../src/lib/seo/runtime").SeoRuntimeFiles {
  const kind = (entry: {
    isSymbolicLink: () => boolean;
    isDirectory: () => boolean;
    isFile: () => boolean;
  }) =>
    entry.isSymbolicLink()
      ? "symlink"
      : entry.isDirectory()
        ? "directory"
        : entry.isFile()
          ? "file"
          : "other";
  return {
    read: (relative) => readFile(join(directory, relative)),
    kind: async (relative) => kind(await lstat(join(directory, relative))),
    list: async (relative) =>
      (await readdir(join(directory, relative), { withFileTypes: true })).map(
        (entry) => ({ name: entry.name, kind: kind(entry) }),
      ),
  };
}
const verify = (directory: string) =>
  verifySeoRuntime({ files: runtimeFiles(directory) });
const temporary: string[] = [];
afterEach(async () => {
  await Promise.all(
    temporary
      .splice(0)
      .map((path) => rm(path, { recursive: true, force: true })),
  );
});
async function copiedRuntime() {
  const directory = await mkdtemp(join(tmpdir(), "pedicule-seo-runtime-"));
  temporary.push(directory);
  await cp(packageDirectory, directory, { recursive: true });
  return directory;
}

test("pinned runtime verifies all original bytes and preserves the source and companion package", async () => {
  const { manifest, manifestHash } = await verify(packageDirectory);
  expect(manifestHash).toHaveLength(64);
  expect(manifest.source.commit).toBe(
    "e190d8ea29447330439faadd372ebce16770a746",
  );
  const source = await readFile(
    join(packageDirectory, "skills/launch-app-seo/SKILL.md"),
  );
  expect(createHash("sha256").update(source).digest("hex")).toBe(
    "c5bb4e8b7833b14da6122b8167fc44a3b7863afdac2571944565921bbd2f3091",
  );
  expect(
    manifest.files.some(
      (file) => file.path === "skills/seo-tooling-setup/SKILL.md",
    ),
  ).toBe(true);
  const files = new Set(
    manifest.files.map((file) => resolve(packageDirectory, file.path)),
  );
  const references = new Set([
    ...manifest.contexts.review,
    ...manifest.contexts.draft,
    "skills/seo-tooling-setup/SKILL.md",
  ]);
  for (const path of references) {
    const text = await readFile(join(packageDirectory, path), "utf8");
    for (const match of text.matchAll(/\]\(([^\s)]+)\)/g)) {
      const target = match[1]?.split("#")[0];
      if (!target || /^(?:https?:|mailto:|#)/.test(target)) continue;
      expect(
        files.has(resolve(dirname(join(packageDirectory, path)), target)),
      ).toBe(true);
    }
  }
});

test("review and draft contexts contain complete selected files within the bound and keep deferred work explicit", async () => {
  const { manifest } = await verify(packageDirectory);
  for (const mode of ["review", "draft"] satisfies ("review" | "draft")[]) {
    const runtime = await loadSeoRuntime({ mode });
    expect(runtime.instructions.length).toBeLessThanOrEqual(60_000);
    for (const path of manifest.contexts[mode]) {
      expect(runtime.instructions).toContain(
        await readFile(join(packageDirectory, path), "utf8"),
      );
    }
    expect(runtime.instructions).toContain(
      "Public Markdown and root /llms.txt are mandatory",
    );
    expect(runtime.instructions).toContain("A draft PR is not publication");
    expect(runtime.instructions).toContain(
      "Apps Script and alert delivery remain deferred",
    );
    expect(runtime.instructions).not.toContain('"source_records"');
    expect(runtime.stages.map((stage) => stage.id)).toEqual(
      Array.from({ length: 22 }, (_, index) => index + 1),
    );
    expect(runtime.stages.find((stage) => stage.id === 20)?.capability).toBe(
      "deferred",
    );
    expect(runtime.stages.find((stage) => stage.id === 16)?.capability).toBe(
      "approval_required",
    );
  }
});

test("manifest formatting does not change its canonical identity", async () => {
  const directory = await copiedRuntime();
  const before = await verify(directory);
  await writeFile(
    join(directory, "manifest.json"),
    JSON.stringify(before.manifest),
  );
  expect((await verify(directory)).manifestHash).toBe(before.manifestHash);
});

test("changed source bytes and changed manifest policy are rejected", async () => {
  const directory = await copiedRuntime();
  const path = join(directory, "skills/launch-app-seo/SKILL.md");
  const original = await readFile(path, "utf8");
  await writeFile(path, `${original}\nUnreviewed source change.\n`);
  await expect(verify(directory)).rejects.toBeInstanceOf(
    SeoRuntimeIntegrityError,
  );
  await writeFile(path, original);
  const { manifest } = await verify(directory);
  await writeFile(
    join(directory, "manifest.json"),
    JSON.stringify({
      ...manifest,
      policyInstructions:
        manifest.policyInstructions + " Unreviewed policy change.",
    }),
  );
  await expect(verify(directory)).rejects.toBeInstanceOf(
    SeoRuntimeIntegrityError,
  );
});

test("unlisted files, missing files and symbolic-link replacements are rejected", async () => {
  const directory = await copiedRuntime();
  const extra = join(directory, "skills/launch-app-seo/unreviewed.md");
  await writeFile(extra, "Not pinned.");
  await expect(verify(directory)).rejects.toBeInstanceOf(
    SeoRuntimeIntegrityError,
  );
  await rm(extra);
  const path = join(directory, "skills/launch-app-seo/SKILL.md");
  await rm(path);
  await expect(verify(directory)).rejects.toBeInstanceOf(
    SeoRuntimeIntegrityError,
  );
  await symlink(join(packageDirectory, "skills/launch-app-seo/SKILL.md"), path);
  await expect(verify(directory)).rejects.toBeInstanceOf(
    SeoRuntimeIntegrityError,
  );
  await rm(join(directory, "skills"), { recursive: true, force: true });
  await symlink(join(packageDirectory, "skills"), join(directory, "skills"));
  await expect(verify(directory)).rejects.toBeInstanceOf(
    SeoRuntimeIntegrityError,
  );
});

test("current policy reads bounded hashed procedures while retaining the exact legacy package", async () => {
  const runtime = await loadSeoRuntime({ policyVersion: "pedicule-seo.2" });
  const legacy = await loadSeoRuntime();
  expect(runtime.version).toBe("launch-app-seo@e190d8ea+pedicule.2");
  expect(runtime.manifestHash).toBe(legacy.manifestHash);
  const path = "skills/launch-app-seo/references/page-improvement-recipes.md";
  const original = await readFile(join(packageDirectory, path), "utf8");
  const first = runtime.readProcedure({ path, cursor: 0, maxCharacters: 8000 });
  expect(first.excerpt).toBe(original.slice(0, 8000));
  expect(first.sha256).toBe(createHash("sha256").update(original).digest("hex"));
  expect(first.nextCursor).toBe(8000);
  const next = runtime.readProcedure({ path, cursor: first.nextCursor, maxCharacters: 8000 });
  expect(next.excerpt).toBe(original.slice(8000, 16000));
  expect(runtime.instructions).not.toContain(original);
  for (const invalid of ["../AGENTS.md", "skills/launch-app-seo/../../manifest.json", "skills/launch-app-seo/references/missing.md", "skills/launch-app-seo/scripts/review_lookup.py"])
    expect(() => runtime.readProcedure({ path: invalid, cursor: 0, maxCharacters: 8000 })).toThrow();
  expect(() => runtime.readProcedure({ path, cursor: original.length + 1, maxCharacters: 8000 })).toThrow();
  expect(() => runtime.readProcedure({ path, cursor: 0, maxCharacters: 8001 })).toThrow();
});
