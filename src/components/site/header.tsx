import Link from "next/link";
import { Brand } from "./brand";
import { HeaderAccount } from "@/components/auth/header-account";

export function SiteHeader() {
  return (
    <header className="site-header page-width">
      <Brand />
      <nav aria-label="Main navigation" className="site-nav">
        <Link href="/#how-it-works">How it works</Link>
        <Link href="/#workflow">The workflow</Link>
        <Link href="/#questions">FAQs</Link>
      </nav>
      <HeaderAccount />
    </header>
  );
}
