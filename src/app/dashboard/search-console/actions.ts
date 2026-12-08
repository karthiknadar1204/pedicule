"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ZodError } from "zod";
import { requireUser } from "@/auth/session";
import {
  SearchConsoleError,
  startSearchConsoleSync,
} from "@/lib/search-console/service";

export async function syncSearchConsole(formData: FormData) {
  const user = await requireUser();
  const days = formData.get("days");
  const selectedDays = days === "7" || days === "90" ? days : "28";
  let destination = `/dashboard/search-console?days=${selectedDays}&notice=sync_started`;
  try {
    await startSearchConsoleSync(user.id, formData.get("requestId"), days);
  } catch (error) {
    if (!(error instanceof SearchConsoleError) && !(error instanceof ZodError))
      throw error;
    const message =
      error instanceof SearchConsoleError
        ? error.message
        : "Check the reporting window and try again.";
    destination = `/dashboard/search-console?days=${selectedDays}&error=${encodeURIComponent(message)}`;
  }
  revalidatePath("/dashboard/search-console");
  revalidatePath("/dashboard");
  redirect(destination);
}
