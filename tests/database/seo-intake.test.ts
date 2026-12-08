import { afterAll, expect, test } from "bun:test";
import { and, eq, sql } from "drizzle-orm";
import { db } from "../../src/db/client";
import {
  backgroundJobs,
  projects,
  seoIntakes,
  users,
  workspaces,
} from "../../src/db/schema";
import { parseUserId } from "../../src/lib/domain/ids";
import { closeSeoQueue } from "../../src/queue/seo";
import {
  acceptPartialSeoIntake,
  continueSeoIntake,
  executeSeoIntake,
  getSeoIntake,
  getSeoIntakes,
  getSeoIntakeStatus,
  reconcileSeoIntakes,
  startSeoIntake,
} from "../../src/lib/seo/intake-service";
import type { SeoIntakeOptions } from "../../src/lib/seo/intake";

afterAll(closeSeoQueue);
async function fixture() {
  const ownerId = parseUserId(`intake-${crypto.randomUUID()}`),
    workspaceId = crypto.randomUUID(),
    projectId = crypto.randomUUID();
  const rows = await db.batch([
    db.insert(users).values({
      id: ownerId,
      name: "Intake fixture",
      email: `${ownerId}@pedicule.test`,
    }),
    db.insert(workspaces).values({
      id: sql`${workspaceId}::uuid`,
      ownerId,
      name: "Intake fixture",
    }),
    db
      .insert(projects)
      .values({
        id: sql`${projectId}::uuid`,
        workspaceId: sql`${workspaceId}::uuid`,
        name: "Acme",
        websiteUrl: "https://acme.example.com/",
      })
      .returning(),
  ]);
  const project = rows[2][0];
  if (!project) throw Error("Fixture missing");
  return {
    ownerId,
    project,
    remove: () => db.delete(users).where(eq(users.id, ownerId)),
  };
}
const fetchPublic: NonNullable<SeoIntakeOptions["fetchPublic"]> = async (
  raw,
) => {
  const url = new URL(raw),
    home = url.pathname === "/";
  return {
    url: url.href,
    status: home ? 200 : 404,
    headers: { "content-type": home ? "text/html" : "text/plain" },
    body: Buffer.from(
      home
        ? "<html><head><title>Acme</title></head><body><h1>Acme edits photos</h1><p>A public image editor with useful editing tools.</p></body></html>"
        : "Not found",
    ),
  };
};

test("public collection works without Google or GitHub, deduplicates and stays owner scoped", async () => {
  const a = await fixture(),
    b = await fixture();
  try {
    const request = crypto.randomUUID(),
      alias = crypto.randomUUID();
    const primary = await startSeoIntake(a.ownerId, request);
    const ids = await Promise.all([
      startSeoIntake(a.ownerId, request),
      startSeoIntake(a.ownerId, alias),
    ]);
    expect(ids).toEqual([primary, primary]);
    expect(new Set(ids).size).toBe(1);
    const id = ids[0];
    if (!id) throw Error("Missing intake");
    expect(await getSeoIntake(b.ownerId, id)).toBeNull();
    expect(await getSeoIntakeStatus(b.ownerId, id)).toBeNull();
    await Promise.all([
      executeSeoIntake(id, { fetchPublic }),
      executeSeoIntake(id, { fetchPublic }),
    ]);
    const detail = await getSeoIntake(a.ownerId, id);
    expect(detail?.status).toBe("ready");
    expect(
      detail?.snapshot?.publicInventory.some(
        (x) => x.kind === "html" && x.status === 200,
      ),
    ).toBe(true);
    expect(detail?.snapshot?.coverage.complete).toBe(false);
    expect(
      detail?.snapshot?.coverage.gaps.some((x) => x.reason === "parity"),
    ).toBe(true);
    const summaries = await getSeoIntakes(a.ownerId);
    expect(summaries).toHaveLength(1);
    expect(summaries[0]?.sourceCurrent).toBe(true);
    expect(summaries[0]).not.toHaveProperty("snapshot");
    expect(summaries[0]).not.toHaveProperty("checkpoint");
    expect(await startSeoIntake(a.ownerId, request)).toBe(id);
    expect(await startSeoIntake(a.ownerId, alias)).toBe(id);
    if (!detail) throw Error("Missing intake");
    const [job] = await db
      .select()
      .from(backgroundJobs)
      .where(eq(backgroundJobs.id, detail.jobId));
    expect(job?.status).toBe("succeeded");
    expect(job?.attempts).toBe(1);
  } finally {
    await a.remove();
    await b.remove();
  }
});

test("limited inventories retain their frontier and need explicit partial acceptance", async () => {
  const a = await fixture();
  try {
    const id = await startSeoIntake(a.ownerId, crypto.randomUUID());
    await executeSeoIntake(id, { fetchPublic, limits: { publicRequests: 3 } });
    const partial = await getSeoIntake(a.ownerId, id);
    expect(partial?.status).toBe("paused");
    expect(partial?.checkpoint?.status).toBe("limited");
    expect(partial?.checkpoint?.frontier.public.length).toBeGreaterThan(0);
    await expect(
      continueSeoIntake(a.ownerId, id, crypto.randomUUID()),
    ).rejects.toThrow("collection allowance");
    await acceptPartialSeoIntake(a.ownerId, id);
    const accepted = await getSeoIntake(a.ownerId, id);
    expect(accepted?.status).toBe("ready");
    expect(accepted?.snapshot?.coverage.complete).toBe(false);
    expect(accepted?.snapshot?.coverage.limitations.join(" ")).toContain(
      "owner chose",
    );
    expect(await acceptPartialSeoIntake(a.ownerId, id)).toBe(id);
  } finally {
    await a.remove();
  }
});

test("source changes cannot publish a ready inventory and stale workers cannot reopen its job", async () => {
  const a = await fixture();
  try {
    const id = await startSeoIntake(a.ownerId, crypto.randomUUID());
    let changed = false;
    await executeSeoIntake(id, {
      fetchPublic: async (raw, options) => {
        if (!changed) {
          changed = true;
          await db
            .update(projects)
            .set({ websiteUrl: "https://other.example.test/" })
            .where(eq(projects.id, a.project.id));
        }
        return fetchPublic(raw, options);
      },
    });
    const failed = await getSeoIntake(a.ownerId, id);
    expect(failed?.status).toBe("failed");
    expect(failed?.snapshot).toBeNull();
    await expect(
      continueSeoIntake(a.ownerId, id, crypto.randomUUID()),
    ).rejects.toThrow("project changed");
    expect((await getSeoIntakes(a.ownerId))[0]?.sourceCurrent).toBe(false);
    if (!failed) throw Error("Missing intake");
    await executeSeoIntake(id, { fetchPublic });
    const [job] = await db
      .select()
      .from(backgroundJobs)
      .where(eq(backgroundJobs.id, failed.jobId));
    expect(job?.status).toBe("failed");
  } finally {
    await a.remove();
  }
});

test("stopped collection resumes from saved evidence and replayed continuation is idempotent", async () => {
  const a = await fixture();
  try {
    const id = await startSeoIntake(a.ownerId, crypto.randomUUID());
    const [running] = await db
      .update(seoIntakes)
      .set({
        status: "running",
        generation: 1,
        heartbeatAt: new Date(Date.now() - 240000),
      })
      .where(eq(seoIntakes.id, id))
      .returning();
    if (!running) throw Error("Missing intake");
    await db
      .update(backgroundJobs)
      .set({ status: "running", startedAt: new Date(), attempts: 1 })
      .where(eq(backgroundJobs.id, running.jobId));
    await reconcileSeoIntakes();
    const stopped = await getSeoIntake(a.ownerId, id);
    expect(stopped?.status).toBe("failed");
    expect(stopped?.generation).toBe(2);
    const request = crypto.randomUUID();
    expect(await continueSeoIntake(a.ownerId, id, request)).toBe(id);
    expect(await continueSeoIntake(a.ownerId, id, request)).toBe(id);
    await executeSeoIntake(id, { fetchPublic });
    const done = await getSeoIntake(a.ownerId, id);
    expect(done?.status).toBe("ready");
    expect(done?.resumeRequests).toEqual([request]);
    const [job] = await db
      .select()
      .from(backgroundJobs)
      .where(
        and(
          eq(backgroundJobs.id, running.jobId),
          eq(backgroundJobs.status, "succeeded"),
        ),
      );
    expect(job?.attempts).toBe(2);
  } finally {
    await a.remove();
  }
});

test("a late collector cannot overwrite an explicitly resumed generation", async () => {
  const a = await fixture();
  try {
    const id = await startSeoIntake(a.ownerId, crypto.randomUUID());
    let interrupted = false;
    await executeSeoIntake(id, {
      fetchPublic: async (raw, options) => {
        if (!interrupted) {
          interrupted = true;
          const row = await getSeoIntake(a.ownerId, id);
          if (!row) throw Error("Missing intake");
          await db.batch([
            db
              .update(seoIntakes)
              .set({
                status: "failed",
                generation: sql`${seoIntakes.generation}+1`,
                error: "Stopped fixture generation",
                finishedAt: new Date(),
              })
              .where(eq(seoIntakes.id, id)),
            db
              .update(backgroundJobs)
              .set({
                status: "failed",
                lastError: "Stopped fixture generation",
                finishedAt: new Date(),
              })
              .where(eq(backgroundJobs.id, row.jobId)),
          ]);
          await continueSeoIntake(a.ownerId, id, crypto.randomUUID());
        }
        return fetchPublic(raw, options);
      },
    });
    const queued = await getSeoIntake(a.ownerId, id);
    expect(queued?.status).toBe("queued");
    if (!queued) throw Error("Missing intake");
    const [job] = await db
      .select()
      .from(backgroundJobs)
      .where(eq(backgroundJobs.id, queued.jobId));
    expect(job?.status).toBe("queued");
    await executeSeoIntake(id, { fetchPublic });
    expect((await getSeoIntake(a.ownerId, id))?.status).toBe("ready");
  } finally {
    await a.remove();
  }
});
