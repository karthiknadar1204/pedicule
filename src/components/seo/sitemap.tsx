import Link from "next/link";
import type { UserId } from "@/lib/domain/ids";
import { getSeoSitemapState } from "@/lib/seo/sitemap";
import {
  submitSeoSitemap,
  checkSeoSitemapStatus,
  stopSeoSitemapRecovery,
} from "@/app/dashboard/seo/sitemap-actions";
import { SubmitButton } from "@/components/onboarding/submit-button";
import { seoTime } from "./format";

export async function SeoSitemapPanel({
  ownerId,
  deliveryId,
  revisionId,
  digest,
}: {
  ownerId: UserId;
  deliveryId: string;
  revisionId: string;
  digest: string;
}) {
  const state = await getSeoSitemapState(ownerId, deliveryId);
  if (!state) return null;
  const receipt = state.receipt;
  const consoleUrl = state.siteUrl
    ? `https://search.google.com/search-console/sitemaps?resource_id=${encodeURIComponent(state.siteUrl)}`
    : "https://search.google.com/search-console";
  const labels = {
    intent: "Request saved",
    submitted: "Google accepted the sitemap",
    unknown: "Submission needs a status check",
    failed: "Submission stopped",
    closed_unknown: "Recovery stopped; outcome unconfirmed",
  };
  return (
    <section className="seo-panel">
      <div className="seo-section-heading">
        <div>
          <h2>Sitemap submission</h2>
          <p>Optional, after the approved page is verified live.</p>
        </div>
        {receipt && (
          <span
            className={`seo-state seo-state-${receipt.status === "submitted" ? "ready" : receipt.status === "failed" ? "failed" : "needs_review"}`}
          >
            {labels[receipt.status]}
          </span>
        )}
      </div>
      {state.sitemapUrl && (
        <dl className="seo-metadata">
          <div>
            <dt>Canonical sitemap</dt>
            <dd>
              <a
                href={state.sitemapUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                {state.sitemapUrl}
              </a>
            </dd>
          </div>
          <div>
            <dt>Search Console property</dt>
            <dd>{state.siteUrl}</dd>
          </div>
        </dl>
      )}
      {receipt ? (
        <>
          <p className="seo-help">
            Request saved {seoTime(receipt.requestedAt)}.
            {receipt.lastSubmitted && (
              <>
                {" "}
                Google records submission at {seoTime(receipt.lastSubmitted)}.
              </>
            )}
          </p>
          {receipt.error && (
            <p className="seo-help" role="status">
              {receipt.status === "closed_unknown" &&
                "Last saved recovery status. "}
              {receipt.error}
            </p>
          )}
          {receipt.status === "closed_unknown" && (
            <p className="seo-help" role="status">
              You stopped recovery{" "}
              {receipt.completedAt ? seoTime(receipt.completedAt) : ""}. The
              original submission may have completed. This request will not be
              resent, and you can reconnect Google or change your website
              selection.
            </p>
          )}
          {(receipt.status === "intent" || receipt.status === "unknown") && (
            <form action={checkSeoSitemapStatus}>
              <input type="hidden" name="revisionId" value={revisionId} />
              <input type="hidden" name="deliveryId" value={deliveryId} />
              <SubmitButton variant="outline" pendingLabel="Checking Google...">
                Check saved submission
              </SubmitButton>
            </form>
          )}
          {receipt.status === "unknown" && (
            <form
              action={stopSeoSitemapRecovery}
              className="seo-form seo-subsection"
            >
              <input type="hidden" name="revisionId" value={revisionId} />
              <input type="hidden" name="deliveryId" value={deliveryId} />
              <input type="hidden" name="receiptId" value={receipt.id} />
              <input
                type="hidden"
                name="targetDigest"
                value={receipt.recoveryTargetDigest}
              />
              <p className="seo-help">
                If Google access was revoked, the saved status check may be
                unavailable. Check the original property and sitemap above in
                Search Console. Stopping recovery preserves this request and
                lets you reconnect your account.
              </p>
              <label className="seo-help">
                <input
                  type="checkbox"
                  name="acknowledgement"
                  value="stop_recovery_without_resubmitting"
                  required
                />{" "}
                The sitemap may already have been submitted. I understand
                Pedicule will not resend this request.
              </label>
              <SubmitButton
                variant="outline"
                pendingLabel="Stopping recovery..."
              >
                Stop recovery without resubmitting
              </SubmitButton>
            </form>
          )}
        </>
      ) : !state.eligible ? (
        <p className="seo-help">{state.reason}</p>
      ) : state.managementReady ? (
        <form action={submitSeoSitemap} className="seo-form">
          <input type="hidden" name="revisionId" value={revisionId} />
          <input type="hidden" name="deliveryId" value={deliveryId} />
          <input type="hidden" name="digest" value={digest} />
          <input type="hidden" name="requestId" value={crypto.randomUUID()} />
          <input
            type="hidden"
            name="targetDigest"
            value={state.targetDigest ?? ""}
          />
          <p className="seo-help">
            Approve sending this canonical sitemap to the selected Google
            property. Pedicule checks that it lists the changed public pages and
            saves the request before sending it.
          </p>
          <SubmitButton
            name="approval"
            value="submit_sitemap"
            className="seo-primary"
            pendingLabel="Submitting approved sitemap..."
          >
            Approve and submit this sitemap
          </SubmitButton>
        </form>
      ) : (
        <div className="seo-subsection">
          <p className="seo-help">
            Your reporting connection reads search data. Sitemap submission
            needs the optional Google management permission in{" "}
            <Link href="/dashboard/connections">Connections</Link>. You can also
            submit the URL directly in Search Console.
          </p>
        </div>
      )}
      <p className="seo-help">
        <a href={consoleUrl} target="_blank" rel="noopener noreferrer">
          Open Search Console Sitemaps
        </a>
      </p>
      <p className="seo-footnote">
        An accepted sitemap does not prove Google crawled or indexed its pages.
        Google decides when to process it.
      </p>
    </section>
  );
}
