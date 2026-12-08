"use client";

import { useMemo, useState } from "react";
import { IconExternalLink } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type {
  SearchConsoleMetrics,
  SearchConsoleReport,
} from "@/lib/search-console/types";
import { countFormat, decimalFormat, percentage } from "./format";

const dimensions = [
  { key: "queries", label: "Queries", singular: "Query" },
  { key: "pages", label: "Pages", singular: "Page" },
  { key: "countries", label: "Countries", singular: "Country code" },
  { key: "devices", label: "Devices", singular: "Device" },
] satisfies {
  key: keyof Pick<
    SearchConsoleReport,
    "queries" | "pages" | "countries" | "devices"
  >;
  label: string;
  singular: string;
}[];
type Dimension = (typeof dimensions)[number]["key"];
type Sort = { key: keyof SearchConsoleMetrics; ascending: boolean };

function pageUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:"
      ? url.href
      : null;
  } catch {
    return null;
  }
}

export function SearchConsoleBreakdowns({
  report,
}: {
  report: Pick<SearchConsoleReport, Dimension>;
}) {
  const [dimension, setDimension] = useState<Dimension>("queries");
  const [filter, setFilter] = useState("");
  const [page, setPage] = useState(0);
  const [sort, setSort] = useState<Sort>({ key: "clicks", ascending: false });
  const selected =
    dimensions.find((item) => item.key === dimension) ?? dimensions[0];
  const data = report[dimension];
  const rows = useMemo(
    () =>
      data.rows
        .filter((row) =>
          row.key
            .toLocaleLowerCase()
            .includes(filter.trim().toLocaleLowerCase()),
        )
        .sort(
          (a, b) =>
            (sort.ascending
              ? a[sort.key] - b[sort.key]
              : b[sort.key] - a[sort.key]) || a.key.localeCompare(b.key),
        ),
    [data.rows, filter, sort],
  );
  const pageCount = Math.max(1, Math.ceil(rows.length / 20));
  const currentPage = Math.min(page, pageCount - 1);
  const visibleRows = rows.slice(currentPage * 20, (currentPage + 1) * 20);
  const columns = [
    { key: "clicks", label: "Clicks" },
    { key: "impressions", label: "Impressions" },
    { key: "ctr", label: "CTR" },
    { key: "position", label: "Position" },
  ] satisfies { key: keyof SearchConsoleMetrics; label: string }[];
  return (
    <section className="search-panel" aria-labelledby="search-breakdown-title">
      <div className="search-section-heading">
        <div>
          <h2 id="search-breakdown-title">What brings you into search</h2>
          <p>Top results reported by Google for the current period.</p>
        </div>
      </div>
      <div className="search-breakdown-toolbar">
        <div
          className="search-breakdown-picker"
          role="group"
          aria-label="Search performance breakdown"
        >
          {dimensions.map((item) => (
            <button
              key={item.key}
              type="button"
              aria-pressed={dimension === item.key}
              onClick={() => {
                setDimension(item.key);
                setFilter("");
                setPage(0);
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
        <Input
          type="search"
          value={filter}
          onChange={(event) => {
            setFilter(event.target.value);
            setPage(0);
          }}
          placeholder={`Filter ${selected.label.toLowerCase()}`}
          aria-label={`Filter ${selected.label.toLowerCase()}`}
          className="search-row-filter"
        />
      </div>
      {data.limited && (
        <p className="search-limit-notice" role="status">
          The collection limit was reached. More rows may be available in Google
          Search Console.
        </p>
      )}
      <div
        className="search-table-scroll"
        tabIndex={0}
        role="region"
        aria-label={`${selected.label} performance`}
      >
        <table>
          <caption className="sr-only">
            {selected.label} in the current reporting period. Select a numeric
            column to sort.
          </caption>
          <thead>
            <tr>
              <th scope="col">{selected.singular}</th>
              {columns.map((column) => (
                <th
                  scope="col"
                  key={column.key}
                  aria-sort={
                    sort.key === column.key
                      ? sort.ascending
                        ? "ascending"
                        : "descending"
                      : "none"
                  }
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSort({
                        key: column.key,
                        ascending:
                          sort.key === column.key ? !sort.ascending : false,
                      });
                      setPage(0);
                    }}
                  >
                    {column.label}
                    {sort.key === column.key && (
                      <span aria-hidden="true">
                        {sort.ascending ? " ↑" : " ↓"}
                      </span>
                    )}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row) => {
              const href = dimension === "pages" ? pageUrl(row.key) : null;
              return (
                <tr key={row.key}>
                  <th scope="row">
                    {href ? (
                      <a href={href} target="_blank" rel="noopener noreferrer">
                        {row.key}
                        <IconExternalLink size={13} aria-hidden="true" />
                        <span className="sr-only">, opens in a new tab</span>
                      </a>
                    ) : (
                      <span>
                        {dimension === "countries"
                          ? row.key.toUpperCase()
                          : row.key}
                      </span>
                    )}
                  </th>
                  <td>{countFormat.format(row.clicks)}</td>
                  <td>{countFormat.format(row.impressions)}</td>
                  <td>
                    {row.impressions ? percentage(row.ctr) : "Not reported"}
                  </td>
                  <td>
                    {row.impressions
                      ? decimalFormat.format(row.position)
                      : "Not reported"}
                  </td>
                </tr>
              );
            })}
            {visibleRows.length === 0 && (
              <tr>
                <td colSpan={5} className="search-empty-row">
                  {filter
                    ? `No ${selected.label.toLowerCase()} match this filter.`
                    : `Google did not return ${selected.label.toLowerCase()} for this period.`}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="search-table-footer">
        <p>
          {rows.length
            ? `${currentPage * 20 + 1} to ${Math.min((currentPage + 1) * 20, rows.length)} of ${countFormat.format(rows.length)} returned rows`
            : "0 returned rows"}
        </p>
        <div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={currentPage === 0}
            onClick={() => setPage(currentPage - 1)}
          >
            Previous
          </Button>
          <span>
            Page {currentPage + 1} of {pageCount}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={currentPage + 1 >= pageCount}
            onClick={() => setPage(currentPage + 1)}
          >
            Next
          </Button>
        </div>
      </div>
      <p className="search-method-note">
        Google returns top rows and hides some queries for privacy. Breakdown
        sums can differ from property totals. Pages use page-level aggregation;
        other breakdowns use property-level aggregation.
      </p>
    </section>
  );
}
