import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/auth/session";
import { getSeoIntake } from "@/lib/seo/intake-service";
import { DashboardLoading } from "@/components/dashboard/loading";
import { SubmitButton } from "@/components/onboarding/submit-button";
import {
  SeoIntakeCoverageSummary,
  SeoIntakeState,
} from "@/components/seo/intake";
import { SeoNotice, type SeoSearchParams } from "@/components/seo/results";
import { SeoProgress } from "@/components/seo/progress";
import { publicLink, seoTime } from "@/components/seo/format";
import { resumeSeoInspection, usePartialSeoInspection } from "../../actions";

export const metadata: Metadata = { title: "Website inspection" };
type Props = {
  params: Promise<{ intakeId: string }>;
  searchParams: SeoSearchParams;
};

async function Inspection({ params, searchParams }: Props) {
  const user = await requireUser();
  const { intakeId } = await params;
  const [intake, query] = await Promise.all([
    getSeoIntake(user.id, intakeId),
    searchParams,
  ]);
  if (!intake) notFound();
  const captured = intake.snapshot ?? intake.checkpoint;
  const active = intake.status === "queued" || intake.status === "running";
  const resumable = intake.status === "paused" || intake.status === "failed";
  const limited = intake.checkpoint?.status === "limited";
  const publicPages = captured?.publicInventory ?? [];
  const repositoryFiles = captured?.capturedRepositoryFiles ?? [];
  const coverage = captured?.coverage;
  const hasPublicEvidence = publicPages.some(
    (page) => page.outcome === "captured",
  );
  return (
    <div className="seo-workspace">
      <Link href="/dashboard/seo" className="seo-back">
        Back to SEO agent
      </Link>
      <header className="seo-heading">
        <div>
          <h1>Website inspection</h1>
          <p>Captured sources for {intake.source.websiteUrl}</p>
        </div>
        <SeoIntakeState status={intake.status} />
      </header>
      <SeoNotice {...query} />
      {active && (
        <SeoProgress
          kind="intake"
          id={intake.id}
          delayed={Boolean(intake.dispatchError)}
        />
      )}
      {intake.error && (
        <div className="seo-notice seo-notice-error" role="status">
          {intake.error}
        </div>
      )}
      {!intake.source.repository && (
        <div className="seo-notice">
          <strong>Public website inspection</strong>
          <p>
            Connect the website repository and start another inspection to
            include its code before an agent review.
          </p>
          <Link href="/dashboard/connections">Connect GitHub</Link>
        </div>
      )}
      <section className="seo-panel">
        <div className="seo-section-heading">
          <div>
            <h2>Coverage</h2>
            <p>
              Collection saves observations before using the analysis model.
            </p>
          </div>
        </div>
        {coverage ? (
          <SeoIntakeCoverageSummary coverage={coverage} />
        ) : (
          <p className="seo-help">
            Waiting for the first collection checkpoint.
          </p>
        )}
        {resumable && (
          <div className="seo-intake-next">
            <p className="seo-help">
              {limited
                ? "The collection allowance was reached. You can analyze the captured evidence with its limits recorded."
                : "Continue collecting the remaining sources, or save the current evidence as partial."}
            </p>
            <div className="seo-actions">
              {!limited && (
                <form action={resumeSeoInspection}>
                  <input type="hidden" name="intakeId" value={intake.id} />
                  <input
                    type="hidden"
                    name="requestId"
                    value={crypto.randomUUID()}
                  />
                  <SubmitButton
                    className="seo-primary"
                    pendingLabel="Resuming inspection..."
                  >
                    Continue inspection
                  </SubmitButton>
                </form>
              )}
              {hasPublicEvidence && (
                <form action={usePartialSeoInspection}>
                  <input type="hidden" name="intakeId" value={intake.id} />
                  <SubmitButton
                    variant="outline"
                    pendingLabel="Saving partial evidence..."
                  >
                    Use partial evidence
                  </SubmitButton>
                </form>
              )}
            </div>
          </div>
        )}
        {intake.status === "ready" && (
          <div className="seo-intake-next">
            <p className="seo-help">
              This evidence is frozen. A new review checks that the selected
              website and repository still match.
            </p>
            <Link href="/dashboard/seo" className="seo-external">
              Continue to agent review
            </Link>
          </div>
        )}
        <details className="seo-source-details">
          <summary>Capture details</summary>
          <dl className="seo-metadata">
            <div>
              <dt>Started</dt>
              <dd>{seoTime(intake.createdAt.toISOString())}</dd>
            </div>
            <div>
              <dt>Last checkpoint</dt>
              <dd>
                {captured ? seoTime(captured.updatedAt) : "Not captured yet"}
              </dd>
            </div>
            <div>
              <dt>Canonical origin</dt>
              <dd>{captured?.canonicalOrigin ?? "Not captured yet"}</dd>
            </div>
            <div>
              <dt>Market</dt>
              <dd>
                {intake.source.countryCode} / {intake.source.languageCode}
              </dd>
            </div>
            <div>
              <dt>Repository</dt>
              <dd>
                {intake.source.repository?.repository ??
                  "Not connected for this inspection"}
              </dd>
            </div>
            {intake.source.repository && (
              <div>
                <dt>Pinned commit</dt>
                <dd>
                  <code>{intake.source.repository.baseSha}</code>
                </dd>
              </div>
            )}
            <div>
              <dt>HTTP requests</dt>
              <dd>{coverage?.publicRequests ?? 0}</dd>
            </div>
            <div>
              <dt>Public data read</dt>
              <dd>{((coverage?.publicBytes ?? 0) / 1024).toFixed(1)} KB</dd>
            </div>
          </dl>
        </details>
      </section>
      <section className="seo-panel">
        <div className="seo-section-heading">
          <div>
            <h2>Public pages and files</h2>
            <p>
              Signed-out HTTP observations, including unavailable URLs and
              redirects.
            </p>
          </div>
          <span className="seo-muted">{publicPages.length} observations</span>
        </div>
        {publicPages.length ? (
          <div className="seo-intake-pages">
            {publicPages.map((page) => {
              const href = publicLink(page.finalUrl ?? page.url);
              return (
                <details key={`${page.url}:${page.observedAt}`}>
                  <summary>
                    <span>{page.title || page.url}</span>
                    <small>
                      {page.kind} • {page.status ?? page.outcome}
                      {page.javascriptShell ? " • Needs browser rendering" : ""}
                    </small>
                  </summary>
                  <dl className="seo-metadata">
                    <div>
                      <dt>Requested URL</dt>
                      <dd>{page.url}</dd>
                    </div>
                    <div>
                      <dt>Final URL</dt>
                      <dd>
                        {href ? (
                          <a
                            href={href}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {page.finalUrl ?? page.url}
                            <span className="sr-only">
                              , opens in a new tab
                            </span>
                          </a>
                        ) : (
                          (page.finalUrl ?? "No response")
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt>Canonical</dt>
                      <dd>{page.canonical ?? "Not found"}</dd>
                    </div>
                    <div>
                      <dt>Content type</dt>
                      <dd>{page.contentType ?? "Unknown"}</dd>
                    </div>
                    <div>
                      <dt>Index controls</dt>
                      <dd>
                        {page.indexControls.join(", ") || "None captured"}
                      </dd>
                    </div>
                    <div>
                      <dt>Discovered from</dt>
                      <dd>{page.discoveredFrom}</dd>
                    </div>
                    <div>
                      <dt>Captured</dt>
                      <dd>{seoTime(page.observedAt)}</dd>
                    </div>
                  </dl>
                  {page.detail && <p className="seo-help">{page.detail}</p>}
                  {page.headings.length > 0 && (
                    <p className="seo-help">
                      Headings: {page.headings.join(" / ")}
                    </p>
                  )}
                  {page.text && (
                    <details className="seo-intake-text">
                      <summary>Captured text excerpt</summary>
                      <pre>{page.text.slice(0, 2400)}</pre>
                      <p className="seo-help">
                        Showing up to 2,400 characters.
                        {page.textTruncated
                          ? " The source capture also reached its text limit."
                          : ""}
                      </p>
                    </details>
                  )}
                  {page.linksTruncated && (
                    <p className="seo-help">
                      Link extraction reached its limit on this page.
                    </p>
                  )}
                </details>
              );
            })}
          </div>
        ) : (
          <p className="seo-help">
            Captured public pages will appear as the worker saves each batch.
          </p>
        )}
      </section>
      <section className="seo-panel">
        <div className="seo-section-heading">
          <div>
            <h2>Repository evidence</h2>
            <p>Verified file contents captured from the pinned commit.</p>
          </div>
          <span className="seo-muted">
            {repositoryFiles.length} files captured
          </span>
        </div>
        {repositoryFiles.length ? (
          <ul className="seo-intake-files">
            {repositoryFiles.map((file) => (
              <li key={file.path}>
                <code>{file.path}</code>
                <small>{file.size} bytes</small>
              </li>
            ))}
          </ul>
        ) : (
          <p className="seo-help">
            {intake.source.repository
              ? "No repository contents have been captured yet."
              : "This inspection collected only the public website."}
          </p>
        )}
        {coverage && (
          <p className="seo-footnote">
            {coverage.pendingRepository} discovered repository files remain
            unread.{" "}
            {
              coverage.repositoryRoutes.filter(
                (route) => route.kind === "dynamic",
              ).length
            }{" "}
            dynamic route patterns require a concrete public URL before they can
            be inspected.
          </p>
        )}
      </section>
      {coverage &&
        (coverage.gaps.length > 0 || coverage.limitations.length > 0) && (
          <section className="seo-panel">
            <div className="seo-section-heading">
              <div>
                <h2>Gaps and exclusions</h2>
                <p>
                  These sources and claims are outside the captured evidence.
                </p>
              </div>
              <span className="seo-muted">
                {coverage.gaps.length} recorded gaps
              </span>
            </div>
            {coverage.limitations.length > 0 && (
              <ul className="seo-bullets">
                {coverage.limitations.map((limitation) => (
                  <li key={limitation}>{limitation}</li>
                ))}
              </ul>
            )}
            {coverage.gaps.length > 0 && (
              <details className="seo-subsection">
                <summary>Inspect recorded gaps</summary>
                <ul className="seo-intake-gaps">
                  {coverage.gaps.map((gap, index) => (
                    <li key={`${gap.target}:${gap.reason}:${index}`}>
                      <strong>{gap.target}</strong>
                      <span>
                        {gap.reason.replaceAll("_", " ")}. {gap.detail}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </section>
        )}
      <p className="seo-footnote">
        Inspection follows public links, sitemaps and safe repository sources
        within fixed limits. It does not sign in to the product or execute every
        user journey. Failed requests, JavaScript-only pages and undiscovered
        URLs can leave gaps.
      </p>
    </div>
  );
}

export default function SeoInspectionPage(props: Props) {
  return (
    <Suspense fallback={<DashboardLoading />}>
      <Inspection {...props} />
    </Suspense>
  );
}
