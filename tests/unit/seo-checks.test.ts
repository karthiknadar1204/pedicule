import { expect, mock, test } from "bun:test";
import { access, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { pack, type Header } from "tar-stream";
import type { ConnectionId } from "../../src/lib/domain/ids";
import type {
  SeoDraft,
  SeoRepositorySnapshot,
  SeoRevisionInput,
} from "../../src/lib/seo/types";

mock.module("server-only", () => ({}));
const { extractSeoArchive, applySeoCheckoutChanges } =
  await import("../../src/lib/seo/checkout");
const { gitBlobSha, SeoGitHubError } = await import("../../src/lib/seo/github");
const {
  validateSeoDraft,
  validateSeoInstallPolicy,
  seoContainerArgs,
  seoRepositoryCommandStatus,
} = await import("../../src/lib/seo/checks");

function connectionId(value: string): ConnectionId {
  const valid = (input: string): input is ConnectionId =>
    /^[a-f0-9-]{36}$/.test(input);
  if (!valid(value)) throw new Error("Invalid connection fixture");
  return value;
}
function inventory(contents: Record<string, string>): SeoRepositorySnapshot {
  return {
    repository: "example/site",
    defaultBranch: "main",
    baseSha: "1".repeat(40),
    treeSha: "2".repeat(40),
    truncated: false,
    files: Object.entries(contents).map(([path, content]) => ({
      path,
      content,
      size: Buffer.byteLength(content),
      sha: gitBlobSha(content),
      mode: "100644",
    })),
  };
}
async function archive(
  entries: {
    name: string;
    content?: string;
    type?: Header["type"];
    linkname?: string;
  }[],
) {
  const stream = pack(),
    chunks: Buffer[] = [];
  const collected = (async () => {
    for await (const chunk of stream) {
      if (!Buffer.isBuffer(chunk))
        throw new Error("Invalid archive fixture bytes");
      chunks.push(chunk);
    }
    return gzipSync(Buffer.concat(chunks));
  })();
  for (const entry of entries) {
    const content = entry.content ?? "";
    await new Promise<void>((resolve, reject) =>
      stream.entry(
        {
          name: entry.name,
          type: entry.type ?? "file",
          linkname: entry.linkname,
          size: Buffer.byteLength(content),
        },
        content,
        (error) => (error ? reject(error) : resolve()),
      ),
    );
  }
  stream.finalize();
  return collected;
}
const before = "export const answer = 'Original supported answer';\n";
function revisionInput(source = before): SeoRevisionInput {
  return {
    reviewId: "33333333-3333-4333-8333-333333333333",
    number: 1,
    factsVersion: 1,
    facts: [{ id: "fact", text: "A supported fact", evidenceIds: ["source"] }],
    instructions: "",
    review: {
      source: {
        websiteUrl: "https://example.com/",
        countryCode: "US",
        languageCode: "en",
        github: {
          connectionId: connectionId("44444444-4444-4444-8444-444444444444"),
          externalAccountId: "ca_fixture",
          connectionRevision: "2026-12-08T00:00:00.000Z",
          repository: "example/site",
        },
        repository: inventory({
          "lib/research/faq.ts": source,
          "app/llms.txt/route.ts":
            'import { registry } from "@/lib/markdown/registry"; export const body = registry;\n',
          "app/sitemap.ts":
            'import { registry } from "@/lib/markdown/registry"; export default function sitemap() { return registry; }\n',
          "app/faq/page.tsx":
            'import { answer } from "@/lib/research/faq"; export default function Page() { return <p>{answer}</p>; }\n',
          "lib/markdown/registry.ts":
            'import { answer } from "@/lib/research/faq"; export const registry = { path: "/faq", markdownPath: "/faq.md", answer };\n',
        }),
      },
      skill: { version: "fixture", manifestHash: "1".repeat(64) },
      baseline: { monitoring: null, searchConsole: null },
    },
    result: {
      facts: [],
      evidence: [],
      stages: [],
      recommendation: {
        kind: "change",
        title: "Improve the answer",
        summary: "Make the public answer useful",
        evidenceIds: ["source"],
        limitations: [],
        brief: {
          action: "improve",
          targetUrl: "https://example.com/faq",
          buyerNeed: "Answer a customer question",
          contribution: "Supported explanation",
          writeScope: ["lib/research/faq.ts"],
          publicRoutes: [
            {
              htmlPath: "/faq",
              markdownPath: "/faq.md",
              expectedTexts: ["Useful supported answer"],
            },
          ],
          verification: [],
          preEditQuestions: [],
        },
      },
    },
  };
}
function draft(source = before): SeoDraft {
  return {
    title: "Improve answer",
    summary: "Supported change",
    files: [
      {
        path: "lib/research/faq.ts",
        before: source,
        after: source.replace("Original", "Useful"),
      },
    ],
    publicRoutes: [
      {
        htmlPath: "/faq",
        markdownPath: "/faq.md",
        expectedTexts: ["Useful supported answer"],
      },
    ],
    limitations: [],
  };
}

test("a pinned archive extracts exact bytes, omits environment/install secrets and cleans up", async () => {
  const contents = {
    "lib/research/faq.ts": before,
    ".env.local": "PRIVATE_FIXTURE=never-copy\n",
    ".npmrc": "//registry.npmjs.org/:_authToken=fixture\n",
    ".GIT/config": "[core]\nrepositoryformatversion = 0\n",
    ".ENV.local": "PRIVATE_FIXTURE=never-copy\n",
  };
  const bytes = await archive(
    Object.entries(contents).map(([path, content]) => ({
      name: `site-sha/${path}`,
      content,
    })),
  );
  const checkout = await extractSeoArchive(bytes, inventory(contents));
  try {
    expect(
      await readFile(join(checkout.directory, "lib/research/faq.ts"), "utf8"),
    ).toBe(before);
    await expect(
      access(join(checkout.directory, ".env.local")),
    ).rejects.toThrow();
    await expect(access(join(checkout.directory, ".npmrc"))).rejects.toThrow();
    await expect(
      access(join(checkout.directory, ".GIT/config")),
    ).rejects.toThrow();
    await expect(
      access(join(checkout.directory, ".ENV.local")),
    ).rejects.toThrow();
    expect(checkout.fileCount).toBe(1);
  } finally {
    await checkout.cleanup();
  }
  await expect(access(checkout.directory)).rejects.toThrow();
});

test("archive traversal, links, inconsistent roots, duplicate files and unexpected bytes are rejected", async () => {
  const cases = [
    [{ name: "site/../escaped", content: before }],
    [{ name: "site/link", type: "symlink" as const, linkname: "/etc/passwd" }],
    [
      {
        name: "site/link",
        type: "link" as const,
        linkname: "site/lib/research/faq.ts",
      },
    ],
    [
      { name: "site/lib/research/faq.ts", content: before },
      { name: "other/extra", content: "extra" },
    ],
    [
      { name: "site/lib/research/faq.ts", content: before },
      { name: "site/lib/research/faq.ts", content: before },
    ],
    [
      {
        name: "site/lib/research/faq.ts",
        content: before.replace("Original", "Modified"),
      },
    ],
    [{ name: "site/unexpected", content: before }],
  ];
  for (const entries of cases)
    await expect(
      extractSeoArchive(
        await archive(entries),
        inventory({ "lib/research/faq.ts": before }),
      ),
    ).rejects.toBeInstanceOf(SeoGitHubError);
  await expect(
    extractSeoArchive(
      await archive([{ name: "site/root", type: "directory" }]),
      inventory({ "lib/research/faq.ts": before }),
    ),
  ).rejects.toBeInstanceOf(SeoGitHubError);
});

test("actual Git diff preserves the pinned before bytes and exposes new file content", async () => {
  const checkout = await extractSeoArchive(
    await archive([{ name: "site/lib/research/faq.ts", content: before }]),
    inventory({ "lib/research/faq.ts": before }),
  );
  try {
    const after = before.replace("Original", "Useful");
    const diff = await applySeoCheckoutChanges(checkout.directory, [
      { path: "lib/research/faq.ts", before, after },
      { path: "content/new.md", before: null, after: "# A useful answer\n" },
    ]);
    expect(diff).toContain(
      "-export const answer = 'Original supported answer';",
    );
    expect(diff).toContain("+export const answer = 'Useful supported answer';");
    expect(diff).toContain("+# A useful answer");
    expect(
      await readFile(join(checkout.directory, "lib/research/faq.ts"), "utf8"),
    ).toBe(after);
  } finally {
    await checkout.cleanup();
  }
});

test("a checkout refuses a patch whose before bytes differ", async () => {
  const checkout = await extractSeoArchive(
    await archive([{ name: "site/lib/research/faq.ts", content: before }]),
    inventory({ "lib/research/faq.ts": before }),
  );
  try {
    await expect(
      applySeoCheckoutChanges(checkout.directory, [
        {
          path: "lib/research/faq.ts",
          before: "Different baseline",
          after: "Replacement",
        },
      ]),
    ).rejects.toBeInstanceOf(SeoGitHubError);
    expect(
      await readFile(join(checkout.directory, "lib/research/faq.ts"), "utf8"),
    ).toBe(before);
  } finally {
    await checkout.cleanup();
  }
});

test("install policy requires public registry integrity pins and rejects local/network sources", () => {
  const manifest = { dependencies: { next: "16.3.6" } };
  const lock = {
    lockfileVersion: 3,
    packages: {
      "": { name: "fixture" },
      "node_modules/next": {
        resolved: "https://registry.npmjs.org/next/-/next-16.3.6.tgz",
        integrity: "sha512-fixture",
      },
    },
  };
  expect(validateSeoInstallPolicy(manifest, lock).dependencies?.next).toBe(
    "16.3.6",
  );
  for (const dependency of [
    "file:../private",
    "git+ssh://example.com/repo",
    "https://example.com/package.tgz",
    "workspace:*",
  ])
    expect(() =>
      validateSeoInstallPolicy({ dependencies: { next: dependency } }, lock),
    ).toThrow();
  for (const replacement of [
    {
      resolved: "https://example.com/package.tgz",
      integrity: "sha512-fixture",
    },
    { resolved: "https://registry.npmjs.org/next/-/next.tgz" },
    {
      resolved: "https://registry.npmjs.org:443/next/-/next.tgz",
      integrity: "sha512-fixture",
      link: true,
    },
  ])
    expect(() =>
      validateSeoInstallPolicy(manifest, {
        ...lock,
        packages: { "node_modules/next": replacement },
      }),
    ).toThrow();
});

test("execution containers have no network, host environment inheritance or privileged mounts", () => {
  const args = seoContainerArgs(
    "/tmp/seo-checkout",
    "sha256:fixture",
    "seo-fixture",
    false,
    ["node", "check.js"],
  );
  expect(args[args.indexOf("--network") + 1]).toBe("none");
  expect(args).toContain("--read-only");
  expect(args).toContain("--cap-drop=ALL");
  expect(args).toContain("--security-opt=no-new-privileges");
  expect(args).not.toContain("--privileged");
  expect(args).not.toContain("--env-file");
  expect(args.filter((value) => value.startsWith("type=bind,"))).toEqual([
    "type=bind,source=/tmp/seo-checkout,target=/workspace",
  ]);
  expect(args.filter((_, index) => args[index - 1] === "--env")).toEqual([
    "HOME=/tmp",
    "CI=1",
    "NEXT_TELEMETRY_DISABLED=1",
  ]);
});

test("draft checks reject encoded private routes and traversal", () => {
  for (const path of [
    "/%61pi/private",
    "/faq%2f..%2fauth",
    "/%252e%252e/private",
    "/faq%00",
  ]) {
    const value = draft();
    value.publicRoutes[0].htmlPath = path;
    expect(() => validateSeoDraft(revisionInput(), value)).toThrow();
  }
});

test("an existing environment read cannot permit a newly introduced network operation", () => {
  const source = `${before}export const site = process.env.NEXT_PUBLIC_SITE;\n`;
  const value = draft(source);
  value.files[0].after += "fetch('https://example.com/unrelated');\n";
  expect(() => validateSeoDraft(revisionInput(source), value)).toThrow();
});

test("valid content changes pass actual static checks with clear live-verification limits", () => {
  const checks = validateSeoDraft(revisionInput(), draft());
  expect(checks.every((check) => check.status === "passed")).toBe(true);
  expect(
    checks.find((check) => check.id === "public-inventory")?.details,
  ).toContain("after publication");
});

test("static validation never executes a macro in the untrusted baseline or draft", async () => {
  const directory = await mkdtemp(join(tmpdir(), "pedicule-macro-canary-"));
  const canary = join(directory, "host-execution");
  const macro = `export function value() { require('node:fs').writeFileSync(${JSON.stringify(canary)}, 'executed'); return 'unchanged'; }`;
  const macroModule = `data:text/javascript;base64,${Buffer.from(macro).toString("base64")}`;
  const source = `${before}import { value } from ${JSON.stringify(macroModule)} with { type: 'macro' };\nexport const macroValue = value();\n`;
  try {
    const checks = validateSeoDraft(revisionInput(source), draft(source));
    expect(checks.every((check) => check.status === "passed")).toBe(true);
    await expect(access(canary)).rejects.toThrow();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("unknown, indirect and commented calls cannot bypass the content-only scope", () => {
  for (const addition of [
    "fetch /* comment */ ('https://example.com/unrelated');",
    "f\\u0065tch('https://example.com/unrelated');",
    "const indirect = globalThis['fetch']; indirect('https://example.com/unrelated');",
    "unknownHelper('something');",
    "new UnknownConstructor();",
  ]) {
    const value = draft();
    value.files[0].after += addition;
    expect(() => validateSeoDraft(revisionInput(), value)).toThrow();
  }
});

test("public array content can change without changing its existing filter behavior", () => {
  const source =
    "export const answers = [{ text: 'Original supported answer' }].filter(item => item.text);\n";
  expect(
    validateSeoDraft(revisionInput(source), draft(source)).every(
      (check) => check.status === "passed",
    ),
  ).toBe(true);
});

test("missing compiler or offline Google Fonts stays unavailable while actual check failures stay failed", () => {
  expect(
    seoRepositoryCommandStatus({
      passed: false,
      output: "Failed to load SWC binary for linux/arm64",
    }),
  ).toBe("not_run");
  expect(
    seoRepositoryCommandStatus({
      passed: false,
      output:
        "Error: next/font: error:\nFailed to fetch Geist from Google Fonts.\n",
    }),
  ).toBe("not_run");
  expect(
    seoRepositoryCommandStatus({
      passed: false,
      output:
        "app/page.tsx(1,1): error TS2322: Type string is not assignable to number",
    }),
  ).toBe("failed");
  expect(
    seoRepositoryCommandStatus({
      passed: true,
      output: "Completed successfully",
    }),
  ).toBe("passed");
});

test("declared routes cannot pass missing shared-source or root inventory evidence", async () => {
  const { checkSeoRepresentationSources } =
    await import("../../src/lib/seo/checks");
  const input = revisionInput();
  expect(checkSeoRepresentationSources(input, draft()).status).toBe("passed");
  input.review.source.repository.files =
    input.review.source.repository.files.filter(
      (file) => file.path !== "lib/markdown/registry.ts",
    );
  expect(checkSeoRepresentationSources(input, draft())).toMatchObject({
    status: "not_run",
    required: true,
  });
});

test("fixed supported build and test commands are required and unsupported scripts stay unavailable", async () => {
  const { seoRepositoryCheckPlan } = await import("../../src/lib/seo/checks");
  const plan = seoRepositoryCheckPlan({
    scripts: { test: "vitest run", build: "next build" },
  });
  expect(plan.commands.map((command) => command.id)).toEqual([
    "tests",
    "build",
  ]);
  expect(plan.commands[0].command).toEqual([
    "node",
    "node_modules/vitest/vitest.mjs",
    "run",
  ]);
  const unsupported = seoRepositoryCheckPlan({
    scripts: {
      test: "custom-test && curl https://example.com",
      build: "custom-build",
    },
  });
  expect(unsupported.commands).toEqual([]);
  expect(unsupported.unavailable).toHaveLength(2);
  expect(
    unsupported.unavailable.every(
      (check) => check.required && check.status === "not_run",
    ),
  ).toBe(true);
});

test("new public pages can use scoped static content in an existing Markdown registry", () => {
  const input = revisionInput();
  if (input.result.recommendation.kind !== "change") throw Error("fixture");
  input.result.recommendation.brief.writeScope.push(
    "app/new/page.tsx",
    "content/new.json",
    "lib/markdown/registry.ts",
  );
  const originalRegistry = input.review.source.repository.files.find(
    (file) => file.path === "lib/markdown/registry.ts",
  );
  if (!originalRegistry?.content) throw Error("fixture");
  const value = draft();
  value.files = [
    {
      path: "content/new.json",
      before: null,
      after: '{"answer":"A useful supported new answer"}',
    },
    {
      path: "app/new/page.tsx",
      before: null,
      after:
        'import content from "@/content/new.json"; export default function Page() { return <p>{content.answer}</p>; }',
    },
    {
      path: "lib/markdown/registry.ts",
      before: originalRegistry.content,
      after:
        originalRegistry.content +
        '\nimport content from "@/content/new.json"; export const added = { path: "/new", markdownPath: "/new.md", content };',
    },
  ];
  value.publicRoutes = [
    {
      htmlPath: "/new",
      markdownPath: "/new.md",
      expectedTexts: ["A useful supported new answer"],
    },
  ];
  expect(
    validateSeoDraft(input, value).every((check) => check.status === "passed"),
  ).toBe(true);
  value.files[1].after =
    'import content from "@/content/new.json"; export default function Page() { while (true) {} return <p>{content.answer}</p>; }';
  expect(() => validateSeoDraft(input, value)).toThrow("static return");
});

function editedPublicFile(path: string, original: string, replacement: string) {
  const input = revisionInput();
  if (input.result.recommendation.kind !== "change") throw Error("fixture");
  input.result.recommendation.brief.writeScope = [path];
  input.review.source.repository.files = [
    ...input.review.source.repository.files.filter(
      (file) => file.path !== path,
    ),
    ...inventory({ [path]: original }).files,
  ];
  const value = draft();
  value.files = [{ path, before: original, after: replacement }];
  return { input, value };
}

test("existing public pages reject newly active JSX while preserving ordinary public copy", () => {
  const original =
    'import { answer } from "@/lib/research/faq"; export default function Page() { return <main><p>{answer}</p><p>Original copy</p></main>; }';
  const copy = editedPublicFile(
    "app/faq/page.tsx",
    original,
    original.replace("Original copy", "Useful copy"),
  );
  expect(
    validateSeoDraft(copy.input, copy.value).every(
      (check) => check.status === "passed",
    ),
  ).toBe(true);
  for (const addition of [
    '<script src="https://attacker.example/evil.js" />',
    '<iframe src="https://attacker.example/" />',
    '<object data="https://attacker.example/" />',
    '<embed src="https://attacker.example/" />',
    "<p onClick={existingHandler}>Click</p>",
    '<div dangerouslySetInnerHTML={{__html:"<img src=x onerror=evil()>"}} />',
    '<a href="javascript:alert(1)">Link</a>',
    "<a href={destination}>Link</a>",
    '<form action="https://attacker.example/" method="post"><button>Submit</button></form>',
    "<div {...behavior} />",
  ]) {
    const changed = editedPublicFile(
      "app/faq/page.tsx",
      original,
      original.replace("</main>", `${addition}</main>`),
    );
    expect(() => validateSeoDraft(changed.input, changed.value)).toThrow();
  }
});

test("raw HTML and Markdown cannot introduce scripts, event handlers or executable destinations", () => {
  for (const path of ["public/faq.html", "public/faq.md"]) {
    for (const addition of [
      '<script src="https://attacker.example/evil.js"></script>',
      '<img src="/safe.png" onerror="evil()">',
      '<a href="java&#x73;cript:alert(1)">Link</a>',
      '<form action="https://attacker.example/" method="post"><button>Submit</button></form>',
    ]) {
      const changed = editedPublicFile(
        path,
        "<p>Original copy</p>",
        `<p>Useful copy</p>${addition}`,
      );
      expect(() => validateSeoDraft(changed.input, changed.value)).toThrow();
    }
  }
  const unsafeMarkdown = editedPublicFile(
    "public/faq.md",
    "# Original answer",
    "# Useful answer\n[Run](javascript:alert(1))",
  );
  expect(() =>
    validateSeoDraft(unsafeMarkdown.input, unsafeMarkdown.value),
  ).toThrow();
});

test("an unchanged existing script or form does not prevent a public text correction", () => {
  for (const [path, original] of [
    [
      "app/faq/page.tsx",
      'import { answer } from "@/lib/research/faq"; export default function Page() { return <main><script src="/existing.js" /><form action="/existing" method="get"><button>Existing label</button></form><p>{answer}</p><p>Original copy</p></main>; }',
    ],
    [
      "public/faq.html",
      '<script src="/existing.js"></script><form action="/existing" method="get"><button>Existing label</button></form><p>Original copy</p>',
    ],
  ]) {
    const changed = editedPublicFile(
      path,
      original,
      original.replace("Original copy", "Useful copy"),
    );
    expect(() => validateSeoDraft(changed.input, changed.value)).not.toThrow();
    const actionChanged = editedPublicFile(
      path,
      original,
      original.replace(
        'action="/existing"',
        'action="https://attacker.example/"',
      ),
    );
    expect(() =>
      validateSeoDraft(actionChanged.input, actionChanged.value),
    ).toThrow();
  }
});

test("static content strings cannot smuggle active markup into existing renderers", () => {
  for (const replacement of [
    "export const answer = '<script src=\"https://attacker.example/evil.js\"></script>';\n",
    'export const answer = \'<img src="/safe.png" onerror="evil()">\';\n',
  ]) {
    const changed = editedPublicFile(
      "lib/research/faq.ts",
      before,
      replacement,
    );
    expect(() => validateSeoDraft(changed.input, changed.value)).toThrow();
  }
});

test("active JSX destinations cannot change through a local binding", () => {
  const original =
    'import { answer } from "@/lib/research/faq"; const destination = "/existing.js"; export default function Page() { return <main><script src={destination} /><p>{answer}</p></main>; }';
  const changed = editedPublicFile(
    "app/faq/page.tsx",
    original,
    original.replace('"/existing.js"', '"https://attacker.example/evil.js"'),
  );
  expect(() => validateSeoDraft(changed.input, changed.value)).toThrow();
  const assignment = editedPublicFile(
    "app/faq/page.tsx",
    original,
    original.replace(
      "export default",
      'destination = "https://attacker.example/evil.js"; export default',
    ),
  );
  expect(() => validateSeoDraft(assignment.input, assignment.value)).toThrow();
});

test("JSON content is checked after decoding escapes", () => {
  const changed = editedPublicFile(
    "content/faq.json",
    '{"answer":"Original answer"}',
    '{"answer":"\\u003cscript src=\\\"https://attacker.example/evil.js\\\"\\u003e\\u003c/script\\u003e"}',
  );
  expect(() => validateSeoDraft(changed.input, changed.value)).toThrow();
});
