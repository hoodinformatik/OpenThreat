"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Area, AreaChart, ResponsiveContainer, Tooltip as ChartTooltip, XAxis } from "recharts";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Flame,
  Layers,
  Radio,
  Search,
  ShieldAlert,
  X,
  Database,
  Activity,
} from "lucide-react";
import { cn, compactNumber, formatDate, timeAgo } from "@/lib/utils";
import { apiGet, displayTitle, type FeedItem, type Paginated, type StatsSummary } from "@/lib/client-api";
import { CveRow, CveRowSkeleton } from "@/components/ot/cve-row";
import { CvssRing, SeverityBar } from "@/components/ot/severity";

type View = "latest" | "exploited" | "critical" | "high";

const VIEWS: { id: View; label: string; icon?: typeof Flame }[] = [
  { id: "latest", label: "Latest" },
  { id: "exploited", label: "Exploited", icon: Flame },
  { id: "critical", label: "Critical" },
  { id: "high", label: "High" },
];

const QUICK_SEARCHES = ["log4j", "openssl", "chrome", "fortinet", "wordpress"];

const PAGE_SIZE = 20;

function feedPath(view: View, page: number, q: string): string {
  const p = new URLSearchParams({ page: String(page), page_size: String(PAGE_SIZE) });
  if (view === "exploited") p.set("exploited", "true");
  if (view === "critical") p.set("severity", "CRITICAL");
  if (view === "high") p.set("severity", "HIGH");
  if (q) {
    p.set("q", q);
    return `/api/v1/search?${p}`;
  }
  p.set("sort_by", "published_at");
  p.set("sort_order", "desc");
  return `/api/v1/vulnerabilities?${p}`;
}

export function DashboardContent() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const q = params.get("q")?.trim() || "";
  const viewParam = params.get("view") as View | null;
  const view: View = viewParam && VIEWS.some((v) => v.id === viewParam) ? viewParam : "latest";
  const page = Math.max(1, Number(params.get("page")) || 1);

  const [searchInput, setSearchInput] = useState(q);
  const [feed, setFeed] = useState<Paginated<FeedItem> | null>(null);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [stats, setStats] = useState<StatsSummary | null>(null);
  const [timeline, setTimeline] = useState<{ date: string; count: number }[] | null>(null);
  const [spotlight, setSpotlight] = useState<FeedItem[] | null>(null);
  const [newest, setNewest] = useState<string | null>(null);

  useEffect(() => setSearchInput(q), [q]);

  const updateParams = useCallback(
    (next: { q?: string; view?: View; page?: number }) => {
      const p = new URLSearchParams(params.toString());
      const set = (k: string, v: string | undefined) => (v ? p.set(k, v) : p.delete(k));
      if (next.q !== undefined) set("q", next.q);
      if (next.view !== undefined) set("view", next.view === "latest" ? undefined : next.view);
      if (next.page !== undefined) set("page", next.page > 1 ? String(next.page) : undefined);
      const qs = p.toString();
      router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [params, pathname, router]
  );

  // Feed
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setFeedError(null);
    apiGet<Paginated<FeedItem>>(feedPath(view, page, q))
      .then((data) => {
        if (cancelled) return;
        setFeed(data);
        if (!q && view === "latest" && page === 1 && data.items[0]?.published_at) setNewest(data.items[0].published_at);
      })
      .catch((e) => !cancelled && setFeedError(e.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [view, page, q]);

  // Overview data (once)
  useEffect(() => {
    apiGet<StatsSummary>("/api/v1/stats").then(setStats).catch(() => {});
    apiGet<{ timeline: { date: string; count: number }[] }>("/api/v1/stats/timeline?days=120")
      .then((d) => setTimeline(d.timeline.slice(-60)))
      .catch(() => setTimeline([]));
    apiGet<Paginated<FeedItem>>("/api/v1/vulnerabilities?exploited=true&sort_by=published_at&sort_order=desc&page_size=3")
      .then((d) => setSpotlight(d.items))
      .catch(() => setSpotlight([]));
    apiGet<Paginated<FeedItem>>("/api/v1/vulnerabilities?page_size=1&sort_by=published_at&sort_order=desc")
      .then((d) => d.items[0]?.published_at && setNewest(d.items[0].published_at))
      .catch(() => {});
  }, []);

  const recentCount = useMemo(() => (timeline ? timeline.slice(-30).reduce((a, d) => a + d.count, 0) : null), [timeline]);

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const value = searchInput.trim();
    if (/^CVE-\d{4}-\d{4,}$/i.test(value)) {
      router.push(`/vulnerabilities/${value.toUpperCase()}`);
      return;
    }
    updateParams({ q: value, page: 1 });
    document.getElementById("feed")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const goToPage = (n: number) => {
    updateParams({ page: n });
    document.getElementById("feed")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="space-y-16">
      {/* ── Hero ─────────────────────────────────────────── */}
      <section className="grid items-center gap-10 pt-4 lg:grid-cols-[1.1fr_1fr] lg:gap-14 lg:pt-10">
        <div className="animate-fade-up space-y-7">
          <span className="eyebrow">
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full animate-ping2 rounded-full bg-primary" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-primary" />
            </span>
            Live threat intelligence
          </span>
          <h1 className="text-[2.6rem] font-semibold leading-[1.05] sm:text-5xl lg:text-[3.6rem]">
            <span className="text-gradient">Know what&apos;s exploited</span>
            <br />
            before it hits you.
          </h1>
          <p className="max-w-xl text-lg leading-relaxed text-muted-foreground">
            Every published CVE, ranked by what actually matters: active exploitation, severity and recency. Explained in
            plain language. Free and open source.
          </p>

          <form onSubmit={submitSearch} className="relative max-w-xl">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
            <input
              id="feed-search"
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search a CVE ID, vendor, product…"
              className="h-14 w-full rounded-xl border border-border bg-card/80 pl-12 pr-28 text-[15px] shadow-[0_20px_60px_-30px_hsl(var(--primary)/0.5)] backdrop-blur placeholder:text-muted-foreground/70 transition-colors focus:border-primary/60 focus:outline-none focus:ring-4 focus:ring-primary/10"
            />
            <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-2">
              <span className="kbd hidden sm:inline-flex">/</span>
              <button
                type="submit"
                className="h-10 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
              >
                Search
              </button>
            </div>
          </form>

          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted-foreground/80">Try</span>
            {QUICK_SEARCHES.map((s) => (
              <button
                key={s}
                onClick={() => {
                  setSearchInput(s);
                  updateParams({ q: s, page: 1 });
                  document.getElementById("feed")?.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
                className="rounded-md border border-border bg-card/50 px-2.5 py-1 font-mono text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        {/* Stats panel */}
        <div className="animate-fade-up surface relative overflow-hidden p-5 [animation-delay:120ms] sm:p-6">
          <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-primary/10 blur-3xl" />
          <div className="mb-5 flex items-center justify-between">
            <span className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
              <Radio className="h-3.5 w-3.5 text-primary" /> Global picture
            </span>
            {newest && (
              <span className="font-mono text-[11px] text-muted-foreground" title={new Date(newest).toLocaleString("en-US")}>
                newest CVE {timeAgo(newest)}
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border">
            <StatTile icon={Database} label="CVEs tracked" value={stats ? compactNumber(stats.total_vulnerabilities) : null} />
            <StatTile
              icon={Flame}
              label="Exploited in the wild"
              value={stats ? stats.exploited_vulnerabilities.toLocaleString("en-US") : null}
              accent="text-sev-critical"
              href="/?view=exploited#feed"
            />
            <StatTile
              icon={ShieldAlert}
              label="Critical"
              value={stats ? compactNumber(stats.critical_vulnerabilities) : null}
              accent="text-sev-high"
              href="/?view=critical#feed"
            />
            <StatTile icon={Activity} label="Published, last 30 days" value={recentCount != null ? recentCount.toLocaleString("en-US") : null} />
          </div>

          <div className="mt-5">
            <div className="mb-2 flex items-baseline justify-between">
              <span className="text-xs font-medium text-muted-foreground">New CVEs per day</span>
              {timeline && timeline.length > 0 && (
                <span className="font-mono text-[11px] text-muted-foreground/70">
                  {formatDate(timeline[0].date)} – {formatDate(timeline[timeline.length - 1].date)}
                </span>
              )}
            </div>
            <div className="h-24">
              {timeline === null ? (
                <div className="skeleton h-full w-full" />
              ) : timeline.length === 0 ? (
                <div className="flex h-full items-center justify-center text-xs text-muted-foreground">No recent data</div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={timeline} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
                    <defs>
                      <linearGradient id="tl" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity={0.45} />
                        <stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <XAxis dataKey="date" hide />
                    <ChartTooltip
                      cursor={{ stroke: "hsl(var(--primary))", strokeOpacity: 0.4 }}
                      contentStyle={{
                        background: "hsl(var(--popover))",
                        border: "1px solid hsl(var(--border))",
                        borderRadius: 8,
                        fontSize: 12,
                        padding: "6px 10px",
                      }}
                      labelStyle={{ color: "hsl(var(--muted-foreground))", fontSize: 11 }}
                      itemStyle={{ color: "hsl(var(--foreground))" }}
                      labelFormatter={(d) => formatDate(String(d))}
                      formatter={(v) => [Number(v).toLocaleString("en-US"), "CVEs"]}
                    />
                    <Area type="monotone" dataKey="count" stroke="hsl(var(--primary))" strokeWidth={1.5} fill="url(#tl)" />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          <div className="mt-5 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-muted-foreground">Severity mix</span>
            </div>
            {stats ? (
              <>
                <SeverityBar counts={stats.by_severity as Record<string, number>} />
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                  {(["CRITICAL", "HIGH", "MEDIUM", "LOW"] as const).map((k) => (
                    <span key={k} className="flex items-center gap-1.5">
                      <span
                        className={cn(
                          "h-1.5 w-1.5 rounded-full",
                          k === "CRITICAL" && "bg-sev-critical",
                          k === "HIGH" && "bg-sev-high",
                          k === "MEDIUM" && "bg-sev-medium",
                          k === "LOW" && "bg-sev-low"
                        )}
                      />
                      {k.charAt(0) + k.slice(1).toLowerCase()}{" "}
                      <span className="font-mono tabular text-foreground/80">{compactNumber(stats.by_severity[k])}</span>
                    </span>
                  ))}
                </div>
              </>
            ) : (
              <div className="skeleton h-2 w-full" />
            )}
          </div>
        </div>
      </section>

      {/* ── Exploited spotlight ──────────────────────────── */}
      <section className="space-y-5">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-xl font-semibold sm:text-2xl">
              <Flame className="h-5 w-5 text-sev-critical" />
              Newly confirmed exploitation
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Latest additions to CISA&apos;s Known Exploited Vulnerabilities catalog. Patch these first.
            </p>
          </div>
          <Link
            href="/?view=exploited#feed"
            scroll={false}
            className="hidden shrink-0 items-center gap-1 text-sm font-medium text-primary hover:underline sm:inline-flex"
          >
            All exploited <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {spotlight === null
            ? Array.from({ length: 3 }).map((_, i) => <div key={i} className="skeleton h-44 rounded-xl" />)
            : spotlight.map((v, i) => (
                <Link
                  key={v.cve_id}
                  href={`/vulnerabilities/${v.cve_id}`}
                  className="group animate-fade-up relative flex flex-col overflow-hidden rounded-xl border border-sev-critical/25 bg-gradient-to-b from-sev-critical/[0.07] to-card/60 p-5 transition-all hover:-translate-y-0.5 hover:border-sev-critical/50"
                  style={{ animationDelay: `${i * 80}ms` }}
                >
                  <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-sev-critical/10 blur-2xl" />
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="font-mono text-[13px] font-semibold text-foreground">{v.cve_id}</span>
                      <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                        published {v.published_at ? timeAgo(v.published_at) : "–"}
                      </p>
                    </div>
                    <CvssRing score={v.cvss_score} severity={v.severity} size={42} />
                  </div>
                  {displayTitle(v) !== v.cve_id ? (
                    <>
                      <p className="mt-4 line-clamp-2 text-[15px] font-semibold leading-snug text-foreground">{displayTitle(v)}</p>
                      <p className="mt-1.5 line-clamp-2 text-sm text-muted-foreground">{v.simple_description || v.description}</p>
                    </>
                  ) : (
                    <p className="mt-4 line-clamp-4 text-sm leading-relaxed text-foreground/85">{v.description}</p>
                  )}
                  <span className="mt-auto inline-flex items-center gap-1 pt-4 text-xs font-medium text-sev-critical">
                    View action plan <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                  </span>
                </Link>
              ))}
        </div>
      </section>

      {/* ── My Stack CTA ─────────────────────────────────── */}
      <section className="surface relative overflow-hidden p-6 sm:p-8">
        <div className="pointer-events-none absolute inset-y-0 right-0 w-1/2 bg-gradient-to-l from-primary/10 to-transparent" />
        <div className="relative flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-primary/30 bg-primary/10 text-primary">
              <Layers className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold sm:text-xl">Is your project affected?</h2>
              <p className="mt-1 max-w-xl text-sm text-muted-foreground">
                Drop a <code className="font-mono text-foreground/80">package.json</code>,{" "}
                <code className="font-mono text-foreground/80">requirements.txt</code>, lockfile or SBOM. We check the exact
                versions you use and tell you what to upgrade. Your file never leaves your browser.
              </p>
            </div>
          </div>
          <Link
            href="/my-stack"
            className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-[0_8px_30px_-10px_hsl(var(--primary))] transition-opacity hover:opacity-90"
          >
            Check my stack <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      {/* ── Feed ─────────────────────────────────────────── */}
      <section id="feed" className="scroll-mt-24 space-y-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-xl font-semibold sm:text-2xl">{q ? "Search results" : "Threat feed"}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {q ? (
                <>
                  Ranked by priority for <span className="font-mono text-foreground">&ldquo;{q}&rdquo;</span>
                </>
              ) : (
                "Newest published vulnerabilities first."
              )}
              {feed && !loading && (
                <span className="ml-2 font-mono text-xs text-muted-foreground/80">{feed.total.toLocaleString("en-US")} results</span>
              )}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {q && (
              <button
                onClick={() => updateParams({ q: "", page: 1 })}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card/60 px-3 text-sm text-muted-foreground hover:text-foreground"
              >
                <span className="max-w-[120px] truncate font-mono text-xs">{q}</span>
                <X className="h-3.5 w-3.5" />
              </button>
            )}
            <div className="flex rounded-lg border border-border bg-card/60 p-1" role="tablist">
              {VIEWS.map((v) => {
                const Icon = v.icon;
                return (
                  <button
                    key={v.id}
                    role="tab"
                    aria-selected={view === v.id}
                    onClick={() => updateParams({ view: v.id, page: 1 })}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] font-medium transition-all",
                      view === v.id
                        ? v.id === "exploited"
                          ? "bg-sev-critical/15 text-sev-critical"
                          : "bg-primary/15 text-primary"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {Icon && <Icon className="h-3.5 w-3.5" />}
                    {v.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className={cn("space-y-3 transition-opacity", loading && feed && "opacity-60")}>
          {feedError ? (
            <div className="surface p-8 text-center text-sm text-muted-foreground">
              Could not load the feed: {feedError}
            </div>
          ) : !feed && loading ? (
            Array.from({ length: 6 }).map((_, i) => <CveRowSkeleton key={i} />)
          ) : feed && feed.items.length === 0 ? (
            <div className="surface flex flex-col items-center gap-2 p-12 text-center">
              <Search className="h-8 w-8 text-muted-foreground/50" />
              <p className="font-medium">No vulnerabilities found</p>
              <p className="text-sm text-muted-foreground">Try a vendor or product name, or a different filter.</p>
            </div>
          ) : (
            feed?.items.map((v) => <CveRow key={v.cve_id} vuln={v} />)
          )}
        </div>

        {feed && feed.total_pages > 1 && (
          <div className="flex items-center justify-between gap-4 pt-2">
            <button
              onClick={() => goToPage(page - 1)}
              disabled={page <= 1 || loading}
              className="inline-flex h-9 items-center gap-1 rounded-lg border border-border bg-card/60 px-3 text-sm font-medium transition-colors hover:border-primary/40 disabled:pointer-events-none disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" /> Newer
            </button>
            <span className="font-mono text-xs text-muted-foreground">
              Page <span className="text-foreground">{page.toLocaleString("en-US")}</span> of {feed.total_pages.toLocaleString("en-US")}
            </span>
            <button
              onClick={() => goToPage(page + 1)}
              disabled={page >= feed.total_pages || loading}
              className="inline-flex h-9 items-center gap-1 rounded-lg border border-border bg-card/60 px-3 text-sm font-medium transition-colors hover:border-primary/40 disabled:pointer-events-none disabled:opacity-40"
            >
              Older <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

function StatTile({
  icon: Icon,
  label,
  value,
  accent,
  href,
}: {
  icon: typeof Flame;
  label: string;
  value: string | null;
  accent?: string;
  href?: string;
}) {
  const body = (
    <>
      <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
        <Icon className={cn("h-3.5 w-3.5", accent)} />
        {label}
      </div>
      {value == null ? (
        <div className="skeleton mt-2 h-7 w-20" />
      ) : (
        <div className={cn("mt-1.5 font-display text-2xl font-semibold tabular tracking-tight sm:text-[28px]", accent ?? "text-foreground")}>
          {value}
        </div>
      )}
    </>
  );
  const cls = "block bg-card p-4 transition-colors";
  return href ? (
    <Link href={href} scroll={false} className={cn(cls, "hover:bg-accent")} onClick={() => setTimeout(() => document.getElementById("feed")?.scrollIntoView({ behavior: "smooth" }), 50)}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}
