import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Bot,
  Code2,
  Database,
  Eye,
  Filter,
  Flame,
  Github,
  Layers,
  Lock,
  Mail,
  Newspaper,
  Radar,
  Rss,
  Scale,
  Send,
  ShieldCheck,
  Sparkles,
  UserX,
} from "lucide-react";
import { compactNumber } from "@/lib/utils";

export const metadata: Metadata = {
  title: "About",
  description:
    "OpenThreat is free, open-source vulnerability intelligence: every CVE, what is actively exploited, and a private check of your own dependencies.",
};

async function getStats(): Promise<{ total: number; exploited: number; critical: number } | null> {
  const base = process.env.API_URL || process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8001";
  try {
    const res = await fetch(`${base}/api/v1/stats`, { next: { revalidate: 3600 } });
    if (!res.ok) return null;
    const s = await res.json();
    if (!s.total_vulnerabilities) return null;
    return { total: s.total_vulnerabilities, exploited: s.exploited_vulnerabilities, critical: s.critical_vulnerabilities };
  } catch {
    return null;
  }
}

const pipeline = [
  {
    icon: Radar,
    title: "Collect",
    text: "New and updated CVEs are pulled from the NVD every six hours; CISA's exploited list is synced daily.",
  },
  {
    icon: Filter,
    title: "Normalize",
    text: "Records are merged per CVE: CVSS score and vector, weakness type (CWE), affected vendors and products, references.",
  },
  {
    icon: Flame,
    title: "Prioritize",
    text: "A priority score combines active exploitation, CVSS severity and recency, so the urgent things float to the top.",
  },
  {
    icon: Bot,
    title: "Explain",
    text: "A self-hosted language model writes a plain-language title for each CVE. Action plans follow fixed, transparent rules.",
  },
  {
    icon: Send,
    title: "Deliver",
    text: "Through the website, three RSS feeds and a public JSON API. No account, no paywall.",
  },
];

const sources = [
  {
    name: "National Vulnerability Database",
    short: "NVD · NIST",
    href: "https://nvd.nist.gov",
    text: "The reference catalog of all published CVEs, with CVSS scores, CWE classification and affected product identifiers (CPE).",
    use: "Threat feed, CVE details",
  },
  {
    name: "Known Exploited Vulnerabilities",
    short: "CISA KEV",
    href: "https://www.cisa.gov/known-exploited-vulnerabilities-catalog",
    text: "The U.S. CISA list of vulnerabilities with confirmed exploitation in the wild, including remediation due dates for federal agencies.",
    use: "Exploited flag, priority",
  },
  {
    name: "Open Source Vulnerabilities",
    short: "OSV.dev",
    href: "https://osv.dev",
    text: "Google's open database of package advisories (GitHub Advisory Database, PyPA, Go, RustSec and more) with exact affected version ranges.",
    use: "My Stack",
  },
  {
    name: "Security news",
    short: "RSS",
    href: "/news",
    text: "Headlines from Heise Security, NCSC UK, The Hacker News, Krebs on Security and BleepingComputer, linked to the original articles.",
    use: "News page",
  },
];

const principles = [
  { icon: UserX, title: "No account needed", text: "Everything works without signing up. There is nothing to sell you." },
  {
    icon: Lock,
    title: "Your stack stays yours",
    text: "Dependency files are parsed in your browser and stacks are stored only on your device. A check sends package names and versions, and nothing about it is saved.",
  },
  {
    icon: Eye,
    title: "Minimal analytics",
    text: "We count page views with a random visitor ID so we know what is used. No ad trackers, no third-party analytics.",
  },
  {
    icon: Code2,
    title: "Open source",
    text: "The full platform is AGPL-3.0 licensed. Read it, self-host it, improve it.",
  },
];

export default async function AboutPage() {
  const stats = await getStats();

  return (
    <div className="space-y-24">
      {/* Hero */}
      <section className="relative pt-6 text-center">
        <div className="mx-auto max-w-3xl space-y-6">
          <span className="eyebrow">
            <ShieldCheck className="h-3 w-3" /> About OpenThreat
          </span>
          <h1 className="text-[2.6rem] font-semibold leading-[1.05] sm:text-6xl">
            Threat intelligence <br className="hidden sm:block" />
            <span className="text-gradient">shouldn&apos;t be a luxury.</span>
          </h1>
          <p className="mx-auto max-w-2xl text-lg leading-relaxed text-muted-foreground">
            Big companies pay for feeds that tell them which vulnerabilities matter. Small teams, NGOs, students and solo
            developers get a 400,000-entry database and a lot of jargon. OpenThreat closes that gap: free, open and readable.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <Link
              href="/"
              className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-[0_8px_30px_-10px_hsl(var(--primary))] transition-opacity hover:opacity-90"
            >
              Open the threat feed <ArrowRight className="h-4 w-4" />
            </Link>
            <a
              href="https://github.com/hoodinformatik/OpenThreat"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-11 items-center gap-2 rounded-lg border border-border bg-card/60 px-5 text-sm font-medium transition-colors hover:border-primary/40"
            >
              <Github className="h-4 w-4" /> View source
            </a>
          </div>
        </div>

        {stats && (
          <div className="mx-auto mt-14 grid max-w-3xl grid-cols-3 divide-x divide-border overflow-hidden rounded-xl border border-border bg-card/60 backdrop-blur">
            {[
              [compactNumber(stats.total), "CVEs tracked", "text-foreground"],
              [stats.exploited.toLocaleString("en-US"), "known exploited", "text-sev-critical"],
              [compactNumber(stats.critical), "rated critical", "text-sev-high"],
            ].map(([v, l, c]) => (
              <div key={l} className="px-4 py-5">
                <div className={`font-display text-2xl font-semibold tabular sm:text-3xl ${c}`}>{v}</div>
                <div className="mt-1 text-xs text-muted-foreground sm:text-sm">{l}</div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* What it does */}
      <section className="space-y-8">
        <SectionHeading eyebrow="What you get" title="Three questions, answered." />
        <div className="grid gap-4 md:grid-cols-3">
          {[
            {
              icon: Radar,
              q: "What's new?",
              title: "Threat feed",
              text: "Every newly published CVE with severity, CVSS score and a plain-language summary. Search by vendor, product or ID.",
              href: "/",
              cta: "Open feed",
            },
            {
              icon: Flame,
              q: "What's being exploited?",
              title: "Exploitation signal",
              text: "Vulnerabilities attackers are using right now are flagged everywhere and ranked first, with CISA's patch deadline.",
              href: "/?view=exploited#feed",
              cta: "See exploited",
            },
            {
              icon: Layers,
              q: "Does it affect me?",
              title: "My Stack",
              text: "Drop a lockfile or SBOM and see which dependencies are vulnerable at your exact versions, and what to upgrade to.",
              href: "/my-stack",
              cta: "Check your stack",
            },
          ].map((f) => (
            <Link key={f.title} href={f.href} className="surface surface-hover group flex flex-col p-6">
              <div className="mb-5 flex h-11 w-11 items-center justify-center rounded-xl border border-primary/30 bg-primary/10 text-primary">
                <f.icon className="h-5 w-5" />
              </div>
              <p className="font-mono text-xs uppercase tracking-[0.12em] text-muted-foreground">{f.q}</p>
              <h3 className="mt-1 text-xl font-semibold">{f.title}</h3>
              <p className="mt-2 flex-1 text-sm leading-relaxed text-muted-foreground">{f.text}</p>
              <span className="mt-5 inline-flex items-center gap-1 text-sm font-medium text-primary">
                {f.cta} <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* Pipeline */}
      <section className="space-y-8">
        <SectionHeading eyebrow="How it works" title="From raw CVE to clear priority." />
        <div className="relative">
          <div className="absolute left-0 right-0 top-[27px] hidden h-px bg-gradient-to-r from-transparent via-primary/40 to-transparent lg:block" />
          <ol className="grid gap-6 lg:grid-cols-5 lg:gap-4">
            {pipeline.map((step, i) => (
              <li key={step.title} className="relative flex gap-4 lg:flex-col lg:gap-0">
                <div className="relative z-10 flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-border bg-card text-primary shadow-[0_0_0_6px_hsl(var(--background))]">
                  <step.icon className="h-5 w-5" />
                </div>
                <div className="lg:mt-5">
                  <p className="font-mono text-[11px] text-muted-foreground">0{i + 1}</p>
                  <h3 className="text-base font-semibold">{step.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{step.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Data sources */}
      <section id="data" className="scroll-mt-24 space-y-8">
        <SectionHeading eyebrow="Data sources" title="Public, authoritative, cited." />
        <div className="grid gap-4 sm:grid-cols-2">
          {sources.map((s) => (
            <a
              key={s.name}
              href={s.href}
              target={s.href.startsWith("http") ? "_blank" : undefined}
              rel="noopener noreferrer"
              className="surface surface-hover group p-6"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="font-mono text-xs font-semibold text-primary">{s.short}</p>
                  <h3 className="mt-1 text-lg font-semibold">{s.name}</h3>
                </div>
                {s.short === "RSS" ? (
                  <Newspaper className="h-5 w-5 text-muted-foreground" />
                ) : (
                  <Database className="h-5 w-5 text-muted-foreground" />
                )}
              </div>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{s.text}</p>
              <p className="mt-4 font-mono text-[11px] uppercase tracking-wider text-muted-foreground/80">
                Used for: <span className="text-foreground/80">{s.use}</span>
              </p>
            </a>
          ))}
        </div>
      </section>

      {/* Principles */}
      <section className="space-y-8">
        <SectionHeading eyebrow="Principles" title="Built to be trusted." />
        <div className="grid gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-2 lg:grid-cols-4">
          {principles.map((p) => (
            <div key={p.title} className="bg-card p-6">
              <p.icon className="h-5 w-5 text-primary" />
              <h3 className="mt-4 text-base font-semibold">{p.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{p.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* API & feeds */}
      <section id="api" className="scroll-mt-24 grid gap-8 lg:grid-cols-2 lg:items-center">
        <div className="space-y-5">
          <SectionHeading eyebrow="API & feeds" title="Plug it into your workflow." align="left" />
          <p className="text-muted-foreground">
            Everything on the site is available as JSON, and the most useful views as RSS. Subscribe in your feed reader, wire
            it into Slack, or pull it from a script.
          </p>
          <div className="grid gap-2 sm:grid-cols-3">
            {[
              ["/api/v1/feeds/rss", "Latest CVEs"],
              ["/api/v1/feeds/exploited", "Actively exploited"],
              ["/api/v1/feeds/critical", "Critical only"],
            ].map(([href, label]) => (
              <a
                key={href}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 rounded-lg border border-border bg-card/60 px-3 py-2.5 text-sm transition-colors hover:border-primary/40"
              >
                <Rss className="h-4 w-4 text-sev-high" />
                {label}
              </a>
            ))}
          </div>
        </div>
        <div className="overflow-hidden rounded-xl border border-border bg-[hsl(225_30%_5%)] shadow-2xl">
          <div className="flex items-center gap-1.5 border-b border-white/10 px-4 py-3">
            <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
            <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
            <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
            <span className="ml-3 font-mono text-[11px] text-white/40">terminal</span>
          </div>
          <pre className="overflow-x-auto p-5 font-mono text-[12.5px] leading-relaxed text-white/80 scrollbar-thin">
            <code>
              <span className="text-white/40"># newest actively exploited CVEs</span>
              {"\n"}
              <span className="text-[hsl(170_82%_52%)]">curl</span> -s{" "}
              <span className="text-amber-300">&quot;https://open-threats.com/api/v1/vulnerabilities?exploited=true&amp;sort_by=published_at&quot;</span>
              {"\n\n"}
              <span className="text-white/40"># full-text search</span>
              {"\n"}
              <span className="text-[hsl(170_82%_52%)]">curl</span> -s{" "}
              <span className="text-amber-300">&quot;https://open-threats.com/api/v1/search?q=fortinet&amp;severity=CRITICAL&quot;</span>
              {"\n\n"}
              <span className="text-white/40"># one CVE with all details</span>
              {"\n"}
              <span className="text-[hsl(170_82%_52%)]">curl</span> -s{" "}
              <span className="text-amber-300">https://open-threats.com/api/v1/vulnerabilities/CVE-2021-44228</span>
            </code>
          </pre>
        </div>
      </section>

      {/* Open source CTA */}
      <section className="relative overflow-hidden rounded-2xl border border-primary/25 bg-gradient-to-br from-primary/[0.12] via-card/60 to-card/60 p-8 sm:p-12">
        <div className="pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full bg-primary/20 blur-3xl" />
        <div className="relative grid gap-8 lg:grid-cols-[1.4fr_1fr] lg:items-center">
          <div>
            <span className="eyebrow">
              <Sparkles className="h-3 w-3" /> Community project
            </span>
            <h2 className="mt-4 text-3xl font-semibold sm:text-4xl">Open source, and open to you.</h2>
            <p className="mt-3 max-w-xl text-muted-foreground">
              OpenThreat is built in the open. Report a bug, suggest a data source, improve a parser or self-host the whole thing
              for your organization.
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row lg:flex-col">
            <a
              href="https://github.com/hoodinformatik/OpenThreat"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-foreground px-5 text-sm font-semibold text-background transition-opacity hover:opacity-90"
            >
              <Github className="h-4 w-4" /> Star & contribute on GitHub
            </a>
            <a
              href="mailto:hoodinformatik@gmail.com"
              className="inline-flex h-12 items-center justify-center gap-2 rounded-lg border border-border bg-card/60 px-5 text-sm font-medium transition-colors hover:border-primary/40"
            >
              <Mail className="h-4 w-4" /> Get in touch
            </a>
          </div>
        </div>
      </section>

      {/* Legal */}
      <section className="grid gap-6 border-t border-border pt-10 text-sm md:grid-cols-3">
        <div>
          <h3 className="flex items-center gap-2 font-sans text-sm font-semibold">
            <Scale className="h-4 w-4 text-muted-foreground" /> License
          </h3>
          <p className="mt-2 leading-relaxed text-muted-foreground">
            GNU Affero General Public License v3.0. If you run a modified version as a service, you share your changes under the
            same license.
          </p>
        </div>
        <div>
          <h3 className="flex items-center gap-2 font-sans text-sm font-semibold">
            <Database className="h-4 w-4 text-muted-foreground" /> Data
          </h3>
          <p className="mt-2 leading-relaxed text-muted-foreground">
            All vulnerability data comes from public sources and belongs to them. This product uses data from the NVD API but
            is not endorsed or certified by the NVD.
          </p>
        </div>
        <div>
          <h3 className="flex items-center gap-2 font-sans text-sm font-semibold">
            <ShieldCheck className="h-4 w-4 text-muted-foreground" /> Disclaimer
          </h3>
          <p className="mt-2 leading-relaxed text-muted-foreground">
            Provided as is, without warranty. Generated summaries can be wrong. Always confirm with the vendor advisory before
            acting on critical systems.
          </p>
        </div>
      </section>
    </div>
  );
}

function SectionHeading({ eyebrow, title, align = "center" }: { eyebrow: string; title: string; align?: "center" | "left" }) {
  return (
    <div className={align === "center" ? "text-center" : ""}>
      <p className="font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-primary">{eyebrow}</p>
      <h2 className="mt-2 text-3xl font-semibold sm:text-4xl">{title}</h2>
    </div>
  );
}
