import { Queue } from "bullmq";
import Redis from "ioredis";
import { z } from "zod";
import type { SeoWorkKind } from "@/lib/seo/types";

export const SEO_QUEUE = "pedicule-seo";
export const seoPayload = z
  .object({
    kind: z.enum(["intake", "review", "revision", "delivery", "verification"]),
    id: z.uuid(),
  })
  .strict();
let queue: Queue | undefined;
let connection: Redis | undefined;
export function requireSeoQueue() {
  const url = process.env.REDIS_URL;
  if (!url)
    throw new Error(
      "The SEO queue is not configured. Start Redis and the worker.",
    );
  return url;
}
export function createSeoRedis(worker = false) {
  const client = new Redis(requireSeoQueue(), {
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
    connection = createSeoRedis();
    queue = new Queue(SEO_QUEUE, {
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
export async function enqueueSeoWork(kind: SeoWorkKind | "intake", id: string) {
  const payload = seoPayload.parse({ kind, id });
  const queue = getQueue();
  const jobId = `${kind}-${id}`;
  const prior = await queue.getJob(jobId);
  if (prior) {
    const state = await prior.getState();
    if (state === "completed" || state === "failed") await prior.remove();
    else return;
  }
  await queue.add(kind, payload, { jobId });
}
export async function closeSeoQueue() {
  await queue?.close();
  await connection?.quit();
  queue = undefined;
  connection = undefined;
}
