import { Queue } from "bullmq";
import Redis from "ioredis";
import { z } from "zod";

export const SEARCH_CONSOLE_QUEUE = "pedicule-search-console";
export const searchConsolePayload = z.object({ syncId: z.uuid() }).strict();
let queue: Queue | undefined;
let connection: Redis | undefined;
export function requireSearchConsoleQueue() {
  const url = process.env.REDIS_URL;
  if (!url)
    throw new Error(
      "The reporting queue is not configured. Start Redis and the worker.",
    );
  return url;
}
export function createSearchConsoleRedis(worker = false) {
  const client = new Redis(requireSearchConsoleQueue(), {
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
    connection = createSearchConsoleRedis();
    queue = new Queue(SEARCH_CONSOLE_QUEUE, {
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
export async function enqueueSearchConsoleSync(syncId: string) {
  const payload = searchConsolePayload.parse({ syncId });
  const queue = getQueue();
  const prior = await queue.getJob(syncId);
  if (prior) {
    const state = await prior.getState();
    if (state === "completed" || state === "failed") await prior.remove();
    else return;
  }
  await queue.add("sync", payload, { jobId: syncId });
}
export async function closeSearchConsoleQueue() {
  await queue?.close();
  await connection?.quit();
  queue = undefined;
  connection = undefined;
}
