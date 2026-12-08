import Link from "next/link";
import { IconFileSearch } from "@tabler/icons-react";
import type { getSeoIntakes } from "@/lib/seo/intake-service";
import type { SeoIntakeCoverage } from "@/lib/seo/intake-types";
import { seoTime } from "./format";

type IntakeSummary = Awaited<ReturnType<typeof getSeoIntakes>>[number];

const inspectionLabels = {
  queued: "Queued",
  running: "Inspecting",
  paused: "Paused",
  ready: "Evidence saved",
  failed: "Stopped",
};

export function SeoIntakeState({
  status,
}: {
  status: IntakeSummary["status"];
}) {
  return (
    <span className={`seo-state seo-state-${status}`}>
      {inspectionLabels[status]}
    </span>
  );
}

export function SeoIntakeCoverageSummary({
  coverage,
}: {
  coverage: SeoIntakeCoverage;
}) {
  return (
    <>
      <dl className="seo-intake-counts">
        <div>
          <dt>HTML pages</dt>
          <dd>{coverage.formats.html}</dd>
        </div>
        <div>
          <dt>Markdown pages</dt>
          <dd>{coverage.formats.markdown}</dd>
        </div>
        <div>
          <dt>Repository reads</dt>
          <dd>{coverage.repositoryReads}</dd>
        </div>
        <div>
          <dt>Pending sources</dt>
          <dd>{coverage.pendingPublic + coverage.pendingRepository}</dd>
        </div>
      </dl>
      <p className="seo-help">
        {coverage.complete
          ? "The discovered public sources were inspected within the collection limits."
          : "Coverage is partial. Review missing representations, excluded paths and collection limits before relying on the findings."}{" "}
        Discovery cannot establish that every public URL exists in this
        inventory.
      </p>
    </>
  );
}

export function SeoIntakeList({ intakes }: { intakes: IntakeSummary[] }) {
  return (
    <div className="seo-record-list">
      {intakes.map((intake) => (
        <Link
          href={`/dashboard/seo/intakes/${intake.id}`}
          className="seo-record"
          key={intake.id}
        >
          <span className="seo-record-icon">
            <IconFileSearch size={20} aria-hidden="true" />
          </span>
          <div>
            <strong>{intake.websiteUrl}</strong>
            <span>
              {seoTime(intake.createdAt.toISOString())}
              {intake.coverage
                ? ` • ${intake.coverage.formats.html} HTML, ${intake.coverage.formats.markdown} Markdown`
                : ""}
              {intake.repository
                ? " • Repository included"
                : " • Public website only"}
            </span>
            {!intake.sourceCurrent && (
              <p>
                Earlier website or connection settings. Inspect again for the
                current source.
              </p>
            )}
            {intake.error && <p>{intake.error}</p>}
          </div>
          <SeoIntakeState status={intake.status} />
        </Link>
      ))}
    </div>
  );
}
