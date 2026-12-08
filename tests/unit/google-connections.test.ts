import {
  afterAll,
  afterEach,
  beforeEach,
  expect,
  mock,
  spyOn,
  test,
} from "bun:test";
import { parseUserId } from "../../src/lib/domain/ids";
mock.module("server-only", () => ({}));
const {
  assertAccount,
  listConnectedGoogleAccounts,
  readGoogleIdentity,
  querySearchConsole,
  submitSearchConsoleSitemap,
} = await import("../../src/lib/composio");
const ownerId = parseUserId("google-owner");
const envNames = [
  "COMPOSIO_API_KEY",
  "COMPOSIO_SEARCH_CONSOLE_AUTH_CONFIG_ID",
  "COMPOSIO_SEARCH_CONSOLE_MANAGEMENT_AUTH_CONFIG_ID",
];
const originalEnv = new Map(envNames.map((key) => [key, process.env[key]]));
let fetchSpy: ReturnType<typeof spyOn<typeof globalThis, "fetch">>;
const account = {
  id: "ca_google",
  user_id: ownerId,
  toolkit: { slug: "google_search_console" },
  auth_config: { id: "ac_read" },
  status: "ACTIVE",
};
const identity = {
  id: "google-subject",
  email: "owner@example.com",
  verified_email: true,
  name: "Owner",
};
beforeEach(() => {
  process.env.COMPOSIO_API_KEY = "unit";
  process.env.COMPOSIO_SEARCH_CONSOLE_AUTH_CONFIG_ID = "ac_read";
  process.env.COMPOSIO_SEARCH_CONSOLE_MANAGEMENT_AUTH_CONFIG_ID = "ac_manage";
  fetchSpy = spyOn(globalThis, "fetch");
});
afterEach(() => fetchSpy.mockRestore());
afterAll(() => {
  for (const [key, value] of originalEnv) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});
function upstream(
  handler: (url: string, body: Record<string, unknown>) => unknown,
) {
  fetchSpy.mockImplementation(
    Object.assign(
      async (
        url: Parameters<typeof fetch>[0],
        init?: Parameters<typeof fetch>[1],
      ) =>
        Response.json(
          handler(String(url), init?.body ? JSON.parse(String(init.body)) : {}),
        ),
      { preconnect: () => {} },
    ),
  );
}
test("previous Google accounts list remains owner/config/toolkit isolated and verifies identity", async () => {
  upstream((url, body) => {
    if (url.includes("connected_accounts?")) {
      const params = new URL(url).searchParams;
      expect(params.get("user_ids")).toBe(ownerId);
      expect(params.get("auth_config_ids")).toBe("ac_read");
      expect(params.get("statuses")).toBe("ACTIVE");
      return {
        items: [
          account,
          { ...account, id: "foreign", user_id: "other" },
          { ...account, id: "wrong-config", auth_config: { id: "other" } },
        ],
      };
    }
    if (url.includes("connected_accounts/")) return account;
    expect(body.endpoint).toBe("https://www.googleapis.com/oauth2/v2/userinfo");
    expect(body.method).toBe("GET");
    return { status: 200, data: identity };
  });
  expect(
    await listConnectedGoogleAccounts("google_search_console", ownerId),
  ).toEqual([
    {
      id: "ca_google",
      identity: {
        email: "owner@example.com",
        name: "Owner",
        subject: "google-subject",
      },
    },
  ]);
});
test("unverified email and foreign broker account never become a verified Google identity", async () => {
  upstream((url) =>
    url.includes("connected_accounts/")
      ? account
      : { status: 200, data: { ...identity, verified_email: false } },
  );
  await expect(
    readGoogleIdentity("google_search_console", "ca_google", ownerId),
  ).rejects.toMatchObject({ code: "identity_unavailable" });
  upstream(() => ({ ...account, user_id: "other" }));
  await expect(
    assertAccount("google_search_console", "ca_google", ownerId),
  ).rejects.toMatchObject({ code: "connection_revoked" });
});
test("Google read errors distinguish revoked, insufficient grant and temporary failure", async () => {
  const query = {
    startDate: "2026-11-01",
    endDate: "2026-11-28",
    type: "web" as const,
    dataState: "final" as const,
    dimensions: [],
    aggregationType: "byProperty" as const,
    rowLimit: 1,
    startRow: 0,
  };
  for (const [status, code] of [
    [401, "connection_revoked"],
    [403, "insufficient_grant"],
    [503, "temporary_failure"],
  ]) {
    upstream(() => ({ status, data: {} }));
    await expect(
      querySearchConsole({
        ownerId,
        accountId: "ca_google",
        siteUrl: "sc-domain:example.com",
        query,
      }),
    ).rejects.toMatchObject({ code });
  }
  upstream((_url, body) => {
    expect(body.body).toEqual(query);
    return { status: 200, data: {} };
  });
  expect(
    await querySearchConsole({
      ownerId,
      accountId: "ca_google",
      siteUrl: "sc-domain:example.com",
      query,
    }),
  ).toEqual({});
});
test("sitemap management uses only configured management account and fixed canonical PUT without a body", async () => {
  const writes: Record<string, unknown>[] = [];
  upstream((url, body) => {
    if (url.includes("connected_accounts/"))
      return { ...account, auth_config: { id: "ac_manage" } };
    if (body.method === "PUT") {
      writes.push(body);
      return { status: 204 };
    }
    return {
      status: 200,
      data: {
        siteEntry: [
          { siteUrl: "sc-domain:example.com", permissionLevel: "siteFullUser" },
        ],
      },
    };
  });
  await submitSearchConsoleSitemap({
    ownerId,
    accountId: "ca_google",
    siteUrl: "sc-domain:example.com",
    sitemapUrl: "https://example.com/sitemap.xml",
  });
  expect(writes).toEqual([
    {
      connected_account_id: "ca_google",
      user_id: ownerId,
      endpoint:
        "https://www.googleapis.com/webmasters/v3/sites/sc-domain%3Aexample.com/sitemaps/https%3A%2F%2Fexample.com%2Fsitemap.xml",
      method: "PUT",
    },
  ]);
  await expect(
    submitSearchConsoleSitemap({
      ownerId,
      accountId: "ca_google",
      siteUrl: "sc-domain:example.com",
      sitemapUrl: "https://evil-example.com/sitemap.xml",
    }),
  ).rejects.toMatchObject({ code: "property_mismatch" });
  expect(writes).toHaveLength(1);
  upstream((url) => (url.includes("connected_accounts/") ? account : {}));
  await expect(
    submitSearchConsoleSitemap({
      ownerId,
      accountId: "ca_google",
      siteUrl: "sc-domain:example.com",
      sitemapUrl: "https://example.com/sitemap.xml",
    }),
  ).rejects.toMatchObject({ code: "connection_revoked" });
});
