"""
Version-aware package vulnerability matching via OSV.dev.

The old CPE-substring matcher in techstack_service.py has no notion of
version ranges, so a fully patched package was reported with every CVE it
ever had. OSV.dev (https://osv.dev) publishes exact affected ranges per
package ecosystem, so we ask it which advisories affect the given
name+version and then enrich each hit with our own CVE data (CVSS, plain
language title, CISA KEV "exploited in the wild" flag).

Nothing about the caller's stack is stored: package lists are forwarded to
OSV and discarded after the response is built.
"""

import asyncio
import logging
import re
import time
from typing import Any, Dict, List, Optional, Tuple

import httpx
from sqlalchemy.orm import Session

from backend.models import Vulnerability

logger = logging.getLogger(__name__)

OSV_BATCH_URL = "https://api.osv.dev/v1/querybatch"
OSV_VULN_URL = "https://api.osv.dev/v1/vulns/{id}"
OSV_BATCH_LIMIT = 1000  # OSV accepts at most 1000 queries per batch
MAX_PACKAGES = 3000
DETAIL_CONCURRENCY = 32
DETAIL_TTL_SECONDS = 6 * 3600

# Our ecosystem keys -> OSV ecosystem names
ECOSYSTEM_MAP = {
    "npm": "npm",
    "pypi": "PyPI",
    "rubygems": "RubyGems",
    "packagist": "Packagist",
    "maven": "Maven",
    "go": "Go",
    "cargo": "crates.io",
    "nuget": "NuGet",
    "pub": "Pub",
    "hex": "Hex",
}

SEVERITY_ORDER = {"CRITICAL": 4, "HIGH": 3, "MEDIUM": 2, "LOW": 1, None: 0}

# In-process cache of OSV advisory details: id -> (fetched_at, data)
_detail_cache: Dict[str, Tuple[float, Dict[str, Any]]] = {}


class OSVUnavailableError(RuntimeError):
    """Raised when OSV.dev cannot be reached or answers with an error."""


# ---------------------------------------------------------------------------
# Version helpers
# ---------------------------------------------------------------------------

_VERSION_PREFIX = re.compile(r"^[\s^~>=<!v]+")


def clean_version(version: Optional[str]) -> Optional[str]:
    """
    Reduce a manifest version spec to a concrete version OSV can check.

    "^4.17.15" -> "4.17.15", ">=2.0,<3" -> "2.0", "*" / "latest" -> None.
    For ranges we use the lower bound: that is the oldest version the
    manifest allows, so it is the conservative choice.
    """
    if not version:
        return None
    v = version.strip().split(",")[0].split("||")[0].strip()
    v = _VERSION_PREFIX.sub("", v).strip()
    v = v.split(" ")[0]
    if not v or v in {"*", "latest", "x"} or not re.match(r"^\d", v):
        return None
    # "1.2.x" -> "1.2.0"
    v = re.sub(r"\.(x|\*)", ".0", v)
    return v


def _version_key(version: str) -> Tuple:
    parts = re.split(r"[.\-+]", version.lstrip("v"))
    key = []
    for part in parts:
        if part.isdigit():
            key.append((1, int(part), ""))
        else:
            # pre-release tags sort before the release
            key.append((0, 0, part))
    return tuple(key)


def _lowest_version(versions: List[str]) -> Optional[str]:
    if not versions:
        return None
    try:
        return sorted(set(versions), key=_version_key)[0]
    except Exception:
        return versions[0]


def _greater(a: str, b: str) -> bool:
    try:
        return _version_key(a) > _version_key(b)
    except Exception:
        return False


# ---------------------------------------------------------------------------
# OSV helpers
# ---------------------------------------------------------------------------


def _osv_severity(advisory: Dict[str, Any]) -> Optional[str]:
    sev = (advisory.get("database_specific") or {}).get("severity")
    if isinstance(sev, str):
        sev = sev.upper()
        if sev == "MODERATE":
            return "MEDIUM"
        if sev in SEVERITY_ORDER:
            return sev
    return None


def _cve_alias(advisory: Dict[str, Any]) -> Optional[str]:
    if advisory.get("id", "").startswith("CVE-"):
        return advisory["id"]
    for alias in advisory.get("aliases") or []:
        if alias.startswith("CVE-"):
            return alias
    return None


def _fixed_version(
    advisory: Dict[str, Any], name: str, ecosystem: str, current: str
) -> Optional[str]:
    """Lowest fixed version above the current one for this package."""
    candidates: List[str] = []
    for affected in advisory.get("affected") or []:
        pkg = affected.get("package") or {}
        if pkg.get("ecosystem", "").split(":")[0] != ecosystem:
            continue
        if pkg.get("name", "").lower() != name.lower():
            continue
        for rng in affected.get("ranges") or []:
            if rng.get("type") == "GIT":
                continue
            for event in rng.get("events") or []:
                fixed = event.get("fixed")
                if fixed and _greater(fixed, current):
                    candidates.append(fixed)
    return _lowest_version(candidates)


async def _fetch_detail(
    client: httpx.AsyncClient, sem: asyncio.Semaphore, vuln_id: str
) -> Optional[Dict[str, Any]]:
    cached = _detail_cache.get(vuln_id)
    if cached and time.time() - cached[0] < DETAIL_TTL_SECONDS:
        return cached[1]
    async with sem:
        try:
            res = await client.get(OSV_VULN_URL.format(id=vuln_id))
            if res.status_code != 200:
                return None
            data = res.json()
        except httpx.HTTPError as exc:
            logger.warning("OSV detail fetch failed for %s: %s", vuln_id, exc)
            return None
    _detail_cache[vuln_id] = (time.time(), data)
    if len(_detail_cache) > 20000:
        # crude bound: drop the oldest quarter
        for key, _ in sorted(_detail_cache.items(), key=lambda kv: kv[1][0])[:5000]:
            _detail_cache.pop(key, None)
    return data


async def _query_osv(
    queries: List[Dict[str, Any]],
) -> Tuple[List[List[str]], Dict[str, Dict[str, Any]]]:
    """Return (vuln ids per query, advisory details by id)."""
    ids_per_query: List[List[str]] = []
    timeout = httpx.Timeout(30.0, connect=10.0)
    async with httpx.AsyncClient(timeout=timeout) as client:
        for start in range(0, len(queries), OSV_BATCH_LIMIT):
            chunk = queries[start : start + OSV_BATCH_LIMIT]
            try:
                res = await client.post(OSV_BATCH_URL, json={"queries": chunk})
                res.raise_for_status()
            except httpx.HTTPError as exc:
                raise OSVUnavailableError(str(exc)) from exc
            for result in res.json().get("results", []):
                ids_per_query.append([v["id"] for v in result.get("vulns") or []])

        unique_ids = sorted({i for ids in ids_per_query for i in ids})
        sem = asyncio.Semaphore(DETAIL_CONCURRENCY)
        details = await asyncio.gather(
            *(_fetch_detail(client, sem, vid) for vid in unique_ids)
        )
    return ids_per_query, {
        vid: d for vid, d in zip(unique_ids, details) if d is not None
    }


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------


async def check_packages(
    db: Session, packages: List[Dict[str, Any]]
) -> Dict[str, Any]:
    """
    Check packages against OSV and enrich the hits with local CVE data.

    Each package comes back with status "vulnerable", "safe" or "unknown"
    (no concrete version, so it cannot be checked reliably).
    """
    # De-duplicate (lockfiles list the same package many times)
    seen = set()
    unique: List[Dict[str, Any]] = []
    for pkg in packages[:MAX_PACKAGES]:
        key = (pkg.get("ecosystem"), pkg.get("name"), pkg.get("version"))
        if key in seen or not pkg.get("name"):
            continue
        seen.add(key)
        unique.append(pkg)

    queries: List[Dict[str, Any]] = []
    query_index: List[int] = []  # query position -> package position
    results: List[Dict[str, Any]] = []

    for idx, pkg in enumerate(unique):
        ecosystem = ECOSYSTEM_MAP.get((pkg.get("ecosystem") or "").lower())
        version = clean_version(pkg.get("version"))
        results.append(
            {
                "name": pkg["name"],
                "version": version or pkg.get("version"),
                "ecosystem": pkg.get("ecosystem"),
                "dev": bool(pkg.get("dev")),
                "status": "unknown" if not (ecosystem and version) else "safe",
                "fixed_version": None,
                "all_fixable": False,
                "vulnerabilities": [],
            }
        )
        if ecosystem and version:
            queries.append(
                {
                    "package": {"name": pkg["name"], "ecosystem": ecosystem},
                    "version": version,
                }
            )
            query_index.append(idx)

    ids_per_query, details = await _query_osv(queries) if queries else ([], {})

    # Look up all referenced CVEs in our own database in one query
    cve_ids = {c for d in details.values() if (c := _cve_alias(d))}
    local: Dict[str, Vulnerability] = {}
    if cve_ids:
        rows = (
            db.query(Vulnerability)
            .filter(Vulnerability.cve_id.in_(list(cve_ids)))
            .all()
        )
        local = {row.cve_id: row for row in rows}

    for q_pos, ids in enumerate(ids_per_query):
        if q_pos >= len(query_index):
            break
        pkg = results[query_index[q_pos]]
        osv_eco = ECOSYSTEM_MAP[(pkg["ecosystem"] or "").lower()]
        vulns = []
        fixed_versions = []
        for vid in ids:
            advisory = details.get(vid)
            if advisory is None:
                vulns.append(
                    {
                        "id": vid,
                        "cve_id": None,
                        "severity": None,
                        "cvss_score": None,
                        "title": vid,
                        "summary": None,
                        "exploited": False,
                        "published_at": None,
                        "fixed_version": None,
                        "url": f"https://osv.dev/vulnerability/{vid}",
                        "in_database": False,
                    }
                )
                continue
            cve_id = _cve_alias(advisory)
            row = local.get(cve_id) if cve_id else None
            fixed = _fixed_version(advisory, pkg["name"], osv_eco, pkg["version"])
            if fixed:
                fixed_versions.append(fixed)
            local_severity = (
                row.severity
                if row and row.severity not in (None, "UNKNOWN", "NONE")
                else None
            )
            # OSV summaries are package-specific ("Prototype Pollution in
            # lodash"), so they read better here than our generic titles.
            title = (
                advisory.get("summary")
                or (row.simple_title if row else None)
                or cve_id
                or vid
            )
            vulns.append(
                {
                    "id": vid,
                    "cve_id": cve_id,
                    "severity": local_severity or _osv_severity(advisory),
                    "cvss_score": row.cvss_score if row else None,
                    "title": title,
                    "summary": advisory.get("summary"),
                    "exploited": bool(row.exploited_in_the_wild) if row else False,
                    "published_at": (
                        row.published_at.isoformat()
                        if row and row.published_at
                        else advisory.get("published")
                    ),
                    "fixed_version": fixed,
                    "url": f"https://osv.dev/vulnerability/{vid}",
                    "in_database": row is not None,
                }
            )

        # Same CVE can be published under several advisory ids (GHSA + PYSEC)
        deduped: Dict[str, Dict[str, Any]] = {}
        for v in vulns:
            key = v["cve_id"] or v["id"]
            if key not in deduped or SEVERITY_ORDER.get(v["severity"], 0) > SEVERITY_ORDER.get(deduped[key]["severity"], 0):
                deduped[key] = v
        vulns = sorted(
            deduped.values(),
            key=lambda v: (
                not v["exploited"],
                -SEVERITY_ORDER.get(v["severity"], 0),
                -(v["cvss_score"] or 0),
            ),
        )

        if vulns:
            pkg["status"] = "vulnerable"
            pkg["vulnerabilities"] = vulns
            # Upgrading to the highest per-advisory fix clears every advisory
            # that has a fix at all.
            if fixed_versions:
                pkg["fixed_version"] = sorted(set(fixed_versions), key=_version_key)[-1]
                pkg["all_fixable"] = all(v["fixed_version"] for v in vulns)

    counts = {"CRITICAL": 0, "HIGH": 0, "MEDIUM": 0, "LOW": 0, None: 0}
    exploited = 0
    total_vulns = 0
    for pkg in results:
        for v in pkg["vulnerabilities"]:
            counts[v["severity"] if v["severity"] in counts else None] += 1
            exploited += int(v["exploited"])
            total_vulns += 1

    return {
        "package_count": len(results),
        "checked_count": len(queries),
        "vulnerable_count": sum(1 for p in results if p["status"] == "vulnerable"),
        "unknown_count": sum(1 for p in results if p["status"] == "unknown"),
        "vulnerability_count": total_vulns,
        "critical_count": counts["CRITICAL"],
        "high_count": counts["HIGH"],
        "medium_count": counts["MEDIUM"],
        "low_count": counts["LOW"],
        "unrated_count": counts[None],
        "exploited_count": exploited,
        "source": "osv.dev",
        "packages": results,
    }
