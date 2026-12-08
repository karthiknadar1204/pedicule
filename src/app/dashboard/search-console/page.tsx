import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import {
  IconBrandGoogle,
  IconExternalLink,
  IconRefresh,
} from "@tabler/icons-react";
import { requireUser } from "@/auth/session";
import { getSearchConsoleDashboard } from "@/lib/search-console/service";
import { SubmitButton } from "@/components/onboarding/submit-button";
import { SearchConsoleMetrics } from "@/components/search-console/metrics";
import { SearchConsoleTrend } from "@/components/search-console/trend";
import { SearchConsoleBreakdowns } from "@/components/search-console/breakdowns";
import { SearchConsoleSyncProgress } from "@/components/search-console/sync-progress";
import { reportRange, syncTime } from "@/components/search-console/format";
import { DashboardLoading } from "@/components/dashboard/loading";
import { syncSearchConsole } from "./actions";
import "../../search-console.css";

export const metadata: Metadata = { title: "Search Console" };
type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;
const periods = [7, 28, 90];

async function SearchConsole({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUser();
  const params = await searchParams;
  const data = await getSearchConsoleDashboard(user.id, params.days);
  const { report, connection, latestSync, activeSync } = data;
  const lastUpdated = report?.sync.finishedAt ?? report?.sync.createdAt;
  const failedRefresh =
    latestSync?.status === "failed" && latestSync.id !== report?.sync.id;
  const error =
    typeof params.error === "string" ? params.error.slice(0, 400) : null;
  const ready = connection.state === "ready";
  return (
    <div className="search-console">
      <header className="search-heading">
        <div>
          <h1>Search Console</h1>
          <p>
            See how people find {data.project?.name ?? "your website"} on
            Google.
          </p>
        </div>
        <form action={syncSearchConsole}>
          <input type="hidden" name="requestId" value={crypto.randomUUID()} />
          <input type="hidden" name="days" value={data.days} />
          <SubmitButton
            className="search-sync-button"
            pendingLabel="Starting sync..."
            disabled={!ready || Boolean(activeSync)}
          >
            <IconRefresh size={16} aria-hidden="true" />
            {activeSync ? "Sync in progress" : "Sync data"}
          </SubmitButton>
        </form>
      </header>

      {error && (
        <div className="search-notice search-notice-error" role="alert">
          {error}
        </div>
      )}

      <div className="search-source-bar">
        <div className="search-source-name">
          <IconBrandGoogle size={19} aria-hidden="true" />
          <span>
            {connection.siteUrl ?? "No Search Console property selected"}
          </span>
        </div>
        <div className="search-source-meta">
          <span
            className={`search-connection-state search-connection-${connection.state}`}
          >
            {ready
              ? "Connected"
              : connection.state === "missing"
                ? "Setup needed"
                : "Needs attention"}
          </span>
          {connection.siteUrl && (
            <a
              href={`https://search.google.com/search-console?resource_id=${encodeURIComponent(connection.siteUrl)}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              Open in Google <IconExternalLink size={13} aria-hidden="true" />
              <span className="sr-only">, opens in a new tab</span>
            </a>
          )}
        </div>
      </div>

      <div className="search-period-bar">
        <nav className="search-period-picker" aria-label="Reporting period">
          {periods.map((days) => (
            <Link
              key={days}
              href={`/dashboard/search-console?days=${days}`}
              aria-current={days === data.days ? "page" : undefined}
            >
              {days} days
            </Link>
          ))}
        </nav>
        <p>
          {lastUpdated ? (
            <>
              Last synced{" "}
              <time dateTime={lastUpdated}>{syncTime(lastUpdated)}</time>
            </>
          ) : (
            "No saved report for this period"
          )}
        </p>
      </div>

      {activeSync && (
        <SearchConsoleSyncProgress key={activeSync.id} sync={activeSync} />
      )}

      {!ready && (
        <div className="search-notice" role="status">
          <strong>
            {connection.state === "missing"
              ? "Connect Search Console to start"
              : "Check your Google connection"}
          </strong>
          <p>
            {report
              ? "Your last successful report is still available below. Reconnect or verify this property before refreshing it."
              : "Choose and verify your website's Search Console property in Connections. Analytics is optional and can be added later."}
          </p>
          <Link href="/dashboard/connections">
            {connection.state === "missing"
              ? "Set up Search Console"
              : "Review connection"}
          </Link>
        </div>
      )}

      {failedRefresh && (
        <div className="search-notice search-notice-error" role="alert">
          <strong>The latest sync did not finish</strong>
          <p>
            {latestSync.error ??
              "Google data could not be collected. Try syncing again."}
          </p>
          {report && (
            <p>
              Showing the last successful report. Its dates and totals have not
              changed.
            </p>
          )}
        </div>
      )}

      {report ? (
        <>
          <div className="search-report-dates">
            <h2>{reportRange(report.input.current)}</h2>
            <p>Compared with {reportRange(report.input.previous)}</p>
            <span>Google Web Search. Finalized data. Pacific Time.</span>
          </div>
          {report.data.totals.current === null && (
            <div className="search-notice search-notice-neutral" role="status">
              <strong>
                Google returned no performance data for this period
              </strong>
              <p>
                The sync succeeded. Google did not report a totals row, so
                unavailable metrics are shown as not reported.
              </p>
            </div>
          )}
          <SearchConsoleMetrics totals={report.data.totals} />
          <SearchConsoleTrend
            daily={report.data.daily}
            current={report.input.current}
            previous={report.input.previous}
            days={report.input.days}
          />
          <SearchConsoleBreakdowns
            report={{
              queries: report.data.queries,
              pages: report.data.pages,
              countries: report.data.countries,
              devices: report.data.devices,
            }}
          />
        </>
      ) : ready && !activeSync ? (
        <section className="search-empty-state">
          <div className="search-empty-icon">
            <IconBrandGoogle size={27} aria-hidden="true" />
          </div>
          <h2>Your {data.days}-day search report starts here</h2>
          <p>
            Select <strong>Sync data</strong> to collect clicks, impressions,
            queries and pages from your connected property. The report will
            include the previous {data.days} days for comparison.
          </p>
          <span>
            Google usually reports recent search data after a delay. This report
            ends three Pacific calendar days ago.
          </span>
        </section>
      ) : null}

      {data.history.length > 0 && (
        <details className="search-panel search-history">
          <summary>Sync history</summary>
          <div
            className="search-table-scroll"
            tabIndex={0}
            role="region"
            aria-label="Search Console sync history"
          >
            <table>
              <caption className="sr-only">
                Recent sync attempts for this Search Console source.
              </caption>
              <thead>
                <tr>
                  <th scope="col">Started</th>
                  <th scope="col">Period</th>
                  <th scope="col">Status</th>
                  <th scope="col">Finished</th>
                </tr>
              </thead>
              <tbody>
                {data.history.map((sync) => (
                  <tr key={sync.id}>
                    <th scope="row">
                      <time dateTime={sync.createdAt}>
                        {syncTime(sync.createdAt)}
                      </time>
                    </th>
                    <td>{sync.days} days</td>
                    <td>
                      <span
                        className={`search-sync-status search-sync-${sync.status}`}
                      >
                        {sync.status === "completed"
                          ? "Completed"
                          : sync.status === "failed"
                            ? "Failed"
                            : sync.status === "running"
                              ? "Running"
                              : "Queued"}
                      </span>
                    </td>
                    <td>
                      {sync.finishedAt ? (
                        <time dateTime={sync.finishedAt}>
                          {syncTime(sync.finishedAt)}
                        </time>
                      ) : (
                        "Not finished"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}

      <footer className="search-report-footnote">
        <p>
          Search Console reports Google Search performance. This dashboard does
          not isolate AI Overview traffic or measure model API visibility.
          Analytics visits and conversions can be connected later.
        </p>
        <p>
          Each sync saves a complete report. Google reporting can lag, and
          figures may change in a later refresh.
        </p>
      </footer>
    </div>
  );
}

export default function SearchConsolePage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  return (
    <Suspense fallback={<DashboardLoading />}>
      <SearchConsole searchParams={searchParams} />
    </Suspense>
  );
}
