import { and, eq, inArray, lt, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { backgroundJobs, monitoringAnswers, monitoringRuns } from "@/db/schema";
import { requestAnswer } from "./providers";
import { detectMentions } from "./detection";
import {
  analyzeCapturedAnswer,
  dispatchRun,
  readRunCredential,
  runOwner,
} from "./service";

const safeFailure = (error: unknown) =>
  error instanceof Error
    ? error.message.slice(0, 800)
    : "The model request failed.";

export async function executeMonitoringRun(runId: string) {
  const [run] = await db
    .update(monitoringRuns)
    .set({
      status: "running",
      generation: sql`${monitoringRuns.generation} + 1`,
      startedAt: new Date(),
      heartbeatAt: new Date(),
      dispatchError: null,
    })
    .where(
      and(eq(monitoringRuns.id, runId), eq(monitoringRuns.status, "queued")),
    )
    .returning();
  if (!run) return;
  await db
    .update(backgroundJobs)
    .set({
      status: "running",
      startedAt: new Date(),
      attempts: 1,
      finishedAt: null,
      lastError: null,
    })
    .where(eq(backgroundJobs.id, run.jobId));
  const fence = and(
    eq(monitoringRuns.id, run.id),
    eq(monitoringRuns.generation, run.generation),
    eq(monitoringRuns.status, "running"),
  );
  const currentGeneration = sql`exists(select 1 from monitoring_runs where id=${run.id}::uuid and generation=${run.generation} and status='running')`;
  const heartbeat = setInterval(() => {
    void db
      .update(monitoringRuns)
      .set({ heartbeatAt: new Date() })
      .where(fence)
      .catch(() => {});
  }, 15_000);
  try {
    const ownerId = await runOwner(run.workspaceId);
    const slots = await db
      .select()
      .from(monitoringAnswers)
      .where(
        and(
          eq(monitoringAnswers.runId, run.id),
          inArray(monitoringAnswers.status, ["pending", "succeeded"]),
        ),
      );
    for (const slot of slots) {
      const [current] = await db
        .select({
          generation: monitoringRuns.generation,
          status: monitoringRuns.status,
        })
        .from(monitoringRuns)
        .where(fence);
      if (!current) return;
      const question = run.snapshot.questions.find(
        (q) => q.id === slot.questionId,
      );
      const engine = run.snapshot.engines.find((e) => e.key === slot.engineKey);
      if (!question || !engine)
        throw new Error("The saved run configuration is incomplete.");
      if (slot.status === "succeeded") {
        if (slot.analysisStatus === "pending" && slot.text) {
          const analysis = await analyzeCapturedAnswer(
            ownerId,
            question.text,
            slot.text,
            run.snapshot,
          );
          await db
            .update(monitoringAnswers)
            .set({
              mentions: analysis.mentions,
              analysisStatus: analysis.status,
              analysisError: analysis.error,
            })
            .where(
              and(
                eq(monitoringAnswers.id, slot.id),
                eq(monitoringAnswers.analysisStatus, "pending"),
                eq(monitoringAnswers.attempt, slot.attempt),
                currentGeneration,
              ),
            );
        }
        continue;
      }
      const [claimed] = await db
        .update(monitoringAnswers)
        .set({
          status: "running",
          attempt: sql`${monitoringAnswers.attempt} + 1`,
          startedAt: new Date(),
        })
        .where(
          and(
            eq(monitoringAnswers.id, slot.id),
            eq(monitoringAnswers.status, "pending"),
            sql`exists(select 1 from monitoring_runs where id=${run.id}::uuid and generation=${run.generation} and status='running')`,
          ),
        )
        .returning();
      if (!claimed) continue;
      let captured = false;
      try {
        const apiKey = await readRunCredential(
          engine,
          run.workspaceId,
          run.projectId,
        );
        const result = await requestAnswer({
          engine,
          prompt: question.text,
          instructions: engine.instructions,
          apiKey,
          route: engine.route,
          countryCode: run.snapshot.countryCode,
          languageCode: run.snapshot.languageCode,
        });
        const mentions = detectMentions(result.text, run.snapshot.entities);
        const [saved] = await db
          .update(monitoringAnswers)
          .set({
            status: "succeeded",
            text: result.text,
            sources: result.sources,
            mentions,
            actualModel: result.actualModel,
            grounding: result.grounding,
            inputTokens: result.inputTokens,
            outputTokens: result.outputTokens,
            finishedAt: new Date(),
            error: null,
            analysisStatus: mentions.length ? "pending" : "not_needed",
          })
          .where(
            and(
              eq(monitoringAnswers.id, slot.id),
              eq(monitoringAnswers.status, "running"),
              eq(monitoringAnswers.attempt, claimed.attempt),
              currentGeneration,
            ),
          )
          .returning();
        if (!saved) continue;
        captured = true;
        if (mentions.length) {
          const analysis = await analyzeCapturedAnswer(
            ownerId,
            question.text,
            result.text,
            run.snapshot,
          );
          await db
            .update(monitoringAnswers)
            .set({
              mentions: analysis.mentions,
              analysisStatus: analysis.status,
              analysisError: analysis.error,
            })
            .where(
              and(
                eq(monitoringAnswers.id, slot.id),
                eq(monitoringAnswers.analysisStatus, "pending"),
                eq(monitoringAnswers.attempt, claimed.attempt),
                currentGeneration,
              ),
            );
        }
      } catch (error) {
        if (!captured)
          await db
            .update(monitoringAnswers)
            .set({
              status: "failed",
              error: safeFailure(error),
              finishedAt: new Date(),
              analysisStatus: "not_needed",
            })
            .where(
              and(
                eq(monitoringAnswers.id, slot.id),
                eq(monitoringAnswers.status, "running"),
                eq(monitoringAnswers.attempt, claimed.attempt),
                currentGeneration,
              ),
            );
        else
          await db
            .update(monitoringAnswers)
            .set({
              analysisStatus: "failed",
              analysisError:
                "Analysis failed. The captured answer is retained.",
            })
            .where(
              and(
                eq(monitoringAnswers.id, slot.id),
                eq(monitoringAnswers.analysisStatus, "pending"),
                eq(monitoringAnswers.attempt, claimed.attempt),
                currentGeneration,
              ),
            );
      }
    }
    await finalizeMonitoringRun(run.id, run.generation);
  } catch (error) {
    await failUncapturedAnswers(run.id, run.generation, safeFailure(error));
    await failPendingAnalysis(run.id, run.generation);
    await finalizeMonitoringRun(run.id, run.generation);
  } finally {
    clearInterval(heartbeat);
  }
}
export async function finalizeMonitoringRun(runId: string, generation: number) {
  const answers = await db
    .select({ status: monitoringAnswers.status })
    .from(monitoringAnswers)
    .where(eq(monitoringAnswers.runId, runId));
  const successes = answers.filter((a) => a.status === "succeeded").length;
  const pending = answers.some(
    (a) => a.status === "pending" || a.status === "running",
  );
  if (pending) return;
  const status =
    successes === answers.length && answers.length > 0
      ? "completed"
      : successes > 0
        ? "partial"
        : "failed";
  await db.execute(sql`with terminal_run as (
    update monitoring_runs set status=${status},finished_at=now(),updated_at=now(),
      error=${status === "completed" ? null : "Some model answers failed. Review the answer errors before retrying."}
    where id=${runId}::uuid and generation=${generation} and status='running' returning job_id
  ) update background_jobs set status=${status === "failed" ? "failed" : "succeeded"}::job_status,
    finished_at=now(),updated_at=now(),last_error=${status === "failed" ? "No model answers were captured." : null}
    from terminal_run where background_jobs.id=terminal_run.job_id`);
}
export async function failUncapturedAnswers(
  runId: string,
  generation: number,
  error: string,
) {
  await db
    .update(monitoringAnswers)
    .set({
      status: "failed",
      error,
      finishedAt: new Date(),
      analysisStatus: "not_needed",
    })
    .where(
      and(
        eq(monitoringAnswers.runId, runId),
        inArray(monitoringAnswers.status, ["pending", "running"]),
        sql`exists(select 1 from monitoring_runs where id=${runId}::uuid and generation=${generation} and status='running')`,
      ),
    );
}
async function failPendingAnalysis(runId: string, generation: number) {
  await db
    .update(monitoringAnswers)
    .set({
      analysisStatus: "failed",
      analysisError:
        "The worker stopped before analysis completed. The captured answer is retained.",
    })
    .where(
      and(
        eq(monitoringAnswers.runId, runId),
        eq(monitoringAnswers.status, "succeeded"),
        eq(monitoringAnswers.analysisStatus, "pending"),
        sql`exists(select 1 from monitoring_runs where id=${runId}::uuid and generation=${generation} and status='running')`,
      ),
    );
}
export async function reconcileMonitoringRuns() {
  const queued = await db
    .select({ id: monitoringRuns.id })
    .from(monitoringRuns)
    .where(eq(monitoringRuns.status, "queued"))
    .limit(100);
  for (const run of queued) await dispatchRun(run.id);
  const stale = await db
    .select()
    .from(monitoringRuns)
    .where(
      and(
        eq(monitoringRuns.status, "running"),
        lt(monitoringRuns.heartbeatAt, new Date(Date.now() - 5 * 60_000)),
      ),
    )
    .limit(100);
  for (const run of stale) {
    const [fenced] = await db
      .update(monitoringRuns)
      .set({
        generation: sql`${monitoringRuns.generation} + 1`,
        heartbeatAt: new Date(),
      })
      .where(
        and(
          eq(monitoringRuns.id, run.id),
          eq(monitoringRuns.generation, run.generation),
          lt(monitoringRuns.heartbeatAt, new Date(Date.now() - 5 * 60_000)),
        ),
      )
      .returning();
    if (!fenced) continue;
    await failUncapturedAnswers(
      run.id,
      fenced.generation,
      "The worker stopped before capture. This request may have been billed. Retry only after reviewing provider usage.",
    );
    await failPendingAnalysis(run.id, fenced.generation);
    await finalizeMonitoringRun(run.id, fenced.generation);
  }
}
