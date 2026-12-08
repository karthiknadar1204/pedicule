import Link from "next/link";
import {
  IconExternalLink,
  IconFileText,
  IconCheck,
  IconAlertCircle,
  IconMinus,
} from "@tabler/icons-react";
import { SubmitButton } from "@/components/onboarding/submit-button";
import {
  refreshSeoPullRequest,
  checkSeoLivePage,
} from "@/app/dashboard/seo/actions";
import type {
  SeoCheck,
  SeoDeliverySummary,
  SeoEvidence,
  SeoReviewSummary,
  SeoRevisionSummary,
} from "@/lib/seo/types";
import { publicLink, pullRequestLink, seoStatus, seoTime } from "./format";
import { SeoProgress } from "./progress";

export type SeoSearchParams = Promise<{
  error?: string | string[];
  notice?: string | string[];
}>;

export function SeoNotice({
  error,
  notice,
}: {
  error?: string | string[];
  notice?: string | string[];
}) {
  const messages = {
    inspection_started:
      "Website inspection requested. Captured pages and coverage are saved here.",
    inspection_resumed: "Inspection resumed from its saved sources.",
    inspection_partial_saved:
      "Partial evidence saved for analysis. Uninspected sources remain listed as gaps.",
    review_restarted:
      "Review retry requested. Earlier activity remains available below.",
    review_started:
      "Review requested. Its findings and activity are saved here.",
    facts_confirmed: "Public facts confirmed. You can now prepare a draft.",
    draft_started:
      "Draft requested. Its edits, checks and activity are saved here.",
    decision_saved: "Your decision has been saved for this exact revision.",
    delivery_started:
      "GitHub delivery requested for the approved revision. Follow its status below.",
    status_refreshed:
      "The saved pull request status has been refreshed from GitHub.",
    verification_started:
      "Live verification requested. Follow its result below.",
  };
  const message =
    typeof notice === "string" && Object.hasOwn(messages, notice)
      ? Object.entries(messages).find(([key]) => key === notice)?.[1]
      : null;
  return (
    <>
      {typeof error === "string" && (
        <div className="seo-notice seo-notice-error" role="alert">
          {error.slice(0, 600)}
        </div>
      )}
      {message && (
        <div className="seo-notice" role="status">
          {message}
        </div>
      )}
    </>
  );
}

export function SeoState({
  status,
}: {
  status: Parameters<typeof seoStatus>[0];
}) {
  return (
    <span className={`seo-state seo-state-${status}`}>{seoStatus(status)}</span>
  );
}

export function SeoReviewList({ reviews }: { reviews: SeoReviewSummary[] }) {
  return (
    <div className="seo-record-list">
      {reviews.map((review) => (
        <Link
          href={`/dashboard/seo/${review.id}`}
          className="seo-record"
          key={review.id}
        >
          <span className="seo-record-icon">
            <IconFileText size={20} aria-hidden="true" />
          </span>
          <div>
            <strong>{review.title ?? "Website SEO review"}</strong>
            <span>{seoTime(review.createdAt)}</span>
            {review.error && <p>{review.error}</p>}
          </div>
          <SeoState status={review.status} />
        </Link>
      ))}
    </div>
  );
}

export function SeoRevisionList({
  revisions,
}: {
  revisions: SeoRevisionSummary[];
}) {
  return (
    <div className="seo-record-list">
      {revisions.map((revision) => (
        <Link
          href={`/dashboard/seo/revisions/${revision.id}`}
          className="seo-record"
          key={revision.id}
        >
          <span className="seo-record-number">{revision.number}</span>
          <div>
            <strong>
              {revision.title ?? `Draft revision ${revision.number}`}
            </strong>
            <span>
              {seoTime(revision.createdAt)}
              {revision.decision
                ? ` • ${revision.decision === "approve" ? "Approved" : revision.decision === "reject" ? "Rejected" : "Changes requested"}`
                : ""}
            </span>
          </div>
          <SeoState status={revision.status} />
        </Link>
      ))}
    </div>
  );
}

export function SeoChecks({ checks }: { checks: SeoCheck[] }) {
  return (
    <ul className="seo-checks">
      {checks.map((check) => {
        const Icon =
          check.status === "passed"
            ? IconCheck
            : check.status === "failed"
              ? IconAlertCircle
              : IconMinus;
        return (
          <li className={`seo-check seo-check-${check.status}`} key={check.id}>
            <Icon size={17} aria-hidden="true" />
            <div>
              <strong>{check.label}</strong>
              <span>
                {check.required ? "Required" : "Additional"} check.{" "}
                {check.status === "not_run"
                  ? "Not run"
                  : check.status === "passed"
                    ? "Passed"
                    : "Failed"}
                .
              </span>
              <details>
                <summary>Check details</summary>
                <pre>{check.details}</pre>
              </details>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function SeoEvidenceList({ evidence }: { evidence: SeoEvidence[] }) {
  return (
    <div className="seo-evidence-list">
      {evidence.map((item) => {
        const href = publicLink(item.url);
        return (
          <details key={item.id} id={`evidence-${item.id}`}>
            <summary>
              <span>{item.title}</span>
              <small>{item.kind.replaceAll("_", " ")}</small>
            </summary>
            <div>
              <p className="seo-help">
                {item.id}. Captured {seoTime(item.observedAt)}.
              </p>
              {href && (
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="seo-external"
                >
                  Open source <IconExternalLink size={13} aria-hidden="true" />
                  <span className="sr-only">, opens in a new tab</span>
                </a>
              )}
              <pre>{item.summary}</pre>
            </div>
          </details>
        );
      })}
    </div>
  );
}

export function SeoDelivery({
  delivery,
  revisionId,
  sourceCurrent,
}: {
  delivery: SeoDeliverySummary;
  revisionId: string;
  sourceCurrent: boolean;
}) {
  const href = pullRequestLink(delivery.remote.pullRequestUrl);
  const active = delivery.status === "queued" || delivery.status === "running";
  const canVerify = ["merged", "deployment_pending", "live_verified"].includes(
    delivery.status,
  );
  return (
    <section className="seo-panel">
      <div className="seo-section-heading">
        <div>
          <h2>GitHub and publication</h2>
          <p>
            The pull request, merge and live website are tracked separately.
          </p>
        </div>
        <SeoState status={delivery.status} />
      </div>
      {active && (
        <SeoProgress
          kind={delivery.operation}
          id={delivery.id}
          delayed={Boolean(delivery.dispatchError)}
        />
      )}
      {delivery.error && (
        <div className="seo-notice seo-notice-error" role="alert">
          {delivery.error}
        </div>
      )}
      {delivery.outcomeUnknown && (
        <div className="seo-notice seo-notice-error" role="status">
          GitHub has not confirmed the last write. This approval and its website
          settings stay locked. Retry this delivery to reconcile its saved
          progress before changing them.
        </div>
      )}
      {href ? (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="seo-external seo-pr-link"
        >
          Open pull request #{delivery.remote.pullRequestNumber}{" "}
          <IconExternalLink size={15} aria-hidden="true" />
          <span className="sr-only">, opens in a new tab</span>
        </a>
      ) : (
        <p className="seo-help">
          No pull request has been confirmed yet. Saved branch and commit
          progress will be retained if delivery is interrupted.
        </p>
      )}
      {delivery.pullRequestState && (
        <p className="seo-help">{delivery.pullRequestState.detail}</p>
      )}
      <dl className="seo-metadata">
        <div>
          <dt>Branch</dt>
          <dd>{delivery.remote.branch}</dd>
        </div>
        <div>
          <dt>Approved revision</dt>
          <dd className="seo-hash">{delivery.digest}</dd>
        </div>
        <div>
          <dt>Commit</dt>
          <dd>{delivery.remote.commitSha ?? "Not confirmed"}</dd>
        </div>
      </dl>
      <div className="seo-actions">
        {href && (
          <form action={refreshSeoPullRequest}>
            <input type="hidden" name="revisionId" value={revisionId} />
            <input type="hidden" name="deliveryId" value={delivery.id} />
            <SubmitButton
              variant="outline"
              pendingLabel="Checking GitHub..."
              disabled={active || !sourceCurrent || delivery.outcomeUnknown}
            >
              Refresh GitHub status
            </SubmitButton>
          </form>
        )}
        {canVerify && (
          <form action={checkSeoLivePage}>
            <input type="hidden" name="revisionId" value={revisionId} />
            <input type="hidden" name="deliveryId" value={delivery.id} />
            <input type="hidden" name="requestId" value={crypto.randomUUID()} />
            <SubmitButton
              className="seo-primary"
              pendingLabel="Starting live check..."
              disabled={active || !sourceCurrent || delivery.outcomeUnknown}
            >
              Verify live website
            </SubmitButton>
          </form>
        )}
      </div>
      {delivery.pullRequestState &&
        delivery.pullRequestState.checks.length > 0 && (
          <details className="seo-subsection">
            <summary>GitHub checks</summary>
            <SeoChecks checks={delivery.pullRequestState.checks} />
          </details>
        )}
      {delivery.publication && (
        <div className="seo-subsection">
          <h3>Live verification</h3>
          <p className="seo-help">
            Checked {seoTime(delivery.publication.checkedAt)}.{" "}
            {delivery.publication.verified
              ? "The changed public content was found."
              : "The expected public change has not been verified."}
          </p>
          <SeoChecks checks={delivery.publication.checks} />
        </div>
      )}
      <p className="seo-footnote">
        Review and merge in GitHub using your repository rules. After
        deployment, run live verification. A merge alone does not confirm
        publication or a search ranking change.
      </p>
    </section>
  );
}
