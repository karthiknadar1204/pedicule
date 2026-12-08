import "server-only";
import { z } from "zod";
import {
  propertyCoversUrl,
  searchAnalyticsRequestSchema,
} from "./search-console/query";
import type {
  SearchConsoleFilterGroup,
  SearchConsoleSearchType,
} from "./search-console/query";
import type { UserId } from "@/lib/domain/ids";

export const providerRegistry = {
  google_search_console: {
    label: "Google Search Console",
    toolkit: "google_search_console",
    authConfigEnv: "COMPOSIO_SEARCH_CONSOLE_AUTH_CONFIG_ID",
  },
  google_analytics: {
    label: "Google Analytics",
    toolkit: "google_analytics",
    authConfigEnv: "COMPOSIO_ANALYTICS_AUTH_CONFIG_ID",
  },
  github: {
    label: "GitHub",
    toolkit: "github",
    authConfigEnv: "COMPOSIO_GITHUB_AUTH_CONFIG_ID",
  },
} satisfies Record<
  string,
  { label: string; toolkit: string; authConfigEnv: string }
>;
export type Provider = keyof typeof providerRegistry;
export const requiredProviders: Provider[] = [
  "google_search_console",
  "github",
];
export type Resource = { id: string; label: string };
export type GoogleAuthMode = "reporting" | "management";
export type GoogleIdentity = {
  email: string;
  name: string | null;
  subject: string;
};
export class ConnectionError extends Error {
  constructor(public readonly code: string) {
    super(code);
  }
}
export function parseProvider(value: unknown): Provider {
  if (
    value === "google_search_console" ||
    value === "google_analytics" ||
    value === "github"
  )
    return value;
  throw new ConnectionError("invalid_provider");
}
export function isComposioConfigured(provider: Provider) {
  return Boolean(
    process.env.COMPOSIO_API_KEY &&
    process.env[providerRegistry[provider].authConfigEnv],
  );
}
function config(provider: Provider, mode: GoogleAuthMode = "reporting") {
  const apiKey = process.env.COMPOSIO_API_KEY;
  const authConfigId =
    process.env[
      provider === "google_search_console" && mode === "management"
        ? "COMPOSIO_SEARCH_CONSOLE_MANAGEMENT_AUTH_CONFIG_ID"
        : providerRegistry[provider].authConfigEnv
    ];
  if (!apiKey || !authConfigId) throw new ConnectionError("not_configured");
  return { apiKey, authConfigId };
}
function record(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    throw new ConnectionError("connection_failed");
  return Object.fromEntries(Object.entries(value));
}
function string(value: unknown): string {
  if (typeof value !== "string" || !value)
    throw new ConnectionError("connection_failed");
  return value;
}
function array(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new ConnectionError("connection_failed");
  return value;
}
async function request(
  provider: Provider,
  path: string,
  body?: unknown,
): Promise<unknown> {
  const apiKey = process.env.COMPOSIO_API_KEY;
  if (!apiKey) throw new ConnectionError("not_configured");
  const response = await fetch(`https://backend.composio.dev/api/v3.1${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "x-api-key": apiKey, "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok)
    throw new ConnectionError(
      response.status === 401 || response.status === 403
        ? "connection_revoked"
        : "temporary_failure",
    );
  return response.json();
}
export async function createConnectLink(
  provider: Provider,
  ownerId: UserId,
  callbackUrl: string,
  mode: GoogleAuthMode = "reporting",
) {
  const result = record(
    await request(provider, "/connected_accounts/link", {
      auth_config_id: config(provider, mode).authConfigId,
      user_id: ownerId,
      callback_url: callbackUrl,
    }),
  );
  const redirectUrl = new URL(string(result.redirect_url));
  if (
    redirectUrl.protocol !== "https:" ||
    redirectUrl.username ||
    redirectUrl.password
  )
    throw new ConnectionError("connection_failed");
  return {
    accountId: string(result.connected_account_id),
    redirectUrl: redirectUrl.href,
  };
}
export async function assertAccount(
  provider: Provider,
  accountId: string,
  ownerId: UserId,
  mode: GoogleAuthMode = "reporting",
) {
  const account = record(
    await request(
      provider,
      `/connected_accounts/${encodeURIComponent(accountId)}`,
    ),
  );
  if (
    account.id !== accountId ||
    account.user_id !== ownerId ||
    record(account.auth_config).id !== config(provider, mode).authConfigId ||
    record(account.toolkit).slug !== providerRegistry[provider].toolkit ||
    account.is_disabled === true ||
    record(account.auth_config).is_disabled === true
  ) {
    throw new ConnectionError("connection_revoked");
  }
  if (account.status !== "ACTIVE") {
    throw new ConnectionError(
      account.status === "INITIATED" || account.status === "INITIALIZING"
        ? "connection_pending"
        : "connection_revoked",
    );
  }
}
async function proxy(
  provider: Provider,
  accountId: string,
  ownerId: UserId,
  endpoint: string,
  body?: unknown,
  method: "GET" | "POST" | "PUT" = body === undefined ? "GET" : "POST",
) {
  const response = record(
    await request(provider, "/tools/execute/proxy", {
      connected_account_id: accountId,
      user_id: ownerId,
      endpoint,
      method,
      ...(body === undefined ? {} : { body }),
    }),
  );
  if (
    typeof response.status !== "number" ||
    response.status < 200 ||
    response.status >= 300
  ) {
    throw new ConnectionError(
      response.status === 401
        ? "connection_revoked"
        : response.status === 403
          ? "insufficient_grant"
          : response.status === 404
            ? "resource_unavailable"
            : "temporary_failure",
    );
  }
  return response.data;
}
export async function listResources(
  provider: Provider,
  accountId: string,
  ownerId: UserId,
  mode: GoogleAuthMode = "reporting",
): Promise<Resource[]> {
  await assertAccount(provider, accountId, ownerId, mode);
  if (provider === "github") {
    const resources: Resource[] = [];
    for (let page = 1; page <= 5; page++) {
      const data = array(
        await proxy(
          provider,
          accountId,
          ownerId,
          `https://api.github.com/user/repos?per_page=100&sort=updated&affiliation=owner,collaborator,organization_member&page=${page}`,
        ),
      );
      resources.push(
        ...data.map((entry) => {
          const repo = record(entry);
          return { id: string(repo.full_name), label: string(repo.full_name) };
        }),
      );
      if (data.length < 100) return resources;
    }
    const overflow = array(
      await proxy(
        provider,
        accountId,
        ownerId,
        "https://api.github.com/user/repos?per_page=1&sort=updated&affiliation=owner,collaborator,organization_member&page=501",
      ),
    );
    if (overflow.length === 0) return resources;
    throw new ConnectionError("resource_limit");
  }
  if (provider === "google_search_console") {
    const data = record(
      await proxy(
        provider,
        accountId,
        ownerId,
        "https://www.googleapis.com/webmasters/v3/sites",
      ),
    );
    return array(data.siteEntry ?? [])
      .filter((entry) => record(entry).permissionLevel !== "siteUnverifiedUser")
      .map((entry) => {
        const site = record(entry);
        return { id: string(site.siteUrl), label: string(site.siteUrl) };
      });
  }
  const resources: Resource[] = [];
  let pageToken = "";
  for (let page = 0; page < 5; page++) {
    const endpoint = new URL(
      "https://analyticsadmin.googleapis.com/v1beta/accountSummaries",
    );
    endpoint.searchParams.set("pageSize", "200");
    if (pageToken) endpoint.searchParams.set("pageToken", pageToken);
    const data = record(
      await proxy(provider, accountId, ownerId, endpoint.href),
    );
    resources.push(
      ...array(data.accountSummaries ?? []).flatMap((entry) =>
        array(record(entry).propertySummaries ?? []).map((item) => {
          const property = record(item);
          return {
            id: string(property.property),
            label: `${string(property.displayName)} (${string(property.property)})`,
          };
        }),
      ),
    );
    if (!data.nextPageToken) return resources;
    pageToken = string(data.nextPageToken);
  }
  throw new ConnectionError("resource_limit");
}
export async function verifyResource(
  provider: Provider,
  accountId: string,
  ownerId: UserId,
  resourceId: string,
  mode: GoogleAuthMode = "reporting",
) {
  const resources = await listResources(provider, accountId, ownerId, mode);
  if (!resources.some((resource) => resource.id === resourceId))
    throw new ConnectionError(
      provider === "google_search_console"
        ? "missing_property"
        : "resource_unavailable",
    );
  if (provider === "github") {
    const path = resourceId.split("/").map(encodeURIComponent).join("/");
    await proxy(
      provider,
      accountId,
      ownerId,
      `https://api.github.com/repos/${path}`,
    );
    await proxy(
      provider,
      accountId,
      ownerId,
      `https://api.github.com/repos/${path}/contents?per_page=1`,
    );
  } else if (provider === "google_search_console") {
    const endDate = new Date(Date.now() - 3 * 86400000)
      .toISOString()
      .slice(0, 10);
    const result = await proxy(
      provider,
      accountId,
      ownerId,
      `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(resourceId)}/searchAnalytics/query`,
      { startDate: endDate, endDate, rowLimit: 1 },
    );
    if (
      !z
        .object({
          rows: z
            .array(
              z.object({
                clicks: z.number().finite().nonnegative(),
                impressions: z.number().finite().nonnegative(),
                ctr: z.number().finite().min(0).max(1),
                position: z.number().finite().nonnegative(),
              }),
            )
            .max(1)
            .optional(),
        })
        .safeParse(result).success
    )
      throw new ConnectionError("temporary_failure");
  } else {
    if (!/^properties\/\d+$/.test(resourceId))
      throw new ConnectionError("resource_unavailable");
    await proxy(
      provider,
      accountId,
      ownerId,
      `https://analyticsdata.googleapis.com/v1beta/${resourceId}:runReport`,
      {
        dateRanges: [{ startDate: "7daysAgo", endDate: "yesterday" }],
        metrics: [{ name: "activeUsers" }],
        limit: "1",
      },
    );
  }
}

export type SearchAnalyticsRequest = {
  startDate: string;
  endDate: string;
  type: SearchConsoleSearchType;
  dataState: "final";
  dimensions: ("date" | "query" | "page" | "country" | "device")[];
  aggregationType: "byProperty" | "byPage";
  rowLimit: number;
  startRow: number;
  dimensionFilterGroups?: SearchConsoleFilterGroup[];
};
export async function querySearchConsole({
  accountId,
  ownerId,
  siteUrl,
  query,
}: {
  accountId: string;
  ownerId: UserId;
  siteUrl: string;
  query: SearchAnalyticsRequest;
}): Promise<unknown> {
  return proxy(
    "google_search_console",
    accountId,
    ownerId,
    `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`,
    searchAnalyticsRequestSchema.parse(query),
  );
}

export type GitHubOperation =
  | { kind: "repository" }
  | { kind: "reference"; branch: string }
  | { kind: "commit"; sha: string }
  | { kind: "tree"; sha: string }
  | { kind: "blob"; sha: string }
  | { kind: "archive"; sha: string }
  | { kind: "content"; path: string; sha: string }
  | { kind: "compare"; base: string; head: string }
  | { kind: "pull_requests"; branch: string; base: string }
  | { kind: "pull_request"; number: number }
  | { kind: "status"; sha: string }
  | { kind: "checks"; sha: string }
  | {
      kind: "create_tree";
      baseTree: string;
      entries: (
        | { path: string; mode: "100644"; type: "blob"; content: string }
        | { path: string; mode: "100644"; type: "blob"; sha: null }
      )[];
    }
  | {
      kind: "create_commit";
      tree: string;
      parent: string;
      message: string;
      date: string;
    }
  | { kind: "create_reference"; branch: string; sha: string }
  | {
      kind: "create_pull_request";
      title: string;
      body: string;
      branch: string;
      base: string;
    };

export type GitHubProxyResponse = {
  status: number;
  data: unknown;
  binaryData: unknown;
};

export async function executeGitHubOperation({
  accountId,
  ownerId,
  repository,
  operation,
}: {
  accountId: string;
  ownerId: UserId;
  repository: string;
  operation: GitHubOperation;
}): Promise<GitHubProxyResponse> {
  if (!/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(repository))
    throw new ConnectionError("resource_unavailable");
  const prefix = `https://api.github.com/repos/${repository.split("/").map(encodeURIComponent).join("/")}`;
  const segment = (value: string) =>
    value.split("/").map(encodeURIComponent).join("/");
  let path: string;
  let body: unknown;
  switch (operation.kind) {
    case "repository":
      path = "";
      break;
    case "reference":
      path = `/git/ref/heads/${segment(operation.branch)}`;
      break;
    case "commit":
      path = `/git/commits/${encodeURIComponent(operation.sha)}`;
      break;
    case "tree":
      path = `/git/trees/${encodeURIComponent(operation.sha)}?recursive=1`;
      break;
    case "blob":
      path = `/git/blobs/${encodeURIComponent(operation.sha)}`;
      break;
    case "archive":
      path = `/tarball/${encodeURIComponent(operation.sha)}`;
      break;
    case "content":
      path = `/contents/${segment(operation.path)}?ref=${encodeURIComponent(operation.sha)}`;
      break;
    case "compare":
      path = `/compare/${encodeURIComponent(operation.base)}...${encodeURIComponent(operation.head)}?per_page=100`;
      break;
    case "pull_requests":
      path = `/pulls?state=all&head=${encodeURIComponent(`${repository.split("/")[0]}:${operation.branch}`)}&base=${encodeURIComponent(operation.base)}&per_page=100`;
      break;
    case "pull_request":
      path = `/pulls/${operation.number}`;
      break;
    case "status":
      path = `/commits/${encodeURIComponent(operation.sha)}/status`;
      break;
    case "checks":
      path = `/commits/${encodeURIComponent(operation.sha)}/check-runs?per_page=100`;
      break;
    case "create_tree":
      path = "/git/trees";
      body = { base_tree: operation.baseTree, tree: operation.entries };
      break;
    case "create_commit": {
      path = "/git/commits";
      const identity = {
        name: "Pedicule",
        email: "automation@pedicule.local",
        date: operation.date,
      };
      body = {
        tree: operation.tree,
        parents: [operation.parent],
        message: operation.message,
        author: identity,
        committer: identity,
      };
      break;
    }
    case "create_reference":
      path = "/git/refs";
      body = { ref: `refs/heads/${operation.branch}`, sha: operation.sha };
      break;
    case "create_pull_request":
      path = "/pulls";
      body = {
        title: operation.title,
        body: operation.body,
        head: operation.branch,
        base: operation.base,
        draft: true,
        maintainer_can_modify: false,
      };
      break;
    default: {
      const exhaustive: never = operation;
      throw new Error(`Unsupported GitHub operation: ${exhaustive}`);
    }
  }
  const response = record(
    await request("github", "/tools/execute/proxy", {
      connected_account_id: accountId,
      user_id: ownerId,
      endpoint: `${prefix}${path}`,
      method: body === undefined ? "GET" : "POST",
      ...(body === undefined ? {} : { body }),
    }),
  );
  if (typeof response.status !== "number" || !Number.isInteger(response.status))
    throw new ConnectionError("connection_failed");
  return {
    status: response.status,
    data: response.data,
    binaryData: response.binary_data ?? null,
  };
}

export async function readGoogleIdentity(
  provider: Exclude<Provider, "github">,
  accountId: string,
  ownerId: UserId,
  mode: GoogleAuthMode = "reporting",
): Promise<GoogleIdentity> {
  await assertAccount(provider, accountId, ownerId, mode);
  const identity = z
    .object({
      id: z.string().min(1),
      email: z.email(),
      verified_email: z.literal(true),
      name: z.string().optional(),
    })
    .safeParse(
      await proxy(
        provider,
        accountId,
        ownerId,
        "https://www.googleapis.com/oauth2/v2/userinfo",
      ),
    );
  if (!identity.success) throw new ConnectionError("identity_unavailable");
  return {
    subject: identity.data.id,
    email: identity.data.email,
    name: identity.data.name ?? null,
  };
}
export async function listConnectedGoogleAccounts(
  provider: Exclude<Provider, "github">,
  ownerId: UserId,
  mode: GoogleAuthMode = "reporting",
) {
  const accounts: { id: string; identity: GoogleIdentity }[] = [];
  let cursor = "";
  for (let page = 0; page < 5; page++) {
    const params = new URLSearchParams({
      user_ids: ownerId,
      auth_config_ids: config(provider, mode).authConfigId,
      toolkit_slugs: providerRegistry[provider].toolkit,
      statuses: "ACTIVE",
      limit: "20",
    });
    if (cursor) params.set("cursor", cursor);
    const data = record(
      await request(provider, `/connected_accounts?${params}`),
    );
    for (const item of array(data.items)) {
      const account = record(item);
      if (
        account.user_id !== ownerId ||
        record(account.auth_config).id !==
          config(provider, mode).authConfigId ||
        record(account.toolkit).slug !== providerRegistry[provider].toolkit ||
        account.status !== "ACTIVE" ||
        account.is_disabled === true
      )
        continue;
      const id = string(account.id);
      try {
        accounts.push({
          id,
          identity: await readGoogleIdentity(provider, id, ownerId, mode),
        });
      } catch (error) {
        if (
          !(error instanceof ConnectionError) ||
          ![
            "connection_revoked",
            "insufficient_grant",
            "identity_unavailable",
          ].includes(error.code)
        )
          throw error;
      }
    }
    if (!data.next_cursor) return accounts;
    cursor = string(data.next_cursor);
  }
  throw new ConnectionError("resource_limit");
}
export async function searchConsolePermission(
  accountId: string,
  ownerId: UserId,
  siteUrl: string,
  mode: GoogleAuthMode = "reporting",
) {
  await assertAccount("google_search_console", accountId, ownerId, mode);
  const result = z
    .object({
      siteEntry: z
        .array(
          z.object({
            siteUrl: z.string(),
            permissionLevel: z.enum([
              "siteOwner",
              "siteFullUser",
              "siteRestrictedUser",
              "siteUnverifiedUser",
            ]),
          }),
        )
        .optional(),
    })
    .parse(
      await proxy(
        "google_search_console",
        accountId,
        ownerId,
        "https://www.googleapis.com/webmasters/v3/sites",
      ),
    );
  const property = result.siteEntry?.find(
    (site) =>
      site.siteUrl === siteUrl && site.permissionLevel !== "siteUnverifiedUser",
  );
  if (!property) throw new ConnectionError("missing_property");
  return property.permissionLevel;
}
export async function inspectSearchConsoleUrl({
  accountId,
  ownerId,
  siteUrl,
  inspectionUrl,
}: {
  accountId: string;
  ownerId: UserId;
  siteUrl: string;
  inspectionUrl: string;
}) {
  return proxy(
    "google_search_console",
    accountId,
    ownerId,
    "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect",
    { siteUrl, inspectionUrl, languageCode: "en-US" },
  );
}
export async function readSearchConsoleSitemaps({
  accountId,
  ownerId,
  siteUrl,
  sitemapUrl,
}: {
  accountId: string;
  ownerId: UserId;
  siteUrl: string;
  sitemapUrl?: string;
}) {
  return proxy(
    "google_search_console",
    accountId,
    ownerId,
    `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl)}/sitemaps${sitemapUrl ? `/${encodeURIComponent(sitemapUrl)}` : ""}`,
  );
}
export async function submitSearchConsoleSitemap({
  accountId,
  ownerId,
  siteUrl,
  sitemapUrl,
}: {
  accountId: string;
  ownerId: UserId;
  siteUrl: string;
  sitemapUrl: string;
}) {
  const permission = await searchConsolePermission(
    accountId,
    ownerId,
    siteUrl,
    "management",
  );
  if (permission !== "siteOwner" && permission !== "siteFullUser")
    throw new ConnectionError("insufficient_grant");
  if (!propertyCoversUrl(siteUrl, sitemapUrl))
    throw new ConnectionError("property_mismatch");
  const url = new URL(sitemapUrl);
  if (url.href !== sitemapUrl || url.search || url.hash)
    throw new ConnectionError("property_mismatch");
  await proxy(
    "google_search_console",
    accountId,
    ownerId,
    `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl)}/sitemaps/${encodeURIComponent(sitemapUrl)}`,
    undefined,
    "PUT",
  );
}
