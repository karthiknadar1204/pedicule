import { loadEnvConfig } from "@next/env";
import { Worker } from "bullmq";
import {
  createMonitoringRedis,
  MONITORING_QUEUE,
  monitoringPayload,
  closeMonitoringQueue,
} from "@/queue/monitoring";

loadEnvConfig(process.cwd());
const { executeMonitoringRun, reconcileMonitoringRuns } =
  await import("@/lib/monitoring/runner");
const connection = createMonitoringRedis(true);
const worker = new Worker(
  MONITORING_QUEUE,
  async (job) => {
    const { runId } = monitoringPayload.parse(job.data);
    await executeMonitoringRun(runId);
  },
  { connection, concurrency: 2, maxStalledCount: 0 },
);
worker.on("error", (error) =>
  process.stderr.write(
    `${JSON.stringify({ event: "monitoring_worker_error", message: error.message })}\n`,
  ),
);
let reconciling = false;
async function reconcile() {
  if (reconciling) return;
  reconciling = true;
  try {
    await reconcileMonitoringRuns();
  } catch (error) {
    process.stderr.write(
      `${JSON.stringify({ event: "monitoring_reconcile_failed", message: error instanceof Error ? error.message : "Unknown error" })}\n`,
    );
  } finally {
    reconciling = false;
  }
}
await reconcile();
const timer = setInterval(() => {
  void reconcile();
}, 30_000);
async function close() {
  clearInterval(timer);
  await worker.close();
  await connection.quit();
  await closeMonitoringQueue();
  process.exit(0);
}
process.once("SIGTERM", () => {
  void close();
});
process.once("SIGINT", () => {
  void close();
});
