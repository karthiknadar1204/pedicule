"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ZodError } from "zod";
import { requireUser } from "@/auth/session";
import { ProviderError } from "@/lib/monitoring/providers";
import {
  addMonitoringCompetitor,
  addMonitoringQuestion,
  addMonitoringTopic,
  generateMonitoringQuestions,
  MonitoringError,
  removeMonitoringCompetitor,
  removeMonitoringCredential,
  removeMonitoringQuestion,
  removeMonitoringTopic,
  retryMonitoringRun,
  saveMonitoringCredential,
  saveMonitoringProfile,
  startMonitoringRun,
  suggestMonitoringCompetitors,
  toggleMonitoringQuestion,
  updateMonitoringQuestion,
} from "@/lib/monitoring/service";

const fields = (data: FormData) => Object.fromEntries(data.entries());
function message(error: unknown) {
  return error instanceof MonitoringError || error instanceof ProviderError
    ? error.message
    : error instanceof ZodError
      ? "Check the form fields and try again."
      : "The request could not finish. Please try again.";
}
async function mutate(
  operation: (
    ownerId: Awaited<ReturnType<typeof requireUser>>["id"],
  ) => Promise<string | void>,
  destination = "/dashboard/visibility",
) {
  const user = await requireUser();
  let target = destination;
  try {
    target = (await operation(user.id)) || `${destination}?notice=saved`;
  } catch (error) {
    target = `${destination}?error=${encodeURIComponent(message(error))}`;
  }
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/visibility", "layout");
  revalidatePath("/dashboard/settings");
  redirect(target);
}
export async function saveProfile(data: FormData) {
  return mutate((owner) => saveMonitoringProfile(owner, fields(data)));
}
export async function addTopic(data: FormData) {
  return mutate((owner) => addMonitoringTopic(owner, data.get("name")));
}
export async function removeTopic(data: FormData) {
  return mutate((owner) => removeMonitoringTopic(owner, data.get("topicId")));
}
export async function generateTopicQuestions(data: FormData) {
  return mutate((owner) =>
    generateMonitoringQuestions(
      owner,
      data.get("topicId"),
      data.get("count") || 8,
    ),
  );
}
export async function addQuestion(data: FormData) {
  return mutate((owner) => addMonitoringQuestion(owner, fields(data)));
}
export async function updateQuestion(data: FormData) {
  return mutate((owner) =>
    updateMonitoringQuestion(owner, data.get("questionId"), fields(data)),
  );
}
export async function toggleQuestion(data: FormData) {
  return mutate((owner) =>
    toggleMonitoringQuestion(owner, data.get("questionId"), data.get("active")),
  );
}
export async function removeQuestion(data: FormData) {
  return mutate((owner) =>
    removeMonitoringQuestion(owner, data.get("questionId")),
  );
}
export async function addCompetitor(data: FormData) {
  return mutate((owner) => addMonitoringCompetitor(owner, fields(data)));
}
export async function removeCompetitor(data: FormData) {
  return mutate((owner) =>
    removeMonitoringCompetitor(owner, data.get("competitorId")),
  );
}
export async function saveCredential(data: FormData) {
  return mutate((owner) => saveMonitoringCredential(owner, fields(data)));
}
export async function removeCredential(data: FormData) {
  return mutate((owner) =>
    removeMonitoringCredential(owner, data.get("credentialId")),
  );
}
export async function startRun(data: FormData) {
  return mutate(
    async (owner) =>
      `/dashboard/visibility/runs/${await startMonitoringRun(owner, data.get("requestId"))}`,
  );
}
export async function retryRun(data: FormData) {
  return mutate(
    async (owner) =>
      `/dashboard/visibility/runs/${await retryMonitoringRun(owner, data.get("runId"), data.get("requestId"))}`,
  );
}
export async function suggestCompetitors(
  _previous: {
    suggestions: { name: string; aliases: string[]; domain: string | null }[];
    error: string | null;
  },
  _data: FormData,
) {
  void _previous;
  void _data;
  const user = await requireUser();
  try {
    return {
      suggestions: await suggestMonitoringCompetitors(user.id),
      error: null,
    };
  } catch (error) {
    return { suggestions: [], error: message(error) };
  }
}
