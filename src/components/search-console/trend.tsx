"use client";

import { useMemo, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  SearchConsoleDateRange,
  SearchConsoleMetrics,
  SearchConsoleReport,
} from "@/lib/search-console/types";
import { shiftDate } from "@/lib/search-console/metrics";
import {
  countFormat,
  decimalFormat,
  percentage,
  reportDate,
  reportRange,
} from "./format";

const choices = [
  { key: "impressions", label: "Impressions" },
  { key: "clicks", label: "Clicks" },
  { key: "ctr", label: "CTR" },
  { key: "position", label: "Position" },
] satisfies { key: keyof SearchConsoleMetrics; label: string }[];
type Metric = (typeof choices)[number]["key"];

function display(value: number | null, metric: Metric) {
  if (value === null) return "Not reported";
  return metric === "ctr"
    ? percentage(value)
    : metric === "position"
      ? decimalFormat.format(value)
      : countFormat.format(value);
}

export function SearchConsoleTrend({
  daily,
  current,
  previous,
  days,
}: {
  daily: SearchConsoleReport["daily"];
  current: SearchConsoleDateRange;
  previous: SearchConsoleDateRange;
  days: number;
}) {
  const [metric, setMetric] = useState<Metric>("impressions");
  const points = useMemo(() => {
    const byDate = new Map(daily.map((row) => [row.date, row]));
    const value = (date: string) => {
      const row = byDate.get(date);
      return row &&
        ((metric !== "ctr" && metric !== "position") || row.impressions > 0)
        ? row[metric]
        : null;
    };
    return Array.from({ length: days }, (_, index) => {
      const currentDate = shiftDate(current.startDate, index);
      const previousDate = shiftDate(previous.startDate, index);
      return {
        day: index + 1,
        currentDate,
        previousDate,
        current: value(currentDate),
        previous: value(previousDate),
      };
    });
  }, [daily, current.startDate, previous.startDate, days, metric]);
  const hasData = points.some(
    (point) => point.current !== null || point.previous !== null,
  );
  const label =
    choices.find((choice) => choice.key === metric)?.label ?? "Impressions";
  return (
    <section
      className="search-panel search-trend"
      aria-labelledby="search-trend-title"
    >
      <div className="search-section-heading">
        <div>
          <h2 id="search-trend-title">Daily search performance</h2>
          <p>Compare the same day of each reporting period.</p>
        </div>
        <div
          className="search-metric-picker"
          role="group"
          aria-label="Chart metric"
        >
          {choices.map((choice) => (
            <button
              key={choice.key}
              type="button"
              aria-pressed={metric === choice.key}
              onClick={() => setMetric(choice.key)}
            >
              {choice.label}
            </button>
          ))}
        </div>
      </div>
      <div className="search-chart-legend">
        <span>
          <i className="search-current-key" />
          Current period
        </span>
        <span>
          <i className="search-previous-key" />
          Previous period
        </span>
      </div>
      {hasData ? (
        <div
          className="search-chart"
          role="img"
          aria-label={`${label} by day. Current and previous periods. Exact values are in the daily data table below.`}
        >
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <LineChart
              data={points}
              margin={{ top: 10, right: 16, left: 0, bottom: 6 }}
              accessibilityLayer
            >
              <CartesianGrid vertical={false} stroke="#e8e9f0" />
              <XAxis
                dataKey="day"
                tickLine={false}
                axisLine={false}
                minTickGap={30}
                tick={{ fill: "#666979", fontSize: 11 }}
                tickFormatter={(value) => `Day ${value}`}
              />
              <YAxis
                tickLine={false}
                axisLine={false}
                width={54}
                allowDecimals={metric === "ctr" || metric === "position"}
                tick={{ fill: "#666979", fontSize: 11 }}
                tickFormatter={(value) =>
                  metric === "ctr"
                    ? percentage(value)
                    : decimalFormat.format(value)
                }
              />
              <Tooltip
                labelFormatter={(day) => `Day ${day}`}
                formatter={(value, name) => [
                  display(typeof value === "number" ? value : null, metric),
                  name,
                ]}
                contentStyle={{
                  border: "1px solid #e8e9f0",
                  borderRadius: 8,
                  fontSize: 12,
                  boxShadow: "0 4px 18px #1b1d2d0a",
                }}
              />
              <Line
                type="linear"
                dataKey="previous"
                name="Previous period"
                stroke="#9a9fb5"
                strokeWidth={2}
                strokeDasharray="5 5"
                dot={{ r: 2 }}
                activeDot={{ r: 4 }}
                connectNulls={false}
                isAnimationActive={false}
              />
              <Line
                type="linear"
                dataKey="current"
                name="Current period"
                stroke="#4654db"
                strokeWidth={2.5}
                dot={{ r: 2.5 }}
                activeDot={{ r: 5 }}
                connectNulls={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className="search-chart-empty">
          <p>
            Google did not report daily {label.toLowerCase()} for these periods.
          </p>
        </div>
      )}
      <p className="search-chart-note">
        Gaps mean Google returned no row for that day.{" "}
        {metric === "position" ? "Lower positions are better. " : ""}
        Dates follow Pacific Time.
      </p>
      <details className="search-daily-details">
        <summary>View daily {label.toLowerCase()} data</summary>
        <div
          className="search-table-scroll"
          tabIndex={0}
          role="region"
          aria-label="Daily performance data"
        >
          <table>
            <caption>
              {reportRange(current)} compared with {reportRange(previous)}
            </caption>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">Current date</th>
                <th scope="col">Current {label.toLowerCase()}</th>
                <th scope="col">Previous date</th>
                <th scope="col">Previous {label.toLowerCase()}</th>
              </tr>
            </thead>
            <tbody>
              {points.map((point) => (
                <tr key={point.day}>
                  <th scope="row">{point.day}</th>
                  <td>{reportDate(point.currentDate)}</td>
                  <td>{display(point.current, metric)}</td>
                  <td>{reportDate(point.previousDate)}</td>
                  <td>{display(point.previous, metric)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
