import "server-only";
import { and, asc, eq, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import {
  seoAgentEvents,
  seoReviews,
  seoRevisions,
  seoDeliveries,
  workspaces,
} from "@/db/schema";
import type { UserId } from "@/lib/domain/ids";
import {
  seoAgentEventSchema,
  type SeoAgentJournal,
  type SeoActivityEntry,
} from "./activity-types";
import type { SeoWorkKind } from "./types";

const tables = {
  review: seoReviews,
  revision: seoRevisions,
  delivery: seoDeliveries,
  verification: seoDeliveries,
};
type Work = Pick<
  typeof seoReviews.$inferSelect,
  "id" | "jobId" | "projectId" | "workspaceId" | "generation"
>;

export class SeoActivityError extends Error {}

export function createSeoJournal({
  kind,
  work,
  context,
}: {
  kind: SeoWorkKind;
  work: Work;
  context: SQL;
}): SeoAgentJournal {
  const table = tables[kind];
  const fence = sql`exists(select 1 from ${table} where id=${work.id}::uuid and job_id=${work.jobId}::uuid and project_id=${work.projectId}::uuid and workspace_id=${work.workspaceId}::uuid and generation=${work.generation} and status='running' and ${context})`;
  let sequence = 0;
  return {
    async assertCurrent() {
      const result = await db.execute(sql`select 1 where ${fence}`);
      if (!result.rows.length)
        throw new SeoActivityError(
          "This SEO task no longer owns the current project context.",
        );
    },
    async append(event) {
      const parsed = seoAgentEventSchema.parse(event);
      const serialized = JSON.stringify(parsed);
      if (Buffer.byteLength(serialized, "utf8") > 120_000)
        throw new SeoActivityError(
          "The activity observation exceeds its storage limit.",
        );
      sequence += 1;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const inserted =
            await db.execute(sql`insert into seo_agent_events (job_id,project_id,workspace_id,generation,sequence,event)
            select ${work.jobId}::uuid,${work.projectId}::uuid,${work.workspaceId}::uuid,${work.generation},${sequence},${serialized}::jsonb
            where ${fence} on conflict (job_id,generation,sequence) do nothing returning id`);
          if (inserted.rows.length) return;
          const accepted = await db.execute(
            sql`select id from seo_agent_events where job_id=${work.jobId}::uuid and generation=${work.generation} and sequence=${sequence} and event=${serialized}::jsonb and ${fence}`,
          );
          if (accepted.rows.length) return;
          throw new SeoActivityError(
            "This SEO task no longer owns its current context or activity sequence.",
          );
        } catch (error) {
          if (error instanceof SeoActivityError || attempt === 1) throw error;
        }
      }
    },
  };
}

export async function getSeoActivity({
  ownerId,
  kind,
  id,
}: {
  ownerId: UserId;
  kind: SeoWorkKind;
  id: string;
}): Promise<SeoActivityEntry[]> {
  if (!z.uuid().safeParse(id).success) return [];
  const table = tables[kind];
  const [work] = await db
    .select({
      jobId: table.jobId,
      projectId: table.projectId,
      workspaceId: table.workspaceId,
    })
    .from(table)
    .innerJoin(workspaces, eq(workspaces.id, table.workspaceId))
    .where(and(eq(table.id, id), eq(workspaces.ownerId, ownerId)))
    .limit(1);
  if (!work) return [];
  const events = await db
    .select()
    .from(seoAgentEvents)
    .where(
      and(
        eq(seoAgentEvents.jobId, work.jobId),
        eq(seoAgentEvents.projectId, work.projectId),
        eq(seoAgentEvents.workspaceId, work.workspaceId),
      ),
    )
    .orderBy(asc(seoAgentEvents.generation), asc(seoAgentEvents.sequence))
    .limit(500);
  return events.map((row) => ({
    id: row.id,
    sequence: row.sequence,
    generation: row.generation,
    createdAt: row.createdAt.toISOString(),
    event: seoAgentEventSchema.parse(row.event),
  }));
}
