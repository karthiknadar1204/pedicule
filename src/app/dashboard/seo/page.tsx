import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { IconSparkles, IconArrowRight } from "@tabler/icons-react";
import { requireUser } from "@/auth/session";
import { getSeoWorkspace } from "@/lib/seo/service";
import { DashboardLoading } from "@/components/dashboard/loading";
import { SubmitButton } from "@/components/onboarding/submit-button";
import {
  SeoNotice,
  SeoReviewList,
  type SeoSearchParams,
} from "@/components/seo/results";
import { SeoProgress } from "@/components/seo/progress";
import { beginSeoReview } from "./actions";

export const metadata: Metadata = { title: "SEO agent" };

async function SeoHome({ searchParams }: { searchParams: SeoSearchParams }) {
  const user = await requireUser();
  const [data, params] = await Promise.all([
    getSeoWorkspace(user.id),
    searchParams,
  ]);
  const canStart =
    data.project &&
    data.githubReady &&
    !data.activeWork &&
    data.reviewsUsedToday < data.reviewLimit;
  const pending = data.revisions.filter(
    (revision) =>
      revision.status === "ready" &&
      revision.decision === null &&
      data.reviews.some(
        (review) =>
          review.id === revision.reviewId &&
          review.currentRevisionNumber === revision.number &&
          review.factsVersion === revision.factsVersion,
      ),
  );
  const active = data.activeWork;
  const activePath =
    active?.kind === "review"
      ? `/dashboard/seo/${active.id}`
      : active?.kind === "revision"
        ? `/dashboard/seo/revisions/${active.id}`
        : active
          ? `/dashboard/seo/revisions/${data.deliveries.find((delivery) => delivery.id === active.id)?.revisionId ?? ""}`
          : null;
  return (
    <div className="seo-workspace">
      <header className="seo-heading">
        <div>
          <h1>SEO agent</h1>
          <p>
            Turn your website, search data and AI answer samples into one useful
            next step.
          </p>
        </div>
        <form action={beginSeoReview}>
          <input type="hidden" name="requestId" value={crypto.randomUUID()} />
          <SubmitButton
            className="seo-primary"
            pendingLabel="Starting review..."
            disabled={!canStart}
          >
            <IconSparkles size={16} aria-hidden="true" />
            Start a review
          </SubmitButton>
        </form>
      </header>
      <SeoNotice {...params} />
      {(!data.project || !data.githubReady) && (
        <div className="seo-notice">
          <strong>
            {!data.project
              ? "Add your website to get started"
              : "Connect your website repository"}
          </strong>
          <p>
            The agent needs your public website and a verified GitHub repository
            to inspect the existing content.
          </p>
          <Link href="/dashboard/connections">Open Connections</Link>
        </div>
      )}
      {active && (
        <>
          <SeoProgress kind={active.kind} id={active.id} />
          <p className="seo-help seo-active-link">
            <Link href={activePath ?? "/dashboard/seo"}>
              Open the active task{" "}
              <IconArrowRight size={14} aria-hidden="true" />
            </Link>
          </p>
        </>
      )}
      <div className="seo-workflow-strip" aria-label="SEO workflow">
        <span>Review evidence</span>
        <IconArrowRight size={15} aria-hidden="true" />
        <span>Confirm facts</span>
        <IconArrowRight size={15} aria-hidden="true" />
        <span>Review draft</span>
        <IconArrowRight size={15} aria-hidden="true" />
        <span>Approve a PR</span>
        <IconArrowRight size={15} aria-hidden="true" />
        <span>Verify live</span>
      </div>
      {pending.length > 0 && (
        <Link href="/dashboard/approvals" className="seo-approval-banner">
          <span>
            <strong>
              {pending.length}{" "}
              {pending.length === 1 ? "draft is" : "drafts are"} waiting for
              your review
            </strong>
            <span>
              Inspect the exact files, preview and checks before deciding.
            </span>
          </span>
          <IconArrowRight size={19} aria-hidden="true" />
        </Link>
      )}
      <section className="seo-panel">
        <div className="seo-section-heading">
          <div>
            <h2>Reviews</h2>
            <p>
              {data.project
                ? `Recent work for ${data.project.name}.`
                : "Your saved reviews will appear here."}
            </p>
          </div>
          <span className="seo-muted">
            {data.reviewsUsedToday} of {data.reviewLimit} reviews used today
          </span>
        </div>
        {data.reviews.length > 0 ? (
          <SeoReviewList reviews={data.reviews} />
        ) : (
          <div className="seo-empty">
            <span className="seo-empty-icon">
              <IconSparkles size={27} aria-hidden="true" />
            </span>
            <h3>Start with the evidence</h3>
            <p>
              The agent will inspect your site and connected data, save the
              sources it used and recommend one action. You review public facts
              and proposed changes before anything is sent to GitHub.
            </p>
            <p className="seo-help">
              A review may also recommend gathering more evidence or waiting. It
              does not need to produce a content change.
            </p>
          </div>
        )}
      </section>
      <p className="seo-footnote">
        Reviews run in the background with usage and time limits. Saved AI
        answers are model API samples. Search Console data describes Google
        Search performance. Analytics can be connected later.
      </p>
    </div>
  );
}

export default function SeoPage({
  searchParams,
}: {
  searchParams: SeoSearchParams;
}) {
  return (
    <Suspense fallback={<DashboardLoading />}>
      <SeoHome searchParams={searchParams} />
    </Suspense>
  );
}
