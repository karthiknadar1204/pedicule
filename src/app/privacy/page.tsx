import type { Metadata } from "next";
import { SiteHeader } from "@/components/site/header";
import { SiteFooter } from "@/components/site/footer";

export const metadata: Metadata = { title: "Privacy notice" };

export default function PrivacyPage() {
  return (
    <>
      <SiteHeader />
      <main className="privacy-page page-width">
        <h1>Privacy in this preview</h1>
        <p className="privacy-updated">Updated December 7, 2026</p>
        <p>
          Pedicule currently provides Google sign-in and a private owner
          workspace. The product examples on the landing page use illustrative
          data.
        </p>
        <h2>What Google sign-in shares</h2>
        <p>
          Google provides your account identifier, name, email address, email
          verification status and, when available, profile image. We use this
          information to create your account, recognize you when you return and
          assign your private workspace.
        </p>
        <h2>What is stored</h2>
        <p>
          Our Neon Postgres database stores your profile, workspace, Google
          account link and sessions. Better Auth manages sign-in and encrypts
          stored Google OAuth tokens using an application secret. Session
          records may include your browser information and IP address.
        </p>
        <h2>Cookies and service providers</h2>
        <p>
          Essential authentication cookies keep you signed in and protect the
          sign-in flow. Google processes your login; Neon hosts the application
          database. Google sign-in credentials and application secrets remain on
          the server.
        </p>
        <h2>Reporting and repository access</h2>
        <p>
          This sign-in does not connect Search Console, Google Analytics or
          GitHub. Those integrations are not enabled in this preview. Any future
          access will require a separate authorization and an updated
          explanation of how the connected data is used.
        </p>
        <h2>Your controls</h2>
        <p>
          Signing out invalidates the current application session. You can
          revoke Pedicule’s Google access from your Google Account’s third-party
          connections page. Revoking access does not automatically delete the
          profile or workspace already stored in Pedicule.
        </p>
        <h2>Account questions and deletion requests</h2>
        <p>
          Contact the operator who provided access to this development preview
          for account questions or to request deletion of your stored account
          and workspace. This preview does not yet have a self-service account
          deletion screen.
        </p>
      </main>
      <SiteFooter />
    </>
  );
}
