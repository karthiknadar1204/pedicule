import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import {
  IconBrandGoogle,
  IconExternalLink,
  IconRefresh,
} from "@tabler/icons-react";
import { requireUser } from "@/auth/session";
import {
  reportOptionsFromForm,
  reportOptionsSchema,
  searchTypeSchema,
} from "@/lib/search-console/query";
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
  let options = reportOptionsSchema.parse(undefined);
  let filterError = "";
  try {
    options = reportOptionsFromForm({ get: (name) => params[name] });
  } catch {
    filterError =
      "Choose valid report filters and a date range of at most 90 days.";
  }
  const data = await getSearchConsoleDashboard(user.id, params.days, options);
  const filterNames = [
    "searchType",
    "queryContains",
    "pageContains",
    "country",
    "device",
    "cohortName",
    "startDate",
    "endDate",
  ];
  const fieldValue = (name: string) =>
    typeof params[name] === "string" ? params[name] : "";
  const periodLink = (days: number) => {
    const next = new URLSearchParams({ days: String(days) });
    for (const name of filterNames.filter(
      (name) => name !== "startDate" && name !== "endDate",
    )) {
      const value = fieldValue(name);
      if (value) next.set(name, value);
    }
    return `/dashboard/search-console?${next}`;
  };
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
          {filterNames.map((name) => (
            <input
              key={name}
              type="hidden"
              name={name}
              value={fieldValue(name)}
            />
          ))}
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

      {filterError && (
        <div className="search-notice search-notice-error" role="alert">
          {filterError}
        </div>
      )}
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
              href={periodLink(days)}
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

      <details className="search-panel resource-picker">
        <summary>Filter report or compare a cohort</summary>
        <form method="get" className="onboarding-field">
          <input type="hidden" name="days" value={data.days} />
          <label htmlFor="report-search-type">Search type</label>
          <select
            id="report-search-type"
            name="searchType"
            defaultValue={options.searchType}
          >
            {searchTypeSchema.options.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>
          <label htmlFor="report-cohort">Cohort name, optional</label>
          <input
            id="report-cohort"
            name="cohortName"
            maxLength={80}
            defaultValue={fieldValue("cohortName")}
          />
          <label htmlFor="report-query">Query contains</label>
          <input
            id="report-query"
            name="queryContains"
            maxLength={1024}
            defaultValue={fieldValue("queryContains")}
          />
          <label htmlFor="report-page">Page URL contains</label>
          <input
            id="report-page"
            name="pageContains"
            maxLength={1024}
            defaultValue={fieldValue("pageContains")}
          />
          <label htmlFor="report-country">Country, three-letter code</label>
          <input
            id="report-country"
            name="country"
            maxLength={3}
            placeholder="USA"
            defaultValue={fieldValue("country")}
          />
          <label htmlFor="report-device">Device</label>
          <select
            id="report-device"
            name="device"
            defaultValue={fieldValue("device")}
          >
            <option value="">All devices</option>
            {["DESKTOP", "MOBILE", "TABLET"].map((device) => (
              <option key={device}>{device}</option>
            ))}
          </select>
          <label htmlFor="report-start">Start date, optional</label>
          <input
            id="report-start"
            type="date"
            name="startDate"
            defaultValue={fieldValue("startDate")}
          />
          <label htmlFor="report-end">End date, optional</label>
          <input
            id="report-end"
            type="date"
            name="endDate"
            defaultValue={fieldValue("endDate")}
          />
          <p>
            Filters combine with AND. Custom dates compare the preceding equal
            period. Reports show finalized Pacific calendar dates. Page filters,
            Discover and Google News use page aggregation.
          </p>
          <SubmitButton variant="outline">Apply filters</SubmitButton>
        </form>
      </details>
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
            <span>
              Google {report.input.searchType} search. Finalized data. Pacific
              Time.{" "}
              {report.data.aggregation === "byPage"
                ? "Page aggregation."
                : "Property aggregation."}{" "}
              {report.input.cohortName
                ? `Cohort ${report.input.cohortName}.`
                : ""}
            </span>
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
