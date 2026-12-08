import { expect, spyOn, test } from "bun:test";
import { inArray } from "drizzle-orm";
import { db } from "../../src/db/client";
import { users, workspaces } from "../../src/db/schema";
import { querySearchConsoleForOwner } from "../../src/lib/search-console/operations";
import { parseUserId } from "../../src/lib/domain/ids";
import {
  chooseConnectedAccountForOwner,
  completeConnectionAuthorization,
  connectProviderForOwner,
  getOnboardingData,
  refreshProviderForOwner,
  saveWebsiteForOwner,
  selectResourceForOwner,
} from "../../src/lib/connections";

test("Google callbacks are owner/project bound and single use while cancelled replacements retain the verified source", async () => {
  const owner = parseUserId(`google-onboarding-${crypto.randomUUID()}`),
    other = parseUserId(`google-other-${crypto.randomUUID()}`);
  const names = [
    "COMPOSIO_API_KEY",
    "COMPOSIO_SEARCH_CONSOLE_AUTH_CONFIG_ID",
    "BETTER_AUTH_URL",
  ];
  const previous = new Map(names.map((name) => [name, process.env[name]]));
  process.env.COMPOSIO_API_KEY = "fixture";
  process.env.COMPOSIO_SEARCH_CONSOLE_AUTH_CONFIG_ID = "ac_google_fixture";
  process.env.BETTER_AUTH_URL = "https://pedicule.test";
  const realFetch = globalThis.fetch;
  const states: string[] = [];
  let providerReads = 0;
  let changeWebsiteDuringQuery = false;
  const spy = spyOn(globalThis, "fetch").mockImplementation(
    Object.assign(
      async (
        url: Parameters<typeof fetch>[0],
        init?: Parameters<typeof fetch>[1],
      ) => {
        if (!String(url).startsWith("https://backend.composio.dev/"))
          return realFetch(url, init);
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        if (String(url).endsWith("/link")) {
          const state = new URL(body.callback_url).searchParams.get("state");
          if (!state) throw new Error("Missing authorization state.");
          states.push(state);
          return Response.json({
            connected_account_id: `ca_fixture_${states.length}`,
            redirect_url: "https://connect.composio.dev/link/fixture",
          });
        }
        if (String(url).includes("/connected_accounts/")) {
          const id = String(url).split("/").at(-1);
          return Response.json({
            id,
            user_id: id === "ca_foreign" ? other : owner,
            toolkit: { slug: "google_search_console" },
            auth_config: { id: "ac_google_fixture" },
            status: "ACTIVE",
          });
        }
        if (String(body.endpoint).endsWith("/userinfo"))
          return Response.json({
            status: 200,
            data: {
              id: "google-subject",
              email: "verified@example.com",
              verified_email: true,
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
                {
                  siteUrl: "https://elsewhere.test/",
                  permissionLevel: "siteOwner",
                },
              ],
            },
          });
        providerReads++;
        if (changeWebsiteDuringQuery)
          await saveWebsiteForOwner(
            owner,
            "https://changed.example.com/",
            "Changed",
          );
        expect(body.method).toBe("POST");
        return Response.json({ status: 200, data: {} });
      },
      { preconnect: () => {} },
    ),
  );
  try {
    await db.insert(users).values([
      { id: owner, name: "Owner", email: `${owner}@example.test` },
      { id: other, name: "Other", email: `${other}@example.test` },
    ]);
    await db.insert(workspaces).values([
      { ownerId: owner, name: "Owner" },
      { ownerId: other, name: "Other" },
    ]);
    await saveWebsiteForOwner(owner, "https://example.com/", "Example");
    await saveWebsiteForOwner(other, "https://other.test/", "Other");
    await connectProviderForOwner(
      owner,
      "google_search_console",
      "/dashboard/seo?step=research",
    );
    const initialState = states[0];
    if (!initialState) throw new Error("Missing state fixture.");
    await expect(
      completeConnectionAuthorization(other, initialState),
    ).rejects.toMatchObject({ code: "invalid_callback" });
    expect(await completeConnectionAuthorization(owner, initialState)).toEqual({
      returnPath: "/dashboard/seo?step=research",
      notice: "choose_resource",
    });
    await expect(
      completeConnectionAuthorization(owner, initialState),
    ).rejects.toMatchObject({ code: "invalid_callback" });
    await expect(
      selectResourceForOwner(
        owner,
        "google_search_console",
        "https://elsewhere.test/",
      ),
    ).rejects.toMatchObject({ code: "property_mismatch" });
    expect(providerReads).toBe(0);
    await selectResourceForOwner(
      owner,
      "google_search_console",
      "https://example.com/",
    );
    expect(providerReads).toBe(1);
    const selected = (await getOnboardingData(owner)).connections[0];
    expect(selected?.status).toBe("ready");
    expect(selected?.accountIdentity?.email).toBe("verified@example.com");
    await connectProviderForOwner(owner, "google_search_console");
    const replacing = (await getOnboardingData(owner)).connections[0];
    expect(replacing?.externalAccountId).toBe(selected?.externalAccountId);
    expect(replacing?.resourceId).toBe(selected?.resourceId);
    expect(replacing?.updatedAt).toEqual(selected?.updatedAt);
    const cancelledState = states[1];
    if (!cancelledState) throw new Error("Missing cancelled state fixture.");
    expect(
      (await completeConnectionAuthorization(owner, cancelledState, true))
        .notice,
    ).toBe("authorization_cancelled");
    const cancelled = (await getOnboardingData(owner)).connections[0];
    expect(cancelled?.status).toBe("ready");
    expect(cancelled?.externalAccountId).toBe(selected?.externalAccountId);
    expect(cancelled?.resourceId).toBe(selected?.resourceId);
    expect(cancelled?.verifiedAt).toEqual(selected?.verifiedAt);
    expect(cancelled?.updatedAt).toEqual(selected?.updatedAt);
    expect(cancelled?.pendingAccountId).toBeNull();
    await expect(
      completeConnectionAuthorization(owner, cancelledState),
    ).rejects.toMatchObject({ code: "invalid_callback" });
    await expect(
      chooseConnectedAccountForOwner(
        owner,
        "google_search_console",
        "ca_foreign",
      ),
    ).rejects.toMatchObject({ code: "connection_revoked" });
    await connectProviderForOwner(owner, "google_search_console");
    const staleState = states[2];
    const staleAttempt = (await getOnboardingData(owner)).connections[0];
    if (!staleState) throw new Error("Missing stale state fixture.");
    await connectProviderForOwner(owner, "google_search_console");
    await expect(
      completeConnectionAuthorization(owner, staleState),
    ).rejects.toMatchObject({ code: "invalid_callback" });
    if (!staleAttempt) throw Error("Missing stale attempt");
    const pendingBefore = (await getOnboardingData(owner)).connections[0]
      ?.pendingAccountId;
    await expect(
      refreshProviderForOwner(owner, "google_search_console", {
        pendingAccountId: staleAttempt.pendingAccountId,
        stateHash: staleAttempt.authorizationStateHash,
      }),
    ).rejects.toMatchObject({ code: "connection_pending" });
    expect(
      (await getOnboardingData(owner)).connections[0]?.pendingAccountId,
    ).toBe(pendingBefore);
    const latestState = states[3];
    if (!latestState) throw new Error("Missing latest state fixture.");
    await completeConnectionAuthorization(owner, latestState);
    if (!selected?.externalAccountId || !selected.resourceId)
      throw new Error("Missing selected Google source.");
    const expectedSource = {
      websiteUrl: "https://example.com/",
      connectionId: selected.id,
      externalAccountId: selected.externalAccountId,
      connectionRevision: selected.updatedAt.toISOString(),
      siteUrl: selected.resourceId,
      authMode: selected.authMode,
    };
    const query = {
      startDate: "2026-11-01",
      endDate: "2026-11-28",
      type: "web",
      dataState: "final",
      dimensions: [],
      aggregationType: "byProperty",
      rowLimit: 1,
      startRow: 0,
    };
    const readsBeforeStale = providerReads;
    await expect(
      querySearchConsoleForOwner(owner, query, {
        ...expectedSource,
        connectionRevision: "1970-01-01T00:00:00.000Z",
      }),
    ).rejects.toMatchObject({ code: "source_changed" });
    expect(providerReads).toBe(readsBeforeStale);
    changeWebsiteDuringQuery = true;
    await expect(
      querySearchConsoleForOwner(owner, query, expectedSource),
    ).rejects.toMatchObject({ code: "source_changed" });
    expect(providerReads).toBe(readsBeforeStale + 1);

    await saveWebsiteForOwner(owner, "https://changed.example.com/", "Changed");
    await expect(
      completeConnectionAuthorization(owner, latestState),
    ).rejects.toMatchObject({ code: "invalid_callback" });
  } finally {
    spy.mockRestore();
    for (const [name, value] of previous) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await db.delete(users).where(inArray(users.id, [owner, other]));
  }
}, 60_000);
