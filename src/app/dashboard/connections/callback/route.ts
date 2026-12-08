import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/auth/session";
import { ConnectionError } from "@/lib/composio";
import { completeConnectionAuthorization } from "@/lib/connections";

export async function GET(request: Request) {
  const user = await requireUser();
  let destination: string;
  try {
    const params = new URL(request.url).searchParams;
    const result = await completeConnectionAuthorization(
      user.id,
      params.get("state"),
      params.get("error") === "access_denied" ||
        params.get("status") === "cancelled",
    );
    const target = new URL(result.returnPath, "https://pedicule.local");
    if (result.error) target.searchParams.set("error", result.error);
    else if (result.notice) target.searchParams.set("notice", result.notice);
    destination = `${target.pathname}${target.search}`;
  } catch (error) {
    destination = `/dashboard/connections?error=${error instanceof ConnectionError ? error.code : "connection_failed"}`;
  }
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/connections");
  redirect(destination);
}
