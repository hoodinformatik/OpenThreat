import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bug,
  CalendarClock,
  ChevronDown,
  ExternalLink,
  Flame,
  Layers,
  Package,
  ShieldCheck,
} from "lucide-react";
import { cn, formatDate, normalizeSeverity, SEVERITY_STYLES } from "@/lib/utils";
import type { VulnerabilityDetail } from "@/lib/api";
import { explainCWE, generateActionPlan } from "@/lib/explanations";
import { CvssRing, ExploitedBadge, SeverityBadge } from "@/components/ot/severity";
import { CopyButton } from "@/components/ot/copy-button";
import { displayTitle } from "@/lib/client-api";

const getApiUrl = () => process.env.API_URL || process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8001";

async function fetchVulnerability(cveId: string): Promise<VulnerabilityDetail | null> {
  if (!/^[A-Za-z0-9-]{5,40}$/.test(cveId)) return null;
  try {
    const res = await fetch(`${getApiUrl()}/api/v1/vulnerabilities/${encodeURIComponent(cveId)}`, {
      next: { revalidate: 3600 },
    });
    if (!res.ok) return null;
    return res.json();
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }: { params: Promise<{ cveId: string }> }): Promise<Metadata> {
  const { cveId } = await params;
  const vuln = await fetchVulnerability(cveId);
  if (!vuln) return { title: cveId };
  const title = displayTitle(vuln);
  return {
    title: title === vuln.cve_id ? vuln.cve_id : `${vuln.cve_id}: ${title}`,
    description: (vuln.simple_description || vuln.description || "").slice(0, 200),
  };
}

// ── CVSS v3 vector, decoded ────────────────────────────────────────────────

const CVSS_METRICS: Record<string, { label: string; values: Record<string, [string, number]> }> = {
  AV: { label: "Attack vector", values: { N: ["Network", 3], A: ["Adjacent", 2], L: ["Local", 1], P: ["Physical", 0] } },
  AC: { label: "Complexity", values: { L: ["Low", 3], H: ["High", 1] } },
  PR: { label: "Privileges needed", values: { N: ["None", 3], L: ["Low", 2], H: ["High", 1] } },
  UI: { label: "User interaction", values: { N: ["None", 3], R: ["Required", 1] } },
  S: { label: "Scope", values: { U: ["Unchanged", 1], C: ["Changed", 3] } },
  C: { label: "Confidentiality", values: { H: ["High", 3], L: ["Low", 2], N: ["None", 0] } },
  I: { label: "Integrity", values: { H: ["High", 3], L: ["Low", 2], N: ["None", 0] } },
  A: { label: "Availability", values: { H: ["High", 3], L: ["Low", 2], N: ["None", 0] } },
};

function decodeVector(vector: string) {
  return vector
    .split("/")
    .map((part) => part.split(":"))
    .filter(([k, v]) => CVSS_METRICS[k] && CVSS_METRICS[k].values[v])
    .map(([k, v]) => ({ key: k, label: CVSS_METRICS[k].label, value: CVSS_METRICS[k].values[v][0], risk: CVSS_METRICS[k].values[v][1] }));
}

function exposureSummary(vector?: string | null): string | null {
  if (!vector) return null;
  const m = Object.fromEntries(vector.split("/").map((p) => p.split(":")));
  const parts: string[] = [];
  if (m.AV === "N") parts.push("can be attacked over the network");
  else if (m.AV === "A") parts.push("needs access to the local network");
  else if (m.AV === "L") parts.push("needs local access");
  else if (m.AV === "P") parts.push("needs physical access");
  if (m.PR === "N") parts.push("without any login");
  if (m.UI === "N") parts.push("and without user interaction");
  else if (m.UI === "R") parts.push("but someone has to click or open something");
  return parts.length ? `This ${parts.join(" ")}.` : null;
}

const riskColor = ["text-muted-foreground", "text-sev-low", "text-sev-medium", "text-sev-critical"];

// ── References grouped by what they are ───────────────────────────────────

function refKind(ref: { tags?: string[]; url: string }): "patch" | "exploit" | "advisory" | "other" {
  const tags = (ref.tags || []).map((t) => t.toLowerCase());
  if (tags.some((t) => t.includes("exploit"))) return "exploit";
  if (tags.some((t) => t.includes("patch") || t.includes("release notes"))) return "patch";
  if (tags.some((t) => t.includes("advisory") || t.includes("vendor"))) return "advisory";
  return "other";
}

const REF_GROUPS = [
  { id: "patch", label: "Patches & fixes" },
  { id: "advisory", label: "Advisories" },
  { id: "exploit", label: "Exploits & PoCs" },
  { id: "other", label: "Other references" },
] as const;

function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** "cpe:2.3:a:apache:log4j:2.0:..." -> "apache log4j" */
function productsFromCpes(cpes: string[]): string[] {
  const set = new Set<string>();
  for (const c of cpes) {
    const p = c.split(":");
    if (p.length > 4) set.add(`${p[3].replace(/_/g, " ")} ${p[4].replace(/_/g, " ").replace(/\\/g, "")}`);
  }
  return Array.from(set);
}

// ───────────────────────────────────────────────────────────────────────────

export default async function VulnerabilityDetailPage({ params }: { params: Promise<{ cveId: string }> }) {
  const { cveId } = await params;
  const vuln = await fetchVulnerability(cveId);
  if (!vuln) notFound();

  const title = displayTitle(vuln);
  const sev = normalizeSeverity(vuln.severity);
  const s = SEVERITY_STYLES[sev];
  const plan = generateActionPlan({
    severity: vuln.severity,
    exploited_in_the_wild: vuln.exploited_in_the_wild,
    cvss_score: vuln.cvss_score,
    cisa_due_date: vuln.cisa_due_date,
  });
  const metrics = vuln.cvss_vector ? decodeVector(vuln.cvss_vector) : [];
  const exposure = exposureSummary(vuln.cvss_vector);
  const products = vuln.affected_products?.length ? productsFromCpes(vuln.affected_products) : [];
  const refs = vuln.references || [];
  const groupedRefs = REF_GROUPS.map((g) => ({ ...g, items: refs.filter((r) => refKind(r) === g.id) })).filter((g) => g.items.length);
  const planTone = {
    urgent: "border-sev-critical/40 from-sev-critical/[0.12]",
    high: "border-sev-high/40 from-sev-high/[0.10]",
    medium: "border-sev-medium/30 from-sev-medium/[0.08]",
    low: "border-border from-primary/[0.05]",
  }[plan.level];
  const planText = {
    urgent: "text-sev-critical",
    high: "text-sev-high",
    medium: "text-sev-medium",
    low: "text-primary",
  }[plan.level];

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <Link href="/" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Threat feed
      </Link>

      {/* Header */}
      <header className="surface relative overflow-hidden p-6 sm:p-8">
        <div className={cn("pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full opacity-60 blur-3xl", s.bg)} />
        <div className="relative flex flex-col gap-8 md:flex-row md:items-start md:justify-between">
          <div className="min-w-0 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-lg font-semibold text-primary sm:text-xl">{vuln.cve_id}</span>
              <CopyButton text={vuln.cve_id} className="p-1" />
              {sev !== "UNKNOWN" && <SeverityBadge severity={sev} size="md" />}
              {vuln.exploited_in_the_wild && <ExploitedBadge label="Exploited in the wild" className="px-2 py-1 text-xs" />}
            </div>
            <h1 className="text-2xl font-semibold leading-tight sm:text-[2rem]">
              {title === vuln.cve_id ? (products[0] ? `Vulnerability in ${products[0]}` : vuln.cve_id) : title}
            </h1>
            <dl className="flex flex-wrap gap-x-8 gap-y-3 pt-1 text-sm">
              {vuln.published_at && (
                <div>
                  <dt className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Published</dt>
                  <dd className="mt-0.5 font-medium">{formatDate(vuln.published_at)}</dd>
                </div>
              )}
              {vuln.modified_at && (
                <div>
                  <dt className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Last modified</dt>
                  <dd className="mt-0.5 font-medium">{formatDate(vuln.modified_at)}</dd>
                </div>
              )}
              {vuln.priority_score != null && (
                <div>
                  <dt className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Priority</dt>
                  <dd className="mt-0.5 font-medium">
                    <span className={planText}>{Math.round(vuln.priority_score * 100)}</span>
                    <span className="text-muted-foreground"> / 100</span>
                  </dd>
                </div>
              )}
              {vuln.cisa_due_date && (
                <div>
                  <dt className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">CISA due date</dt>
                  <dd className="mt-0.5 font-medium text-sev-critical">{formatDate(vuln.cisa_due_date)}</dd>
                </div>
              )}
            </dl>
          </div>
          <div className="flex shrink-0 items-center gap-4 md:flex-col md:items-center">
            <CvssRing score={vuln.cvss_score} severity={vuln.severity} size={112} stroke={8} />
            <div className="md:text-center">
              <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">CVSS base score</p>
              <p className={cn("text-sm font-semibold", s.text)}>{vuln.cvss_score != null ? s.label : "Not scored yet"}</p>
            </div>
          </div>
        </div>
      </header>

      {vuln.exploited_in_the_wild && (
        <div className="flex items-start gap-4 rounded-xl border border-sev-critical/40 bg-sev-critical/10 p-5">
          <Flame className="mt-0.5 h-6 w-6 shrink-0 text-sev-critical" />
          <div>
            <p className="font-semibold">Attackers are actively exploiting this vulnerability.</p>
            <p className="mt-1 text-sm text-muted-foreground">
              It is listed in CISA&apos;s Known Exploited Vulnerabilities catalog. Treat affected systems as an emergency, even if
              the CVSS score looks moderate.
            </p>
          </div>
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-8">
          {/* Description */}
          <section className="space-y-3">
            <h2 className="text-lg font-semibold">What is it?</h2>
            {vuln.description ? (
              <p className="text-[15px] leading-relaxed text-foreground/90">{vuln.description}</p>
            ) : (
              <p className="text-sm text-muted-foreground">No description published yet.</p>
            )}
            {vuln.simple_description && vuln.description && !vuln.description.startsWith(vuln.simple_description.replace(/\.$/, "").slice(0, 60)) && (
              <details className="group rounded-lg border border-border bg-card/40 px-4 py-3">
                <summary className="flex cursor-pointer list-none items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
                  <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" />
                  Plain-language summary
                  <span className="rounded border border-border px-1.5 py-0.5 font-mono text-[10px] uppercase">AI-generated, may contain errors</span>
                </summary>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{vuln.simple_description}</p>
              </details>
            )}
            {exposure && (
              <p className="flex items-start gap-2 rounded-lg border border-border bg-card/60 p-3 text-sm">
                <AlertTriangle className={cn("mt-0.5 h-4 w-4 shrink-0", s.text)} />
                <span>{exposure}</span>
              </p>
            )}
          </section>

          {/* Action plan */}
          <section className={cn("overflow-hidden rounded-xl border bg-gradient-to-br to-card/60 p-6", planTone)}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg font-semibold">
                What to do: <span className={planText}>{plan.priority.toLowerCase()}</span>
              </h2>
              <span className="inline-flex items-center gap-1.5 font-mono text-xs text-muted-foreground">
                <CalendarClock className="h-3.5 w-3.5" /> {plan.timeline}
              </span>
            </div>
            <ol className="mt-5 space-y-3">
              {plan.steps.map((step, i) => (
                <li key={i} className="flex gap-3 text-sm">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-border bg-background/60 font-mono text-[11px] text-muted-foreground">
                    {i + 1}
                  </span>
                  <span className="pt-0.5 leading-relaxed">{step}</span>
                </li>
              ))}
            </ol>
          </section>

          {/* CVSS breakdown */}
          {metrics.length > 0 && (
            <section className="space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-lg font-semibold">How it can be exploited</h2>
                <code className="font-mono text-[11px] text-muted-foreground">{vuln.cvss_vector}</code>
              </div>
              <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-4">
                {metrics.map((m) => (
                  <div key={m.key} className="bg-card p-4">
                    <p className="text-[11px] text-muted-foreground">{m.label}</p>
                    <p className={cn("mt-1 text-sm font-semibold", riskColor[m.risk])}>{m.value}</p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* References */}
          {groupedRefs.length > 0 && (
            <section className="space-y-4">
              <h2 className="text-lg font-semibold">References</h2>
              {groupedRefs.map((g) => (
                <div key={g.id}>
                  <p className="mb-2 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                    {g.label} <span className="text-muted-foreground/60">{g.items.length}</span>
                  </p>
                  <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card/60">
                    {g.items.slice(0, 12).map((ref, idx) => (
                      <li key={idx}>
                        <a
                          href={ref.url}
                          target="_blank"
                          rel="noopener noreferrer nofollow"
                          className="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-accent/50"
                        >
                          <span className="w-40 shrink-0 truncate font-mono text-xs text-foreground/80">{hostOf(ref.url)}</span>
                          <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground group-hover:text-foreground">{ref.url}</span>
                          <ExternalLink className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        </a>
                      </li>
                    ))}
                  </ul>
                  {g.items.length > 12 && <p className="mt-2 text-xs text-muted-foreground">+ {g.items.length - 12} more</p>}
                </div>
              ))}
            </section>
          )}
        </div>

        {/* Sidebar */}
        <aside className="space-y-4">
          {vuln.cwe_ids && vuln.cwe_ids.length > 0 && (
            <div className="surface p-5">
              <h3 className="flex items-center gap-2 font-sans text-sm font-semibold">
                <Bug className="h-4 w-4 text-muted-foreground" /> Weakness type
              </h3>
              <ul className="mt-3 space-y-3">
                {vuln.cwe_ids.map((cwe) => (
                  <li key={cwe} className="text-sm">
                    <a
                      href={/^CWE-\d+$/.test(cwe) ? `https://cwe.mitre.org/data/definitions/${cwe.slice(4)}.html` : undefined}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-mono text-xs font-semibold text-primary hover:underline"
                    >
                      {cwe}
                    </a>
                    {!explainCWE(cwe).includes("A specific type of security weakness") && (
                      <p className="mt-0.5 leading-relaxed text-muted-foreground">{explainCWE(cwe)}</p>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {(products.length > 0 || (vuln.vendors && vuln.vendors.length > 0)) && (
            <div className="surface p-5">
              <h3 className="flex items-center gap-2 font-sans text-sm font-semibold">
                <Package className="h-4 w-4 text-muted-foreground" /> Affected products
              </h3>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {(products.length ? products : vuln.vendors || []).slice(0, 24).map((p) => (
                  <span key={p} className="rounded-md border border-border bg-background/50 px-2 py-1 text-xs capitalize text-foreground/85">
                    {p}
                  </span>
                ))}
              </div>
              {products.length > 24 && <p className="mt-2 text-xs text-muted-foreground">+ {products.length - 24} more</p>}
              {vuln.affected_products && vuln.affected_products.length > 0 && (
                <details className="group mt-4">
                  <summary className="flex cursor-pointer list-none items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
                    <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" />
                    Raw CPE identifiers ({vuln.affected_products.length})
                  </summary>
                  <div className="scrollbar-thin mt-2 max-h-64 space-y-1 overflow-y-auto">
                    {vuln.affected_products.map((cpe, i) => (
                      <code key={i} className="block break-all rounded bg-background/60 px-2 py-1 font-mono text-[10.5px] text-muted-foreground">
                        {cpe}
                      </code>
                    ))}
                  </div>
                </details>
              )}
            </div>
          )}

          <Link href="/my-stack" className="surface surface-hover group block p-5">
            <Layers className="h-5 w-5 text-primary" />
            <p className="mt-3 text-sm font-semibold">Is your project affected?</p>
            <p className="mt-1 text-sm text-muted-foreground">Check your dependencies at their exact versions.</p>
            <span className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-primary">
              Check my stack <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
            </span>
          </Link>

          <div className="flex flex-wrap gap-2 px-1 text-xs">
            <a href={`https://nvd.nist.gov/vuln/detail/${vuln.cve_id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground">
              NVD <ExternalLink className="h-3 w-3" />
            </a>
            <span className="text-border">·</span>
            <a href={`https://www.cve.org/CVERecord?id=${vuln.cve_id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground">
              CVE.org <ExternalLink className="h-3 w-3" />
            </a>
            <span className="text-border">·</span>
            <a href={`https://osv.dev/vulnerability/${vuln.cve_id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground">
              OSV <ExternalLink className="h-3 w-3" />
            </a>
          </div>

          <p className="flex items-start gap-2 px-1 text-xs leading-relaxed text-muted-foreground/80">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            Summary generated automatically from NVD data. Confirm details with the vendor advisory.
          </p>
        </aside>
      </div>
    </div>
  );
}
