import { z } from "zod";
import type {
  SearchConsoleDays,
  SearchConsoleDateRange,
  SearchConsoleMetrics,
} from "./types";

export const searchConsoleDaysSchema = z.union([
  z.literal(7),
  z.literal(28),
  z.literal(90),
]);
export function parseSearchConsoleDays(value: unknown): SearchConsoleDays {
  const parsed = searchConsoleDaysSchema.safeParse(
    typeof value === "string" && /^(7|28|90)$/.test(value)
      ? Number(value)
      : value,
  );
  if (!parsed.success) throw new Error("Choose a 7, 28 or 90 day report.");
  return parsed.data;
}
export function shiftDate(date: string, amount: number) {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + amount);
  return value.toISOString().slice(0, 10);
}
export function searchConsoleRanges(
  days: SearchConsoleDays,
  now = new Date(),
): { current: SearchConsoleDateRange; previous: SearchConsoleDateRange } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)?.value;
  const today = `${part("year")}-${part("month")}-${part("day")}`;
  const endDate = shiftDate(today, -3);
  const startDate = shiftDate(endDate, 1 - days);
  return {
    current: { startDate, endDate },
    previous: {
      startDate: shiftDate(startDate, -days),
      endDate: shiftDate(startDate, -1),
    },
  };
}
export function searchConsoleChange(
  current: number | null,
  previous: number | null,
) {
  if (current === null || previous === null || previous === 0) return null;
  return (current - previous) / previous;
}
export function searchConsoleMetricChanges(
  current: SearchConsoleMetrics | null,
  previous: SearchConsoleMetrics | null,
) {
  return {
    clicks: searchConsoleChange(
      current?.clicks ?? null,
      previous?.clicks ?? null,
    ),
    impressions: searchConsoleChange(
      current?.impressions ?? null,
      previous?.impressions ?? null,
    ),
    ctr: current && previous ? current.ctr - previous.ctr : null,
    position: current && previous ? current.position - previous.position : null,
  };
}
