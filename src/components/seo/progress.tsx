"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import type { SeoWorkKind } from "@/lib/seo/types";

const statusSchema = z.object({ status: z.string(), fingerprint: z.string() });

export function SeoProgress({
  kind,
  id,
  delayed = false,
}: {
  kind: SeoWorkKind | "intake";
  id: string;
  delayed?: boolean;
}) {
  const router = useRouter();
  const [paused, setPaused] = useState(false);
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();
  useEffect(() => {
    if (paused || failed) return;
    let alive = true;
    let attempts = 0;
    let failures = 0;
    let fingerprint: string | null = null;
    let timer: ReturnType<typeof setTimeout>;
    const controller = new AbortController();
    async function update() {
      if (!alive) return;
      if (attempts >= 240) {
        setFailed(true);
        return;
      }
      if (document.visibilityState !== "visible") {
        timer = setTimeout(update, 4000);
        return;
      }
      attempts++;
      try {
        const response = await fetch(`/api/seo/status/${kind}/${id}`, {
          cache: "no-store",
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(12000),
          ]),
          redirect: "error",
        });
        if (!response.ok) throw new Error("Status unavailable");
        const status = statusSchema.parse(await response.json());
        if (!alive) return;
        failures = 0;
        setFailed(false);
        if (fingerprint !== status.fingerprint) {
          fingerprint = status.fingerprint;
          startTransition(() => router.refresh());
        }
        if (status.status !== "queued" && status.status !== "running") return;
      } catch {
        if (!alive) return;
        failures++;
        if (failures >= 3) {
          setFailed(true);
          return;
        }
      }
      timer = setTimeout(update, 4000);
    }
    timer = setTimeout(update, 1500);
    return () => {
      alive = false;
      controller.abort();
      clearTimeout(timer);
    };
  }, [kind, id, paused, failed, router]);
  return (
    <div className="seo-progress">
      <div role="status">
        <strong>
          {delayed ? "Waiting for the worker" : "Working in the background"}
        </strong>
        <p>
          {failed
            ? "Live updates stopped. Refresh the status or resume updates to reconnect."
            : "You can close this page. Evidence and progress are saved as the agent works."}
        </p>
      </div>
      <div className="seo-actions">
        <Button
          variant="outline"
          disabled={pending}
          onClick={() => startTransition(() => router.refresh())}
        >
          {pending ? "Refreshing..." : "Refresh status"}
        </Button>
        <Button
          variant="ghost"
          onClick={() =>
            failed ? setFailed(false) : setPaused((value) => !value)
          }
        >
          {paused || failed ? "Resume updates" : "Pause updates"}
        </Button>
      </div>
    </div>
  );
}
