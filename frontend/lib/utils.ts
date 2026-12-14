import { type ClassValue, clsx } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatDate(date: string | Date | null | undefined): string {
  if (!date) return "N/A";
  const d = typeof date === "string" ? new Date(date) : date;
  return d.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

/** "3h ago", "2d ago", falls back to a date after a month. */
export function timeAgo(date: string | Date | null | undefined): string {
  if (!date) return "";
  const d = typeof date === "string" ? new Date(date) : date;
  const seconds = Math.floor((Date.now() - d.getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return formatDate(d);
}

export function compactNumber(n: number | null | undefined): string {
  if (n == null) return "–";
  return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(n);
}

export type Severity = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW" | "UNKNOWN";

export function normalizeSeverity(severity: string | null | undefined): Severity {
  const s = severity?.toUpperCase();
  if (s === "CRITICAL" || s === "HIGH" || s === "MEDIUM" || s === "LOW") return s;
  if (s === "MODERATE") return "MEDIUM";
  return "UNKNOWN";
}

/** Severity from a CVSS base score (CVSS v3 bands). */
export function severityFromScore(score: number | null | undefined): Severity {
  if (score == null) return "UNKNOWN";
  if (score >= 9) return "CRITICAL";
  if (score >= 7) return "HIGH";
  if (score >= 4) return "MEDIUM";
  if (score > 0) return "LOW";
  return "UNKNOWN";
}

export const SEVERITY_STYLES: Record<Severity, { text: string; bg: string; border: string; dot: string; bar: string; label: string }> = {
  CRITICAL: {
    text: "text-sev-critical",
    bg: "bg-sev-critical/10",
    border: "border-sev-critical/30",
    dot: "bg-sev-critical",
    bar: "bg-sev-critical",
    label: "Critical",
  },
  HIGH: {
    text: "text-sev-high",
    bg: "bg-sev-high/10",
    border: "border-sev-high/30",
    dot: "bg-sev-high",
    bar: "bg-sev-high",
    label: "High",
  },
  MEDIUM: {
    text: "text-sev-medium",
    bg: "bg-sev-medium/10",
    border: "border-sev-medium/30",
    dot: "bg-sev-medium",
    bar: "bg-sev-medium",
    label: "Medium",
  },
  LOW: {
    text: "text-sev-low",
    bg: "bg-sev-low/10",
    border: "border-sev-low/30",
    dot: "bg-sev-low",
    bar: "bg-sev-low",
    label: "Low",
  },
  UNKNOWN: {
    text: "text-muted-foreground",
    bg: "bg-muted",
    border: "border-border",
    dot: "bg-sev-none",
    bar: "bg-sev-none",
    label: "Unrated",
  },
};

// Kept for pages that still use the old helpers.
export function getSeverityColor(severity: string | null | undefined): string {
  const s = SEVERITY_STYLES[normalizeSeverity(severity)];
  return `${s.text} ${s.bg} ${s.border}`;
}

export function getSeverityBadgeColor(severity: string | null | undefined): string {
  const s = SEVERITY_STYLES[normalizeSeverity(severity)];
  return `${s.text} ${s.bg} ${s.border}`;
}

/** Left-border accent color for severity, used on CVE list/card rows. */
export function getSeverityAccentColor(severity: string | null | undefined): string {
  switch (normalizeSeverity(severity)) {
    case "CRITICAL":
      return "border-l-sev-critical";
    case "HIGH":
      return "border-l-sev-high";
    case "MEDIUM":
      return "border-l-sev-medium";
    case "LOW":
      return "border-l-sev-low";
    default:
      return "border-l-border";
  }
}
