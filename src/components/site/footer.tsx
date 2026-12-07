import Link from "next/link";
import { Brand } from "./brand";

export function SiteFooter() {
  return (
    <footer className="site-footer page-width">
      <div>
        <Brand />
        <p>Good answers deserve a next step.</p>
      </div>
      <nav aria-label="Footer navigation">
        <Link href="/#how-it-works">How it works</Link>
        <Link href="/#questions">FAQs</Link>
        <Link href="/privacy">Privacy</Link>
      </nav>
      <span>© 2026 Pedicule</span>
    </footer>
  );
}
