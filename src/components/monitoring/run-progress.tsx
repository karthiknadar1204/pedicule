"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

export function RunProgress({ active }: { active: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (!active || paused) return;
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible")
        startTransition(() => router.refresh());
    }, 5000);
    return () => window.clearInterval(interval);
  }, [active, paused, router]);
  if (!active) return null;
  return (
    <div className="monitor-progress" role="status">
      <span className="monitor-pulse" aria-hidden="true" />
      <p>
        Your check continues in the background. You can close this page and
        return later.
      </p>
      <Button
        type="button"
        variant="ghost"
        onClick={() => startTransition(() => router.refresh())}
        disabled={pending}
      >
        {pending ? "Refreshing..." : "Refresh"}
      </Button>
      <Button
        type="button"
        variant="ghost"
        onClick={() => setPaused((value) => !value)}
      >
        {paused ? "Resume live updates" : "Pause live updates"}
      </Button>
    </div>
  );
}
