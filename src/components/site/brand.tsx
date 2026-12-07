import Link from "next/link";

export function Brand() {
  return (
    <Link href="/" className="brand" aria-label="Pedicule home">
      <svg
        className="brand-mark"
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
      >
        <rect width="32" height="32" rx="9" fill="currentColor" />
        <path
          d="M11 24V9h6a5 5 0 0 1 0 10h-6m0-5h6"
          stroke="white"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span>pedicule</span>
    </Link>
  );
}
