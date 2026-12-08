"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/auth/session";
import {
  SeoSitemapError,
  reconcileSeoSitemapForOwner,
  closeUnknownSeoSitemapForOwner,
  submitSeoSitemapForOwner,
} from "@/lib/seo/sitemap";

export async function submitSeoSitemap(form: FormData) {
  const user = await requireUser();
  const revisionId = z.uuid().parse(form.get("revisionId"));
  const path = `/dashboard/seo/revisions/${revisionId}`;
  let destination = path;
  try {
    z.literal("submit_sitemap").parse(form.get("approval"));
    await submitSeoSitemapForOwner(user.id, {
      deliveryId: form.get("deliveryId"),
      digest: form.get("digest"),
      requestId: form.get("requestId"),
      targetDigest: form.get("targetDigest"),
    });
  } catch (error) {
    if (!(error instanceof SeoSitemapError) && !(error instanceof z.ZodError))
      throw error;
    destination = `${path}?error=${encodeURIComponent(error instanceof SeoSitemapError ? error.message : "Reload the delivered revision before approving its sitemap submission.")}`;
  }
  revalidatePath(path);
  redirect(destination);
}
export async function checkSeoSitemapStatus(form: FormData) {
  const user = await requireUser();
  const revisionId = z.uuid().parse(form.get("revisionId")),
    path = `/dashboard/seo/revisions/${revisionId}`;
  let destination = path;
  try {
    await reconcileSeoSitemapForOwner(user.id, form.get("deliveryId"));
  } catch (error) {
    if (!(error instanceof SeoSitemapError) && !(error instanceof z.ZodError))
      throw error;
    destination = `${path}?error=${encodeURIComponent(error instanceof SeoSitemapError ? error.message : "Choose a saved sitemap request.")}`;
  }
  revalidatePath(path);
  redirect(destination);
}

export async function stopSeoSitemapRecovery(form: FormData) {
  const user = await requireUser();
  const revisionId = z.uuid().parse(form.get("revisionId")),
    path = `/dashboard/seo/revisions/${revisionId}`;
  let destination = path;
  try {
    await closeUnknownSeoSitemapForOwner(user.id, {
      deliveryId: form.get("deliveryId"),
      receiptId: form.get("receiptId"),
      targetDigest: form.get("targetDigest"),
      acknowledgement: form.get("acknowledgement"),
    });
  } catch (error) {
    if (!(error instanceof SeoSitemapError) && !(error instanceof z.ZodError))
      throw error;
    destination = `${path}?error=${encodeURIComponent(error instanceof SeoSitemapError ? error.message : "Confirm that the sitemap may already have been submitted and will not be resent.")}`;
  }
  revalidatePath(path);
  revalidatePath("/dashboard/connections");
  redirect(destination);
}
