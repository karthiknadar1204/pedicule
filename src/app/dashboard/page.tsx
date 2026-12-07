import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import {
  IconBrandGithub,
  IconChartBar,
  IconCheck,
  IconLayoutDashboard,
  IconSearch,
} from "@tabler/icons-react";
import { requireUser } from "@/auth/session";
import { findWorkspaceForOwner } from "@/db/queries";
import { Brand } from "@/components/site/brand";
import { SignOut } from "@/components/auth/sign-out";

export const metadata: Metadata = {
  title: "Your workspace",
  robots: { index: false, follow: false },
};

async function Workspace() {
  const user = await requireUser();
  const workspace = await findWorkspaceForOwner({ ownerId: user.id });
  if (!workspace)
    throw new Error(
      "Your workspace is unavailable. Please sign out and sign in again.",
    );
  const firstName = user.name.trim().split(/\s+/)[0] || "there";
  return (
    <div className="dashboard-shell">
      <aside className="dashboard-sidebar">
        <Brand />
        <div className="workspace-label">{workspace.name}</div>
        <nav aria-label="Workspace navigation">
          <Link href="/dashboard" aria-current="page">
            <IconLayoutDashboard size={18} aria-hidden="true" /> Overview
          </Link>
          <a href="#account">Your account</a>
        </nav>
        <Link href="/" className="back-to-site">
          Back to website
        </Link>
      </aside>
      <div className="dashboard-body">
        <header className="dashboard-header">
          <span>Workspace overview</span>
          <SignOut />
        </header>
        <main className="dashboard-content">
          <div className="welcome-check">
            <IconCheck size={26} aria-hidden="true" />
          </div>
          <h1>You’re in, {firstName}.</h1>
          <p className="dashboard-intro">
            Your private workspace is ready. This is where your answer checks,
            search data and website improvements will come together.
          </p>
          <section className="account-section" id="account">
            <h2>Your account</h2>
            <div className="account-detail">
              <span className="account-avatar" aria-hidden="true">
                {firstName.slice(0, 1).toUpperCase()}
              </span>
              <div>
                <strong>{user.name}</strong>
                <span>{user.email}</span>
              </div>
              <span className="connected-badge">
                <IconCheck size={14} aria-hidden="true" /> Google sign-in
                connected
              </span>
            </div>
          </section>
          <section className="connections-section">
            <h2>Next, bring your tools together.</h2>
            <p>
              Reporting and repository access will be separate connections. They
              are not enabled in this preview yet.
            </p>
            <div className="connection-list">
              {[
                {
                  name: "Google Search Console",
                  description: "Understand how people find your website.",
                  icon: IconSearch,
                },
                {
                  name: "Google Analytics",
                  description: "Follow visits and conversions from search.",
                  icon: IconChartBar,
                },
                {
                  name: "GitHub",
                  description: "Prepare website changes for your review.",
                  icon: IconBrandGithub,
                },
              ].map((item) => (
                <div className="connection-row" key={item.name}>
                  <item.icon size={23} aria-hidden="true" />
                  <div>
                    <strong>{item.name}</strong>
                    <span>{item.description}</span>
                  </div>
                  <span className="not-connected">Not connected</span>
                </div>
              ))}
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <main className="workspace-loading">
          <p>Opening your workspace…</p>
        </main>
      }
    >
      <Workspace />
    </Suspense>
  );
}
