import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/auth/session";
import { findWorkspaceForOwner } from "@/db/queries";
import { getOnboardingData } from "@/lib/connections";
import type { UserId } from "@/lib/domain/ids";
import { getSearchConsoleDashboard } from "@/lib/search-console/service";
import {
  getMonitoringRun,
  getMonitoringWorkspace,
} from "@/lib/monitoring/service";
import { Button } from "@/components/ui/button";
import { DashboardLoading } from "@/components/dashboard/loading";
import {
  MetricSummary,
  RunList,
  RunStatus,
  dateTime,
} from "@/components/monitoring/results";
import { RunProgress } from "@/components/monitoring/run-progress";

export const metadata: Metadata = { title: "Overview" };

async function SearchConsoleOverview({ ownerId }: { ownerId: UserId }) {
  const data = await getSearchConsoleDashboard(ownerId, 28).catch(() => null);
  const report = data?.report;
  const totals = report?.data.totals.current;
  return (
    <section className="monitor-panel">
      <div className="monitor-panel-header">
        <div>
          <h2>Google Search performance</h2>
          <p className="monitor-help">
            {report
              ? `${report.input.current.startDate} to ${report.input.current.endDate}. Final web search data, Pacific dates.`
              : "Your Search Console report is separate from model API checks."}
          </p>
        </div>
        <Link href="/dashboard/search-console">
          {report ? "View report" : "Open Search Console"}
        </Link>
      </div>
      {report && totals ? (
        <>
          <div className="monitor-stats">
            <div className="monitor-stat">
              <span>Google clicks</span>
              <strong>{totals.clicks.toLocaleString("en-US")}</strong>
            </div>
            <div className="monitor-stat">
              <span>Google impressions</span>
              <strong>{totals.impressions.toLocaleString("en-US")}</strong>
            </div>
            <div className="monitor-stat">
              <span>Click-through rate</span>
              <strong>
                {totals.impressions > 0
                  ? `${(totals.ctr * 100).toFixed(2)}%`
                  : "Unavailable"}
              </strong>
            </div>
          </div>
          <p className="monitor-help" style={{ marginTop: 15 }}>
            Average position{" "}
            {totals.impressions > 0
              ? totals.position.toFixed(1)
              : "unavailable"}
            . Last synced{" "}
            {dateTime(
              new Date(report.sync.finishedAt ?? report.sync.createdAt),
            )}
            . These totals cover Google web search and do not isolate AI
            Overviews.
          </p>
        </>
      ) : (
        <p className="monitor-help" style={{ marginTop: 15 }}>
          {!data
            ? "The saved search report could not be loaded. Open Search Console to try again."
            : report
              ? "Google returned no performance data for this period."
              : data.connection.state === "ready"
                ? "Sync Search Console to save your first clicks, impressions and search queries."
                : "Connect and verify your Search Console property to start reporting."}
        </p>
      )}
      {data?.activeSync && (
        <p className="monitor-help" style={{ marginTop: 12 }}>
          A Search Console sync is in progress. Open the report to follow it.
        </p>
      )}
      {data?.latestSync?.status === "failed" && report && (
        <p className="monitor-help" style={{ marginTop: 12 }}>
          The latest sync failed. These are the last successfully saved results.
        </p>
      )}
      {data?.connection.state === "needs_attention" && (
        <p className="monitor-help" style={{ marginTop: 12 }}>
          Search Console needs attention.{" "}
          <Link href="/dashboard/connections">Review your connection</Link>{" "}
          before syncing again.
        </p>
      )}
    </section>
  );
}

async function Overview() {
  const user = await requireUser();
  const [onboarding, workspace] = await Promise.all([
    getOnboardingData(user.id),
    findWorkspaceForOwner({ ownerId: user.id }),
  ]);
  if (
    !onboarding.project ||
    !workspace ||
    workspace.onboardingStep === "website" ||
    workspace.onboardingStep === "connections"
  )
    redirect("/dashboard/connections");
  const data = await getMonitoringWorkspace(user.id);
  const latest = data.runs[0];
  const latestDetail = latest
    ? await getMonitoringRun(user.id, latest.id)
    : null;
  return (
    <>
      <div className="monitor-heading">
        <div>
          <h1>Your website, in view.</h1>
          <p className="dashboard-intro">
            Review model answers and Google Search performance for{" "}
            {data.project.name}.
          </p>
        </div>
        <Button
          nativeButton={false}
          render={<Link href="/dashboard/visibility" />}
        >
          {latest ? "Review questions and run again" : "Set up AI visibility"}
        </Button>
      </div>
      {latestDetail ? (
        <>
          <section className="monitor-panel">
            <div className="monitor-panel-header">
              <div>
                <h2>Latest answer check</h2>
                <p className="monitor-help">
                  {dateTime(latestDetail.run.createdAt)}
                </p>
              </div>
              <RunStatus status={latestDetail.run.status} />
            </div>
            <MetricSummary metrics={latestDetail.metrics} />
            <div className="monitor-actions" style={{ marginTop: 22 }}>
              <Button
                variant="outline"
                nativeButton={false}
                render={
                  <Link
                    href={`/dashboard/visibility/runs/${latestDetail.run.id}`}
                  />
                }
              >
                Read saved answers
              </Button>
            </div>
          </section>
          <RunProgress
            active={
              latestDetail.run.status === "queued" ||
              latestDetail.run.status === "running"
            }
          />
        </>
      ) : (
        <section className="monitor-panel monitor-empty">
          <h2>Your first check starts with good questions.</h2>
          <p>
            Add your brand facts, choose the questions your customers ask and
            review model access. Your first run will save the exact prompts,
            full answers and sources.
          </p>
          <Button
            nativeButton={false}
            render={<Link href="/dashboard/visibility" />}
          >
            Set up your first check
          </Button>
        </section>
      )}
      <Suspense
        fallback={
          <section className="monitor-panel">
            <h2>Google Search performance</h2>
            <p className="monitor-help">Loading your saved search report.</p>
          </section>
        }
      >
        <SearchConsoleOverview ownerId={user.id} />
      </Suspense>
      <section className="monitor-panel">
        <div className="monitor-panel-header">
          <h2>Recent checks</h2>
          {data.runs.length > 0 && (
            <Link href="/dashboard/visibility/runs">View all checks</Link>
          )}
        </div>
        <RunList runs={data.runs.slice(0, 5)} />
      </section>
    </>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<DashboardLoading />}>
      <Overview />
    </Suspense>
  );
}
