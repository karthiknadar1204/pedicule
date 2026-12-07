"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { SignOut } from "@/components/auth/sign-out";

export default function WorkspaceError({ reset }: { reset: () => void }) {
  return (
    <main className="workspace-error">
      <h1>Your workspace couldn’t load.</h1>
      <p>Try again, or sign out and return with Google.</p>
      <div>
        <Button className="account-button" onClick={reset}>
          Try again
        </Button>
        <SignOut />
        <Link href="/">Back to Pedicule</Link>
      </div>
    </main>
  );
}
