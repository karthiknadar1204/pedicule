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
import { parseUserId } from "../../src/lib/domain/ids";
mock.module("server-only", () => ({}));
const { assertAccount, createConnectLink, listResources, verifyResource } =
  await import("../../src/lib/composio");
function fetchHandler(
  handler: (...args: Parameters<typeof fetch>) => ReturnType<typeof fetch>,
) {
  return Object.assign(handler, { preconnect: () => {} });
}
const ownerId = parseUserId("onboarding-unit-owner");
const originalKey = process.env.COMPOSIO_API_KEY;
const originalConfig = process.env.COMPOSIO_GITHUB_AUTH_CONFIG_ID;
let fetchSpy: ReturnType<typeof spyOn<typeof globalThis, "fetch">>;
beforeEach(() => {
  process.env.COMPOSIO_API_KEY = "test-key";
  process.env.COMPOSIO_GITHUB_AUTH_CONFIG_ID = "ac_github";
  fetchSpy = spyOn(globalThis, "fetch");
});
afterEach(() => fetchSpy.mockRestore());
afterAll(() => {
  if (originalKey === undefined) delete process.env.COMPOSIO_API_KEY;
  else process.env.COMPOSIO_API_KEY = originalKey;
  if (originalConfig === undefined)
    delete process.env.COMPOSIO_GITHUB_AUTH_CONFIG_ID;
  else process.env.COMPOSIO_GITHUB_AUTH_CONFIG_ID = originalConfig;
});
const activeAccount = {
  id: "ca_test",
  user_id: ownerId,
  auth_config: { id: "ac_github" },
  toolkit: { slug: "github" },
  status: "ACTIVE",
};

describe("Composio connection boundary", () => {
  test("creates hosted links with the authenticated owner and callback", async () => {
    fetchSpy.mockImplementation(
      fetchHandler(async (_input, init) => {
        expect(JSON.parse(String(init?.body))).toEqual({
          auth_config_id: "ac_github",
          user_id: ownerId,
          callback_url:
            "https://pedicule.test/dashboard/connections/callback?provider=github",
        });
        return Response.json(
          {
            connected_account_id: "ca_test",
            redirect_url: "https://connect.composio.dev/link/test",
          },
          { status: 201 },
        );
      }),
    );
    expect(
      await createConnectLink(
        "github",
        ownerId,
        "https://pedicule.test/dashboard/connections/callback?provider=github",
      ),
    ).toEqual({
      accountId: "ca_test",
      redirectUrl: "https://connect.composio.dev/link/test",
    });
    expect(String(fetchSpy.mock.calls[0]?.[0])).toEndWith(
      "/api/v3.1/connected_accounts/link",
    );
  });

  test("rejects another owner's account, wrong toolkit/config and revoked accounts", async () => {
    for (const change of [
      { user_id: "someone_else" },
      { toolkit: { slug: "gmail" } },
      { auth_config: { id: "ac_other" } },
      { status: "EXPIRED" },
    ]) {
      fetchSpy.mockResolvedValue(
        Response.json({ ...activeAccount, ...change }),
      );
      await expect(
        assertAccount("github", "ca_test", ownerId),
      ).rejects.toMatchObject({ code: "connection_revoked" });
    }
  });

  test("does not verify a resource absent from the current accessible list", async () => {
    fetchSpy.mockImplementation(
      fetchHandler(async (input) =>
        Response.json(
          String(input).includes("connected_accounts/")
            ? activeAccount
            : { status: 200, data: [{ full_name: "owner/allowed" }] },
        ),
      ),
    );
    await expect(
      verifyResource("github", "ca_test", ownerId, "other/private"),
    ).rejects.toMatchObject({ code: "resource_unavailable" });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  test("requires repository content read access and sends no provider writes", async () => {
    const endpoints: string[] = [];
    fetchSpy.mockImplementation(
      fetchHandler(async (input, init) => {
        if (String(input).includes("connected_accounts/"))
          return Response.json(activeAccount);
        const body = JSON.parse(String(init?.body));
        expect(body.method).toBe("GET");
        expect(body.user_id).toBe(ownerId);
        expect(body.connected_account_id).toBe("ca_test");
        endpoints.push(body.endpoint);
        return Response.json(
          body.endpoint.includes("/contents")
            ? { status: 403, data: {} }
            : {
                status: 200,
                data: body.endpoint.includes("/user/repos")
                  ? [{ full_name: "owner/allowed" }]
                  : {},
              },
        );
      }),
    );
    await expect(
      verifyResource("github", "ca_test", ownerId, "owner/allowed"),
    ).rejects.toMatchObject({ code: "insufficient_grant" });
    expect(endpoints).toContain(
      "https://api.github.com/repos/owner/allowed/contents?per_page=1",
    );
  });
  test("finds repositories beyond the first page and reports an explicit resource cap", async () => {
    let pages = 0;
    fetchSpy.mockImplementation(
      fetchHandler(async (input, init) => {
        if (String(input).includes("connected_accounts/"))
          return Response.json(activeAccount);
        pages++;
        const endpoint = new URL(JSON.parse(String(init?.body)).endpoint);
        const page = Number(endpoint.searchParams.get("page"));
        return Response.json({
          status: 200,
          data:
            page === 1
              ? Array.from({ length: 100 }, (_, index) => ({
                  full_name: `owner/repo-${index}`,
                }))
              : [{ full_name: "owner/second-page" }],
        });
      }),
    );
    expect((await listResources("github", "ca_test", ownerId)).at(-1)?.id).toBe(
      "owner/second-page",
    );
    expect(pages).toBe(2);
    fetchSpy.mockImplementation(
      fetchHandler(async (input) =>
        Response.json(
          String(input).includes("connected_accounts/")
            ? activeAccount
            : {
                status: 200,
                data: Array.from({ length: 100 }, (_, index) => ({
                  full_name: `owner/repo-${index}`,
                })),
              },
        ),
      ),
    );
    await expect(
      listResources("github", "ca_test", ownerId),
    ).rejects.toMatchObject({ code: "resource_limit" });
  });
});
