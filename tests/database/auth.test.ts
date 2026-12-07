import { expect, test } from "bun:test";
import { betterAuth } from "better-auth";
import { testUtils } from "better-auth/plugins";
import { eq } from "drizzle-orm";
import { auth } from "../../src/auth/server";
import { db } from "../../src/db/client";
import { sessions, users, workspaces } from "../../src/db/schema";
import { parseUserId } from "../../src/lib/domain/ids";

test("auth validates sessions, provisions one workspace and rejects unsafe requests", async () => {
  const testAuth = betterAuth({ ...auth.options, plugins: [testUtils()] });
  const { test: helpers } = await testAuth.$context;
  const ownerId = parseUserId(`foundation-auth-${crypto.randomUUID()}`);
  const baseURL = process.env.BETTER_AUTH_URL;
  if (!baseURL) throw new Error("BETTER_AUTH_URL is required for auth tests.");

  try {
    await helpers.saveUser(
      helpers.createUser({
        id: ownerId,
        name: "Auth fixture",
        email: `${ownerId}@pedicule.test`,
      }),
    );
    const firstLogin = await helpers.login({ userId: ownerId });
    const secondLogin = await helpers.login({ userId: ownerId });
    const ownedWorkspaces = await db
      .select()
      .from(workspaces)
      .where(eq(workspaces.ownerId, ownerId));
    expect(ownedWorkspaces).toHaveLength(1);
    expect(
      (await auth.api.getSession({ headers: firstLogin.headers }))?.user.id,
    ).toBe(ownerId);

    expect(await auth.api.getSession({ headers: new Headers() })).toBeNull();
    const cookie = firstLogin.headers.get("cookie");
    if (!cookie)
      throw new Error("The test login did not create a session cookie.");
    const tamperedHeaders = new Headers({
      cookie: cookie.slice(0, -3) + "bad",
    });
    expect(await auth.api.getSession({ headers: tamperedHeaders })).toBeNull();

    const rejectedSignOut = await auth.handler(
      new Request(`${baseURL}/api/auth/sign-out`, {
        method: "POST",
        headers: {
          origin: "https://untrusted.example",
          cookie,
          "content-type": "application/json",
        },
        body: "{}",
      }),
    );
    expect(rejectedSignOut.status).toBe(403);
    expect(
      (await auth.api.getSession({ headers: firstLogin.headers }))?.user.id,
    ).toBe(ownerId);

    const rejectedRedirect = await auth.handler(
      new Request(`${baseURL}/api/auth/sign-in/social`, {
        method: "POST",
        headers: { origin: baseURL, "content-type": "application/json" },
        body: JSON.stringify({
          provider: "google",
          callbackURL: "https://untrusted.example/capture",
        }),
      }),
    );
    expect(rejectedRedirect.status).toBe(403);

    await db
      .update(sessions)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(sessions.id, firstLogin.session.id));
    expect(
      await auth.api.getSession({ headers: firstLogin.headers }),
    ).toBeNull();
    expect(
      (await auth.api.getSession({ headers: secondLogin.headers }))?.user.id,
    ).toBe(ownerId);

    await auth.api.signOut({ headers: secondLogin.headers });
    expect(
      await auth.api.getSession({ headers: secondLogin.headers }),
    ).toBeNull();
  } finally {
    await db.delete(users).where(eq(users.id, ownerId));
  }
}, 30_000);
