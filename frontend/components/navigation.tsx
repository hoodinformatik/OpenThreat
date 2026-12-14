"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Menu, X, Search, Github } from "lucide-react";
import { cn } from "@/lib/utils";
import UserMenu from "./user-menu";
import { NotificationCenter } from "./NotificationCenter";
import { ThemeToggle } from "./ThemeToggle";
import { Logo } from "./ot/logo";

const links = [
  { href: "/", label: "Threat Feed" },
  { href: "/my-stack", label: "My Stack" },
  { href: "/news", label: "News" },
  { href: "/about", label: "About" },
];

export function Navigation() {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // "/" focuses search from anywhere (unless typing in a field)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (e.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) && !target.isContentEditable) {
        e.preventDefault();
        const heroSearch = document.getElementById("feed-search") as HTMLInputElement | null;
        (heroSearch ?? searchRef.current)?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => setMobileMenuOpen(false), [pathname]);

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    // A bare CVE id jumps straight to the detail page
    if (/^CVE-\d{4}-\d{4,}$/i.test(q)) {
      router.push(`/vulnerabilities/${q.toUpperCase()}`);
    } else {
      router.push(`/?q=${encodeURIComponent(q)}`);
    }
    setQuery("");
    searchRef.current?.blur();
  };

  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  return (
    <nav
      className={cn(
        "fixed inset-x-0 top-0 z-40 border-b transition-all duration-300",
        scrolled || mobileMenuOpen
          ? "border-border bg-background/80 backdrop-blur-xl"
          : "border-transparent bg-transparent"
      )}
    >
      <div className="container flex h-16 items-center gap-6">
        <Link href="/" className="shrink-0" aria-label="OpenThreat home">
          <Logo />
        </Link>

        <div className="hidden items-center gap-1 md:flex">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={cn(
                "relative rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                isActive(link.href) ? "text-foreground" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {link.label}
              {isActive(link.href) && (
                <span className="absolute inset-x-3 -bottom-[13px] h-px bg-primary shadow-[0_0_12px_hsl(var(--primary))]" />
              )}
            </Link>
          ))}
        </div>

        <div className="ml-auto flex items-center gap-1.5">
          {pathname !== "/" && (
            <form onSubmit={submitSearch} className="relative hidden lg:block">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                ref={searchRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search CVEs…"
                className="h-9 w-56 rounded-lg border border-border bg-card/60 pl-9 pr-8 text-sm placeholder:text-muted-foreground/70 transition-all focus:w-72 focus:border-primary/50 focus:outline-none"
              />
              <span className="kbd absolute right-2 top-1/2 -translate-y-1/2">/</span>
            </form>
          )}
          <ThemeToggle />
          <a
            href="https://github.com/hoodinformatik/OpenThreat"
            target="_blank"
            rel="noopener noreferrer"
            className="hidden h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground md:inline-flex"
            aria-label="OpenThreat on GitHub"
          >
            <Github className="h-[18px] w-[18px]" />
          </a>
          <div className="hidden md:block">
            <NotificationCenter />
          </div>
          <div className="hidden md:block">
            <UserMenu />
          </div>
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground md:hidden"
            aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <div className="border-t border-border md:hidden">
          <div className="container space-y-1 py-3">
            <form onSubmit={submitSearch} className="relative mb-2">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search CVEs, vendors, products…"
                className="input pl-9"
              />
            </form>
            {links.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className={cn(
                  "flex items-center rounded-lg px-3 py-2.5 text-[15px] font-medium",
                  isActive(link.href) ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-accent hover:text-foreground"
                )}
              >
                {link.label}
              </Link>
            ))}
            <div className="flex items-center justify-between border-t border-border pt-3">
              <NotificationCenter />
              <UserMenu />
            </div>
          </div>
        </div>
      )}
    </nav>
  );
}
