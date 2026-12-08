import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/auth/session";
import { getOnboardingData } from "@/lib/connections";
import { requiredProviders } from "@/lib/composio";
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

async function Overview() {
  const user = await requireUser();
  const onboarding = await getOnboardingData(user.id);
  if (
    !onboarding.project ||
    !requiredProviders.every((provider) =>
      onboarding.connections.some(
        (connection) =>
          connection.provider === provider &&
          connection.status === "ready" &&
          connection.verifiedAt &&
          connection.resourceId,
      ),
    )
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
            See what your latest model checks actually found for{" "}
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
