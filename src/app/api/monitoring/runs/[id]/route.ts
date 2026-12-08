import { requireUser } from "@/auth/session";
import { getMonitoringRun } from "@/lib/monitoring/service";
import { z } from "zod";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await requireUser();
  const parsed = z.uuid().safeParse((await params).id);
  if (!parsed.success)
    return Response.json({ error: "Run not found." }, { status: 404 });
  const data = await getMonitoringRun(user.id, parsed.data);
  if (!data) return Response.json({ error: "Run not found." }, { status: 404 });
  return Response.json(
    { run: data.run, answers: data.answers, metrics: data.metrics },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
