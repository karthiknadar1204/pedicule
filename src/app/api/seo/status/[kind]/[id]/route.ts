import { z } from "zod";
import { requireUser } from "@/auth/session";
import { getSeoWorkStatus } from "@/lib/seo/service";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ kind: string; id: string }> },
) {
  const user = await requireUser();
  const parsed = z
    .object({
      kind: z.enum(["review", "revision", "delivery", "verification"]),
      id: z.uuid(),
    })
    .safeParse(await params);
  const headers = { "Cache-Control": "private, no-store" };
  const result = parsed.success
    ? await getSeoWorkStatus(user.id, parsed.data.kind, parsed.data.id)
    : null;
  return Response.json(result ?? { error: "Task not found." }, {
    status: result ? 200 : 404,
    headers,
  });
}
