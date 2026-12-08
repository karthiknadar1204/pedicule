import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { requireUser } from "@/auth/session";
import { UserAvatar } from "@/components/auth/user-avatar";
import { DashboardLoading } from "@/components/dashboard/loading";

export const metadata: Metadata = { title: "Settings" };

async function Settings() {
  const user = await requireUser();
  return (
    <>
      <h1>Settings</h1>
      <p className="dashboard-intro">Your account and workspace preferences.</p>
      <section className="monitor-panel">
        <h2>Your account</h2>
        <div className="monitor-account">
          <UserAvatar user={user} />
          <div>
            <strong>{user.name}</strong>
            <p>{user.email}</p>
          </div>
        </div>
        <p className="monitor-help">
          You sign in with Google. Your website and reporting connections are
          managed in <Link href="/dashboard/connections">Connections</Link>.
        </p>
      </section>
      <section className="monitor-panel">
        <h2>Model access</h2>
        <p className="monitor-help">
          Manage encrypted provider keys and choose models in{" "}
          <Link href="/dashboard/visibility#model-access">AI visibility</Link>.
        </p>
      </section>
    </>
  );
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<DashboardLoading />}>
      <Settings />
    </Suspense>
  );
}
