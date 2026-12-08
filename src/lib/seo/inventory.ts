import { createHash } from "node:crypto";
import { posix } from "node:path";
import { parseHTML } from "linkedom";
import ts from "typescript";
import { assertSupportedXml } from "./sitemap-policy";
import type { PublicResponse } from "./network";
import type { SeoRepositoryFile } from "./types";
import type {
  SeoIntakeGap,
  SeoPublicInventoryEntry,
  SeoPublicTask,
  SeoRepositoryRoute,
} from "./intake-types";

export function intakeIdentity(kind: string, value: string) {
  return `${kind}_${createHash("sha256").update(value).digest("hex").slice(0, 24)}`;
}

function decodedPath(path: string) {
  try {
    let decoded = path;
    for (let pass = 0; pass < 4; pass++) {
      const next = decodeURIComponent(decoded);
      if (next === decoded) return decoded;
      decoded = next;
    }
    return decoded.includes("%") ? null : decoded;
  } catch {
    return null;
  }
}

export function classifyPublicPath(
  path: string,
): SeoIntakeGap["reason"] | null {
  const decoded = decodedPath(path);
  if (
    !decoded ||
    !decoded.startsWith("/") ||
    decoded.startsWith("//") ||
    /[\\\x00-\x20%?#]/.test(decoded) ||
    decoded.split("/").some((segment) => segment === "." || segment === "..")
  )
    return "private";
  if (
    decoded
      .split("/")
      .some((segment) =>
        /^(?:api|auth|admin|accounts?|dashboard|billing|checkout|cart|create|results?|settings|uploads?|private|internal|sign-in|sign-up|signin|signup|login|logout|oauth|callback|customers?|users?|\..+)$/i.test(
          segment,
        ),
      )
  )
    return "private";
  if (
    /\.(?:avif|bmp|gif|ico|jpe?g|png|svg|webp|mp[34]|mov|webm|ogg|wav|woff2?|ttf|eot|zip|gz|tar|exe|dmg|map|css|[cm]?js|json|pdf|csv|xlsx?|docx?)$/i.test(
      decoded,
    )
  )
    return "asset";
  if (/[\[\]{}*]/.test(decoded) || /(?:^|\/)[:$][\w]+/.test(decoded))
    return "dynamic";
  return null;
}

export function allowedIntakeUrl(raw: string | URL, websiteUrl: string) {
  try {
    const url = new URL(raw),
      site = new URL(websiteUrl);
    return (
      (url.protocol === site.protocol ||
        (site.protocol === "http:" && url.protocol === "https:")) &&
      !url.username &&
      !url.password &&
      !url.port &&
      url.hostname.toLowerCase().replace(/^www\./, "") ===
        site.hostname.toLowerCase().replace(/^www\./, "")
    );
  } catch {
    return false;
  }
}

export function normalizeIntakeUrl(
  raw: string,
  base: string,
  canonicalOrigin: string,
) {
  const url = new URL(raw, base);
  url.hash = "";
  for (const key of [...url.searchParams.keys()]) {
    if (
      /^(utm_.+|gclid|dclid|fbclid|msclkid|mc_cid|mc_eid|ref|referrer)$/i.test(
        key,
      )
    )
      url.searchParams.delete(key);
  }
  if (allowedIntakeUrl(url, canonicalOrigin)) {
    const canonical = new URL(canonicalOrigin);
    url.protocol = canonical.protocol;
    url.host = canonical.host;
  }
  return url;
}

export function readableSeoRepositoryPath(path: string) {
  const parts = path.split("/");
  return (
    path.length > 0 &&
    path.length <= 500 &&
    !path.startsWith("/") &&
    !/[\\\x00-\x1f\x7f]/.test(path) &&
    parts.every((part) => part && part !== "." && part !== "..") &&
    !parts.some(
      (part) =>
        part.startsWith(".") ||
        /^(?:node_modules|vendor|dist|build|out|coverage|generated|__generated__|uploads?|private|secrets?|credentials?|certs?|keys?|db|database|migrations|fixtures|__fixtures__|__tests__|tests?|customers?|users?|accounts?|api|auth)$/i.test(
          part.replace(/\.[^.]+$/, ""),
        ),
    ) &&
    !/(?:^|[._-])(?:env|secret|credential|token|password|service[-_]?account|customer[-_]?data|user[-_]?data|lock|min)(?:[._-]|$)/i.test(
      posix.basename(path),
    ) &&
    !/\.(?:pem|key|p12|pfx|sqlite|db|csv|sql|snap|map)$/i.test(path) &&
    /\.(?:[cm]?[jt]sx?|json|mdx?|html?|css|scss|sass|less|txt|xml|ya?ml|astro|svelte|vue)$/i.test(
      path,
    )
  );
}

export function verifySeoRepositoryFile(
  file: SeoRepositoryFile,
  bytes: Uint8Array,
): SeoRepositoryFile {
  const buffer = Buffer.from(bytes);
  const sha = createHash("sha1")
    .update(`blob ${buffer.length}\0`)
    .update(buffer)
    .digest("hex");
  if (
    !readableSeoRepositoryPath(file.path) ||
    !/^100(?:644|755)$/.test(file.mode) ||
    !/^[a-f0-9]{40}$/.test(file.sha) ||
    file.size !== buffer.length ||
    sha !== file.sha ||
    buffer.includes(0)
  )
    throw new Error(
      `The repository file ${file.path} did not match its readable pinned tree entry.`,
    );
  const content = new TextDecoder("utf-8", {
    fatal: true,
    ignoreBOM: true,
  }).decode(buffer);
  if (
    /(?:-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|["']?(?:api[_-]?key|secret[_-]?key|access[_-]?token|password)["']?\s*[:=]\s*["'][A-Za-z0-9_\-/+=]{16,}["'])/i.test(
      content,
    )
  ) {
    throw new Error(
      `The repository file ${file.path} contains potential credentials and was excluded.`,
    );
  }
  return { ...file, content };
}

export function repositoryRoutes(
  files: SeoRepositoryFile[],
): SeoRepositoryRoute[] {
  const routes: SeoRepositoryRoute[] = [];
  for (const file of files) {
    if (!readableSeoRepositoryPath(file.path)) continue;
    let path: string | undefined;
    const app = file.path.match(
      /^(?:src\/)?app\/(.*?)(?:\/)?(?:page|route)\.[cm]?[jt]sx?$/,
    );
    const page = file.path.match(
      /^(?:src\/)?(?:pages|routes)\/(.*?)\.(?:[cm]?[jt]sx?|astro|vue|svelte|mdx?|html?)$/,
    );
    const svelte = file.path.match(
      /^(?:src\/)?routes\/(.*?)(?:\/)?\+page\.svelte$/,
    );
    if (app)
      path = `/${app[1]
        .split("/")
        .filter((part) => part && !/^\(.*\)$/.test(part))
        .join("/")}`;
    else if (svelte) path = `/${svelte[1]}`;
    else if (page && !/(?:^|\/)[_+]/.test(page[1]))
      path = `/${page[1].replace(/(?:^|\/)index$/, "")}`;
    else if (/^public\/.*\.(?:md|txt|xml)$/.test(file.path))
      path = `/${file.path.slice("public/".length)}`;
    else if (/^(?:public\/)?(?:[^/]+\/)*[^/]+\.html?$/.test(file.path))
      path = `/${file.path
        .replace(/^public\//, "")
        .replace(/index\.html?$/, "")
        .replace(/\.html?$/, "")}`;
    if (path !== undefined) {
      path = path.replace(/\/$/, "") || "/";
      const classification = classifyPublicPath(path);
      if (classification === null || classification === "dynamic")
        routes.push({
          path,
          repositoryPath: file.path,
          kind: classification === "dynamic" ? "dynamic" : "static",
        });
    }
  }
  return routes.sort((a, b) => a.path.localeCompare(b.path));
}

export function initialSeoRepositoryPaths(files: SeoRepositoryFile[]) {
  const routes = new Set(
    repositoryRoutes(files).map((route) => route.repositoryPath),
  );
  return files
    .filter(
      (file) =>
        readableSeoRepositoryPath(file.path) &&
        (routes.has(file.path) ||
          /(?:^|\/)(?:package\.json|tsconfig\.json|README\.md|(?:next|nuxt|astro|svelte|vite|gatsby)\.config\.[cm]?[jt]s|(?:layout|sitemap|robots)\.[cm]?[jt]sx?|llms\.txt)$/.test(
            file.path,
          ) ||
          /(?:^|\/)(?:content|docs?|blog|articles?|posts?|legal|faq)(?:\/|\.[^/]+$)/i.test(
            file.path,
          ) ||
          /(?:registry|site[-_]?config|metadata|public[-_]?content|routes?)\.[cm]?[jt]sx?$/i.test(
            file.path,
          )),
    )
    .sort((a, b) => {
      const rank = (path: string) =>
        /(?:^|\/)tsconfig\.json$/.test(path)
          ? -1
          : /(?:^|\/)(?:package\.json|tsconfig\.json|(?:layout|page)\.[cm]?[jt]sx?)$/.test(
                path,
              )
            ? 0
            : 1;
      return rank(a.path) - rank(b.path) || a.path.localeCompare(b.path);
    })
    .map((file) => file.path);
}

export function repositoryDependencyDiscovery(
  file: SeoRepositoryFile,
  files: SeoRepositoryFile[],
) {
  if (file.content === null) return { paths: [], unresolved: [] };
  const available = new Set(
    files
      .filter((entry) => readableSeoRepositoryPath(entry.path))
      .map((entry) => entry.path),
  );
  const imports: string[] = [];
  if (/\.[cm]?[jt]sx?$/.test(file.path)) {
    const source = ts.createSourceFile(
      file.path,
      file.content,
      ts.ScriptTarget.Latest,
      true,
    );
    const visit = (node: ts.Node) => {
      if (
        (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
        node.moduleSpecifier &&
        ts.isStringLiteralLike(node.moduleSpecifier)
      )
        imports.push(node.moduleSpecifier.text);
      else if (
        ts.isImportEqualsDeclaration(node) &&
        ts.isExternalModuleReference(node.moduleReference) &&
        node.moduleReference.expression &&
        ts.isStringLiteralLike(node.moduleReference.expression)
      )
        imports.push(node.moduleReference.expression.text);
      else if (
        ts.isCallExpression(node) &&
        (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
          (ts.isIdentifier(node.expression) &&
            node.expression.text === "require")) &&
        node.arguments[0] &&
        ts.isStringLiteralLike(node.arguments[0])
      )
        imports.push(node.arguments[0].text);
      ts.forEachChild(node, visit);
    };
    visit(source);
  } else {
    imports.push(
      ...[
        ...file.content.matchAll(
          /(?:\b(?:import|export)\s+(?:[^;]*?\s+from\s*)?["']([^"']+)["']|\b(?:require|import)\s*\(\s*["']([^"']+)["']\s*\)|@import\s+["']([^"']+)["'])/g,
        ),
      ].flatMap((match) => match[1] ?? match[2] ?? match[3] ?? []),
    );
  }
  const paths = new Set<string>();
  const unresolved = new Set<string>();
  const aliases: { pattern: string; destinations: string[]; base: string }[] =
    [];
  for (const config of files.filter(
    (entry) =>
      /(?:^|\/)tsconfig\.json$/.test(entry.path) && entry.content !== null,
  )) {
    try {
      const value: unknown = JSON.parse(config.content ?? "");
      if (
        typeof value !== "object" ||
        value === null ||
        !("compilerOptions" in value) ||
        typeof value.compilerOptions !== "object" ||
        value.compilerOptions === null
      )
        continue;
      const options = value.compilerOptions;
      const base = posix.join(
        posix.dirname(config.path),
        "baseUrl" in options && typeof options.baseUrl === "string"
          ? options.baseUrl
          : ".",
      );
      if (
        !("paths" in options) ||
        typeof options.paths !== "object" ||
        options.paths === null
      )
        continue;
      for (const [pattern, destinations] of Object.entries(options.paths))
        if (
          Array.isArray(destinations) &&
          destinations.every(
            (entry): entry is string => typeof entry === "string",
          )
        )
          aliases.push({ pattern, destinations, base });
    } catch {}
  }
  for (const specifier of imports) {
    const roots = specifier.startsWith(".")
      ? [posix.join(posix.dirname(file.path), specifier)]
      : /^[@~]\//.test(specifier)
        ? [`src/${specifier.slice(2)}`, specifier.slice(2)]
        : [];
    for (const alias of aliases) {
      const [prefix, suffix] = alias.pattern.split("*");
      const matches =
        suffix === undefined
          ? specifier === prefix
          : specifier.startsWith(prefix) && specifier.endsWith(suffix);
      if (matches) {
        const capture =
          suffix === undefined
            ? ""
            : specifier.slice(
                prefix.length,
                suffix ? -suffix.length : undefined,
              );
        roots.unshift(
          ...alias.destinations.map((destination) =>
            posix.join(alias.base, destination.replace("*", capture)),
          ),
        );
      }
    }
    let found = false;
    for (const root of roots) {
      const base = root.replace(/\.(?:mjs|cjs|jsx?|tsx?)$/, "");
      for (const candidate of [
        root,
        ...[
          ".ts",
          ".tsx",
          ".js",
          ".jsx",
          ".mjs",
          ".cjs",
          ".json",
          ".md",
          ".mdx",
          ".css",
          ".astro",
          ".svelte",
          ".vue",
        ].flatMap((extension) => [
          base + extension,
          `${root}/index${extension}`,
        ]),
      ]) {
        if (available.has(candidate)) {
          paths.add(candidate);
          found = true;
          break;
        }
      }
      if (found) break;
    }
    if (roots.length && !found) unresolved.add(specifier);
  }
  return { paths: [...paths], unresolved: [...unresolved] };
}

export function repositoryDependencies(
  file: SeoRepositoryFile,
  files: SeoRepositoryFile[],
) {
  return repositoryDependencyDiscovery(file, files).paths;
}

export function repositoryPublicLinks(file: SeoRepositoryFile) {
  if (file.content === null) return [];
  return [
    ...new Set(
      [...file.content.matchAll(/["'`(](\/(?!\/)[^"'`\s)<>]{0,500})["'`)]/g)]
        .map((match) => match[1])
        .filter((path) => classifyPublicPath(path.split(/[?#]/)[0]) === null),
    ),
  ];
}

function xmlText(value: string) {
  return value
    .replace(
      /&(?:amp|lt|gt|quot|apos);/g,
      (entity) =>
        ({
          "&amp;": "&",
          "&lt;": "<",
          "&gt;": ">",
          "&quot;": '"',
          "&apos;": "'",
        })[entity] ?? entity,
    )
    .trim();
}

export function sitemapLinks(body: string) {
  assertSupportedXml(body);
  if (/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(body))
    throw new Error("XML document types and entities are not allowed.");
  if (!/<(?:[\w.-]+:)?(?:urlset|sitemapindex)(?:\s|>)/i.test(body))
    throw new Error("The response is not a sitemap XML document.");
  const index = /<(?:[\w.-]+:)?sitemapindex(?:\s|>)/i.test(body);
  return {
    index,
    links: [
      ...body.matchAll(
        /<(?:[\w.-]+:)?loc(?:\s[^>]*)?>([\s\S]*?)<\/(?:[\w.-]+:)?loc\s*>/gi,
      ),
    ].map((match) =>
      xmlText(match[1].replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, "$1")),
    ),
  };
}

const normalizeText = (value: string) => value.replace(/\s+/g, " ").trim();
export function publicResponseInventory(
  task: SeoPublicTask,
  response: PublicResponse,
  observedAt: string,
): SeoPublicInventoryEntry {
  const contentType = response.headers["content-type"] ?? "";
  const body = new TextDecoder("utf-8", { fatal: true }).decode(response.body);
  const html = /^(?:text\/html|application\/xhtml\+xml)(?:;|$)/i.test(
    contentType,
  );
  const textType = /^text\/(?:plain|markdown|x-markdown)(?:;|$)/i.test(
    contentType,
  );
  const xml = /^(?:(?:application|text)\/(?:[\w.+-]*\+)?xml)(?:;|$)/i.test(
    contentType,
  );
  let kind = task.kind;
  let title: string | null = null,
    description: string | null = null,
    canonical: string | null = null;
  const indexControls = [response.headers["x-robots-tag"]].filter(
    (value) => value !== undefined,
  );
  let headings: string[] = [],
    links: string[] = [],
    text = body;
  let javascriptShell = false;
  if (html) {
    kind = "html";
    const { document } = parseHTML(body);
    const hasScripts = Boolean(document.querySelector("script"));
    title =
      normalizeText(document.querySelector("title")?.textContent ?? "") || null;
    description =
      document
        .querySelector('meta[name="description"]')
        ?.getAttribute("content") ?? null;
    const canonicalPath = document
      .querySelector('link[rel~="canonical"]')
      ?.getAttribute("href");
    if (canonicalPath) {
      try {
        canonical = new URL(canonicalPath, response.url).href;
      } catch {}
    }
    for (const node of document.querySelectorAll(
      'meta[name="robots"],meta[name="googlebot"]',
    )) {
      const value = node.getAttribute("content");
      if (value) indexControls.push(value);
    }
    links = Array.from(
      document.querySelectorAll("a[href],link[rel='alternate'][href]"),
    )
      .map((node) => node.getAttribute("href") ?? "")
      .filter(Boolean);
    document
      .querySelectorAll("script,style,noscript,template")
      .forEach((node) => node.remove());
    headings = Array.from(document.querySelectorAll("h1,h2,h3,h4,h5,h6"))
      .map((node) => normalizeText(node.textContent ?? ""))
      .filter(Boolean);
    text = normalizeText(
      (document.querySelector("main") ?? document.body)?.textContent ?? "",
    );
    javascriptShell = hasScripts && text.length < 120;
  } else if (xml || (task.kind === "sitemap" && textType)) {
    kind = "sitemap";
    if (response.status >= 200 && response.status < 300 && body.trim())
      links = sitemapLinks(body).links;
  } else if (textType) {
    if (!["robots", "llms"].includes(kind)) kind = "markdown";
    links = [
      ...body.matchAll(
        /\[[^\]]*\]\(\s*<?([^\s)>]+)>?(?:\s+[^)]*)?\)|(?:^|\n)\s*Sitemap:\s*(\S+)/gi,
      ),
    ].map((match) => match[1] ?? match[2]);
    headings = [...body.matchAll(/^#{1,6}\s+(.+)$/gm)].map((match) => match[1]);
  }
  const plainHtmlFallback =
    textType &&
    /^\s*(?:<!doctype\s+html|<(?:html|head|body|script)\b)/i.test(body);
  const supported = (html || textType || xml) && !plainHtmlFallback;
  return {
    ...task,
    kind,
    finalUrl: response.url,
    observedAt,
    outcome: supported ? "captured" : "skipped",
    status: response.status,
    contentType,
    bytes: response.body.length,
    title,
    description,
    canonical,
    indexControls,
    headings: headings.slice(0, 150),
    text: supported ? text.slice(0, 60_000) : "",
    textTruncated: supported && text.length > 60_000,
    links: [...new Set(links)],
    linksTruncated: false,
    javascriptShell,
    detail: supported
      ? null
      : plainHtmlFallback
        ? "The text response contains an HTML application fallback rather than the requested public text representation."
        : "The response MIME type is not a supported public text document.",
  };
}
