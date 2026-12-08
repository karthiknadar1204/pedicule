import { afterAll, afterEach, expect, spyOn, test } from "bun:test";
import { eq, sql } from "drizzle-orm";
import { db } from "../../src/db/client";
import {
  users,
  workspaces,
  projects,
  connections,
  backgroundJobs,
  searchConsoleSyncs,
} from "../../src/db/schema";
import { parseUserId } from "../../src/lib/domain/ids";
import {
  getSearchConsoleDashboard,
  getSearchConsoleSync,
  startSearchConsoleSync,
} from "../../src/lib/search-console/service";
import {
  executeSearchConsoleSync,
  failSearchConsoleSync,
  publishSearchConsoleReport,
  reconcileSearchConsoleSyncs,
  startSearchConsoleJob,
} from "../../src/lib/search-console/runner";
import { closeSearchConsoleQueue } from "../../src/queue/search-console";
import type { SearchConsoleReport } from "../../src/lib/search-console/types";

const report: SearchConsoleReport = {
  totals: {
    current: {
      clicks: 0,
      impressions: 14,
      ctr: 0,
      position: 31.642857142857142,
    },
    previous: null,
  },
  daily: [],
  queries: { rows: [], limited: false, aggregation: "byProperty" },
  pages: { rows: [], limited: false, aggregation: "byPage" },
  countries: { rows: [], limited: false, aggregation: "byProperty" },
  devices: { rows: [], limited: false, aggregation: "byProperty" },
};
afterAll(closeSearchConsoleQueue);
async function fixture() {
  const ownerId = parseUserId(`gsc-${crypto.randomUUID()}`),
    workspaceId = crypto.randomUUID(),
    projectId = crypto.randomUUID();
  const [, , projectRows, connectionRows] = await db.batch([
    db.insert(users).values({
      id: ownerId,
      name: "Reporting test",
      email: `${ownerId}@pedicule.test`,
    }),
    db.insert(workspaces).values({
      id: sql`${workspaceId}::uuid`,
      ownerId,
      name: "Reporting test",
    }),
    db
      .insert(projects)
      .values({
        id: sql`${projectId}::uuid`,
        workspaceId: sql`${workspaceId}::uuid`,
        name: "Acme",
        websiteUrl: "https://acme.test/",
      })
      .returning(),
    db
      .insert(connections)
      .values({
        workspaceId: sql`${workspaceId}::uuid`,
        projectId: sql`${projectId}::uuid`,
        provider: "google_search_console",
        status: "ready",
        externalAccountId: `ca_${ownerId}`,
        resourceId: "sc-domain:acme.test",
        verifiedAt: new Date(),
      })
      .returning(),
  ]);
  const project = projectRows[0],
    connection = connectionRows[0];
  if (!project || !connection?.externalAccountId || !connection.resourceId)
    throw Error("Fixture missing");
  return {
    ownerId,
    project,
    connection,
    accountId: connection.externalAccountId,
    siteUrl: connection.resourceId,
  };
}
async function remove(value: Awaited<ReturnType<typeof fixture>>) {
  await db.delete(users).where(eq(users.id, value.ownerId));
}
async function claim(id: string) {
  const [sync] = await db
    .update(searchConsoleSyncs)
    .set({
      status: "running",
      generation: sql`${searchConsoleSyncs.generation}+1`,
      heartbeatAt: new Date(),
      startedAt: new Date(),
    })
    .where(eq(searchConsoleSyncs.id, id))
    .returning();
  if (!sync) throw Error("Sync missing");
  return sync;
}
test("sync requests are idempotent, concurrent starts share one active attempt, and reads isolate owners", async () => {
  const a = await fixture(),
    b = await fixture();
  try {
    const requestId = crypto.randomUUID();
    const ids = await Promise.all([
      startSearchConsoleSync(a.ownerId, requestId, 28),
      startSearchConsoleSync(a.ownerId, requestId, 28),
      startSearchConsoleSync(a.ownerId, crypto.randomUUID(), 7),
    ]);
    expect(new Set(ids).size).toBe(1);
    const id = ids[0];
    expect(id).toBeDefined();
    expect(await getSearchConsoleSync(b.ownerId, id)).toBeNull();
    expect(await getSearchConsoleSync(a.ownerId, "bad-id")).toBeNull();
    const jobs = await db
      .select()
      .from(backgroundJobs)
      .where(eq(backgroundJobs.projectId, a.project.id));
    expect(jobs).toHaveLength(1);
    const dashboard = await getSearchConsoleDashboard(a.ownerId, 28);
    expect(dashboard.activeSync?.id).toBe(id);
    expect(dashboard.report).toBeNull();
    const [sync] = await db
      .select()
      .from(searchConsoleSyncs)
      .where(eq(searchConsoleSyncs.projectId, a.project.id));
    expect(sync?.input.externalAccountId).toBe(a.accountId);
    if (!sync) throw Error("Sync missing");
    await expect(
      db
        .insert(searchConsoleSyncs)
        .values({
          ...sync,
          id: crypto.randomUUID(),
          projectId: b.project.id,
          workspaceId: b.project.workspaceId,
          requestId: crypto.randomUUID(),
        })
        .execute(),
    ).rejects.toThrow();
  } finally {
    await remove(a);
    await remove(b);
  }
});
test("publication rejects changed connection revisions and website identities", async () => {
  const a = await fixture();
  try {
    const id = await startSearchConsoleSync(a.ownerId, crypto.randomUUID(), 28);
    const sync = await claim(id);
    await db
      .update(connections)
      .set({ updatedAt: new Date(a.connection.updatedAt.getTime() + 1000) })
      .where(eq(connections.id, a.connection.id));
    expect(await publishSearchConsoleReport(id, sync.generation, report)).toBe(
      false,
    );
    const [unchanged] = await db
      .select()
      .from(searchConsoleSyncs)
      .where(eq(searchConsoleSyncs.id, id));
    expect(unchanged?.report).toBeNull();
    await failSearchConsoleSync(id, sync.generation, "Source changed");
    const next = await startSearchConsoleSync(
      a.ownerId,
      crypto.randomUUID(),
      28,
    );
    const current = await claim(next);
    await db
      .update(projects)
      .set({ websiteUrl: "https://different.test/" })
      .where(eq(projects.id, a.project.id));
    expect(
      await publishSearchConsoleReport(next, current.generation, report),
    ).toBe(false);
  } finally {
    await remove(a);
  }
});
test("same-property re-verification and failed refresh retain good data while a new property does not inherit it", async () => {
  const a = await fixture();
  try {
    const id = await startSearchConsoleSync(a.ownerId, crypto.randomUUID(), 28);
    const sync = await claim(id);
    expect(await publishSearchConsoleReport(id, sync.generation, report)).toBe(
      true,
    );
    await db
      .update(connections)
      .set({ updatedAt: new Date(a.connection.updatedAt.getTime() + 1000) })
      .where(eq(connections.id, a.connection.id));
    expect(
      (await getSearchConsoleDashboard(a.ownerId, 28)).report?.sync.id,
    ).toBe(id);
    const failedId = await startSearchConsoleSync(
      a.ownerId,
      crypto.randomUUID(),
      28,
    );
    const failed = await claim(failedId);
    await failSearchConsoleSync(
      failedId,
      failed.generation,
      "Temporary failure",
    );
    const retained = await getSearchConsoleDashboard(a.ownerId, 28);
    expect(retained.report?.sync.id).toBe(id);
    expect(retained.latestSync?.id).toBe(failedId);
    expect(retained.latestSync?.status).toBe("failed");
    await db
      .update(connections)
      .set({ status: "needs_attention", verifiedAt: null })
      .where(eq(connections.id, a.connection.id));
    const attention = await getSearchConsoleDashboard(a.ownerId, 28);
    expect(attention.connection.state).toBe("needs_attention");
    expect(attention.report?.data.totals.current?.impressions).toBe(14);
    await db
      .update(connections)
      .set({
        status: "ready",
        verifiedAt: new Date(),
        resourceId: "sc-domain:different.test",
      })
      .where(eq(connections.id, a.connection.id));
    expect((await getSearchConsoleDashboard(a.ownerId, 28)).report).toBeNull();
  } finally {
    await remove(a);
  }
});
test("stale generations cannot publish or fail a newer attempt and terminal job state is atomic", async () => {
  const a = await fixture();
  try {
    const id = await startSearchConsoleSync(a.ownerId, crypto.randomUUID(), 7);
    const sync = await claim(id);
    await db
      .update(searchConsoleSyncs)
      .set({ generation: sync.generation + 1 })
      .where(eq(searchConsoleSyncs.id, id));
    expect(await publishSearchConsoleReport(id, sync.generation, report)).toBe(
      false,
    );
    await failSearchConsoleSync(id, sync.generation, "Old worker failure");
    expect((await getSearchConsoleSync(a.ownerId, id))?.status).toBe("running");
    expect(
      await publishSearchConsoleReport(id, sync.generation + 1, report),
    ).toBe(true);
    const [job] = await db
      .select()
      .from(backgroundJobs)
      .where(eq(backgroundJobs.id, sync.jobId));
    expect(job?.status).toBe("succeeded");
    expect(job?.finishedAt).not.toBeNull();
    const [saved] = await db
      .select()
      .from(searchConsoleSyncs)
      .where(eq(searchConsoleSyncs.id, id));
    expect(saved?.report).toEqual(report);
  } finally {
    await remove(a);
  }
});
test("stopped workers stay failed after a late job-start write", async () => {
  const a = await fixture();
  try {
    const id = await startSearchConsoleSync(a.ownerId, crypto.randomUUID(), 28);
    const sync = await claim(id);
    await startSearchConsoleJob(sync);
    const [started] = await db
      .select()
      .from(backgroundJobs)
      .where(eq(backgroundJobs.id, sync.jobId));
    expect(started?.status).toBe("running");
    await db
      .update(searchConsoleSyncs)
      .set({ heartbeatAt: new Date(Date.now() - 6 * 60_000) })
      .where(eq(searchConsoleSyncs.id, id));
    await reconcileSearchConsoleSyncs();
    expect((await getSearchConsoleSync(a.ownerId, id))?.status).toBe("failed");
    expect(await publishSearchConsoleReport(id, sync.generation, report)).toBe(
      false,
    );
    const [job] = await db
      .select()
      .from(backgroundJobs)
      .where(eq(backgroundJobs.id, sync.jobId));
    expect(job?.status).toBe("failed");
    await startSearchConsoleJob(sync);
    const [afterLateStart] = await db
      .select()
      .from(backgroundJobs)
      .where(eq(backgroundJobs.id, sync.jobId));
    expect(afterLateStart?.status).toBe("failed");
    expect(afterLateStart?.finishedAt).toEqual(job?.finishedAt);
    expect((await getSearchConsoleSync(a.ownerId, id))?.status).toBe("failed");
  } finally {
    await remove(a);
  }
});

const originalKey = process.env.COMPOSIO_API_KEY,
  originalConfig = process.env.COMPOSIO_SEARCH_CONSOLE_AUTH_CONFIG_ID;
let fetchSpy: ReturnType<typeof spyOn<typeof globalThis, "fetch">> | undefined;
afterEach(() => {
  fetchSpy?.mockRestore();
  fetchSpy = undefined;
});
afterAll(() => {
  if (originalKey === undefined) delete process.env.COMPOSIO_API_KEY;
  else process.env.COMPOSIO_API_KEY = originalKey;
  if (originalConfig === undefined)
    delete process.env.COMPOSIO_SEARCH_CONSOLE_AUTH_CONFIG_ID;
  else process.env.COMPOSIO_SEARCH_CONSOLE_AUTH_CONFIG_ID = originalConfig;
});
test("worker saves a complete successful empty report and a failed component leaves no partial report", async () => {
  const a = await fixture();
  process.env.COMPOSIO_API_KEY = "test-key";
  process.env.COMPOSIO_SEARCH_CONSOLE_AUTH_CONFIG_ID = "ac_test";
  let upstreamFailure: number | null = null;
  try {
    const nativeFetch = globalThis.fetch;
    fetchSpy = spyOn(globalThis, "fetch");
    fetchSpy.mockImplementation(
      Object.assign(
        async (
          url: Parameters<typeof fetch>[0],
          init?: Parameters<typeof fetch>[1],
        ) => {
          if (!String(url).includes("backend.composio.dev"))
            return nativeFetch(url, init);
          if (String(url).includes("/connected_accounts/"))
            return Response.json({
              id: a.connection.externalAccountId,
              user_id: a.ownerId,
              auth_config: { id: "ac_test" },
              toolkit: { slug: "google_search_console" },
              status: "ACTIVE",
            });
          const body = JSON.parse(String(init?.body));
          if (body.endpoint.endsWith("/sites"))
            return Response.json({
              status: 200,
              data: {
                siteEntry: [
                  {
                    siteUrl: a.connection.resourceId,
                    permissionLevel: "siteOwner",
                  },
                ],
              },
            });
          if (upstreamFailure !== null && body.body.dimensions?.[0] === "page")
            return Response.json({
              status: upstreamFailure,
              data: { error: "upstream secret must not appear" },
            });
          return Response.json({
            status: 200,
            data: {
              rows: [],
              ...(body.body.aggregationType
                ? { responseAggregationType: body.body.aggregationType }
                : {}),
            },
          });
        },
        { preconnect: () => {} },
      ),
    );
    const id = await startSearchConsoleSync(a.ownerId, crypto.randomUUID(), 28);
    await executeSearchConsoleSync(id);
    expect((await getSearchConsoleSync(a.ownerId, id))?.status).toBe(
      "completed",
    );
    expect(
      (await getSearchConsoleDashboard(a.ownerId, 28)).report?.data.totals
        .current,
    ).toBeNull();
    for (const status of [429, 500]) {
      upstreamFailure = status;
      const failure = await startSearchConsoleSync(
        a.ownerId,
        crypto.randomUUID(),
        28,
      );
      await executeSearchConsoleSync(failure);
      const dashboard = await getSearchConsoleDashboard(a.ownerId, 28);
      expect(dashboard.latestSync?.status).toBe("failed");
      expect(dashboard.latestSync?.error).not.toContain("secret");
      expect(dashboard.latestSync?.error).not.toContain("no longer accessible");
      expect(dashboard.latestSync?.error).toContain("unavailable");
      expect(dashboard.report?.sync.id).toBe(id);
      expect(dashboard.connection.state).toBe("ready");
    }
  } finally {
    fetchSpy?.mockRestore();
    fetchSpy = undefined;
    await remove(a);
  }
});
