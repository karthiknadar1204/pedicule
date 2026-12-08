import "server-only";
import { createHash } from "node:crypto";
import { lstat, readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";

const hashSchema = z.string().regex(/^[a-f0-9]{64}$/);
const packagePath = z
  .string()
  .regex(
    /^skills\/(launch-app-seo|seo-tooling-setup)\/(?:[A-Za-z0-9_.-]+\/)*[A-Za-z0-9_.-]+$/,
  )
  .refine(
    (value) => !value.split("/").some((part) => part === "." || part === ".."),
  );
const contextSchema = z.array(packagePath).min(1).max(10);
const manifestSchema = z
  .object({
    schemaVersion: z.literal(1),
    version: z.literal("launch-app-seo@e190d8ea+pedicule.1"),
    source: z
      .object({
        repository: z.literal("karthiknadar1204/Backend_Notes"),
        commit: z.literal("e190d8ea29447330439faadd372ebce16770a746"),
        paths: z.tuple([
          z.literal(".agents/skills/launch-app-seo"),
          z.literal(".agents/skills/seo-tooling-setup"),
        ]),
      })
      .strict(),
    adapterVersion: z.literal("composio-reporting.1"),
    policyVersion: z.literal("pedicule-seo.1"),
    policyInstructions: z.string().min(100).max(4000),
    limits: z
      .object({
        maxContextCharacters: z.literal(60_000),
        executeBundledScripts: z.literal(false),
        newPaidServicesBudgetUsd: z.literal(0),
        advertisingBudgetUsd: z.literal(0),
      })
      .strict(),
    contexts: z
      .object({ review: contextSchema, draft: contextSchema })
      .strict(),
    archivePolicy: z.string().min(1),
    stages: z
      .array(
        z
          .object({
            id: z.number().int().min(1).max(22),
            name: z.string().min(1),
            capability: z.enum([
              "review",
              "draft",
              "approval_required",
              "conditional",
              "deferred",
            ]),
            scope: z.string().min(1),
          })
          .strict(),
      )
      .length(22)
      .refine((stages) =>
        stages.every((stage, index) => stage.id === index + 1),
      ),
    files: z
      .array(
        z
          .object({
            path: packagePath,
            sha256: hashSchema,
            bytes: z.number().int().positive(),
          })
          .strict(),
      )
      .min(1),
  })
  .strict()
  .refine((manifest) => {
    const paths = manifest.files.map((file) => file.path);
    return (
      paths.every(
        (path, index) => index === 0 || (paths[index - 1] ?? "") < path,
      ) &&
      Object.values(manifest.contexts).every(
        (context) =>
          new Set(context).size === context.length &&
          context.every((path) => paths.includes(path)),
      )
    );
  });

export const SEO_RUNTIME_MANIFEST_HASH =
  "547274fe6154e91968d151b09326e5efe7f737294abaa083568458da36d6824c";
export type SeoRuntimeMode = "review" | "draft";
export type SeoRuntimeStage = z.infer<typeof manifestSchema>["stages"][number];
export class SeoRuntimeIntegrityError extends Error {}

type JsonValue =
  null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
function canonicalJson(value: JsonValue): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  return `{${Object.keys(value)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`)
    .join(",")}}`;
}

async function packageFiles(
  directory: string,
  relative = "skills",
): Promise<string[]> {
  const entries = await readdir(join(directory, relative), {
    withFileTypes: true,
  });
  const files: string[] = [];
  for (const entry of entries) {
    const path = `${relative}/${entry.name}`;
    if (entry.isSymbolicLink())
      throw new SeoRuntimeIntegrityError(
        "The pinned SEO runtime cannot contain symbolic links.",
      );
    if (entry.isDirectory())
      files.push(...(await packageFiles(directory, path)));
    else if (entry.isFile()) files.push(path);
    else
      throw new SeoRuntimeIntegrityError(
        "The pinned SEO runtime contains an unsupported file type.",
      );
  }
  return files.sort();
}

async function readVerifiedRuntime(directory: string) {
  const manifestFile = join(directory, "manifest.json");
  if (!(await lstat(manifestFile)).isFile())
    throw new SeoRuntimeIntegrityError(
      "The pinned SEO manifest must be a regular file.",
    );
  const manifest = manifestSchema.parse(
    JSON.parse(await readFile(manifestFile, "utf8")),
  );
  const manifestHash = createHash("sha256")
    .update(canonicalJson(manifest))
    .digest("hex");
  if (manifestHash !== SEO_RUNTIME_MANIFEST_HASH)
    throw new SeoRuntimeIntegrityError("The pinned SEO manifest has changed.");
  const paths = await packageFiles(directory);
  if (
    paths.length !== manifest.files.length ||
    paths.some((path, index) => path !== manifest.files[index]?.path)
  )
    throw new SeoRuntimeIntegrityError(
      "The pinned SEO runtime file inventory has changed.",
    );
  const contents = new Map(
    await Promise.all(
      manifest.files.map(async (file) => {
        const data = await readFile(join(directory, file.path));
        if (
          data.byteLength !== file.bytes ||
          createHash("sha256").update(data).digest("hex") !== file.sha256
        )
          throw new SeoRuntimeIntegrityError(
            `The pinned SEO source has changed: ${file.path}`,
          );
        return [file.path, data.toString("utf8")] satisfies [string, string];
      }),
    ),
  );
  return { manifest, manifestHash, contents };
}

export async function verifySeoRuntime({ directory }: { directory: string }) {
  const { manifest, manifestHash } = await readVerifiedRuntime(directory);
  return { manifest, manifestHash };
}

export async function loadSeoRuntime({
  mode = "review",
}: { mode?: SeoRuntimeMode } = {}) {
  const { manifest, manifestHash, contents } = await readVerifiedRuntime(
    join(process.cwd(), "src", "seo-runtime"),
  );
  const sources = manifest.contexts[mode].map((path) => {
    const content = contents.get(path);
    if (content === undefined)
      throw new SeoRuntimeIntegrityError(
        "A selected SEO instruction source is missing.",
      );
    return `## Pinned source: ${path}\n\n${content}`;
  });
  const instructions = `# Pedicule runtime policy\n\n${manifest.policyInstructions}\n\n${manifest.archivePolicy}\n\n${sources.join("\n\n")}`;
  if (instructions.length > manifest.limits.maxContextCharacters)
    throw new SeoRuntimeIntegrityError(
      "The selected SEO instructions exceed the runtime context limit.",
    );
  return {
    version: manifest.version,
    manifestHash,
    instructions,
    stages: manifest.stages,
  };
}
