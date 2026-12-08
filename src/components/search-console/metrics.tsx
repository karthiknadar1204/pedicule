import type {
  SearchConsoleMetrics as MetricValues,
  SearchConsoleReport,
} from "@/lib/search-console/types";
import { searchConsoleMetricChanges } from "@/lib/search-console/metrics";
import { countFormat, decimalFormat, percentage } from "./format";

const metrics = [
  {
    key: "clicks",
    label: "Clicks",
    help: "Clicks on your site in Google Search",
  },
  {
    key: "impressions",
    label: "Impressions",
    help: "Times a result appeared in Google Search",
  },
  { key: "ctr", label: "Average CTR", help: "Clicks divided by impressions" },
  {
    key: "position",
    label: "Average position",
    help: "Your top result's average position. Lower is better",
  },
] satisfies {
  key: keyof MetricValues;
  label: string;
  help: string;
}[];

export function SearchConsoleMetrics({
  totals,
}: {
  totals: SearchConsoleReport["totals"];
}) {
  const { current, previous } = totals;
  const changes = searchConsoleMetricChanges(current, previous);
  return (
    <section className="search-metrics" aria-label="Search performance totals">
      {metrics.map(({ key, label, help }) => {
        const reported =
          current !== null &&
          ((key !== "ctr" && key !== "position") || current.impressions > 0);
        const value = !reported
          ? "Not reported"
          : key === "ctr"
            ? percentage(current[key])
            : key === "position"
              ? decimalFormat.format(current[key])
              : countFormat.format(current[key]);
        const change =
          (key === "ctr" || key === "position") &&
          (!current?.impressions || !previous?.impressions)
            ? null
            : changes[key];
        const improved =
          change !== null && (key === "position" ? change < 0 : change > 0);
        const declined =
          change !== null && (key === "position" ? change > 0 : change < 0);
        let comparison = current
          ? "Previous period not reported"
          : previous
            ? "Current period not reported"
            : "Neither period reported";
        if (current && previous) {
          if (change === 0) comparison = "No change from previous period";
          else if (change !== null) {
            const direction =
              key === "position"
                ? change < 0
                  ? "Improved"
                  : "Worsened"
                : change > 0
                  ? "Up"
                  : "Down";
            const amount =
              key === "ctr"
                ? `${decimalFormat.format(Math.abs(change) * 100)} percentage points`
                : key === "position"
                  ? decimalFormat.format(Math.abs(change))
                  : percentage(Math.abs(change));
            comparison = `${direction} ${amount}`;
          } else if (
            (key === "clicks" || key === "impressions") &&
            previous[key] === 0
          ) {
            comparison =
              current[key] === 0 ? "No change from 0" : "Previous period was 0";
          } else comparison = "Not enough reported data to compare";
        }
        return (
          <div className="search-metric" key={key}>
            <h2>{label}</h2>
            <strong className={reported ? undefined : "search-unavailable"}>
              {value}
            </strong>
            <p
              className={
                improved
                  ? "search-change-good"
                  : declined
                    ? "search-change-down"
                    : undefined
              }
            >
              {comparison}
            </p>
            <span>{help}</span>
          </div>
        );
      })}
    </section>
  );
}
