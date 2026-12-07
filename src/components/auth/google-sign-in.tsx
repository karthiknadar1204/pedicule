"use client";

import { useState } from "react";
import { IconLoader2 } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { authClient } from "@/auth/client";

export function GoogleSignIn({ previousError }: { previousError: boolean }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(
    previousError ? "Google sign-in did not finish. You can try again." : "",
  );

  async function signIn() {
    setPending(true);
    setError("");
    try {
      const result = await authClient.signIn.social({
        provider: "google",
        callbackURL: "/dashboard",
        errorCallbackURL: "/login?error=google",
      });
      if (result.error) {
        setError("Google sign-in could not start. Please try again.");
        setPending(false);
      }
    } catch {
      setError(
        "Could not reach Google sign-in. Check your connection and try again.",
      );
      setPending(false);
    }
  }

  return (
    <div className="google-sign-in">
      <Button
        type="button"
        variant="outline"
        className="google-button"
        onClick={signIn}
        disabled={pending}
        aria-busy={pending}
      >
        {pending ? (
          <IconLoader2 className="animate-spin" size={20} aria-hidden="true" />
        ) : (
          <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M43.6 24.5c0-1.5-.1-3-.4-4.5H24v8.5h11a9.4 9.4 0 0 1-4.1 6.2v5.2h6.7c3.9-3.6 6-8.9 6-15.4Z"
            />
            <path
              fill="#34A853"
              d="M24 44c5.5 0 10.2-1.8 13.6-5l-6.7-5.2a12.3 12.3 0 0 1-18.3-6.4H5.7v5.3A20 20 0 0 0 24 44Z"
            />
            <path
              fill="#FBBC05"
              d="M12.6 27.4a12 12 0 0 1 0-6.8v-5.3H5.7a20 20 0 0 0 0 17.4l6.9-5.3Z"
            />
            <path
              fill="#EA4335"
              d="M24 12a10.9 10.9 0 0 1 7.8 3l5.9-5.8A19.6 19.6 0 0 0 24 4 20 20 0 0 0 5.7 15.3l6.9 5.3A12 12 0 0 1 24 12Z"
            />
          </svg>
        )}
        {pending ? "Opening Google…" : "Continue with Google"}
      </Button>
      {error && (
        <p role="alert" className="auth-error">
          {error}
        </p>
      )}
    </div>
  );
}
