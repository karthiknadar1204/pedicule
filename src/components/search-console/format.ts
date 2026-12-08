import type { SearchConsoleDateRange } from "@/lib/search-console/types";

export const countFormat = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
});
export const decimalFormat = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 2,
});

export function reportDate(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00Z`));
}

export function reportRange(range: SearchConsoleDateRange) {
  return `${reportDate(range.startDate)} to ${reportDate(range.endDate)}`;
}

export function syncTime(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
    timeZoneName: "short",
  }).format(new Date(value));
}

export function percentage(value: number) {
  return `${decimalFormat.format(value * 100)}%`;
}
