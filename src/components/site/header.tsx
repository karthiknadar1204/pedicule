import Link from "next/link";
import { Brand } from "./brand";

export function SiteHeader() {
  return (
    <header className="site-header page-width">
      <Brand />
      <nav aria-label="Main navigation" className="site-nav">
        <Link href="/#how-it-works">How it works</Link>
        <Link href="/#workflow">The workflow</Link>
        <Link href="/#questions">FAQs</Link>
      </nav>
      <div className="header-actions">
        <Link href="/login" className="login-link">
          Log in
        </Link>
        <Link href="/login" className="site-button small">
          Get started
        </Link>
      </div>
    </header>
  );
}
