import { Flame } from "lucide-react";
import { cn, normalizeSeverity, severityFromScore, SEVERITY_STYLES } from "@/lib/utils";

export function SeverityBadge({
  severity,
  className,
  size = "sm",
}: {
  severity: string | null | undefined;
  className?: string;
  size?: "sm" | "md";
}) {
  const sev = normalizeSeverity(severity);
  const s = SEVERITY_STYLES[sev];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border font-mono font-semibold uppercase tracking-wider",
        size === "sm" ? "px-1.5 py-0.5 text-[10px]" : "px-2 py-1 text-xs",
        s.text,
        s.bg,
        s.border,
        className
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", s.dot)} />
      {s.label}
    </span>
  );
}

export function ExploitedBadge({ className, label = "Exploited" }: { className?: string; label?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md border border-sev-critical/40 bg-sev-critical/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-sev-critical",
        className
      )}
      title="Listed in the CISA Known Exploited Vulnerabilities catalog: attackers are using this right now"
    >
      <Flame className="h-3 w-3" />
      {label}
    </span>
  );
}

/** Small radial gauge for a CVSS score. */
export function CvssRing({
  score,
  severity,
  size = 44,
  stroke = 4,
  className,
  showLabel = true,
}: {
  score: number | null | undefined;
  severity?: string | null;
  size?: number;
  stroke?: number;
  className?: string;
  showLabel?: boolean;
}) {
  const sev = severity && normalizeSeverity(severity) !== "UNKNOWN" ? normalizeSeverity(severity) : severityFromScore(score);
  const s = SEVERITY_STYLES[sev];
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = score != null ? Math.max(0, Math.min(10, score)) / 10 : 0;

  return (
    <div className={cn("relative inline-flex shrink-0 items-center justify-center", s.text, className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeOpacity={0.15} strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
          style={{ transition: "stroke-dashoffset 0.8s cubic-bezier(0.2,0.7,0.2,1)" }}
        />
      </svg>
      {showLabel && (
        <span className="absolute font-mono font-semibold tabular text-foreground" style={{ fontSize: size * 0.3 }}>
          {score != null ? score.toFixed(1) : "–"}
        </span>
      )}
    </div>
  );
}

/** Horizontal stacked bar of severity counts. */
export function SeverityBar({
  counts,
  className,
}: {
  counts: Partial<Record<"CRITICAL" | "HIGH" | "MEDIUM" | "LOW" | "UNKNOWN", number>>;
  className?: string;
}) {
  const order = ["CRITICAL", "HIGH", "MEDIUM", "LOW", "UNKNOWN"] as const;
  const total = order.reduce((a, k) => a + (counts[k] || 0), 0) || 1;
  return (
    <div className={cn("flex h-2 w-full gap-0.5 overflow-hidden rounded-full", className)}>
      {order.map((k) =>
        counts[k] ? (
          <div
            key={k}
            className={cn("h-full first:rounded-l-full last:rounded-r-full", SEVERITY_STYLES[k].bar, k === "UNKNOWN" && "opacity-40")}
            style={{ width: `${((counts[k] || 0) / total) * 100}%` }}
            title={`${SEVERITY_STYLES[k].label}: ${counts[k]?.toLocaleString()}`}
          />
        ) : null
      )}
    </div>
  );
}
