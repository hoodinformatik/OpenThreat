/**
 * Client-side storage for the tech-stack tracker. Stacks and their last
 * check result live entirely in the browser's localStorage. The server only
 * sees a one-shot package list when a check runs (POST /api/v1/techstack/check),
 * and stores nothing.
 */

import { ParsedPackage } from "./techstack-parsers";

export interface StackVuln {
  id: string;
  cve_id: string | null;
  severity: string | null;
  cvss_score: number | null;
  title: string;
  summary: string | null;
  exploited: boolean;
  published_at: string | null;
  fixed_version: string | null;
  url: string;
  in_database: boolean;
}

export interface StackPackageResult {
  name: string;
  version: string | null;
  ecosystem: string;
  dev: boolean;
  status: "vulnerable" | "safe" | "unknown";
  fixed_version: string | null;
  all_fixable: boolean;
  vulnerabilities: StackVuln[];
}

export interface CheckResult {
  package_count: number;
  checked_count: number;
  vulnerable_count: number;
  unknown_count: number;
  vulnerability_count: number;
  critical_count: number;
  high_count: number;
  medium_count: number;
  low_count: number;
  unrated_count: number;
  exploited_count: number;
  packages: StackPackageResult[];
}

export interface Stack {
  id: string;
  name: string;
  packages: ParsedPackage[];
  createdAt: string;
  lastCheckedAt: string | null;
  /** Source file format, e.g. "package-lock.json" */
  source?: string;
  lastResult?: CheckResult | null;
  /** CVE/advisory keys seen at the previous check, to flag new ones */
  knownVulnKeys?: string[];
}

const STORAGE_KEY = "openthreat_stacks";

export function loadStacks(): Stack[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveStacks(stacks: Stack[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stacks));
  } catch {
    // Quota exceeded (huge lockfile results) - retry without cached results
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stacks.map((s) => ({ ...s, lastResult: null }))));
    } catch {
      // Storage unavailable - the UI still works for this visit.
    }
  }
}

export function createStack(name: string, packages: ParsedPackage[], source?: string): Stack {
  const id =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return {
    id,
    name,
    packages,
    source,
    createdAt: new Date().toISOString(),
    lastCheckedAt: null,
    lastResult: null,
  };
}

export function vulnKey(pkgName: string, v: { cve_id: string | null; id: string }): string {
  return `${pkgName}|${v.cve_id ?? v.id}`;
}

export function exportStacksToFile(stacks: Stack[]): void {
  // Export only definitions; results are re-computed on import
  const data = stacks.map(({ lastResult, knownVulnKeys, ...rest }) => rest);
  const blob = new Blob([JSON.stringify({ format: "openthreat-stacks", version: 2, stacks: data }, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `openthreat-stacks-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function importStacksFromFile(file: File): Promise<Stack[]> {
  const text = await file.text();
  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("Invalid file: not valid JSON");
  }

  const stacks = Array.isArray(data) ? data : data.stacks;
  if (!Array.isArray(stacks)) {
    throw new Error("Invalid file: expected a stacks export from OpenThreat");
  }

  return stacks.map((stack: any) => {
    if (typeof stack?.name !== "string" || !Array.isArray(stack?.packages)) {
      throw new Error("Invalid file: malformed stack entry");
    }
    // Fresh id so importing the same file twice doesn't collide
    return { ...createStack(stack.name, stack.packages, stack.source), createdAt: stack.createdAt ?? new Date().toISOString() };
  });
}
