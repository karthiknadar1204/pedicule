import "server-only";
import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join, posix } from "node:path";
import { promisify } from "node:util";
import ts from "typescript";
import { parseHTML } from "linkedom";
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
import { createSeoFontEgress, type SeoFontBuildNetwork } from "./font-egress";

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
function staticDataModule(path: string, content: string) {
  if (path.endsWith(".json")) {
    try {
      JSON.parse(content);
      return true;
    } catch {
      return false;
    }
  }
  const literal = (node: ts.Expression): boolean => {
    if (
      ts.isStringLiteral(node) ||
      ts.isNumericLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      [
        ts.SyntaxKind.TrueKeyword,
        ts.SyntaxKind.FalseKeyword,
        ts.SyntaxKind.NullKeyword,
      ].includes(node.kind)
    )
      return true;
    if (
      ts.isAsExpression(node) ||
      ts.isSatisfiesExpression(node) ||
      ts.isParenthesizedExpression(node)
    )
      return literal(node.expression);
    if (ts.isPrefixUnaryExpression(node))
      return (
        node.operator === ts.SyntaxKind.MinusToken &&
        ts.isNumericLiteral(node.operand)
      );
    if (ts.isArrayLiteralExpression(node))
      return node.elements.every(
        (item) => ts.isExpression(item) && literal(item),
      );
    if (ts.isObjectLiteralExpression(node))
      return node.properties.every(
        (item) =>
          ts.isPropertyAssignment(item) &&
          (ts.isIdentifier(item.name) ||
            ts.isStringLiteral(item.name) ||
            ts.isNumericLiteral(item.name)) &&
          literal(item.initializer),
      );
    return false;
  };
  const source = sourceSyntax(path, content);
  return (
    source.statements.length > 0 &&
    source.statements.every(
      (statement) =>
        ts.isTypeAliasDeclaration(statement) ||
        ts.isInterfaceDeclaration(statement) ||
        (ts.isVariableStatement(statement) &&
          Boolean(statement.declarationList.flags & ts.NodeFlags.Const) &&
          statement.declarationList.declarations.every(
            (declaration) =>
              ts.isIdentifier(declaration.name) &&
              declaration.initializer !== undefined &&
              literal(declaration.initializer),
          )),
    )
  );
}
const activeElements = new Set([
  "script",
  "iframe",
  "object",
  "embed",
  "base",
  "animate",
  "animatetransform",
  "set",
  "foreignobject",
]);
const formElements = new Set([
  "form",
  "button",
  "input",
  "select",
  "option",
  "textarea",
]);
const destinationAttributes = new Set([
  "href",
  "src",
  "xlinkhref",
  "xlink:href",
  "action",
  "formaction",
  "data",
  "poster",
]);
const activeAttribute = (name: string) =>
  /^on|^(?:dangerouslysetinnerhtml|srcdoc|formaction|formmethod|formtarget|formenctype|ping|httpequiv|http-equiv)$/.test(
    name.toLowerCase(),
  );
type BehaviorSignatures = Map<string, number>;
function recordBehavior(signatures: BehaviorSignatures, value: string) {
  signatures.set(value, (signatures.get(value) ?? 0) + 1);
}
function unsafeDestination(value: string) {
  const decoded = value.includes("&")
    ? (parseHTML(
        `<span>${value.replace(/</g, "&lt;")}</span>`,
      ).document.querySelector("span")?.textContent ?? value)
    : value;
  return /^(?:javascript|vbscript|data):/i.test(
    decoded.replace(/[\u0000-\u0020\u007f-\u009f]/g, ""),
  );
}
function markupSignatures(content: string): BehaviorSignatures {
  const signatures: BehaviorSignatures = new Map();
  const elements = content.includes("<")
    ? parseHTML(content).document.querySelectorAll("*")
    : [];
  for (const element of elements) {
    const tag = element.localName.toLowerCase();
    if (activeElements.has(tag))
      recordBehavior(signatures, `markup:${element.outerHTML}`);
    if (formElements.has(tag))
      recordBehavior(
        signatures,
        `form:${tag}:${JSON.stringify([...element.attributes].map((attribute) => [attribute.name, attribute.value]).sort())}`,
      );
    for (const attribute of element.attributes) {
      const name = attribute.name.toLowerCase();
      if (
        activeAttribute(name) ||
        (destinationAttributes.has(name) && unsafeDestination(attribute.value))
      )
        recordBehavior(
          signatures,
          `attribute:${tag}:${name}:${attribute.value}`,
        );
    }
  }
  for (const match of content.matchAll(
    /\]\(\s*<?([^\s>)]+)|^\s{0,3}\[[^\]]+\]:\s*<?([^\s>]+)/gm,
  )) {
    const value = (match[1] ?? match[2] ?? "").replace(/\\([\W_])/g, "$1");
    if (unsafeDestination(value))
      recordBehavior(signatures, `markdown-destination:${value}`);
  }
  return signatures;
}
function staticString(node: ts.Expression, depth = 0): string | null {
  if (depth > 32) return null;
  if (ts.isStringLiteralLike(node)) return node.text;
  if (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node)
  )
    return staticString(node.expression, depth + 1);
  if (
    ts.isBinaryExpression(node) &&
    node.operatorToken.kind === ts.SyntaxKind.PlusToken
  ) {
    const left = staticString(node.left, depth + 1),
      right = staticString(node.right, depth + 1);
    return left === null || right === null ? null : left + right;
  }
  if (ts.isTemplateExpression(node)) {
    let value = node.head.text;
    for (const span of node.templateSpans) {
      const expression = staticString(span.expression, depth + 1);
      if (expression === null) return null;
      value += expression + span.literal.text;
    }
    return value;
  }
  return null;
}
function dataMarkupSignatures(content: string): BehaviorSignatures {
  const signatures: BehaviorSignatures = new Map();
  const visit = (value: unknown) => {
    if (typeof value === "string") {
      for (const [signature, count] of markupSignatures(value))
        for (let i = 0; i < count; i++) recordBehavior(signatures, signature);
      if (unsafeDestination(value))
        recordBehavior(signatures, `unsafe-destination:${value}`);
    } else if (Array.isArray(value)) value.forEach(visit);
    else if (value && typeof value === "object")
      Object.values(value).forEach(visit);
  };
  try {
    visit(JSON.parse(content));
  } catch {
    throw new SeoGitHubError(
      "The draft contains invalid JSON content.",
      "needs_review",
    );
  }
  return signatures;
}
function executableSignatures(
  source: ts.SourceFile,
  safeDataImports: Set<string> = new Set(),
) {
  const printer = ts.createPrinter({ removeComments: true });
  const print = (node: ts.Node) =>
    printer.printNode(ts.EmitHint.Unspecified, node, source);
  const signatures: BehaviorSignatures = new Map();
  const record = (value: string) => recordBehavior(signatures, value);
  const bindings = new Map<string, ts.Node[]>(),
    activeBindings = new Set<string>(),
    writes: ts.Node[] = [];
  const references = (node: ts.Node) => {
    if (ts.isIdentifier(node)) activeBindings.add(node.text);
    ts.forEachChild(node, references);
  };
  const collectBindings = (node: ts.Node) => {
    if (
      (ts.isVariableDeclaration(node) || ts.isFunctionDeclaration(node)) &&
      node.name &&
      ts.isIdentifier(node.name)
    )
      bindings.set(node.name.text, [
        ...(bindings.get(node.name.text) ?? []),
        node,
      ]);
    if (
      (ts.isBinaryExpression(node) &&
        node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
        node.operatorToken.kind <= ts.SyntaxKind.LastAssignment) ||
      ts.isPrefixUnaryExpression(node) ||
      ts.isPostfixUnaryExpression(node) ||
      ts.isDeleteExpression(node)
    )
      writes.push(node);
    ts.forEachChild(node, collectBindings);
  };
  collectBindings(source);
  const globalRoot = (node: ts.Expression): boolean => {
    if (ts.isIdentifier(node)) return protectedGlobals.has(node.text);
    return (
      (ts.isPropertyAccessExpression(node) ||
        ts.isElementAccessExpression(node)) &&
      globalRoot(node.expression)
    );
  };
  const visit = (node: ts.Node) => {
    if (ts.isExpression(node)) {
      const value = staticString(node);
      if (value !== null) {
        for (const [signature, count] of markupSignatures(value))
          for (let i = 0; i < count; i++) record(signature);
        if (unsafeDestination(value)) record(`unsafe-destination:${value}`);
      } else if (
        ts.isTemplateExpression(node) ||
        (ts.isBinaryExpression(node) &&
          node.operatorToken.kind === ts.SyntaxKind.PlusToken)
      )
        record(`computed-content:${print(node)}`);
    }
    if (
      ts.isJsxElement(node) &&
      activeElements.has(
        node.openingElement.tagName.getText(source).toLowerCase(),
      )
    ) {
      record(`active-jsx:${print(node)}`);
      references(node);
    }
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText(source),
        lower = tag.toLowerCase();
      if (activeElements.has(lower) || formElements.has(lower)) {
        record(`active-opening:${print(node)}`);
        references(node.attributes);
      } else if (!/^[a-z][a-z\d-]*$/.test(tag)) record(`component:${tag}`);
      for (const attribute of node.attributes.properties) {
        if (ts.isJsxSpreadAttribute(attribute)) {
          record(`spread:${print(attribute)}`);
          references(attribute.expression);
          continue;
        }
        const name = attribute.name.getText(source).toLowerCase();
        const expression =
          attribute.initializer && ts.isJsxExpression(attribute.initializer)
            ? attribute.initializer.expression
            : attribute.initializer;
        if (
          activeAttribute(name) ||
          (destinationAttributes.has(name) &&
            expression &&
            (staticString(expression) === null ||
              unsafeDestination(staticString(expression) ?? "")))
        ) {
          record(`jsx-attribute:${tag}:${print(attribute)}`);
          if (expression) references(expression);
        }
      }
    }
    if (
      (ts.isPropertyAssignment(node) ||
        ts.isShorthandPropertyAssignment(node)) &&
      activeAttribute(node.name.getText(source).replace(/^["']|["']$/g, ""))
    ) {
      record(`behavior-property:${print(node)}`);
      references(node);
    }
    if (ts.isCallExpression(node)) {
      const target = node.expression;
      const callee =
        ts.isPropertyAccessExpression(target) &&
        ts.isArrayLiteralExpression(target.expression)
          ? `array.${target.name.text}`
          : print(target);
      record(`call:${callee}(${node.arguments.map(print).join(",")})`);
    } else if (
      ts.isImportDeclaration(node) &&
      ts.isStringLiteral(node.moduleSpecifier) &&
      safeDataImports.has(node.moduleSpecifier.text)
    ) {
      return;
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
  for (const name of activeBindings) {
    for (const declaration of bindings.get(name) ?? []) {
      record(`active-binding:${print(declaration)}`);
      references(declaration);
    }
  }
  for (const write of writes) {
    const target = ts.isBinaryExpression(write)
      ? write.left
      : ts.isPrefixUnaryExpression(write) || ts.isPostfixUnaryExpression(write)
        ? write.operand
        : ts.isDeleteExpression(write)
          ? write.expression
          : null;
    let active = false;
    const usesActive = (node: ts.Node) => {
      if (ts.isIdentifier(node) && activeBindings.has(node.text)) active = true;
      ts.forEachChild(node, usesActive);
    };
    if (target) usesActive(target);
    if (active) record(`active-write:${print(write)}`);
  }
  return signatures;
}
function staticPublicPage(source: ts.SourceFile, safeDataImports: Set<string>) {
  let page = false,
    safe = true;
  for (const statement of source.statements) {
    if (
      ts.isImportDeclaration(statement) &&
      ts.isStringLiteral(statement.moduleSpecifier) &&
      safeDataImports.has(statement.moduleSpecifier.text)
    )
      continue;
    if (
      ts.isVariableStatement(statement) &&
      staticDataModule(source.fileName, statement.getText(source))
    )
      continue;
    if (
      ts.isFunctionDeclaration(statement) &&
      statement.modifiers?.some(
        (modifier) => modifier.kind === ts.SyntaxKind.DefaultKeyword,
      ) &&
      !statement.parameters.length &&
      statement.body?.statements.length === 1 &&
      ts.isReturnStatement(statement.body.statements[0])
    ) {
      page = true;
      continue;
    }
    safe = false;
  }
  const visit = (node: ts.Node) => {
    if (
      ts.isJsxAttribute(node) &&
      /^(?:on[A-Z]|dangerouslySetInnerHTML)/.test(node.name.getText(source))
    )
      safe = false;
    if (
      ts.isJsxSpreadAttribute(node) ||
      ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
        /^(?:script|iframe|object|embed)$/i.test(node.tagName.getText(source)))
    )
      safe = false;
    ts.forEachChild(node, visit);
  };
  visit(source);
  return safe && page;
}
function changedSensitiveBehavior(
  before: ts.SourceFile,
  after: ts.SourceFile,
  safeDataImports: Set<string>,
) {
  const original = executableSignatures(before, safeDataImports);
  for (const [signature, count] of executableSignatures(after, safeDataImports))
    if (count > (original.get(signature) ?? 0)) return true;
  return false;
}
function changedMarkupBehavior(path: string, before: string, after: string) {
  const signatures = path.endsWith(".json")
    ? dataMarkupSignatures
    : markupSignatures;
  const original = before ? signatures(before) : new Map<string, number>();
  for (const [signature, count] of signatures(after))
    if (count > (original.get(signature) ?? 0)) return true;
  return false;
}
function sourceDependencies(
  path: string,
  content: string,
  sources: Map<string, string>,
) {
  const found: string[] = [];
  for (const match of content.matchAll(
    /(?:from\s*|import\s*)["']([^"']+)["']/g,
  )) {
    const specifier = match[1];
    const roots = specifier.startsWith("@/")
      ? [specifier.slice(2), `src/${specifier.slice(2)}`]
      : specifier.startsWith(".")
        ? [posix.normalize(posix.join(posix.dirname(path), specifier))]
        : [];
    for (const root of roots) {
      const resolved = [
        root,
        ...[
          ".ts",
          ".tsx",
          ".json",
          ".md",
          ".mdx",
          "/index.ts",
          "/index.tsx",
        ].map((suffix) => root + suffix),
      ].find((candidate) => sources.has(candidate));
      if (resolved) found.push(resolved);
    }
  }
  return found;
}
export function checkSeoRepresentationSources(
  input: SeoRevisionInput,
  draft: SeoDraft,
): SeoCheck {
  const sources = new Map(
    input.review.source.repository.files
      .filter((file) => file.content !== null)
      .map((file) => [file.path, file.content ?? ""]),
  );
  for (const file of draft.files) {
    if (file.after === null) sources.delete(file.path);
    else sources.set(file.path, file.after);
  }
  const reachable = (start: string) => {
    const seen = new Set<string>();
    const pending = [start];
    while (pending.length && seen.size < 160) {
      const path = pending.pop();
      if (!path || seen.has(path)) continue;
      seen.add(path);
      pending.push(
        ...sourceDependencies(path, sources.get(path) ?? "", sources),
      );
    }
    return seen;
  };
  const llms = [...sources.keys()].find((path) =>
    /^(?:src\/)?(?:public\/llms\.txt|app\/llms\.txt\/route\.ts)$/.test(path),
  );
  const gaps: string[] = [];
  for (const route of draft.publicRoutes) {
    const html = [...sources.keys()].find((path) => {
      if (
        path ===
        `public${route.htmlPath === "/" ? "/index" : route.htmlPath}.html`
      )
        return true;
      const match = /^(?:src\/)?app\/(.*)page\.tsx$/.exec(path);
      if (!match) return false;
      const publicPath =
        "/" +
        match[1]
          .split("/")
          .filter((part) => part && !/^\(.+\)$/.test(part))
          .join("/");
      return publicPath === route.htmlPath;
    });
    const markdown =
      [...sources.keys()].find(
        (path) =>
          path === `public${route.markdownPath}` ||
          path === `src/public${route.markdownPath}`,
      ) ??
      [...sources].find(
        ([path, content]) =>
          /(?:public-content|markdown\/registry)\.tsx?$/.test(path) &&
          content.includes(JSON.stringify(route.htmlPath)) &&
          content.includes(JSON.stringify(route.markdownPath)),
      )?.[0];
    if (!html || !markdown || !llms) {
      gaps.push(
        `${route.htmlPath} lacks captured HTML, Markdown registry or root llms producer bytes.`,
      );
      continue;
    }
    const htmlDependencies = reachable(html),
      markdownDependencies = reachable(markdown),
      llmsDependencies = reachable(llms);
    const common = [...htmlDependencies].filter(
      (path) =>
        markdownDependencies.has(path) &&
        /(?:^|\/)(?:content\/|lib\/(?:research\/|public-content))/.test(path),
    );
    const inventoryConnected =
      llmsDependencies.has(markdown) ||
      (sources.get(llms) ?? "").includes(route.markdownPath ?? "");
    if (!common.length)
      gaps.push(
        `${route.htmlPath} has no observed shared maintained content source for HTML and Markdown.`,
      );
    if (!inventoryConnected)
      gaps.push(
        `${route.htmlPath} has no observed link from root llms.txt to its Markdown inventory.`,
      );
    if (
      !input.review.source.repository.files.some((file) => file.path === html)
    ) {
      const sitemap = [...sources.keys()].find((path) =>
        /^(?:src\/)?app\/sitemap\.ts$/.test(path),
      );
      if (
        !sitemap ||
        (!reachable(sitemap).has(markdown) &&
          !(sources.get(sitemap) ?? "").includes(route.htmlPath))
      )
        gaps.push(
          `${route.htmlPath} is new and has no observed connection to the maintained sitemap source.`,
        );
    }
  }
  return {
    id: "representation-sources",
    label: "Observed HTML, Markdown and llms source connections",
    required: true,
    status: gaps.length ? "not_run" : "passed",
    details: gaps.length
      ? `${gaps.join(" ")} Dynamic or unsupported pipelines require proof in the site's trusted checks. These missing observations cannot pass.`
      : "Captured imports connect each declared HTML and Markdown representation to maintained shared content, and root llms.txt to that inventory. Actual rendering and response parity still require build and live checks.",
  };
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
    if (
      file.after !== null &&
      /\.(?:html|md|txt|json)$/.test(file.path) &&
      changedMarkupBehavior(file.path, file.before ?? "", file.after)
    )
      throw new SeoGitHubError(
        "The draft introduced active markup outside a public content edit.",
        "needs_review",
      );
    if (file.after !== null && /\.(?:ts|tsx|js|jsx|mdx)$/.test(file.path)) {
      const beforeSource = sourceSyntax(file.path, file.before ?? ""),
        afterSource = sourceSyntax(file.path, file.after);
      const sources = new Map(
        input.review.source.repository.files
          .filter((entry) => entry.content !== null)
          .map((entry) => [entry.path, entry.content ?? ""]),
      );
      for (const entry of draft.files)
        if (entry.after !== null) sources.set(entry.path, entry.after);
      const safeDataImports = new Set<string>();
      for (const statement of afterSource.statements) {
        if (
          !ts.isImportDeclaration(statement) ||
          !ts.isStringLiteral(statement.moduleSpecifier)
        )
          continue;
        const dependencies = sourceDependencies(
          file.path,
          statement.getText(afterSource),
          sources,
        );
        if (
          dependencies.length === 1 &&
          isSeoWritePath(dependencies[0]) &&
          /(?:^|\/)(?:content\/|lib\/(?:research\/|public-content))/.test(
            dependencies[0],
          ) &&
          staticDataModule(dependencies[0], sources.get(dependencies[0]) ?? "")
        )
          safeDataImports.add(statement.moduleSpecifier.text);
      }
      if (
        file.before === null &&
        /(?:^|\/)page\.tsx$/.test(file.path) &&
        !staticPublicPage(afterSource, safeDataImports)
      )
        throw new SeoGitHubError(
          "A new public page must use a static return and verified static data imports. This repository needs a separate implementation for unsupported rendering behavior.",
          "needs_review",
        );
      if (changedSensitiveBehavior(beforeSource, afterSource, safeDataImports))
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
        "Affected routes declare Markdown counterparts and the repository contains a root llms.txt producer. This declaration alone does not verify shared content or public responses after publication.",
    },
    checkSeoRepresentationSources(input, draft),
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
  fontNetwork?: SeoFontBuildNetwork,
) {
  const productionBuild =
    !install &&
    command.length === 3 &&
    command[0] === "node" &&
    command[1] === "node_modules/next/dist/bin/next" &&
    command[2] === "build";
  if (fontNetwork && !productionBuild)
    throw new SeoGitHubError(
      "Restricted font egress is only available to the fixed production build command.",
    );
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
    install ? "bridge" : (fontNetwork?.networkName ?? "none"),
    ...(fontNetwork
      ? [
          "--dns",
          "127.0.0.1",
          "--env",
          `HTTP_PROXY=${fontNetwork.proxyUrl}`,
          "--env",
          `HTTPS_PROXY=${fontNetwork.proxyUrl}`,
        ]
      : []),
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
    ...(productionBuild
      ? ["--env", "DATABASE_URL=postgresql://build:build@127.0.0.1:1/build"]
      : []),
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
  fontNetwork?: SeoFontBuildNetwork,
) {
  const name = `pedicule-seo-${randomUUID()}`;
  try {
    const result = await exec(
      "docker",
      seoContainerArgs(directory, image, name, install, command, fontNetwork),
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
export function seoRepositoryCheckPlan(manifest: unknown) {
  const pkg = packageSchema.parse(manifest);
  const commands: { id: string; label: string; command: string[] }[] = [];
  const unavailable: SeoCheck[] = [];
  for (const [script, label] of [
    ["test", "Repository tests"],
    ["build", "Repository production build"],
  ]) {
    const value = pkg.scripts?.[script];
    const command =
      script === "test" && value === "vitest run"
        ? ["node", "node_modules/vitest/vitest.mjs", "run"]
        : script === "test" && value === "node --test"
          ? ["node", "--test"]
          : script === "build" && value === "next build"
            ? ["node", "node_modules/next/dist/bin/next", "build"]
            : null;
    if (command)
      commands.push({
        id: script === "test" ? "tests" : "build",
        label,
        command,
      });
    else if (value)
      unavailable.push({
        id: script === "test" ? "tests" : "build",
        label,
        status: "not_run",
        required: true,
        details:
          "The configured script is outside the fixed isolated command catalogue. It must run in the site's trusted CI before delivery.",
      });
  }
  return { commands, unavailable };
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
        required: true,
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
        required: true,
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
        required: true,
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
      required: true,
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
      required: true,
      details: `Network disabled. ${routeTypes.passed ? "Generated route types before TypeScript validation." : routeTypes.output}`,
    });
  const commands: { id: string; label: string; command: string[] }[] = [];
  if (hasTypeScript && routeTypes && !routeTypes.passed)
    checks.push({
      id: "typecheck",
      label: "Repository TypeScript",
      status: "not_run",
      required: true,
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
  const plan = seoRepositoryCheckPlan(pkg);
  commands.push(...plan.commands);
  checks.push(...plan.unavailable);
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
        required: true,
        details:
          "A required Next.js build prerequisite is unavailable in this isolated runner. Network access remains disabled; run the production build in the site's trusted CI.",
      });
      continue;
    }
    let fontEgress;
    try {
      if (item.id === "build" && hasNext) {
        try {
          fontEgress = await createSeoFontEgress({
            image,
            environment: dockerEnvironment(),
          });
        } catch {
          checks.push({
            id: item.id,
            label: item.label,
            status: "not_run",
            required: true,
            details:
              "The restricted Google Fonts connection could not start. This runner requires Docker28 or later with isolated internal networks. No general network access was enabled.",
          });
          continue;
        }
      }
      const result = await dockerCommand(
        directory,
        image,
        false,
        item.command,
        fontEgress,
      );
      checks.push({
        id: item.id,
        label: item.label,
        status: seoRepositoryCommandStatus(result),
        required: true,
        details: `${fontEgress ? "Only Google Fonts HTTPS connections are permitted through a restricted proxy; other network access and direct DNS are blocked. The build uses a nonsecret loopback database placeholder. Database access and private user journeys are not validated." : "Network disabled."} ${result.passed ? "Command completed successfully." : result.output}`,
      });
    } finally {
      await fontEgress?.dispose();
    }
  }
  if (!commands.length)
    checks.push({
      id: "repository-commands",
      label: "Repository checks",
      status: "not_run",
      required: true,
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
