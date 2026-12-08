"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function PageError({ retry }: { retry: () => void }) {
  return (
    <main className="workspace-error">
      <h1>We could not load this page</h1>
      <p>Please try again, or return to the home page.</p>
      <div>
        <Button className="account-button" onClick={retry}>
          Try again
        </Button>
        <Link href="/">Back to Pedicule</Link>
      </div>
    </main>
  );
}
