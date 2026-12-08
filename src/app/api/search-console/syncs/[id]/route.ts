import { z } from "zod";
import { requireUser } from "@/auth/session";
import { getSearchConsoleSync } from "@/lib/search-console/service";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await requireUser();
  const id = z.uuid().safeParse((await params).id);
  const sync = id.success ? await getSearchConsoleSync(user.id, id.data) : null;
  return Response.json(sync ? { sync } : { error: "Sync not found." }, {
    status: sync ? 200 : 404,
    headers: { "Cache-Control": "private, no-store" },
  });
}
