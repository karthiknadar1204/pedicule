import { expect, test } from "bun:test";
import { inArray } from "drizzle-orm";
import { db } from "../../src/db/client";
import { findConnectionForOwner, findJobForOwner, findProjectForOwner, listProjectsForOwner } from "../../src/db/queries";
import { backgroundJobs, connections, projects, users, workspaces } from "../../src/db/schema";
import { parseUserId } from "../../src/lib/domain/ids";

test("workspace reads and database constraints keep owners separate", async () => {
  const ownerA = parseUserId(`foundation-a-${crypto.randomUUID()}`);
  const ownerB = parseUserId(`foundation-b-${crypto.randomUUID()}`);

  try {
    await db.insert(users).values([
      { id: ownerA, name: "Foundation A", email: `${ownerA}@pedicule.test` },
      { id: ownerB, name: "Foundation B", email: `${ownerB}@pedicule.test` },
    ]);
    const [workspaceA, workspaceB] = await db.insert(workspaces).values([
      { ownerId: ownerA, name: "Foundation A" },
      { ownerId: ownerB, name: "Foundation B" },
    ]).returning();
    if (!workspaceA || !workspaceB) throw new Error("Workspace fixtures were not created.");

    const [projectA, projectB] = await db.insert(projects).values([
      { workspaceId: workspaceA.id, name: "Foundation A", websiteUrl: "https://a.example.test" },
      { workspaceId: workspaceB.id, name: "Foundation B", websiteUrl: "https://b.example.test" },
    ]).returning();
    if (!projectA || !projectB) throw new Error("Project fixtures were not created.");

    const [connection] = await db.insert(connections).values({
      workspaceId: workspaceA.id, projectId: projectA.id, provider: "github",
    }).returning();
    const [job] = await db.insert(backgroundJobs).values({
      workspaceId: workspaceA.id, projectId: projectA.id, kind: "monitoring", idempotencyKey: "first-run",
    }).returning();
    if (!connection || !job) throw new Error("Connection and job fixtures were not created.");

    expect((await listProjectsForOwner({ ownerId: ownerA })).map(row => row.project.id)).toEqual([projectA.id]);
    expect((await findProjectForOwner({ ownerId: ownerA, projectId: projectA.id }))?.id).toBe(projectA.id);
    expect(await findProjectForOwner({ ownerId: ownerA, projectId: projectB.id })).toBeNull();
    expect((await findConnectionForOwner({ ownerId: ownerA, connectionId: connection.id }))?.id).toBe(connection.id);
    expect(await findConnectionForOwner({ ownerId: ownerB, connectionId: connection.id })).toBeNull();
    expect((await findJobForOwner({ ownerId: ownerA, jobId: job.id }))?.id).toBe(job.id);
    expect(await findJobForOwner({ ownerId: ownerB, jobId: job.id })).toBeNull();

    await expect(db.insert(workspaces).values({ ownerId: ownerA, name: "Duplicate" }).execute())
      .rejects.toMatchObject({ cause: { code: "23505" } });
    await expect(db.insert(connections).values({
      workspaceId: workspaceA.id, projectId: projectB.id, provider: "github",
    }).execute()).rejects.toMatchObject({ cause: { code: "23503" } });
    await expect(db.insert(backgroundJobs).values({
      workspaceId: workspaceA.id, projectId: projectB.id, kind: "monitoring", idempotencyKey: "wrong-scope",
    }).execute()).rejects.toMatchObject({ cause: { code: "23503" } });
    await expect(db.insert(connections).values({
      workspaceId: workspaceA.id, projectId: projectA.id, provider: "google_analytics", status: "ready",
    }).execute()).rejects.toMatchObject({ cause: { code: "23514" } });
    await expect(db.insert(backgroundJobs).values({
      workspaceId: workspaceA.id, projectId: projectA.id, kind: "monitoring", idempotencyKey: "first-run",
    }).execute()).rejects.toMatchObject({ cause: { code: "23505" } });
    await expect(db.insert(backgroundJobs).values({
      workspaceId: workspaceA.id, projectId: projectA.id, kind: "monitoring", idempotencyKey: "invalid-result", status: "succeeded",
    }).execute()).rejects.toMatchObject({ cause: { code: "23514" } });
  } finally {
    await db.delete(users).where(inArray(users.id, [ownerA, ownerB]));
  }
}, 30_000);
