import { loadEnvConfig } from "@next/env";
import { Worker } from "bullmq";
import {
  createMonitoringRedis,
  MONITORING_QUEUE,
  monitoringPayload,
  closeMonitoringQueue,
} from "@/queue/monitoring";
import {
  createSearchConsoleRedis,
  SEARCH_CONSOLE_QUEUE,
  searchConsolePayload,
  closeSearchConsoleQueue,
} from "@/queue/search-console";

loadEnvConfig(process.cwd());
const { executeMonitoringRun, reconcileMonitoringRuns } =
  await import("@/lib/monitoring/runner");
const { executeSearchConsoleSync, reconcileSearchConsoleSyncs } =
  await import("@/lib/search-console/runner");
const monitoringConnection = createMonitoringRedis(true);
const searchConsoleConnection = createSearchConsoleRedis(true);
const monitoringWorker = new Worker(
  MONITORING_QUEUE,
  async (job) => {
    const { runId } = monitoringPayload.parse(job.data);
    await executeMonitoringRun(runId);
  },
  { connection: monitoringConnection, concurrency: 2, maxStalledCount: 0 },
);
const searchConsoleWorker = new Worker(
  SEARCH_CONSOLE_QUEUE,
  async (job) => {
    const { syncId } = searchConsolePayload.parse(job.data);
    await executeSearchConsoleSync(syncId);
  },
  { connection: searchConsoleConnection, concurrency: 1, maxStalledCount: 0 },
);
monitoringWorker.on("error", () =>
  process.stderr.write(
    `${JSON.stringify({ event: "monitoring_worker_error" })}\n`,
  ),
);
searchConsoleWorker.on("error", () =>
  process.stderr.write(
    `${JSON.stringify({ event: "search_console_worker_error" })}\n`,
  ),
);
const reconcilers: {
  name: string;
  run: () => Promise<void>;
  pending: Promise<void> | null;
}[] = [
  { name: "monitoring", run: reconcileMonitoringRuns, pending: null },
  { name: "search_console", run: reconcileSearchConsoleSyncs, pending: null },
];
let closing = false;
async function reconcile() {
  if (closing) return;
  await Promise.all(
    reconcilers.map((entry) => {
      entry.pending ??= entry
        .run()
        .catch(() => {
          process.stderr.write(
            `${JSON.stringify({ event: `${entry.name}_reconcile_failed` })}\n`,
          );
        })
        .finally(() => {
          entry.pending = null;
        });
      return entry.pending;
    }),
  );
}
const timer = setInterval(() => {
  void reconcile();
}, 30_000);
async function close() {
  if (closing) return;
  closing = true;
  clearInterval(timer);
  await Promise.all([monitoringWorker.close(), searchConsoleWorker.close()]);
  await Promise.all(reconcilers.map((entry) => entry.pending));
  await Promise.all([
    monitoringConnection.quit(),
    searchConsoleConnection.quit(),
  ]);
  await Promise.all([closeMonitoringQueue(), closeSearchConsoleQueue()]);
  process.exit(0);
}
process.once("SIGTERM", () => {
  void close();
});
process.once("SIGINT", () => {
  void close();
});
await reconcile();
