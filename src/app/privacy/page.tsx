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
        <p className="privacy-updated">Updated December 8, 2026</p>
        <p>
          Pedicule provides Google sign-in, connected onboarding, AI visibility
          monitoring and Search Console reporting in a private owner workspace.
          The product examples on the landing page use illustrative data.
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
          account link, sessions, selected connections, project settings,
          questions, competitors, model answers, sources, Search Console report
          snapshots and usage. Better Auth manages sign-in and encrypts stored
          Google OAuth tokens using an application secret. Session records may
          include your browser information and IP address.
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
          Search Console, Google Analytics and GitHub require separate
          authorization through Composio. Composio manages the provider tokens.
          Pedicule stores connection references and selected resources, lists
          accessible resources and performs bounded reads to verify access.
          Search Console sync reads the selected property&apos;s search
          performance through Composio and saves the date ranges, clicks,
          impressions, click-through rate, average position, daily results,
          queries, pages, countries and devices returned by Google. Saved
          reports remain available if a later sync fails. Onboarding and
          reporting do not change repository files. Analytics reporting and the
          SEO agent are not yet implemented.
        </p>
        <h2>AI monitoring and provider keys</h2>
        <p>
          Selected model providers receive monitoring questions and the public
          website locale. OpenAI receives brand facts and topics for question
          generation and competitor suggestions, and captured answers with
          tracked entity names for sentiment and recommendation analysis. Model
          API checks do not read other users&apos; private conversations.
        </p>
        <p>
          Customer provider keys are encrypted on the server with a separate
          application key. The browser receives only masked hints. Selected
          direct providers or the optional Concentrate gateway receive the
          credentials needed for their requests. OpenAI Responses requests use
          store: false. Provider policies still govern their processing and
          retention. Redis coordinates jobs using run identifiers.
        </p>
        <h2>Your controls</h2>
        <p>
          Signing out invalidates the current application session. You can
          revoke Pedicule’s Google access from your Google Account’s third-party
          connections page. Revoking access does not automatically delete the
          profile or workspace already stored in Pedicule. Provider keys can be
          replaced or removed in Settings. Revoke connected Google or GitHub
          grants in the provider&apos;s account settings when you want to end
          upstream access.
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
