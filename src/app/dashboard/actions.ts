"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/auth/session";
import { ConnectionError, parseProvider } from "@/lib/composio";
import {
  connectProviderForOwner,
  cancelPendingConnectionForOwner,
  chooseConnectedAccountForOwner,
  finishOnboardingForOwner,
  refreshProviderForOwner,
  saveWebsiteForOwner,
  selectResourceForOwner,
} from "@/lib/connections";

async function mutate(
  operation: (
    ownerId: Awaited<ReturnType<typeof requireUser>>["id"],
  ) => Promise<string>,
) {
  const user = await requireUser();
  let destination: string;
  try {
    destination = await operation(user.id);
  } catch (error) {
    destination = `/dashboard/connections?error=${error instanceof ConnectionError ? error.code : "connection_failed"}`;
  }
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/connections");
  redirect(destination);
}
export async function saveWebsite(formData: FormData) {
  return mutate(async (ownerId) => {
    await saveWebsiteForOwner(
      ownerId,
      formData.get("websiteUrl"),
      formData.get("name"),
    );
    return "/dashboard/connections?notice=website_saved";
  });
}
export async function connectProvider(formData: FormData) {
  return mutate((ownerId) =>
    connectProviderForOwner(
      ownerId,
      parseProvider(formData.get("provider")),
      formData.get("returnPath"),
      formData.get("mode") === "management" ? "management" : "reporting",
    ),
  );
}
export async function refreshProvider(formData: FormData) {
  return mutate(
    async (ownerId) =>
      `/dashboard/connections?notice=${await refreshProviderForOwner(ownerId, parseProvider(formData.get("provider")))}`,
  );
}
export async function selectResource(formData: FormData) {
  return mutate(async (ownerId) => {
    await selectResourceForOwner(
      ownerId,
      parseProvider(formData.get("provider")),
      formData.get("resourceId"),
    );
    return "/dashboard/connections?notice=resource_verified";
  });
}
export async function finishOnboarding() {
  return mutate(async (ownerId) => {
    await finishOnboardingForOwner(ownerId);
    return "/dashboard/seo?notice=connections_verified";
  });
}

export async function cancelProvider(formData: FormData) {
  return mutate(async (ownerId) => {
    await cancelPendingConnectionForOwner(
      ownerId,
      parseProvider(formData.get("provider")),
    );
    return "/dashboard/connections?notice=authorization_cancelled";
  });
}
export async function chooseGoogleAccount(formData: FormData) {
  return mutate(async (ownerId) => {
    await chooseConnectedAccountForOwner(
      ownerId,
      parseProvider(formData.get("provider")),
      formData.get("accountId"),
    );
    return "/dashboard/connections?notice=choose_resource";
  });
}
