import { Skeleton } from "@/components/ui/skeleton";

export function DashboardLoading() {
  return (
    <div
      className="monitor-loading"
      role="status"
      aria-label="Loading workspace"
    >
      <Skeleton className="h-9 w-48" />
      <Skeleton className="h-4 w-64 max-w-full" />
      <Skeleton className="h-40 w-full" />
      <span className="sr-only">Loading your workspace...</span>
    </div>
  );
}
