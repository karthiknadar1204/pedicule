import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/auth/session";
import { getSeoReview } from "@/lib/seo/service";
import { DashboardLoading } from "@/components/dashboard/loading";
import { SubmitButton } from "@/components/onboarding/submit-button";
import { SeoActivity } from "@/components/seo/activity";
import { SeoFactsForm } from "@/components/seo/facts-form";
import { SeoProgress } from "@/components/seo/progress";
import { SeoResearch } from "@/components/seo/research";
import { SeoIntakeCoverageSummary } from "@/components/seo/intake";
import workflow from "@/seo-runtime/manifest.json";
import {
  SeoEvidenceList,
  SeoNotice,
  SeoRevisionList,
  SeoState,
  type SeoSearchParams,
} from "@/components/seo/results";
import { seoTime } from "@/components/seo/format";
import { prepareSeoDraft, restartSeoReview } from "../actions";

export const metadata: Metadata = { title: "SEO review" };
type Props = {
  params: Promise<{ reviewId: string }>;
  searchParams: SeoSearchParams;
};

async function Review({ params, searchParams }: Props) {
  const user = await requireUser();
  const { reviewId } = await params;
  const [data, query] = await Promise.all([
    getSeoReview(user.id, reviewId),
    searchParams,
  ]);
  if (!data) notFound();
  const { review, input, result } = data;
  const active = review.status === "queued" || review.status === "running";
  const deliveryActive = data.deliveries.some(
    (item) =>
      item.status === "queued" ||
      item.status === "running" ||
      item.outcomeUnknown,
  );
  const draftActive = data.revisions.some(
    (item) => item.status === "queued" || item.status === "running",
  );
  const recommendation = result?.recommendation;
  const facts = data.confirmedFacts.length
    ? data.confirmedFacts
    : (result?.facts ?? []);
  const requestNotes =
    data.decisions.find((decision) => decision.decision === "request_changes")
      ?.notes ?? "";
  return (
    <div className="seo-workspace">
      <Link href="/dashboard/seo" className="seo-back">
        Back to SEO agent
      </Link>
      <header className="seo-heading">
        <div>
          <h1>{review.title ?? "Website SEO review"}</h1>
          <p>Started {seoTime(review.createdAt)}.</p>
        </div>
        <SeoState status={review.status} />
      </header>
      <SeoNotice {...query} />
      {result?.completion?.kind === "bounded_partial" && (
        <div className="seo-notice" role="status">
          <strong>Partial evidence report</strong>
          <p>{result.completion.detail}</p>
          <p>
            No content change qualified. This report cannot create a draft or
            request publication.
          </p>
        </div>
      )}
      {!data.sourceCurrent && (
        <div className="seo-notice seo-notice-error" role="status">
          <strong>This review uses older website or repository settings</strong>
          <p>
            Its evidence is preserved. Start a new review with the current
            connection before preparing or delivering changes.
          </p>
          <Link href="/dashboard/seo">Start a new review</Link>
        </div>
      )}
      {review.error && (
        <div className="seo-notice seo-notice-error" role="alert">
          {review.error}
          <p>
            Saved activity is available below. A retry reuses this captured
            source and the same daily allowance. Earlier paid requests may have
            completed.
          </p>
          {data.sourceCurrent && (
            <form action={restartSeoReview}>
              <input type="hidden" name="reviewId" value={review.id} />
              <input
                type="hidden"
                name="requestId"
                value={crypto.randomUUID()}
              />
              <SubmitButton
                className="seo-primary"
                pendingLabel="Requesting retry..."
              >
                Retry captured review
              </SubmitButton>
            </form>
          )}
        </div>
      )}
      {active && (
        <SeoProgress
          kind="review"
          id={review.id}
          delayed={Boolean(review.dispatchError)}
        />
      )}
      <details className="seo-source-details">
        <summary>Sources and baseline</summary>
        <dl className="seo-metadata">
          <div>
            <dt>Website</dt>
            <dd>{input.source.websiteUrl}</dd>
          </div>
          <div>
            <dt>Repository</dt>
            <dd>{input.source.repository.repository}</dd>
          </div>
          <div>
            <dt>Base commit</dt>
            <dd>{input.source.repository.baseSha}</dd>
          </div>
          <div>
            <dt>Workflow version</dt>
            <dd>{input.skill.version}</dd>
          </div>
          <div>
            <dt>Application policy</dt>
            <dd>
              {input.skill.policyVersion ?? "Original scoped review policy"}
            </dd>
          </div>
          <div>
            <dt>Search baseline</dt>
            <dd>
              {input.baseline.searchConsole
                ? `${input.baseline.searchConsole.startDate} to ${input.baseline.searchConsole.endDate}`
                : "No saved Search Console report"}
            </dd>
          </div>
          <div>
            <dt>AI answer baseline</dt>
            <dd>
              {input.baseline.monitoring
                ? `${input.baseline.monitoring.eligibleAnswers} eligible samples, captured ${seoTime(input.baseline.monitoring.capturedAt)}`
                : "No saved answer sample"}
            </dd>
          </div>
        </dl>
      </details>
      {input.intake && (
        <section className="seo-panel">
          <div className="seo-section-heading">
            <div>
              <h2>Captured website coverage</h2>
              <p>
                Frozen evidence captured {seoTime(input.intake.updatedAt)}. This
                review preserves the inventory and its limitations.
              </p>
            </div>
          </div>
          <SeoIntakeCoverageSummary coverage={input.intake.coverage} />
          {input.intake.coverage.limitations.length > 0 && (
            <details className="seo-subsection">
              <summary>Collection limits</summary>
              <ul className="seo-bullets">
                {input.intake.coverage.limitations.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </details>
          )}
        </section>
      )}
      <SeoActivity entries={data.activity} active={active} />
      {result?.research && (
        <SeoResearch research={result.research} evidence={result.evidence} />
      )}
      {recommendation && (
        <section className="seo-panel seo-proposal">
          <div className="seo-section-heading">
            <div>
              <h2>Recommended next step</h2>
              <p>
                {recommendation.kind === "change"
                  ? "A proposed change for your review."
                  : recommendation.kind === "gather"
                    ? "More evidence is needed before making a change."
                    : recommendation.kind === "observe"
                      ? "Keep measuring before changing the site."
                      : "The review did not find a supported change."}
              </p>
            </div>
          </div>
          <h3>{recommendation.title}</h3>
          <p>{recommendation.summary}</p>
          {recommendation.kind === "gather" && (
            <ul className="seo-bullets">
              {recommendation.missingEvidence.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          )}
          {recommendation.kind === "observe" && (
            <p className="seo-next-trigger">
              <strong>Review again when</strong>
              <br />
              {recommendation.nextReviewTrigger}
            </p>
          )}
          {recommendation.kind === "no_change" && (
            <p>{recommendation.reason}</p>
          )}
          {recommendation.kind === "change" && (
            <>
              <dl className="seo-metadata">
                <div>
                  <dt>Page</dt>
                  <dd>{recommendation.brief.targetUrl}</dd>
                </div>
                <div>
                  <dt>Who this helps</dt>
                  <dd>{recommendation.brief.buyerNeed}</dd>
                </div>
                <div>
                  <dt>What the change adds</dt>
                  <dd>{recommendation.brief.contribution}</dd>
                </div>
                <div>
                  <dt>Allowed files</dt>
                  <dd>
                    {recommendation.brief.writeScope.map((path) => (
                      <code key={path}>
                        {path}
                        <br />
                      </code>
                    ))}
                  </dd>
                </div>
              </dl>
              <details className="seo-subsection">
                <summary>Change brief and verification plan</summary>
                <ul className="seo-bullets">
                  {recommendation.brief.verification.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
                {recommendation.brief.preEditQuestions.map((item) => (
                  <div className="seo-brief-answer" key={item.question}>
                    <h3>{item.question}</h3>
                    <p>{item.answer}</p>
                  </div>
                ))}
              </details>
            </>
          )}
          {recommendation.limitations.length > 0 && (
            <div className="seo-subsection">
              <h3>Limits and unknowns</h3>
              <ul className="seo-bullets">
                {recommendation.limitations.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          )}
          <p className="seo-help">
            Supporting evidence: {recommendation.evidenceIds.join(", ")}
          </p>
        </section>
      )}
      {recommendation?.kind === "change" && (
        <>
          <section className="seo-panel" id="public-facts">
            <div className="seo-section-heading">
              <div>
                <h2>Confirm public product facts</h2>
                <p>
                  Correct these statements before the agent uses them in public
                  content.
                </p>
              </div>
              {review.factsConfirmed && (
                <span className="seo-state seo-state-ready">
                  Confirmed version {review.factsVersion}
                </span>
              )}
            </div>
            <SeoFactsForm
              key={review.factsVersion}
              reviewId={review.id}
              version={review.factsVersion}
              facts={facts}
              disabled={!data.sourceCurrent || deliveryActive || draftActive}
            />
          </section>
          <section className="seo-panel" id="prepare-draft">
            <div className="seo-section-heading">
              <div>
                <h2>Prepare a checked draft</h2>
                <p>
                  The agent will edit the approved files, inspect check results
                  and repair the draft within its limits.
                </p>
              </div>
            </div>
            <form action={prepareSeoDraft} className="seo-form">
              <input type="hidden" name="reviewId" value={review.id} />
              <input
                type="hidden"
                name="requestId"
                value={crypto.randomUUID()}
              />
              <label>
                Instructions for this draft{" "}
                <span className="seo-muted">Optional</span>
                <textarea
                  name="instructions"
                  maxLength={4000}
                  rows={3}
                  defaultValue={requestNotes}
                  placeholder="Describe an adjustment or clarify what the change should say."
                />
              </label>
              <div>
                <SubmitButton
                  className="seo-primary"
                  pendingLabel="Starting draft..."
                  disabled={
                    !data.sourceCurrent ||
                    !review.factsConfirmed ||
                    deliveryActive ||
                    draftActive
                  }
                >
                  {draftActive
                    ? "Draft in progress"
                    : data.revisions.length
                      ? "Prepare a new revision"
                      : "Prepare draft"}
                </SubmitButton>
              </div>
              {!review.factsConfirmed && (
                <p className="seo-help">
                  Confirm the public facts above to continue.
                </p>
              )}
            </form>
          </section>
        </>
      )}
      {data.revisions.length > 0 && (
        <section className="seo-panel">
          <div className="seo-section-heading">
            <div>
              <h2>Draft revisions</h2>
              <p>
                Every revision keeps its own exact files, checks and decisions.
              </p>
            </div>
          </div>
          <SeoRevisionList revisions={data.revisions} />
        </section>
      )}
      {result && (
        <>
          <section className="seo-panel">
            <div className="seo-section-heading">
              <div>
                <h2>Evidence</h2>
                <p>Expand a source to inspect the captured observation.</p>
              </div>
              <span className="seo-muted">
                {result.evidence.length} sources
              </span>
            </div>
            <SeoEvidenceList evidence={result.evidence} />
          </section>
          <details className="seo-panel seo-stages">
            <summary>Workflow assessment</summary>
            <p className="seo-help">
              These statuses describe the evidence and supported capabilities
              for this review. Pending steps have not been established.
              Publication, specialist work, schedules and alerts are not
              completed by this checklist.
            </p>
            <ol>
              {result.stages.map((stage) => (
                <li key={stage.stage}>
                  <div>
                    <strong>
                      {stage.stage}.{" "}
                      {workflow.stages.find((item) => item.id === stage.stage)
                        ?.name ?? "Workflow step"}
                    </strong>
                    <span className={`seo-stage-${stage.status}`}>
                      {stage.status.replaceAll("_", " ")}
                    </span>
                  </div>
                  <p>{stage.detail}</p>
                  {stage.evidenceIds.length > 0 && (
                    <small>Evidence: {stage.evidenceIds.join(", ")}</small>
                  )}
                </li>
              ))}
            </ol>
          </details>
        </>
      )}
    </div>
  );
}

export default function SeoReviewPage(props: Props) {
  return (
    <Suspense fallback={<DashboardLoading />}>
      <Review {...props} />
    </Suspense>
  );
}
