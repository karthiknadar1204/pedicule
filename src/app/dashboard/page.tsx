import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import {
  IconCheck,
  IconLayoutDashboard,
  IconPlugConnected,
  IconUser,
  IconWorld,
} from "@tabler/icons-react";
import { requireUser } from "@/auth/session";
import { findWorkspaceForOwner } from "@/db/queries";
import { getOnboardingData } from "@/lib/connections";
import { requiredProviders } from "@/lib/composio";
import { Brand } from "@/components/site/brand";
import { SignOut } from "@/components/auth/sign-out";
import { UserAvatar } from "@/components/auth/user-avatar";
import { Input } from "@/components/ui/input";
import {
  loadProviderState,
  ProviderCard,
} from "@/components/onboarding/provider-card";
import { SubmitButton } from "@/components/onboarding/submit-button";
import { finishOnboarding, saveWebsite } from "./actions";
import "../onboarding.css";

export const metadata: Metadata = {
  title: "Your workspace",
  robots: { index: false, follow: false },
};
type SearchParams = Promise<{ error?: string; notice?: string }>;
const errors: Record<string, string> = {
  invalid_website:
    "Enter a website name and a valid public URL beginning with https:// or http://.",
  invalid_provider: "Choose one of the available connections below.",
  website_required: "Save your website before connecting your tools.",
  not_configured:
    "This connection is not available yet. Your progress is saved.",
  connection_failed:
    "The connection could not be completed. Try reconnecting below.",
  connection_pending:
    "Authorization is still pending. Finish with the provider, then check the status below.",
  connection_revoked:
    "This account no longer has access. Reconnect and choose your resource again.",
  resource_unavailable:
    "We couldn't verify access to that resource. Choose another resource or reconnect.",
  connections_required:
    "Connect Search Console and GitHub and verify their selected resources before continuing. Analytics is optional.",
};
const notices: Record<string, string> = {
  website_saved: "Your website is saved. Connect your tools below.",
  connection_pending:
    "Authorization has started. Finish with the provider, then check its status.",
  choose_resource:
    "Account connected. Choose the property or repository for your website.",
  resource_verified: "Resource access verified and saved.",
  connections_verified: "Your connection setup is saved.",
};

async function Workspace({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUser();
  const [workspace, data, params] = await Promise.all([
    findWorkspaceForOwner({ ownerId: user.id }),
    getOnboardingData(user.id),
    searchParams,
  ]);
  if (!workspace)
    throw new Error(
      "Your workspace is unavailable. Please sign out and sign in again.",
    );
  const { project, connections } = data;
  const firstName = user.name.trim().split(/\s+/)[0] || "there";
  const providerStates = await Promise.all(
    (["google_search_console", "google_analytics", "github"] as const).map(
      (provider) =>
        loadProviderState({
          provider,
          ownerId: user.id,
          connection: connections.find(
            (connection) => connection.provider === provider,
          ),
        }),
    ),
  );
  const requiredCount = providerStates.filter(
    (state) => requiredProviders.includes(state.provider) && state.verified,
  ).length;
  const analyticsReady = providerStates.some(
    (state) => state.provider === "google_analytics" && state.verified,
  );
  const complete =
    project &&
    requiredCount === requiredProviders.length &&
    ["questions", "review", "complete"].includes(workspace.onboardingStep);
  return (
    <div className="dashboard-shell">
      <aside className="dashboard-sidebar">
        <Brand />
        <div className="workspace-label">{project?.name ?? workspace.name}</div>
        <nav aria-label="Workspace navigation">
          <Link href="/dashboard" aria-current="page">
            <IconLayoutDashboard size={18} aria-hidden="true" />
            Overview
          </Link>
          <a href="#connections">
            <IconPlugConnected size={18} aria-hidden="true" />
            Connections
          </a>
          <a href="#account">
            <IconUser size={18} aria-hidden="true" />
            Your account
          </a>
        </nav>
        <Link href="/" className="back-to-site">
          Back to website
        </Link>
      </aside>
      <div className="dashboard-body">
        <header className="dashboard-header">
          <span>
            {complete ? "Workspace overview" : "Set up your workspace"}
          </span>
          <div className="onboarding-header-account">
            <UserAvatar user={user} />
            <span>{firstName}</span>
            <SignOut />
          </div>
        </header>
        <main className="dashboard-content onboarding-content">
          {params.error && (
            <div
              role="alert"
              className="onboarding-notice onboarding-notice-error"
            >
              {errors[params.error] ??
                "We couldn't complete that action. Your progress is saved. Try again below."}
            </div>
          )}
          {params.notice && notices[params.notice] && (
            <div role="status" className="onboarding-notice">
              {notices[params.notice]}
            </div>
          )}
          <div className="welcome-check">
            {complete ? (
              <IconCheck size={26} aria-hidden="true" />
            ) : (
              <IconWorld size={26} aria-hidden="true" />
            )}
          </div>
          <h1>
            {complete
              ? "Your website is ready."
              : project
                ? "Bring your website into focus."
                : `Let's start with your website, ${firstName}.`}
          </h1>
          <p className="dashboard-intro">
            {complete
              ? "Search Console and GitHub are verified. Add Analytics when you are ready. Your next step is to choose monitoring questions when monitoring becomes available."
              : "Save your website, then connect the tools that tell its story. Your progress is saved as you go, so you can return any time."}
          </p>
          {!project ? (
            <section
              className="website-intake"
              id="connections"
              aria-labelledby="website-heading"
            >
              <h2 id="website-heading">Which website are we working on?</h2>
              <form action={saveWebsite}>
                <div className="onboarding-field">
                  <label htmlFor="website-name">Website or brand name</label>
                  <Input
                    id="website-name"
                    name="name"
                    placeholder="Your company"
                    maxLength={120}
                    autoComplete="organization"
                    required
                  />
                </div>
                <div className="onboarding-field">
                  <label htmlFor="website-url">Website URL</label>
                  <Input
                    id="website-url"
                    name="websiteUrl"
                    type="url"
                    placeholder="https://example.com"
                    autoComplete="url"
                    required
                  />
                  <p>
                    Enter the public website you want to understand and improve.
                  </p>
                </div>
                <SubmitButton pendingLabel="Saving website…">
                  Save website and continue
                </SubmitButton>
              </form>
            </section>
          ) : (
            <>
              <div className="website-summary">
                <IconWorld size={22} aria-hidden="true" />
                <div>
                  <strong>{project.name}</strong>
                  <a href={project.websiteUrl} target="_blank" rel="noreferrer">
                    {project.websiteUrl}
                  </a>
                </div>
                <span>Website saved</span>
              </div>
              <details className="edit-website">
                <summary>Edit website details</summary>
                <form action={saveWebsite}>
                  <div className="onboarding-field">
                    <label htmlFor="edit-website-name">
                      Website or brand name
                    </label>
                    <Input
                      id="edit-website-name"
                      name="name"
                      defaultValue={project.name}
                      maxLength={120}
                      required
                    />
                  </div>
                  <div className="onboarding-field">
                    <label htmlFor="edit-website-url">Website URL</label>
                    <Input
                      id="edit-website-url"
                      name="websiteUrl"
                      type="url"
                      defaultValue={project.websiteUrl}
                      required
                    />
                    <p>
                      Changing the URL means you will need to verify your
                      connected resources again.
                    </p>
                  </div>
                  <SubmitButton pendingLabel="Saving website…">
                    Save website details
                  </SubmitButton>
                </form>
              </details>
              <section
                id="connections"
                className="onboarding-connections"
                aria-labelledby="connections-heading"
              >
                <div className="connections-title">
                  <div>
                    <h2 id="connections-heading">Connect your tools</h2>
                    <p>
                      Choose the properties and repository that belong to this
                      website.
                    </p>
                  </div>
                  <span>{requiredCount} of {requiredProviders.length} required verified</span>
                </div>
                <p className="connection-privacy">
                  Google reporting access is separate from sign-in. You can use
                  the same Google account. Website changes will need your
                  approval before publication.
                </p>
                <div className="provider-cards">
                  {providerStates.map((state) => (
                    <ProviderCard key={state.provider} state={state} />
                  ))}
                </div>
                {!complete && (
                  <div className="onboarding-finish">
                    <p>
                      {requiredCount === requiredProviders.length
                        ? "Your required connections have verified access. You're ready to save this step."
                        : "Connect and verify Search Console and GitHub to finish this step. You can add Analytics later."}
                    </p>
                    <form action={finishOnboarding}>
                      <SubmitButton
                        disabled={requiredCount !== requiredProviders.length}
                        pendingLabel="Saving setup…"
                      >
                        {analyticsReady ? "Finish connection setup" : "Continue without Analytics"}
                      </SubmitButton>
                    </form>
                  </div>
                )}
                {complete && (
                  <p className="onboarding-saved">
                    <IconCheck size={16} aria-hidden="true" />
                    Connection setup saved. You can update your connections here
                    any time.
                  </p>
                )}
              </section>
            </>
          )}
          <section className="account-section" id="account">
            <h2>Your account</h2>
            <div className="account-detail">
              <UserAvatar user={user} className="account-avatar" />
              <div>
                <strong>{user.name}</strong>
                <span>{user.email}</span>
              </div>
              <span className="connected-badge">
                <IconCheck size={14} aria-hidden="true" />
                Google sign-in connected
              </span>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
export default function DashboardPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  return (
    <Suspense
      fallback={
        <main className="workspace-loading">
          <p>Opening your workspace…</p>
        </main>
      }
    >
      <Workspace searchParams={searchParams} />
    </Suspense>
  );
}
