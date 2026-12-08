"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z, ZodError } from "zod";
import { requireUser } from "@/auth/session";
import { ConnectionError } from "@/lib/composio";
import {
  SeoError,
  startSeoReview,
  retrySeoReview,
  confirmSeoFacts,
  prepareSeoRevision,
  decideSeoRevision,
  startSeoDelivery,
  refreshSeoDelivery,
  verifySeoPublication,
} from "@/lib/seo/service";
import type { UserId } from "@/lib/domain/ids";
import {
  startSeoIntake,
  continueSeoIntake,
  acceptPartialSeoIntake,
} from "@/lib/seo/intake-service";

function reviewPath(value: unknown) {
  const id = z.uuid().safeParse(value);
  return id.success ? `/dashboard/seo/${id.data}` : "/dashboard/seo";
}

function intakePath(value: unknown) {
  const id = z.uuid().safeParse(value);
  return id.success ? `/dashboard/seo/intakes/${id.data}` : "/dashboard/seo";
}

function revisionPath(value: unknown) {
  const id = z.uuid().safeParse(value);
  return id.success ? `/dashboard/seo/revisions/${id.data}` : "/dashboard/seo";
}

async function performSeoAction(
  fallback: string,
  operation: (ownerId: UserId) => Promise<string>,
) {
  const user = await requireUser();
  let destination = fallback;
  try {
    destination = await operation(user.id);
  } catch (error) {
    if (
      !(error instanceof SeoError) &&
      !(error instanceof ZodError) &&
      !(error instanceof ConnectionError)
    )
      throw error;
    const message =
      error instanceof SeoError
        ? error.message
        : error instanceof ConnectionError
          ? "Check your selected website and GitHub connection, then try again."
          : "Check the form and try again.";
    destination = `${fallback}?error=${encodeURIComponent(message)}`;
  }
  revalidatePath("/dashboard/seo", "layout");
  revalidatePath("/dashboard/approvals");
  redirect(destination);
}

export async function beginSeoInspection(form: FormData) {
  await performSeoAction("/dashboard/seo", async (ownerId) => {
    const id = await startSeoIntake(ownerId, form.get("requestId"));
    return `${intakePath(id)}?notice=inspection_started`;
  });
}

export async function resumeSeoInspection(form: FormData) {
  await performSeoAction(intakePath(form.get("intakeId")), async (ownerId) => {
    const id = await continueSeoIntake(
      ownerId,
      form.get("intakeId"),
      form.get("requestId"),
    );
    return `${intakePath(id)}?notice=inspection_resumed`;
  });
}

export async function usePartialSeoInspection(form: FormData) {
  await performSeoAction(intakePath(form.get("intakeId")), async (ownerId) => {
    const id = await acceptPartialSeoIntake(ownerId, form.get("intakeId"));
    return `${intakePath(id)}?notice=inspection_partial_saved`;
  });
}

export async function beginSeoReview(form: FormData) {
  await performSeoAction("/dashboard/seo", async (ownerId) => {
    const id = await startSeoReview(ownerId, form.get("requestId"));
    return `${reviewPath(id)}?notice=review_started`;
  });
}
export async function restartSeoReview(form: FormData) {
  await performSeoAction(reviewPath(form.get("reviewId")), async (ownerId) => {
    const id = await retrySeoReview(
      ownerId,
      form.get("reviewId"),
      form.get("requestId"),
    );
    return `${reviewPath(id)}?notice=review_restarted`;
  });
}

export async function saveSeoFacts(form: FormData) {
  await performSeoAction(reviewPath(form.get("reviewId")), async (ownerId) => {
    await confirmSeoFacts(
      ownerId,
      form.get("reviewId"),
      form.get("version"),
      form.get("facts"),
    );
    return `${reviewPath(form.get("reviewId"))}?notice=facts_confirmed`;
  });
}

export async function prepareSeoDraft(form: FormData) {
  await performSeoAction(reviewPath(form.get("reviewId")), async (ownerId) => {
    const id = await prepareSeoRevision(
      ownerId,
      form.get("reviewId"),
      form.get("requestId"),
      form.get("instructions") ?? "",
    );
    return `${revisionPath(id)}?notice=draft_started`;
  });
}

export async function recordSeoDecision(form: FormData) {
  await performSeoAction(
    revisionPath(form.get("revisionId")),
    async (ownerId) => {
      await decideSeoRevision(
        ownerId,
        form.get("revisionId"),
        form.get("digest"),
        form.get("decision"),
        form.get("notes") ?? "",
      );
      return `${revisionPath(form.get("revisionId"))}?notice=decision_saved`;
    },
  );
}

export async function deliverSeoDraft(form: FormData) {
  await performSeoAction(
    revisionPath(form.get("revisionId")),
    async (ownerId) => {
      await startSeoDelivery(
        ownerId,
        form.get("revisionId"),
        form.get("digest"),
        form.get("requestId"),
      );
      return `${revisionPath(form.get("revisionId"))}?notice=delivery_started`;
    },
  );
}

export async function refreshSeoPullRequest(form: FormData) {
  await performSeoAction(
    revisionPath(form.get("revisionId")),
    async (ownerId) => {
      await refreshSeoDelivery(ownerId, form.get("deliveryId"));
      return `${revisionPath(form.get("revisionId"))}?notice=status_refreshed`;
    },
  );
}

export async function checkSeoLivePage(form: FormData) {
  await performSeoAction(
    revisionPath(form.get("revisionId")),
    async (ownerId) => {
      await verifySeoPublication(
        ownerId,
        form.get("deliveryId"),
        form.get("requestId"),
      );
      return `${revisionPath(form.get("revisionId"))}?notice=verification_started`;
    },
  );
}
