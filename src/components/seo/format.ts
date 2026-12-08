import type { SeoDeliveryStatus, SeoWorkStatus } from "@/lib/seo/types";

export function seoTime(value: string) {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }).format(new Date(value));
}

export function seoStatus(status: SeoWorkStatus | SeoDeliveryStatus) {
  const labels = {
    queued: "Queued",
    running: "In progress",
    ready: "Ready to review",
    failed: "Stopped",
    draft_pr: "Draft PR created",
    needs_review: "GitHub change needs review",
    merged: "Merged, awaiting live check",
    deployment_pending: "Live change not verified",
    live_verified: "Live change verified",
  };
  return labels[status];
}

export function publicLink(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return /^https?:$/.test(url.protocol) && !url.username && !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}

export function pullRequestLink(value: string | null) {
  const href = publicLink(value);
  if (!href) return null;
  const url = new URL(href);
  return url.protocol === "https:" &&
    url.hostname === "github.com" &&
    /^\/[^/]+\/[^/]+\/pull\/\d+\/?$/.test(url.pathname)
    ? href
    : null;
}
