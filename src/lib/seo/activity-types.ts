import { z } from "zod";

const explanation = z.string().trim().min(1).max(1200);
const evidenceIds = z.array(z.string().min(1).max(240)).max(30);
const call = {
  callId: z.string().min(1).max(240),
  tool: z.string().min(1).max(100),
};

export const seoAgentEventSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("agent_started"),
      mode: z.enum(["review", "revision"]),
      runtimeVersion: z.string().max(200),
    })
    .strict(),
  z
    .object({
      kind: z.literal("model_started"),
      requestId: z.uuid(),
      round: z.number().int().positive(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("model_completed"),
      requestId: z.uuid(),
      round: z.number().int().positive(),
      model: z.string().max(200),
      inputTokens: z.number().int().nonnegative().nullable(),
      outputTokens: z.number().int().nonnegative().nullable(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("model_failed"),
      requestId: z.uuid(),
      round: z.number().int().positive(),
      outcome: z.enum(["rejected", "unknown"]),
      summary: explanation,
    })
    .strict(),
  z
    .object({
      kind: z.literal("tool_started"),
      ...call,
      arguments: z.json(),
      purpose: explanation,
      evidenceIds,
    })
    .strict(),
  z
    .object({
      kind: z.literal("tool_completed"),
      ...call,
      observation: z.json(),
      evidenceIds,
    })
    .strict(),
  z
    .object({ kind: z.literal("tool_failed"), ...call, message: explanation })
    .strict(),
  z
    .object({ kind: z.literal("decision"), summary: explanation, evidenceIds })
    .strict(),
  z
    .object({ kind: z.literal("agent_finished"), summary: explanation })
    .strict(),
  z
    .object({
      kind: z.literal("agent_stopped"),
      reason: z.enum([
        "budget",
        "deadline",
        "no_progress",
        "ambiguous_request",
        "stale",
        "failure",
      ]),
      summary: explanation,
    })
    .strict(),
]);

export type SeoAgentEvent = z.infer<typeof seoAgentEventSchema>;
export type SeoAgentJournal = {
  append: (event: SeoAgentEvent) => Promise<void>;
  assertCurrent: () => Promise<void>;
};
export type SeoActivityEntry = {
  id: string;
  sequence: number;
  generation: number;
  createdAt: string;
  event: SeoAgentEvent;
};
