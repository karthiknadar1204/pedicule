"use client";

import Link from "next/link";
import { IconArrowUpRight } from "@tabler/icons-react";
import { authClient } from "@/auth/client";
import { UserAvatar } from "./user-avatar";

export function HeaderAccount() {
  const { data: session, isPending, error, refetch } = authClient.useSession();

  if (isPending) {
    return (
      <div
        className="header-account-loading"
        role="status"
        aria-label="Loading your account"
      />
    );
  }

  if (session) {
    return (
      <Link
        href="/dashboard"
        className="header-account"
        aria-label={`Open your workspace, ${session.user.name}`}
      >
        <UserAvatar user={session.user} />
        <span className="header-account-name">{session.user.name}</span>
        <IconArrowUpRight size={17} aria-hidden="true" />
      </Link>
    );
  }

  if (error) {
    return (
      <button
        type="button"
        className="login-link"
        onClick={() => void refetch()}
      >
        Retry account
      </button>
    );
  }

  return (
    <div className="header-actions">
      <Link href="/login" className="login-link">
        Log in
      </Link>
      <Link href="/login" className="site-button small">
        Get started
      </Link>
    </div>
  );
}
