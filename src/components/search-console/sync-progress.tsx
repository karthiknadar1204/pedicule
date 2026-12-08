"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import type { SearchConsoleSyncSummary } from "@/lib/search-console/types";

export function SearchConsoleSyncProgress({
  sync,
}: {
  sync: SearchConsoleSyncSummary;
}) {
  const router = useRouter();
  const [paused, setPaused] = useState(false);
  const [pending, startTransition] = useTransition();
  useEffect(() => {
    if (paused) return;
    const timer = window.setInterval(() => {
      if (!pending && document.visibilityState === "visible")
        startTransition(() => router.refresh());
    }, 5000);
    return () => window.clearInterval(timer);
  }, [paused, pending, router]);
  return (
    <div className="search-sync-progress">
      <div role="status">
        <strong>
          {sync.status === "queued" ? "Sync queued" : "Syncing with Google"}
        </strong>
        <p>
          {sync.dispatchError
            ? "Queue delivery is delayed. Your saved sync will be picked up when the worker is available."
            : `Collecting a ${sync.days}-day report and its previous period. You can leave this page and return later.`}
        </p>
      </div>
      <div className="search-progress-actions">
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          onClick={() => startTransition(() => router.refresh())}
        >
          {pending ? "Refreshing..." : "Refresh status"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={() => setPaused((value) => !value)}
        >
          {paused ? "Resume live updates" : "Pause live updates"}
        </Button>
      </div>
    </div>
  );
}
