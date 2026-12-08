import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { IconChecklist } from "@tabler/icons-react";
import { requireUser } from "@/auth/session";
import { getSeoWorkspace } from "@/lib/seo/service";
import { DashboardLoading } from "@/components/dashboard/loading";
import { SeoRevisionList } from "@/components/seo/results";
import "../../seo.css";

export const metadata: Metadata = { title: "Approvals" };

async function Approvals() {
  const user = await requireUser();
  const data = await getSeoWorkspace(user.id);
  const current = data.revisions.filter(
    (revision) =>
      revision.status === "ready" &&
      data.reviews.some(
        (review) =>
          review.id === revision.reviewId &&
          review.currentRevisionNumber === revision.number &&
          review.factsVersion === revision.factsVersion,
      ),
  );
  const pending = current.filter((revision) => revision.decision === null);
  const decided = data.revisions.filter(
    (revision) => revision.decision !== null,
  );
  return (
    <div className="seo-workspace">
      <header className="seo-heading">
        <div>
          <h1>Approvals</h1>
          <p>
            Review the exact changes before they are sent to your repository.
          </p>
        </div>
        <Link href="/dashboard/seo">Open SEO agent</Link>
      </header>
      <section className="seo-panel">
        <div className="seo-section-heading">
          <div>
            <h2>Waiting for your decision</h2>
            <p>Inspect the files, preview and required checks in each draft.</p>
          </div>
          <span className="seo-muted">{pending.length} pending</span>
        </div>
        {pending.length ? (
          <SeoRevisionList revisions={pending} />
        ) : (
          <div className="seo-empty">
            <span className="seo-empty-icon">
              <IconChecklist size={27} aria-hidden="true" />
            </span>
            <h3>Nothing waiting for approval</h3>
            <p>
              Checked drafts will appear here when the SEO agent has prepared a
              change. Your approval is tied to one revision.
            </p>
            <Link href="/dashboard/seo">Open SEO agent</Link>
          </div>
        )}
      </section>
      {decided.length > 0 && (
        <section className="seo-panel">
          <div className="seo-section-heading">
            <div>
              <h2>Recent decisions</h2>
              <p>
                Previous approvals, rejections and requests for changes remain
                attached to their revisions.
              </p>
            </div>
          </div>
          <SeoRevisionList revisions={decided} />
        </section>
      )}
    </div>
  );
}

export default function ApprovalsPage() {
  return (
    <Suspense fallback={<DashboardLoading />}>
      <Approvals />
    </Suspense>
  );
}
