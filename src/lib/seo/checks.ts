import "server-only";
import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import ts from "typescript";
import { z } from "zod";
import type { UserId } from "@/lib/domain/ids";
import type {
  SeoCheck,
  SeoDraft,
  SeoFileChange,
  SeoPreview,
  SeoRevisionInput,
  SeoRevisionResult,
} from "./types";
import {
  gitBlobSha,
  safeRepositoryPath,
  seoRevisionDigest,
  SeoGitHubError,
} from "./github";
import {
  applySeoCheckoutChanges,
  checkoutGit,
  materializeSeoCheckout,
} from "./checkout";
import { safePublicPath } from "./prompt";

const exec = promisify(execFile);
const privateSegments =
  /^(api|auth|billing|db|drizzle|migrations?|workers?|queue|webhooks?|middleware|proxy|sign-in|sign-up|login|register|dashboard|settings|account|result|create|uploads?|node_modules|\.git|\.github)$/i;
export function isSeoWritePath(path: string) {
  if (
    !safeRepositoryPath(path) ||
    path
      .split("/")
      .some(
        (part) =>
          privateSegments.test(part) ||
          part.startsWith(".") ||
          /[\[\]]/.test(part) ||
          part === "(app)" ||
          part === "(auth)",
      )
  )
    return false;
  if (
    /^(?:src\/)?public\/(?!.*\.(?:js|mjs|cjs|jsx|ts|tsx)$).+\.(?:md|txt|html|json)$/.test(
      path,
    )
  )
    return true;
  if (/^(?:src\/)?content\/.+\.(?:md|mdx|json)$/.test(path)) return true;
  if (
    /^(?:src\/)?lib\/(?:public-content|public-metadata|site-config)\.tsx?$/.test(
      path,
    )
  )
    return true;
  if (
    /^(?:src\/)?lib\/(?:research|markdown)\/[a-zA-Z0-9/_-]+\.tsx?$/.test(path)
  )
    return true;
  return /^(?:src\/)?app\/(?:sitemap\.ts|(?:(?:[a-zA-Z0-9_-]+|\(marketing\)|\(public\))\/)*page\.tsx|(?:llms(?:-full)?\.txt|robots\.txt|ai\.txt)\/route\.ts)$/.test(
    path,
  );
}
const protectedGlobals = new Set([
  "process",
  "globalThis",
  "global",
  "window",
  "self",
  "document",
  "localStorage",
  "sessionStorage",
]);
function sourceSyntax(path: string, content: string) {
  const result = ts.transpileModule(content, {
    fileName: path,
    compilerOptions: {
      target: ts.ScriptTarget.ESNext,
      module: ts.ModuleKind.ESNext,
      jsx: ts.JsxEmit.Preserve,
      noResolve: true,
      noLib: true,
    },
    reportDiagnostics: true,
  });
  if (
    result.diagnostics?.some(
      (item) => item.category === ts.DiagnosticCategory.Error,
    )
  )
    throw new SeoGitHubError(
      "The draft contains invalid source syntax. Request a corrected revision.",
    );
  return ts.createSourceFile(
    path,
    content,
    ts.ScriptTarget.Latest,
    true,
    path.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
}
function executableSignatures(source: ts.SourceFile) {
  const printer = ts.createPrinter({ removeComments: true });
  const print = (node: ts.Node) =>
    printer.printNode(ts.EmitHint.Unspecified, node, source);
  const signatures = new Map<string, number>();
  const record = (value: string) =>
    signatures.set(value, (signatures.get(value) ?? 0) + 1);
  const globalRoot = (node: ts.Expression): boolean => {
    if (ts.isIdentifier(node)) return protectedGlobals.has(node.text);
    return (
      (ts.isPropertyAccessExpression(node) ||
        ts.isElementAccessExpression(node)) &&
      globalRoot(node.expression)
    );
  };
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node)) {
      const target = node.expression;
      const callee =
        ts.isPropertyAccessExpression(target) &&
        ts.isArrayLiteralExpression(target.expression)
          ? `array.${target.name.text}`
          : print(target);
      record(`call:${callee}(${node.arguments.map(print).join(",")})`);
    } else if (
      ts.isNewExpression(node) ||
      ts.isTaggedTemplateExpression(node) ||
      ts.isImportDeclaration(node) ||
      ts.isImportEqualsDeclaration(node) ||
      (ts.isExportDeclaration(node) && node.moduleSpecifier) ||
      ts.isDecorator(node) ||
      ((ts.isPropertyAccessExpression(node) ||
        ts.isElementAccessExpression(node)) &&
        globalRoot(node)) ||
      (ts.isIdentifier(node) && protectedGlobals.has(node.text))
    )
      record(`${node.kind}:${print(node)}`);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return signatures;
}
function changedSensitiveBehavior(before: ts.SourceFile, after: ts.SourceFile) {
  const original = executableSignatures(before);
  for (const [signature, count] of executableSignatures(after))
    if (count > (original.get(signature) ?? 0)) return true;
  return false;
}
export function validateSeoDraft(
  input: SeoRevisionInput,
  draft: SeoDraft,
): SeoCheck[] {
  const recommendation = input.result.recommendation;
  if (recommendation.kind !== "change")
    throw new SeoGitHubError(
      "This review does not recommend a repository change.",
      "needs_review",
    );
  if (input.factsVersion < 1 || !input.facts.length)
    throw new SeoGitHubError(
      "Confirm the public product facts before preparing a draft.",
      "needs_review",
    );
  if (!draft.files.length || draft.files.length > 8)
    throw new SeoGitHubError(
      "A draft must contain between one and eight scoped file changes.",
      "limit",
    );
  const paths = new Set<string>();
  let size = 0;
  for (const file of draft.files) {
    if (
      paths.has(file.path) ||
      !isSeoWritePath(file.path) ||
      !recommendation.brief.writeScope.includes(file.path)
    )
      throw new SeoGitHubError(
        "The draft changed a file outside its reviewed public content scope.",
        "needs_review",
      );
    paths.add(file.path);
    if (
      file.before === file.after ||
      (file.before === null && file.after === null)
    )
      throw new SeoGitHubError("The draft contains an empty file change.");
    if (
      (file.before !== null && file.before.includes("\0")) ||
      (file.after !== null && file.after.includes("\0"))
    )
      throw new SeoGitHubError("The draft contains binary file content.");
    const original = input.review.source.repository.files.find(
      (entry) => entry.path === file.path,
    );
    if (
      file.before === null
        ? Boolean(original)
        : !original ||
          original.mode !== "100644" ||
          gitBlobSha(file.before) !== original.sha
    )
      throw new SeoGitHubError(
        "The draft's original bytes do not match the reviewed repository.",
        "source_changed",
      );
    if (
      file.after === null &&
      /(?:llms(?:-full)?\.txt|markdown\/registry|markdown\/site-files)/.test(
        file.path,
      )
    )
      throw new SeoGitHubError(
        "Required public representations cannot be removed.",
        "needs_review",
      );
    const bytes = Buffer.byteLength(file.after ?? "");
    size += bytes;
    if (bytes > 60_000 || size > 180_000)
      throw new SeoGitHubError(
        "This draft exceeds the public content review size limit.",
        "limit",
      );
    if (file.after !== null && /\.(?:ts|tsx|js|jsx|mdx)$/.test(file.path)) {
      const beforeSource = sourceSyntax(file.path, file.before ?? ""),
        afterSource = sourceSyntax(file.path, file.after);
      if (changedSensitiveBehavior(beforeSource, afterSource))
        throw new SeoGitHubError(
          "The draft introduced executable behavior outside a public content edit.",
          "needs_review",
        );
    }
  }
  if (!draft.publicRoutes.length || draft.publicRoutes.length > 8)
    throw new SeoGitHubError(
      "List the affected public HTML and Markdown routes before review.",
      "needs_review",
    );
  const inventory = [
    ...input.review.source.repository.files.map((file) => file.path),
    ...draft.files
      .filter((file) => file.after !== null)
      .map((file) => file.path),
  ];
  const hasLlms = inventory.some((path) =>
    /^(?:src\/)?(?:public\/llms\.txt|app\/llms\.txt\/route\.ts)$/.test(path),
  );
  if (!hasLlms)
    throw new SeoGitHubError(
      "The draft is missing the required root llms.txt representation.",
      "needs_review",
    );
  for (const route of draft.publicRoutes) {
    if (
      !safePublicPath(route.htmlPath) ||
      !route.markdownPath ||
      !safePublicPath(route.markdownPath) ||
      !route.markdownPath.endsWith(".md") ||
      route.htmlPath === route.markdownPath ||
      !route.expectedTexts.length ||
      route.expectedTexts.some((text) => !text.trim() || text.length > 1000)
    )
      throw new SeoGitHubError(
        "Each affected public page needs a Markdown counterpart and verifiable public text.",
        "needs_review",
      );
  }
  return [
    {
      id: "scope",
      label: "Reviewed public file scope",
      status: "passed",
      required: true,
      details: `${draft.files.length} file changes stay inside the reviewed public content scope.`,
    },
    {
      id: "base-bytes",
      label: "Pinned source bytes",
      status: "passed",
      required: true,
      details:
        "Every original file matches the frozen Git blob. New files are absent from that baseline.",
    },
    {
      id: "syntax",
      label: "Source syntax",
      status: "passed",
      required: true,
      details:
        "Changed TypeScript and JSX parse without executing repository code.",
    },
    {
      id: "public-inventory",
      label: "HTML, Markdown and llms.txt inventory",
      status: "passed",
      required: true,
      details:
        "Affected routes declare Markdown counterparts and the repository contains a root llms.txt producer. Live response parity is verified after publication.",
    },
  ];
}
export function previewSeoDraft(files: SeoFileChange[]): SeoPreview {
  const chosen =
    files.find((file) => file.after !== null && file.path.endsWith(".md")) ??
    files.find((file) => file.after !== null && file.path.endsWith(".html")) ??
    files.find((file) => file.after !== null) ??
    files[0];
  if (!chosen) throw new SeoGitHubError("There is no file to preview.");
  return {
    sourcePath: chosen.path,
    format: chosen.path.endsWith(".md")
      ? "markdown"
      : chosen.path.endsWith(".html")
        ? "html"
        : "text",
    content: chosen.after ?? chosen.before ?? "",
  };
}
const packageSchema = z.object({
  scripts: z.record(z.string(), z.string()).optional(),
  dependencies: z.record(z.string(), z.string()).optional(),
  devDependencies: z.record(z.string(), z.string()).optional(),
  optionalDependencies: z.record(z.string(), z.string()).optional(),
  overrides: z.unknown().optional(),
  workspaces: z.unknown().optional(),
});
const lockSchema = z.object({
  lockfileVersion: z.number().int().min(2),
  packages: z.record(
    z.string(),
    z
      .object({
        resolved: z.string().optional(),
        integrity: z.string().optional(),
        link: z.boolean().optional(),
      })
      .passthrough(),
  ),
});
export function validateSeoInstallPolicy(manifest: unknown, lock: unknown) {
  const pkg = packageSchema.parse(manifest),
    pinned = lockSchema.parse(lock);
  if (pkg.workspaces || pkg.overrides)
    throw new SeoGitHubError(
      "This check runner does not support workspace or override installs yet.",
    );
  for (const value of Object.values({
    ...pkg.dependencies,
    ...pkg.devDependencies,
    ...pkg.optionalDependencies,
  }))
    if (
      /^(?:https?:|git|ssh:|file:|link:|workspace:|\/|\.)/.test(value) ||
      (/^[a-zA-Z][a-zA-Z\d+.-]*:/.test(value) && !value.startsWith("npm:"))
    )
      throw new SeoGitHubError(
        "Repository checks require registry-only dependencies.",
      );
  for (const [path, pkg] of Object.entries(pinned.packages)) {
    if (!path) continue;
    if (pkg.link || !pkg.resolved || !pkg.integrity)
      throw new SeoGitHubError(
        "Repository checks require a complete integrity-pinned npm lock.",
      );
    let url: URL;
    try {
      url = new URL(pkg.resolved);
    } catch {
      throw new SeoGitHubError(
        "The repository lock uses an unsupported dependency source.",
      );
    }
    if (
      url.protocol !== "https:" ||
      url.hostname !== "registry.npmjs.org" ||
      url.port ||
      url.username ||
      url.password
    )
      throw new SeoGitHubError(
        "Repository checks only download locked packages from the public npm registry.",
      );
  }
  return pkg;
}
function dockerEnvironment(): NodeJS.ProcessEnv {
  const environment: NodeJS.ProcessEnv = {
    NODE_ENV: process.env.NODE_ENV ?? "production",
    PATH: process.env.PATH ?? "/usr/local/bin:/usr/bin:/bin",
    HOME: process.env.HOME,
    DOCKER_HOST: process.env.DOCKER_HOST,
    DOCKER_CONTEXT: process.env.DOCKER_CONTEXT,
  };
  return environment;
}
export function seoContainerArgs(
  directory: string,
  image: string,
  name: string,
  install: boolean,
  command: string[],
) {
  const uid = process.getuid?.() ?? 1000,
    gid = process.getgid?.() ?? 1000;
  if (uid === 0)
    throw new SeoGitHubError(
      "Run the isolated check worker as a non-root operating system user.",
    );
  return [
    "run",
    "--rm",
    "--pull=never",
    "--name",
    name,
    "--init",
    "--read-only",
    "--cap-drop=ALL",
    "--security-opt=no-new-privileges",
    "--pids-limit=256",
    "--memory=2g",
    "--cpus=2",
    "--user",
    `${uid}:${gid}`,
    "--network",
    install ? "bridge" : "none",
    "--tmpfs",
    install ? "/tmp:rw,nosuid,nodev,size=1g" : "/tmp:rw,nosuid,nodev,size=256m",
    "--mount",
    `type=bind,source=${directory},target=/workspace`,
    "--workdir",
    "/workspace",
    "--env",
    "HOME=/tmp",
    "--env",
    "CI=1",
    "--env",
    "NEXT_TELEMETRY_DISABLED=1",
    image,
    "timeout",
    "--signal=KILL",
    "300",
    ...command,
  ];
}
async function dockerCommand(
  directory: string,
  image: string,
  install: boolean,
  command: string[],
) {
  const name = `pedicule-seo-${randomUUID()}`;
  try {
    const result = await exec(
      "docker",
      seoContainerArgs(directory, image, name, install, command),
      {
        env: dockerEnvironment(),
        timeout: 315_000,
        maxBuffer: 160_000,
        encoding: "utf8",
      },
    );
    return { passed: true, output: result.stdout.slice(-2500) };
  } catch (error) {
    const output =
      error instanceof Error &&
      "stdout" in error &&
      typeof error.stdout === "string"
        ? error.stdout
        : "";
    const stderr =
      error instanceof Error &&
      "stderr" in error &&
      typeof error.stderr === "string"
        ? error.stderr
        : "";
    return {
      passed: false,
      output:
        `${output}\n${stderr}`.slice(-2500) ||
        "The isolated command failed or exceeded its limits.",
    };
  } finally {
    await exec("docker", ["rm", "--force", name], {
      env: dockerEnvironment(),
      timeout: 10_000,
      maxBuffer: 10_000,
    }).catch(() => {});
  }
}
export function seoRepositoryCommandStatus(result: {
  passed: boolean;
  output: string;
}): SeoCheck["status"] {
  if (result.passed) return "passed";
  return /Failed to load SWC binary for|next\/font: error:\s+Failed to fetch [^\n]+ from Google Fonts/.test(
    result.output,
  )
    ? "not_run"
    : "failed";
}
async function repositoryChecks(directory: string): Promise<SeoCheck[]> {
  let image: string;
  try {
    const result = await exec(
      "docker",
      ["image", "inspect", "node:22-bookworm-slim", "--format", "{{.Id}}"],
      {
        env: dockerEnvironment(),
        timeout: 10_000,
        maxBuffer: 1000,
        encoding: "utf8",
      },
    );
    image = z
      .string()
      .regex(/^sha256:[a-f0-9]{64}$/)
      .parse(result.stdout.trim());
  } catch {
    return [
      {
        id: "repository-runner",
        label: "Isolated repository checks",
        status: "not_run",
        required: false,
        details:
          "A local Node22 Docker image is unavailable. The draft can be reviewed, but repository build and tests still need to run in CI.",
      },
    ];
  }
  let manifest: unknown, lock: unknown;
  try {
    manifest = JSON.parse(
      await readFile(join(directory, "package.json"), "utf8"),
    );
    lock = JSON.parse(
      await readFile(join(directory, "package-lock.json"), "utf8"),
    );
  } catch {
    return [
      {
        id: "repository-runner",
        label: "Isolated repository checks",
        status: "not_run",
        required: false,
        details:
          "This runner currently requires package.json and an npm lockfile. Review the repository's own CI before merging.",
      },
    ];
  }
  let pkg: z.infer<typeof packageSchema>;
  try {
    pkg = validateSeoInstallPolicy(manifest, lock);
  } catch {
    return [
      {
        id: "dependency-policy",
        label: "Dependency isolation policy",
        status: "not_run",
        required: false,
        details:
          "The dependency source is outside this runner's registry-only policy. Repository checks must run in the site's own trusted CI.",
      },
    ];
  }
  const install = await dockerCommand(directory, image, true, [
    "npm",
    "ci",
    "--ignore-scripts",
    "--no-audit",
    "--no-fund",
    "--registry=https://registry.npmjs.org",
  ]);
  const checks: SeoCheck[] = [
    {
      id: "dependency-install",
      label: "Pinned dependency install",
      status: install.passed ? "passed" : "failed",
      required: false,
      details: `Isolated image ${image}. Lifecycle scripts disabled. ${install.passed ? "Pinned npm dependencies installed." : install.output}`,
    },
  ];
  if (!install.passed) return checks;
  const hasTypeScript = Boolean(
    pkg.devDependencies?.typescript || pkg.dependencies?.typescript,
  );
  const hasNext = Boolean(pkg.dependencies?.next || pkg.devDependencies?.next);
  const routeTypes =
    hasTypeScript && hasNext
      ? await dockerCommand(directory, image, false, [
          "node",
          "node_modules/next/dist/bin/next",
          "typegen",
        ])
      : null;
  if (routeTypes)
    checks.push({
      id: "route-types",
      label: "Next.js route types",
      status: seoRepositoryCommandStatus(routeTypes),
      required: false,
      details: `Network disabled. ${routeTypes.passed ? "Generated route types before TypeScript validation." : routeTypes.output}`,
    });
  const commands: { id: string; label: string; command: string[] }[] = [];
  if (hasTypeScript && routeTypes && !routeTypes.passed)
    checks.push({
      id: "typecheck",
      label: "Repository TypeScript",
      status: "not_run",
      required: false,
      details:
        "Next.js route type generation did not complete. Run the site's trusted CI with its required build dependencies before merging.",
    });
  else if (hasTypeScript)
    commands.push({
      id: "typecheck",
      label: "Repository TypeScript",
      command: [
        "node",
        "node_modules/typescript/bin/tsc",
        "--noEmit",
        "--incremental",
        "false",
      ],
    });
  if (pkg.scripts?.test === "vitest run")
    commands.push({
      id: "tests",
      label: "Repository tests",
      command: ["node", "node_modules/vitest/vitest.mjs", "run"],
    });
  if (pkg.scripts?.build === "next build")
    commands.push({
      id: "build",
      label: "Repository production build",
      command: ["node", "node_modules/next/dist/bin/next", "build"],
    });
  for (const item of commands) {
    if (
      item.id === "build" &&
      routeTypes &&
      !routeTypes.passed &&
      seoRepositoryCommandStatus(routeTypes) === "not_run"
    ) {
      checks.push({
        id: item.id,
        label: item.label,
        status: "not_run",
        required: false,
        details:
          "A required Next.js build prerequisite is unavailable in this isolated runner. Network access remains disabled; run the production build in the site's trusted CI.",
      });
      continue;
    }
    const result = await dockerCommand(directory, image, false, item.command);
    checks.push({
      id: item.id,
      label: item.label,
      status: seoRepositoryCommandStatus(result),
      required: false,
      details: `Network disabled. ${result.passed ? "Command completed successfully." : result.output}`,
    });
  }
  if (!commands.length)
    checks.push({
      id: "repository-commands",
      label: "Repository checks",
      status: "not_run",
      required: false,
      details:
        "This repository's scripts do not match the supported fixed Next.js/TypeScript/Vitest commands. Use its trusted CI.",
    });
  return checks;
}
export async function checkSeoRevision({
  ownerId,
  input,
  draft,
}: {
  ownerId: UserId;
  input: SeoRevisionInput;
  draft: SeoDraft;
}): Promise<SeoRevisionResult> {
  const checks = validateSeoDraft(input, draft);
  const checkout = await materializeSeoCheckout(ownerId, input.review.source);
  try {
    const diff = await applySeoCheckoutChanges(checkout.directory, draft.files);
    checks.push({
      id: "diff",
      label: "Actual isolated diff",
      status: "passed",
      required: true,
      details:
        "Git checked the actual patch for whitespace errors against the pinned checkout.",
    });
    checks.push(...(await repositoryChecks(checkout.directory)));
    const changed = (
      await checkoutGit(checkout.directory, [
        "diff",
        "--name-only",
        "--no-ext-diff",
        "--no-textconv",
      ])
    )
      .trim()
      .split("\n")
      .filter(Boolean)
      .sort();
    if (
      JSON.stringify(changed) !==
      JSON.stringify(draft.files.map((file) => file.path).sort())
    )
      throw new SeoGitHubError(
        "Repository checks modified files outside the approved patch. Request another revision.",
        "needs_review",
      );
    for (const file of draft.files)
      if (
        file.after !== null &&
        (await readFile(join(checkout.directory, file.path), "utf8")) !==
          file.after
      )
        throw new SeoGitHubError(
          "Repository checks changed the drafted file bytes. Request another revision.",
          "needs_review",
        );
    checks.push({
      id: "patch-integrity",
      label: "Patch bytes after checks",
      status: "passed",
      required: true,
      details:
        "The reviewed file bytes and paths were unchanged by repository checks.",
    });
    return {
      ...draft,
      digest: seoRevisionDigest(
        input.review.source.repository.baseSha,
        draft.files,
      ),
      diff,
      checks,
      preview: previewSeoDraft(draft.files),
    };
  } finally {
    await checkout.cleanup();
  }
}
