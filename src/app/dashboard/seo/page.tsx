import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { IconSparkles, IconArrowRight } from "@tabler/icons-react";
import { requireUser } from "@/auth/session";
import { getSeoWorkspace } from "@/lib/seo/service";
import { getSeoIntakes } from "@/lib/seo/intake-service";
import { SeoIntakeList } from "@/components/seo/intake";
import { DashboardLoading } from "@/components/dashboard/loading";
import { SubmitButton } from "@/components/onboarding/submit-button";
import {
  SeoNotice,
  SeoReviewList,
  type SeoSearchParams,
} from "@/components/seo/results";
import { SeoProgress } from "@/components/seo/progress";
import { beginSeoReview, beginSeoInspection } from "./actions";

export const metadata: Metadata = { title: "SEO agent" };

async function SeoHome({ searchParams }: { searchParams: SeoSearchParams }) {
  const user = await requireUser();
  const [data, intakes, params] = await Promise.all([
    getSeoWorkspace(user.id),
    getSeoIntakes(user.id),
    searchParams,
  ]);
  const activeIntake = intakes.find(
    (intake) => intake.status === "queued" || intake.status === "running",
  );
  const readyIntake = intakes.find(
    (intake) =>
      intake.status === "ready" &&
      intake.sourceCurrent &&
      intake.repository &&
      intake.websiteUrl === data.project?.websiteUrl,
  );
  const canStart =
    data.project &&
    data.githubReady &&
    readyIntake &&
    !activeIntake &&
    !data.activeWork &&
    data.reviewsUsedToday < data.reviewLimit &&
    data.analysisLimit - data.analysisUsedToday >= 2;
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
      {(data.reviewsUsedToday >= data.reviewLimit ||
        data.analysisLimit - data.analysisUsedToday < 2) && (
        <div className="seo-notice" role="status">
          <strong>Today&apos;s review allowance is used</strong>
          <p>
            {data.reviewsUsedToday} of {data.reviewLimit} reviews and{" "}
            {data.analysisUsedToday} of {data.analysisLimit} analysis calls
            used. Allowances renew at midnight UTC. Website inspections can
            continue without analysis calls.
          </p>
        </div>
      )}
      {(!data.project || !data.githubReady) && (
        <div className="seo-notice">
          <strong>
            {!data.project
              ? "Add your website to get started"
              : "Connect your website repository"}
          </strong>
          <p>
            {!data.project
              ? "Save your website, then collect its public pages."
              : "You can inspect public pages now. Connect GitHub and run a new inspection to include code before an agent review."}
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
        <span>Collect sources</span>
        <IconArrowRight size={15} aria-hidden="true" />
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
      <section className="seo-panel">
        <div className="seo-section-heading">
          <div>
            <h2>Website evidence</h2>
            <p>
              Inspect public pages, Markdown, sitemaps and connected code.
              Sources are saved before analysis.
            </p>
          </div>
          <form action={beginSeoInspection}>
            <input type="hidden" name="requestId" value={crypto.randomUUID()} />
            <SubmitButton
              variant="outline"
              pendingLabel="Starting inspection..."
              disabled={!data.project || Boolean(activeIntake)}
            >
              Inspect website
            </SubmitButton>
          </form>
        </div>
        {activeIntake && (
          <SeoProgress
            kind="intake"
            id={activeIntake.id}
            delayed={Boolean(activeIntake.dispatchError)}
          />
        )}
        {intakes.length > 0 ? (
          <SeoIntakeList intakes={intakes} />
        ) : (
          <p className="seo-help">
            Start an inspection to see which sources the agent can use and where
            evidence is missing. Google data can be added independently.
          </p>
        )}
        <p className="seo-footnote">
          {readyIntake
            ? "Saved repository evidence is available. Start a review above to analyze it; the server checks that its source is still current."
            : "A saved inspection with the current website repository is required before an agent review. If your connection or repository changes, inspect again."}{" "}
          An inspection uses no analysis model calls.
        </p>
      </section>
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
