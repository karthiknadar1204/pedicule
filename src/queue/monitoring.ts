import { Queue } from "bullmq";
import Redis from "ioredis";
import { z } from "zod";

export const MONITORING_QUEUE = "pedicule-monitoring";
export const monitoringPayload = z.object({ runId: z.uuid() }).strict();
let queue: Queue | undefined;
let connection: Redis | undefined;

export function requireMonitoringQueue() {
  if (!process.env.REDIS_URL)
    throw new Error(
      "The monitoring queue is not configured. Set REDIS_URL and start the worker.",
    );
  return process.env.REDIS_URL;
}
export function createMonitoringRedis(worker = false) {
  const client = new Redis(requireMonitoringQueue(), {
    maxRetriesPerRequest: worker ? null : 1,
    connectTimeout: 3000,
    enableOfflineQueue: worker,
    lazyConnect: true,
  });
  client.on("error", () => {});
  return client;
}
function getQueue() {
  if (!queue) {
    connection = createMonitoringRedis();
    queue = new Queue(MONITORING_QUEUE, {
      connection,
      defaultJobOptions: {
        attempts: 1,
        removeOnComplete: { age: 86400, count: 1000 },
        removeOnFail: { age: 86400, count: 1000 },
      },
    });
  }
  return queue;
}
export async function enqueueMonitoringRun(runId: string) {
  const payload = monitoringPayload.parse({ runId });
  const queue = getQueue();
  const prior = await queue.getJob(runId);
  if (prior) {
    const state = await prior.getState();
    if (state === "completed" || state === "failed") await prior.remove();
    else return;
  }
  await queue.add("run", payload, { jobId: runId });
}
export async function closeMonitoringQueue() {
  await queue?.close();
  await connection?.quit();
  queue = undefined;
  connection = undefined;
}
