import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { headers } from "next/headers";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import {
  IconArrowLeft,
  IconCheck,
  IconMessageSearch,
} from "@tabler/icons-react";
import { auth } from "@/auth/server";
import { Brand } from "@/components/site/brand";
import { GoogleSignIn } from "@/components/auth/google-sign-in";

export const metadata: Metadata = {
  title: "Sign in",
  robots: { index: false, follow: false },
};

async function SignInContent({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  await connection();
  const session = await auth.api.getSession({ headers: await headers() });
  if (session) redirect("/dashboard");
  const { error } = await searchParams;
  return (
    <>
      <h1>
        A clearer view
        <br />
        starts here.
      </h1>
      <p className="login-description">Create a workspace, or sign back in.</p>
      <GoogleSignIn previousError={Boolean(error)} />
      <p className="auth-permissions">
        We use your Google name and email to create your account. Reporting
        access is a separate connection.
      </p>
      <p className="privacy-note">
        Read how we handle your data in our{" "}
        <Link href="/privacy">privacy notice</Link>.
      </p>
    </>
  );
}

export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  return (
    <main className="login-page">
      <div className="login-story">
        <Brand />
        <div className="login-story-content">
          <div className="login-story-icon">
            <IconMessageSearch size={36} stroke={1.4} aria-hidden="true" />
          </div>
          <h2>
            From being found
            <br />
            to moving forward.
          </h2>
          <p>
            One workspace for the questions, evidence and changes behind your
            visibility.
          </p>
          <div className="login-story-check">
            <IconCheck size={17} aria-hidden="true" /> Your account. Your
            workspace. Your call.
          </div>
        </div>
        <span className="preview-label">Pedicule early preview</span>
      </div>
      <div className="login-form-side">
        <Link href="/" className="back-link">
          <IconArrowLeft size={16} aria-hidden="true" /> Back to Pedicule
        </Link>
        <div className="login-form">
          <Suspense
            fallback={<p className="loading-message">Preparing sign-in…</p>}
          >
            <SignInContent searchParams={searchParams} />
          </Suspense>
        </div>
        <p className="login-bottom">
          A little more clarity. A useful next step.
        </p>
      </div>
    </main>
  );
}
