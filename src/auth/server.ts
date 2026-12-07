import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { db } from "@/db/client";
import {
  accounts,
  sessions,
  users,
  verifications,
  workspaces,
} from "@/db/schema";
import { parseUserId } from "@/lib/domain/ids";

if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
  throw new Error("Google sign-in credentials are not configured.");
}

export const auth = betterAuth({
  appName: "Pedicule",
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: users,
      session: sessions,
      account: accounts,
      verification: verifications,
    },
  }),
  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      prompt: "select_account",
      accessType: "online",
      includeGrantedScopes: false,
    },
  },
  account: { encryptOAuthTokens: true },
  advanced: { disableOriginCheck: false, disableCSRFCheck: false },
  databaseHooks: {
    session: {
      create: {
        before: async (session) => {
          await db
            .insert(workspaces)
            .values({
              ownerId: parseUserId(session.userId),
              name: "Your workspace",
            })
            .onConflictDoNothing({ target: workspaces.ownerId });
        },
      },
    },
  },
  onAPIError: { errorURL: "/login" },
});
