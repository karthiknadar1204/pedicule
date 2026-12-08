import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { requireUser } from "@/auth/session";
import { getSeoRevision } from "@/lib/seo/service";
import { DashboardLoading } from "@/components/dashboard/loading";
import { SubmitButton } from "@/components/onboarding/submit-button";
import { SeoSitemapPanel } from "@/components/seo/sitemap";
import { SeoActivity } from "@/components/seo/activity";
import { SeoProgress } from "@/components/seo/progress";
import {
  SeoChecks,
  SeoDelivery,
  SeoNotice,
  SeoState,
  type SeoSearchParams,
} from "@/components/seo/results";
import { publicLink, seoTime } from "@/components/seo/format";
import { deliverSeoDraft, recordSeoDecision } from "../../actions";

export const metadata: Metadata = { title: "Review SEO draft" };
type Props = {
  params: Promise<{ revisionId: string }>;
  searchParams: SeoSearchParams;
};

async function Revision({ params, searchParams }: Props) {
  const user = await requireUser();
  const { revisionId } = await params;
  const [data, query] = await Promise.all([
    getSeoRevision(user.id, revisionId),
    searchParams,
  ]);
  if (!data) notFound();
  const { revision, result } = data;
  const active = revision.status === "queued" || revision.status === "running";
  const deliveryActive = data.deliveries.some(
    (entry) => entry.status === "queued" || entry.status === "running",
  );
  const checksPassed =
    Boolean(result?.checks.some((check) => check.required)) &&
    !result?.checks.some(
      (check) => check.required && check.status !== "passed",
    );
  const decisionClosed =
    revision.decision === "reject" || revision.decision === "request_changes";
  const canDecide =
    revision.status === "ready" &&
    data.sourceCurrent &&
    !deliveryActive &&
    !data.deliveries.some((entry) => entry.outcomeUnknown) &&
    !decisionClosed;
  const latestDelivery = data.deliveries[0];
  const canDeliver =
    revision.status === "ready" &&
    data.sourceCurrent &&
    !deliveryActive &&
    !decisionClosed &&
    checksPassed &&
    revision.decision === "approve" &&
    (!latestDelivery || latestDelivery.status === "failed");
  return (
    <div className="seo-workspace">
      <Link href={`/dashboard/seo/${revision.reviewId}`} className="seo-back">
        Back to review
      </Link>
      <header className="seo-heading">
        <div>
          <h1>{result?.title ?? `Draft revision ${revision.number}`}</h1>
          <p>
            Revision {revision.number}. Created {seoTime(revision.createdAt)}.
            Facts version {revision.factsVersion}.
          </p>
        </div>
        <SeoState status={revision.status} />
      </header>
      <SeoNotice {...query} />
      {!data.sourceCurrent && !active && (
        <div className="seo-notice seo-notice-error" role="status">
          <strong>This revision is no longer current</strong>
          <p>
            Its source, facts or a newer draft changed. The saved files remain
            available, but this revision cannot be approved or delivered.
          </p>
          <Link href={`/dashboard/seo/${revision.reviewId}`}>
            Open the current review
          </Link>
        </div>
      )}
      {revision.error && (
        <div className="seo-notice seo-notice-error" role="alert">
          {revision.error}
          <p>
            <Link href={`/dashboard/seo/${revision.reviewId}#prepare-draft`}>
              Return to the review to prepare another draft.
            </Link>
          </p>
        </div>
      )}
      {active && (
        <SeoProgress
          kind="revision"
          id={revision.id}
          delayed={Boolean(revision.dispatchError)}
        />
      )}
      <SeoActivity entries={data.activity} active={active} />
      {result && (
        <>
          <section className="seo-panel">
            <div className="seo-section-heading">
              <div>
                <h2>Proposed change</h2>
                <p>{result.summary}</p>
              </div>
              <span className="seo-muted">
                {result.files.length} changed{" "}
                {result.files.length === 1 ? "file" : "files"}
              </span>
            </div>
            <dl className="seo-metadata">
              <div>
                <dt>Repository</dt>
                <dd>{data.input.review.source.repository.repository}</dd>
              </div>
              <div>
                <dt>Base commit</dt>
                <dd>{data.input.review.source.repository.baseSha}</dd>
              </div>
              <div>
                <dt>Revision fingerprint</dt>
                <dd className="seo-hash">{result.digest}</dd>
              </div>
            </dl>
            <p className="seo-help">
              Your decision applies to these exact files and this fingerprint. A
              new draft needs a new decision.
            </p>
            {result.limitations.length > 0 && (
              <div className="seo-subsection">
                <h3>Limits and unknowns</h3>
                <ul className="seo-bullets">
                  {result.limitations.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
          </section>
          <section className="seo-panel">
            <div className="seo-section-heading">
              <div>
                <h2>Checks</h2>
                <p>
                  These are the recorded checks against the proposed file bytes.
                </p>
              </div>
              <span
                className={`seo-state seo-state-${checksPassed ? "ready" : "failed"}`}
              >
                {checksPassed
                  ? "Required checks passed"
                  : "Required checks need attention"}
              </span>
            </div>
            <SeoChecks checks={result.checks} />
          </section>
          <section className="seo-panel">
            <div className="seo-section-heading">
              <div>
                <h2>Changed files</h2>
                <p>Inspect the exact diff and complete proposed source.</p>
              </div>
            </div>
            <details className="seo-diff" open>
              <summary>Full diff</summary>
              <pre tabIndex={0} aria-label="Full proposed file diff">
                {result.diff}
              </pre>
            </details>
            <div className="seo-source-files">
              {result.files.map((file) => (
                <details key={file.path}>
                  <summary>
                    {file.path}
                    <span>
                      {file.before === null ? "New file" : "Updated file"}
                    </span>
                  </summary>
                  <h3>Proposed contents</h3>
                  <pre
                    tabIndex={0}
                    aria-label={`Proposed contents of ${file.path}`}
                  >
                    {file.after ?? "File removed"}
                  </pre>
                  {file.before !== null && (
                    <details>
                      <summary>Original contents</summary>
                      <pre tabIndex={0}>{file.before}</pre>
                    </details>
                  )}
                </details>
              ))}
            </div>
          </section>
          <section className="seo-panel">
            <div className="seo-section-heading">
              <div>
                <h2>Content preview</h2>
                <p>
                  From the changed file <code>{result.preview.sourcePath}</code>
                  .
                </p>
              </div>
            </div>
            {result.preview.format === "markdown" ? (
              <div className="seo-markdown">
                <ReactMarkdown
                  remarkPlugins={[remarkGfm]}
                  skipHtml
                  urlTransform={(url) => publicLink(url) ?? ""}
                  components={{
                    img: ({ alt }) => (
                      <span>{alt ? `[Image: ${alt}]` : "[Image]"}</span>
                    ),
                    a: ({ children, href }) => (
                      <a href={href} target="_blank" rel="noopener noreferrer">
                        {children}
                        <span className="sr-only">, opens in a new tab</span>
                      </a>
                    ),
                  }}
                >
                  {result.preview.content}
                </ReactMarkdown>
              </div>
            ) : (
              <pre className="seo-preview-source" tabIndex={0}>
                {result.preview.content}
              </pre>
            )}
            <p className="seo-footnote">
              This preview represents saved revision content. Source and HTML
              are displayed as text. It does not attest the appearance of a
              deployed page.
            </p>
          </section>
          <section className="seo-panel seo-decision-panel" id="decision">
            <div className="seo-section-heading">
              <div>
                <h2>Your decision</h2>
                <p>
                  Approval permits this exact revision to become a draft pull
                  request. Merge and deployment stay in your normal GitHub
                  workflow.
                </p>
              </div>
              {revision.decision && (
                <span
                  className={`seo-state seo-state-${revision.decision === "approve" ? "ready" : "needs_review"}`}
                >
                  {revision.decision === "approve"
                    ? "Approved for draft PR"
                    : revision.decision === "reject"
                      ? "Rejected"
                      : "Changes requested"}
                </span>
              )}
            </div>
            {!checksPassed && (
              <div className="seo-notice seo-notice-error">
                Approval is unavailable until the required checks pass. Request
                changes or prepare a new revision.
              </div>
            )}
            {decisionClosed ? (
              <p className="seo-help">
                <Link
                  href={`/dashboard/seo/${revision.reviewId}#prepare-draft`}
                >
                  Prepare a revised draft
                </Link>{" "}
                to continue. This decision remains attached to revision{" "}
                {revision.number}.
              </p>
            ) : (
              <form action={recordSeoDecision} className="seo-form">
                <input type="hidden" name="revisionId" value={revision.id} />
                <input type="hidden" name="digest" value={result.digest} />
                <label>
                  Review notes <span className="seo-muted">Optional</span>
                  <textarea
                    name="notes"
                    rows={3}
                    maxLength={4000}
                    placeholder="Describe what should change, or record why you made this decision."
                  />
                </label>
                <div className="seo-actions">
                  <SubmitButton
                    className="seo-primary"
                    name="decision"
                    value="approve"
                    pendingLabel="Saving decision..."
                    disabled={
                      !canDecide ||
                      !checksPassed ||
                      revision.decision === "approve"
                    }
                  >
                    Approve this revision
                  </SubmitButton>
                  <SubmitButton
                    variant="outline"
                    name="decision"
                    value="request_changes"
                    pendingLabel="Saving decision..."
                    disabled={!canDecide}
                  >
                    Request changes
                  </SubmitButton>
                  <SubmitButton
                    variant="ghost"
                    className="seo-reject"
                    name="decision"
                    value="reject"
                    pendingLabel="Saving decision..."
                    disabled={!canDecide}
                  >
                    Reject revision
                  </SubmitButton>
                </div>
              </form>
            )}
            {canDeliver && (
              <div className="seo-subsection">
                <form action={deliverSeoDraft}>
                  <input type="hidden" name="revisionId" value={revision.id} />
                  <input type="hidden" name="digest" value={result.digest} />
                  <input
                    type="hidden"
                    name="requestId"
                    value={crypto.randomUUID()}
                  />
                  <SubmitButton
                    className="seo-primary"
                    pendingLabel="Starting GitHub delivery..."
                  >
                    {latestDelivery
                      ? "Retry approved GitHub delivery"
                      : "Create draft pull request"}
                  </SubmitButton>
                </form>
                <p className="seo-help">
                  This uses your connected GitHub account and the selected
                  repository. It does not merge or deploy.
                </p>
              </div>
            )}
            {data.decisions.length > 0 && (
              <details className="seo-subsection">
                <summary>Decision history</summary>
                <ol className="seo-decisions">
                  {data.decisions.map((decision) => (
                    <li key={decision.id}>
                      <strong>
                        {decision.decision === "approve"
                          ? "Approved"
                          : decision.decision === "reject"
                            ? "Rejected"
                            : "Changes requested"}
                      </strong>
                      <time dateTime={decision.createdAt}>
                        {seoTime(decision.createdAt)}
                      </time>
                      {decision.notes && <p>{decision.notes}</p>}
                    </li>
                  ))}
                </ol>
              </details>
            )}
          </section>
        </>
      )}
      {data.deliveries.map((delivery) => (
        <SeoDelivery
          key={delivery.id}
          delivery={delivery}
          revisionId={revision.id}
          sourceCurrent={data.sourceCurrent}
        />
      ))}
      {latestDelivery?.status === "live_verified" && revision.digest && (
        <SeoSitemapPanel
          ownerId={user.id}
          deliveryId={latestDelivery.id}
          revisionId={revision.id}
          digest={revision.digest}
        />
      )}
    </div>
  );
}

export default function SeoRevisionPage(props: Props) {
  return (
    <Suspense fallback={<DashboardLoading />}>
      <Revision {...props} />
    </Suspense>
  );
}
