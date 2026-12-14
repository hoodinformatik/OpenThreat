import Link from "next/link";
import { ArrowLeft, SearchX } from "lucide-react";

export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
      <div className="mb-6 flex h-16 w-16 items-center justify-center rounded-2xl border border-border bg-card/60 text-muted-foreground">
        <SearchX className="h-7 w-7" />
      </div>
      <p className="font-mono text-xs uppercase tracking-[0.16em] text-primary">404</p>
      <h1 className="mt-2 text-3xl font-semibold sm:text-4xl">Nothing found here</h1>
      <p className="mt-3 max-w-md text-muted-foreground">
        This page or CVE doesn&apos;t exist in our database (yet). Very new CVEs can take a few hours to show up.
      </p>
      <Link
        href="/"
        className="mt-8 inline-flex h-10 items-center gap-2 rounded-lg border border-border bg-card/60 px-4 text-sm font-medium transition-colors hover:border-primary/40"
      >
        <ArrowLeft className="h-4 w-4" /> Back to the threat feed
      </Link>
    </div>
  );
}
