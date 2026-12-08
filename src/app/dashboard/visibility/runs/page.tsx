import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/auth/session";
import { getOnboardingData } from "@/lib/connections";
import {
  getMonitoringRun,
  getMonitoringWorkspace,
} from "@/lib/monitoring/service";
import { Button } from "@/components/ui/button";
import { DashboardLoading } from "@/components/dashboard/loading";
import { RunList, dateTime, percentage } from "@/components/monitoring/results";
import { RunProgress } from "@/components/monitoring/run-progress";

export const metadata: Metadata = { title: "Run history" };

async function History() {
  const user = await requireUser();
  if (!(await getOnboardingData(user.id)).project)
    redirect("/dashboard/connections");
  const data = await getMonitoringWorkspace(user.id);
  const recent = await Promise.all(
    data.runs
      .filter((run) => run.status === "completed" || run.status === "partial")
      .slice(0, 8)
      .map((run) => getMonitoringRun(user.id, run.id)),
  );
  const groups = new Map<
    string,
    {
      label: string;
      rows: {
        runId: string;
        createdAt: Date;
        visibility: number | null;
        numerator: number;
        denominator: number;
      }[];
    }
  >();
  for (const detail of recent.reverse())
    if (detail)
      for (const engine of detail.metrics.engines) {
        const key = JSON.stringify([
          engine.provider,
          engine.requestedModel,
          engine.actualModel,
          engine.route,
          engine.webSearch,
        ]);
        const group = groups.get(key) ?? {
          label: `${engine.actualModel ?? engine.requestedModel} · requested ${engine.requestedModel} · ${engine.route} · ${engine.webSearch ? "search requested" : "search off"}`,
          rows: [],
        };
        group.rows.push({
          runId: detail.run.id,
          createdAt: detail.run.createdAt,
          visibility: engine.visibility,
          numerator: engine.brandAnswers,
          denominator: engine.eligible,
        });
        groups.set(key, group);
      }
  return (
    <>
      <div className="monitor-heading">
        <div>
          <h1>Run history</h1>
          <p className="dashboard-intro">
            Every check retains its questions, model settings, full answers and
            sources.
          </p>
        </div>
        <Button
          nativeButton={false}
          render={<Link href="/dashboard/visibility" />}
        >
          Start a check
        </Button>
      </div>
      <RunProgress
        active={data.runs.some(
          (run) => run.status === "queued" || run.status === "running",
        )}
      />
      <section className="monitor-panel">
        <RunList runs={data.runs} />
      </section>
      {groups.size > 0 && (
        <section className="monitor-panel">
          <h2>Recent mention rates by model</h2>
          <p className="monitor-help" style={{ marginTop: 8 }}>
            The last eight completed or partial checks. Models, returned
            versions, routes and search modes stay separate. Question changes
            can change the sample, so review the saved questions before
            comparing.
          </p>
          {[...groups.entries()].map(([key, group]) => (
            <div className="monitor-topic" key={key}>
              <h3>{group.label}</h3>
              <div className="monitor-breakdown">
                {group.rows.map((row) => (
                  <div className="monitor-bar-row" key={row.runId}>
                    <Link href={`/dashboard/visibility/runs/${row.runId}`}>
                      {dateTime(row.createdAt)}
                    </Link>
                    <div className="monitor-bar-track">
                      <div
                        className="monitor-bar-value"
                        style={{ width: `${(row.visibility ?? 0) * 100}%` }}
                      />
                    </div>
                    <div>
                      {percentage(row.visibility)}
                      <br />
                      <small>
                        {row.numerator}/{row.denominator} answers
                      </small>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </section>
      )}
    </>
  );
}

export default function RunHistoryPage() {
  return (
    <Suspense fallback={<DashboardLoading />}>
      <History />
    </Suspense>
  );
}
