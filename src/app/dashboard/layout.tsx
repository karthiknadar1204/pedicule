import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Suspense } from "react";
import Link from "next/link";
import { requireUser } from "@/auth/session";
import { getOnboardingData } from "@/lib/connections";
import { Brand } from "@/components/site/brand";
import { SignOut } from "@/components/auth/sign-out";
import { UserAvatar } from "@/components/auth/user-avatar";
import { DashboardNavigation } from "@/components/dashboard/navigation";
import { DashboardLoading } from "@/components/dashboard/loading";
import "../onboarding.css";
import "../monitoring.css";

export const metadata: Metadata = { robots: { index: false, follow: false } };

async function ProtectedShell({ children }: { children: ReactNode }) {
  const user = await requireUser();
  const { project } = await getOnboardingData(user.id);
  return (
    <div className="dashboard-shell monitor-shell">
      <aside className="dashboard-sidebar">
        <Brand />
        <div className="workspace-label">
          {project?.name ?? "Your workspace"}
        </div>
        <DashboardNavigation />
        <Link href="/" className="back-to-site">
          Back to website
        </Link>
      </aside>
      <div className="dashboard-body">
        <header className="dashboard-header">
          <span>{project?.name ?? "Your workspace"}</span>
          <div className="onboarding-header-account">
            <UserAvatar user={user} />
            <span>{user.name.trim().split(/\s+/)[0]}</span>
            <SignOut />
          </div>
        </header>
        <main className="dashboard-content monitor-content">{children}</main>
      </div>
    </div>
  );
}

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="dashboard-content">
          <DashboardLoading />
        </div>
      }
    >
      <ProtectedShell>{children}</ProtectedShell>
    </Suspense>
  );
}
