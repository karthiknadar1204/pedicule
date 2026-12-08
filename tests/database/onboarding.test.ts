import { expect, spyOn, test } from "bun:test";
import { eq, inArray } from "drizzle-orm";
import { db } from "../../src/db/client";
import { listProjectsForOwner } from "../../src/db/queries";
import { connections, users, workspaces } from "../../src/db/schema";
import { parseUserId } from "../../src/lib/domain/ids";
import {
  connectProviderForOwner,
  finishOnboardingForOwner,
  getOnboardingData,
  listResourcesForConnection,
  parseWebsite,
  refreshProviderForOwner,
  saveWebsiteForOwner,
  selectResourceForOwner,
} from "../../src/lib/connections";

test("onboarding persists verified selection, rejects foreign access and stale OAuth attempts", async () => {
  const ownerA = parseUserId(`onboarding-a-${crypto.randomUUID()}`);
  const ownerB = parseUserId(`onboarding-b-${crypto.randomUUID()}`);
  const originalKey = process.env.COMPOSIO_API_KEY;
  const originalConfig = process.env.COMPOSIO_GITHUB_AUTH_CONFIG_ID;
  const originalAnalyticsConfig = process.env.COMPOSIO_ANALYTICS_AUTH_CONFIG_ID;
  const originalSearchConfig =
    process.env.COMPOSIO_SEARCH_CONSOLE_AUTH_CONFIG_ID;
  const originalUrl = process.env.BETTER_AUTH_URL;
  process.env.COMPOSIO_API_KEY = "onboarding-fixture-key";
  process.env.COMPOSIO_GITHUB_AUTH_CONFIG_ID = "ac_fixture";
  process.env.COMPOSIO_ANALYTICS_AUTH_CONFIG_ID = "ac_analytics_fixture";
  process.env.COMPOSIO_SEARCH_CONSOLE_AUTH_CONFIG_ID = "ac_search_fixture";
  process.env.BETTER_AUTH_URL = "https://pedicule.test";
  let upstreamOwner = ownerA;
  let replaceAttempt = false;
  let pauseAccount: { entered: () => void; resume: Promise<void> } | null =
    null;
  let pauseContent: { entered: () => void; resume: Promise<void> } | null =
    null;
  const realFetch = globalThis.fetch;
  const fetchSpy = spyOn(globalThis, "fetch").mockImplementation(
    Object.assign(
      async (
        input: Parameters<typeof fetch>[0],
        init?: Parameters<typeof fetch>[1],
      ) => {
        if (!String(input).startsWith("https://backend.composio.dev/"))
          return realFetch(input, init);
        if (String(input).endsWith("/link"))
          return Response.json({
            connected_account_id: "ca_fixture",
            redirect_url: "https://connect.composio.dev/link/fixture",
          });
        if (String(input).includes("/connected_accounts/")) {
          if (pauseAccount) {
            const barrier = pauseAccount;
            pauseAccount = null;
            barrier.entered();
            await barrier.resume;
          }
          const account = String(input).split("/").at(-1);
          const provider =
            account === "ca_analytics_fixture"
              ? "google_analytics"
              : account === "ca_search_fixture"
                ? "google_search_console"
                : "github";
          return Response.json({
            id: account,
            user_id: upstreamOwner,
            status: "ACTIVE",
            toolkit: { slug: provider },
            auth_config: {
              id:
                provider === "google_analytics"
                  ? "ac_analytics_fixture"
                  : provider === "google_search_console"
                    ? "ac_search_fixture"
                    : "ac_fixture",
            },
          });
        }
        const body = JSON.parse(String(init?.body));
        if (pauseContent && String(body.endpoint).includes("/contents")) {
          const barrier = pauseContent;
          pauseContent = null;
          barrier.entered();
          await barrier.resume;
        }
        if (replaceAttempt && String(body.endpoint).includes("/contents")) {
          const data = await getOnboardingData(ownerA);
          if (!data.project) throw new Error("Fixture project missing.");
          await db
            .update(connections)
            .set({
              externalAccountId: "ca_newer",
              status: "pending",
              resourceId: null,
              verifiedAt: null,
            })
            .where(eq(connections.projectId, data.project.id));
        }
        if (String(body.endpoint).endsWith("/userinfo"))
          return Response.json({
            status: 200,
            data: {
              id: "fixture-subject",
              email: "fixture@example.com",
              verified_email: true,
              name: "Fixture",
            },
          });
        if (String(body.endpoint).includes("accountSummaries"))
          return Response.json({
            status: 200,
            data: {
              accountSummaries: [
                {
                  propertySummaries: [
                    {
                      property: "properties/123",
                      displayName: "Fixture analytics",
                    },
                  ],
                },
              ],
            },
          });
        if (String(body.endpoint).endsWith("/sites"))
          return Response.json({
            status: 200,
            data: {
              siteEntry: [
                {
                  siteUrl: "https://example.com/",
                  permissionLevel: "siteOwner",
                },
              ],
            },
          });
        return Response.json({
          status: 200,
          data: String(body.endpoint).includes("/user/repos")
            ? [{ full_name: "fixture/website" }]
            : {},
        });
      },
      { preconnect: () => {} },
    ),
  );
  try {
    await db.insert(users).values([
      { id: ownerA, name: "Owner A", email: `${ownerA}@pedicule.test` },
      { id: ownerB, name: "Owner B", email: `${ownerB}@pedicule.test` },
    ]);
    await db.insert(workspaces).values([
      { ownerId: ownerA, name: "Owner A" },
      { ownerId: ownerB, name: "Owner B" },
    ]);
    for (const website of [
      "http://localhost",
      "http://127.0.0.1",
      "https://user:password@example.com",
      "file:///etc/passwd",
    ])
      expect(() => parseWebsite(website)).toThrow();
    await saveWebsiteForOwner(ownerA, "https://example.com/#intro", "Example");
    expect((await getOnboardingData(ownerA)).project?.websiteUrl).toBe(
      "https://example.com/",
    );
    expect((await getOnboardingData(ownerB)).project).toBeNull();
    expect(await connectProviderForOwner(ownerA, "github")).toBe(
      "https://connect.composio.dev/link/fixture",
    );
    let connection = (await getOnboardingData(ownerA)).connections[0];
    if (!connection) throw new Error("Fixture connection missing.");
    expect(connection.status).toBe("pending");
    await expect(
      listResourcesForConnection(connection, ownerB),
    ).rejects.toMatchObject({ code: "resource_unavailable" });
    upstreamOwner = ownerB;
    await expect(
      refreshProviderForOwner(ownerA, "github"),
    ).rejects.toMatchObject({ code: "connection_revoked" });
    expect((await getOnboardingData(ownerA)).connections[0]?.status).toBe(
      "pending",
    );
    upstreamOwner = ownerA;
    expect(await refreshProviderForOwner(ownerA, "github")).toBe(
      "choose_resource",
    );
    await expect(
      selectResourceForOwner(ownerA, "github", "someone/private"),
    ).rejects.toMatchObject({ code: "resource_unavailable" });
    let releaseRefresh = () => {};
    let refreshEntered = () => {};
    const refreshWaiting = new Promise<void>((resolve) => {
      refreshEntered = resolve;
    });
    pauseAccount = {
      entered: refreshEntered,
      resume: new Promise<void>((resolve) => {
        releaseRefresh = resolve;
      }),
    };
    const staleRefresh = refreshProviderForOwner(ownerA, "github");
    await refreshWaiting;
    await selectResourceForOwner(ownerA, "github", "fixture/website");
    releaseRefresh();
    await expect(staleRefresh).rejects.toMatchObject({
      code: "connection_pending",
    });
    connection = (await getOnboardingData(ownerA)).connections[0];
    expect(connection?.status).toBe("ready");
    expect(connection?.resourceId).toBe("fixture/website");
    expect(connection?.verifiedAt).toBeInstanceOf(Date);
    await finishOnboardingForOwner(ownerA);
    const project = (await getOnboardingData(ownerA)).project;
    if (!project) throw new Error("Fixture project missing.");
    await db.insert(connections).values([
      {
        workspaceId: project.workspaceId,
        projectId: project.id,
        provider: "google_analytics",
        status: "needs_selection",
        externalAccountId: "ca_analytics_fixture",
      },
      {
        workspaceId: project.workspaceId,
        projectId: project.id,
        provider: "google_search_console",
        status: "needs_selection",
        externalAccountId: "ca_search_fixture",
      },
    ]);
    await selectResourceForOwner(
      ownerA,
      "google_search_console",
      "https://example.com/",
    );
    await finishOnboardingForOwner(ownerA);
    const analyticsLater = (await getOnboardingData(ownerA)).connections.find(
      (row) => row.provider === "google_analytics",
    );
    expect(analyticsLater?.status).toBe("needs_selection");
    expect(analyticsLater?.resourceId).toBeNull();
    expect(analyticsLater?.verifiedAt).toBeNull();
    await selectResourceForOwner(ownerA, "google_analytics", "properties/123");
    await finishOnboardingForOwner(ownerA);
    const [advancedWorkspace] = await db
      .select()
      .from(workspaces)
      .where(eq(workspaces.ownerId, ownerA));
    expect(advancedWorkspace?.onboardingStep).toBe("questions");
    let releaseSelection = () => {};
    let selectionEntered = () => {};
    const selectionWaiting = new Promise<void>((resolve) => {
      selectionEntered = resolve;
    });
    pauseContent = {
      entered: selectionEntered,
      resume: new Promise<void>((resolve) => {
        releaseSelection = resolve;
      }),
    };
    const staleSelection = selectResourceForOwner(
      ownerA,
      "github",
      "fixture/website",
    );
    await selectionWaiting;
    await saveWebsiteForOwner(
      ownerA,
      "https://changed.example.com",
      "Changed website",
    );
    releaseSelection();
    await expect(staleSelection).rejects.toMatchObject({
      code: "connection_pending",
    });
    const afterWebsiteChange = (
      await getOnboardingData(ownerA)
    ).connections.find((row) => row.provider === "github");
    expect(afterWebsiteChange?.status).toBe("needs_attention");
    expect(afterWebsiteChange?.resourceId).toBeNull();
    await selectResourceForOwner(ownerA, "github", "fixture/website");
    replaceAttempt = true;
    await expect(
      selectResourceForOwner(ownerA, "github", "fixture/website"),
    ).rejects.toMatchObject({ code: "connection_pending" });
    connection = (await getOnboardingData(ownerA)).connections[0];
    expect(connection?.externalAccountId).toBe("ca_newer");
    expect(connection?.status).toBe("pending");
    expect(connection?.verifiedAt).toBeNull();
    await expect(
      selectResourceForOwner(ownerB, "github", "fixture/website"),
    ).rejects.toMatchObject({ code: "website_required" });
    await Promise.all([
      saveWebsiteForOwner(ownerB, "https://second.example.com", "Second owner"),
      saveWebsiteForOwner(ownerB, "https://second.example.com", "Second owner"),
    ]);
    expect(await listProjectsForOwner({ ownerId: ownerB })).toHaveLength(1);
  } finally {
    fetchSpy.mockRestore();
    if (originalKey === undefined) delete process.env.COMPOSIO_API_KEY;
    else process.env.COMPOSIO_API_KEY = originalKey;
    if (originalConfig === undefined)
      delete process.env.COMPOSIO_GITHUB_AUTH_CONFIG_ID;
    else process.env.COMPOSIO_GITHUB_AUTH_CONFIG_ID = originalConfig;
    if (originalAnalyticsConfig === undefined)
      delete process.env.COMPOSIO_ANALYTICS_AUTH_CONFIG_ID;
    else
      process.env.COMPOSIO_ANALYTICS_AUTH_CONFIG_ID = originalAnalyticsConfig;
    if (originalSearchConfig === undefined)
      delete process.env.COMPOSIO_SEARCH_CONSOLE_AUTH_CONFIG_ID;
    else
      process.env.COMPOSIO_SEARCH_CONSOLE_AUTH_CONFIG_ID = originalSearchConfig;
    if (originalUrl === undefined) delete process.env.BETTER_AUTH_URL;
    else process.env.BETTER_AUTH_URL = originalUrl;
    await db.delete(users).where(inArray(users.id, [ownerA, ownerB]));
  }
}, 60_000);
