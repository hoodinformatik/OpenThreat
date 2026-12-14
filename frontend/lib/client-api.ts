/**
 * Small browser-side fetch helper with a short in-memory cache, so tab
 * switches and back-navigation feel instant.
 */

export const CLIENT_API_URL = process.env.NEXT_PUBLIC_API_URL || "";

const cache = new Map<string, { data: unknown; at: number }>();
const TTL = 2 * 60 * 1000;

export async function apiGet<T>(path: string, { fresh = false }: { fresh?: boolean } = {}): Promise<T> {
  const hit = cache.get(path);
  if (!fresh && hit && Date.now() - hit.at < TTL) return hit.data as T;
  const res = await fetch(`${CLIENT_API_URL}${path}`);
  if (!res.ok) {
    throw new Error(res.status === 429 ? "Too many requests, slow down for a moment." : `Request failed (${res.status})`);
  }
  const data = (await res.json()) as T;
  cache.set(path, { data, at: Date.now() });
  return data;
}

export interface FeedItem {
  cve_id: string;
  title: string;
  description?: string;
  simple_title?: string;
  simple_description?: string;
  cvss_score?: number | null;
  severity?: string | null;
  exploited_in_the_wild: boolean;
  priority_score?: number | null;
  published_at?: string | null;
  modified_at?: string | null;
}

export interface Paginated<T> {
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
  items: T[];
}

export interface StatsSummary {
  total_vulnerabilities: number;
  exploited_vulnerabilities: number;
  critical_vulnerabilities: number;
  high_vulnerabilities: number;
  by_severity: Record<string, number>;
}

/** Title to show for a CVE: the generated plain-language one unless it is a placeholder. */
export function displayTitle(v: { cve_id: string; title?: string; simple_title?: string | null }): string {
  const t = v.simple_title || v.title || v.cve_id;
  return /^Vulnerability in CVE-/i.test(t) ? v.cve_id : t;
}
