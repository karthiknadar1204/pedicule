import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/auth/session";
import { ConnectionError, parseProvider } from "@/lib/composio";
import { refreshProviderForOwner } from "@/lib/connections";

export async function GET(request: Request) {
  const user = await requireUser();
  let destination: string;
  try {
    const provider = parseProvider(
      new URL(request.url).searchParams.get("provider"),
    );
    destination = `/dashboard/connections?notice=${await refreshProviderForOwner(user.id, provider)}`;
  } catch (error) {
    destination = `/dashboard/connections?error=${error instanceof ConnectionError ? error.code : "connection_failed"}`;
  }
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/connections");
  redirect(destination);
}
