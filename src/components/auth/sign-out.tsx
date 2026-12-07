"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { authClient } from "@/auth/client";

export function SignOut() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  async function signOut() {
    setPending(true);
    setError(false);
    try {
      const result = await authClient.signOut();
      if (result.error) throw new Error("Sign-out failed");
      router.replace("/");
      router.refresh();
    } catch {
      setPending(false);
      setError(true);
    }
  }
  return (
    <div className="sign-out">
      <Button
        variant="outline"
        className="account-button"
        onClick={signOut}
        disabled={pending}
      >
        {pending ? "Signing out…" : "Sign out"}
      </Button>
      {error && (
        <p role="alert" className="auth-error">
          Could not sign out. Please try again.
        </p>
      )}
    </div>
  );
}
