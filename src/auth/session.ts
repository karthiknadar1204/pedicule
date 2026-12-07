import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { auth } from "./server";
import { parseUserId } from "@/lib/domain/ids";

export const requireUser = cache(async () => {
  await connection();
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  return { ...session.user, id: parseUserId(session.user.id) };
});
