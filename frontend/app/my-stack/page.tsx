"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDropzone } from "react-dropzone";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardPaste,
  Copy,
  Download,
  ExternalLink,
  FileUp,
  Flame,
  HelpCircle,
  Layers,
  Lock,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Wrench,
  X,
} from "lucide-react";
import { cn, normalizeSeverity, SEVERITY_STYLES, timeAgo } from "@/lib/utils";
import { CLIENT_API_URL } from "@/lib/client-api";
import {
  ECOSYSTEMS,
  ecosystemLabel,
  parseDependencyFile,
  type ParsedPackage,
  SUPPORTED_FORMATS,
} from "@/lib/techstack-parsers";
import {
  type CheckResult,
  createStack,
  exportStacksToFile,
  importStacksFromFile,
  loadStacks,
  saveStacks,
  type Stack,
  type StackPackageResult,
  vulnKey,
} from "@/lib/stacks-storage";
import { CvssRing, ExploitedBadge, SeverityBadge, SeverityBar } from "@/components/ot/severity";

const RECHECK_AFTER_MS = 12 * 60 * 60 * 1000;

const DEMO_PACKAGES: ParsedPackage[] = [
  { name: "lodash", version: "4.17.15", ecosystem: "npm", dev: false },
  { name: "axios", version: "0.21.1", ecosystem: "npm", dev: false },
  { name: "express", version: "4.17.1", ecosystem: "npm", dev: false },
  { name: "jsonwebtoken", version: "8.5.1", ecosystem: "npm", dev: false },
  { name: "react", version: "18.3.1", ecosystem: "npm", dev: false },
  { name: "django", version: "3.2.0", ecosystem: "pypi", dev: false },
  { name: "requests", version: "2.25.0", ecosystem: "pypi", dev: false },
  { name: "org.apache.logging.log4j:log4j-core", version: "2.14.1", ecosystem: "maven", dev: false },
];

const SEV_RANK: Record<string, number> = { CRITICAL: 4, HIGH: 3, MEDIUM: 2, LOW: 1, UNKNOWN: 0 };

function worstSeverity(p: StackPackageResult): string {
  return p.vulnerabilities.reduce((w, v) => {
    const s = normalizeSeverity(v.severity);
    return SEV_RANK[s] > SEV_RANK[w] ? s : w;
  }, "UNKNOWN" as string);
}

function sortVulnerable(a: StackPackageResult, b: StackPackageResult) {
  const ae = a.vulnerabilities.some((v) => v.exploited) ? 1 : 0;
  const be = b.vulnerabilities.some((v) => v.exploited) ? 1 : 0;
  if (ae !== be) return be - ae;
  const ws = SEV_RANK[worstSeverity(b)] - SEV_RANK[worstSeverity(a)];
  if (ws !== 0) return ws;
  return b.vulnerabilities.length - a.vulnerabilities.length;
}

function upgradeCommand(p: StackPackageResult): string | null {
  const v = p.fixed_version;
  if (!v) return null;
  switch (p.ecosystem) {
    case "npm":
      return `npm install ${p.name}@${v}`;
    case "pypi":
      return `pip install "${p.name}>=${v}"`;
    case "go":
      return `go get ${p.name}@v${v.replace(/^v/, "")}`;
    case "cargo":
      return `cargo update -p ${p.name} --precise ${v}`;
    case "packagist":
      return `composer require ${p.name}:^${v}`;
    case "rubygems":
      return `bundle update ${p.name}  # to >= ${v}`;
    case "nuget":
      return `dotnet add package ${p.name} --version ${v}`;
    case "maven":
      return `<version>${v}</version>  <!-- ${p.name} -->`;
    default:
      return null;
  }
}

/** "lodash@4.17.15", "django==3.2", "github.com/x/y v1.2.3", "serde 1.0.1" */
function parsePastedLine(line: string, ecosystem: string): ParsedPackage | null {
  const t = line.trim();
  if (!t || t.startsWith("#") || t.startsWith("//")) return null;
  let m = t.match(/^((?:@[^/\s]+\/)?[^@\s=<>~^]+)\s*(?:@|==|>=|~=|\^|~|\s+v?)\s*v?([0-9][^\s,;]*)?/);
  if (!m) m = t.match(/^(\S+)$/);
  if (!m) return null;
  return { name: m[1], version: m[2] ?? null, ecosystem, dev: false };
}

// ───────────────────────────────────────────────────────────────────────────

export default function MyStackPage() {
  const [stacks, setStacks] = useState<Stack[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [checking, setChecking] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);
  const autoChecked = useRef(false);

  // Always work on the latest list inside async callbacks
  const stacksRef = useRef<Stack[]>([]);
  const commit = useCallback((updater: (prev: Stack[]) => Stack[]) => {
    setStacks((prev) => {
      const next = updater(prev);
      stacksRef.current = next;
      saveStacks(next);
      return next;
    });
  }, []);

  useEffect(() => {
    const loaded = loadStacks();
    stacksRef.current = loaded;
    setStacks(loaded);
    setActiveId(loaded[0]?.id ?? null);
    setHydrated(true);
  }, []);

  const checkStack = useCallback(
    async (stackId: string) => {
      const stack = stacksRef.current.find((s) => s.id === stackId);
      if (!stack) return;
      setChecking((prev) => new Set(prev).add(stackId));
      setError(null);
      try {
        const res = await fetch(`${CLIENT_API_URL}/api/v1/techstack/check`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ packages: stack.packages }),
        });
        if (!res.ok) {
          const body = await res.json().catch(() => null);
          throw new Error(
            res.status === 429
              ? "Too many checks in a short time. Please wait a minute."
              : body?.detail && typeof body.detail === "string"
                ? body.detail
                : `Check failed (${res.status})`
          );
        }
        const result: CheckResult = await res.json();
        commit((prev) =>
          prev.map((s) =>
            s.id === stackId
              ? {
                  ...s,
                  lastCheckedAt: new Date().toISOString(),
                  lastResult: result,
                  // keep the previous key set so "new" badges survive one check
                  knownVulnKeys: s.lastResult
                    ? s.lastResult.packages.flatMap((p) => p.vulnerabilities.map((v) => vulnKey(p.name, v)))
                    : undefined,
                }
              : s
          )
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : "Check failed");
      } finally {
        setChecking((prev) => {
          const next = new Set(prev);
          next.delete(stackId);
          return next;
        });
      }
    },
    [commit]
  );

  // Re-check stale stacks once per visit
  useEffect(() => {
    if (!hydrated || autoChecked.current) return;
    autoChecked.current = true;
    for (const s of stacksRef.current) {
      if (!s.lastCheckedAt || !s.lastResult || Date.now() - new Date(s.lastCheckedAt).getTime() > RECHECK_AFTER_MS) {
        checkStack(s.id);
      }
    }
  }, [hydrated, checkStack]);

  const addStack = useCallback(
    (name: string, packages: ParsedPackage[], source?: string) => {
      const stack = createStack(name, packages, source);
      commit((prev) => [...prev, stack]);
      setActiveId(stack.id);
      setAdding(false);
      setTimeout(() => checkStack(stack.id), 0);
    },
    [commit, checkStack]
  );

  const deleteStack = (id: string) => {
    const remaining = stacksRef.current.filter((s) => s.id !== id);
    commit(() => remaining);
    if (activeId === id) setActiveId(remaining[0]?.id ?? null);
  };

  const renameStack = (id: string, name: string) => commit((prev) => prev.map((s) => (s.id === id ? { ...s, name } : s)));

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const imported = await importStacksFromFile(file);
      commit((prev) => [...prev, ...imported]);
      if (imported[0]) setActiveId(imported[0].id);
      imported.forEach((s) => setTimeout(() => checkStack(s.id), 0));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed");
    }
  };

  const active = stacks.find((s) => s.id === activeId) ?? null;
  const showOnboarding = hydrated && (stacks.length === 0 || adding);

  return (
    <div className="space-y-10">
      <header className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
        <div className="max-w-2xl space-y-4">
          <span className="eyebrow">
            <Lock className="h-3 w-3" /> Private by design
          </span>
          <h1 className="text-4xl font-semibold sm:text-5xl">My Stack</h1>
          <p className="text-lg leading-relaxed text-muted-foreground">
            Find out which of your dependencies are vulnerable, at the exact version you use, and what to upgrade to. Your
            files are read in your browser and your stacks are stored only on this device.
          </p>
        </div>
        {hydrated && stacks.length > 0 && (
          <div className="flex gap-2">
            <button onClick={() => importInputRef.current?.click()} className={btnGhost}>
              <Upload className="h-4 w-4" /> Import
            </button>
            <button onClick={() => exportStacksToFile(stacks)} className={btnGhost}>
              <Download className="h-4 w-4" /> Export
            </button>
          </div>
        )}
        <input ref={importInputRef} type="file" accept="application/json,.json" className="hidden" onChange={handleImportFile} />
      </header>

      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-sev-critical/30 bg-sev-critical/10 p-4 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-sev-critical" />
          <span className="flex-1">{error}</span>
          <button onClick={() => setError(null)} aria-label="Dismiss" className="text-muted-foreground hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {!hydrated ? (
        <div className="skeleton h-80 rounded-xl" />
      ) : showOnboarding ? (
        <AddStackPanel
          onAdd={addStack}
          onError={setError}
          onCancel={stacks.length > 0 ? () => setAdding(false) : undefined}
          onImport={() => importInputRef.current?.click()}
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
          <aside className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <h2 className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground">Your stacks</h2>
              <span className="font-mono text-[11px] text-muted-foreground">{stacks.length}</span>
            </div>
            <div className="space-y-2">
              {stacks.map((s) => (
                <StackListItem
                  key={s.id}
                  stack={s}
                  active={s.id === activeId}
                  checking={checking.has(s.id)}
                  onClick={() => setActiveId(s.id)}
                />
              ))}
            </div>
            <button
              onClick={() => setAdding(true)}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-border py-3 text-sm font-medium text-muted-foreground transition-colors hover:border-primary/50 hover:text-primary"
            >
              <Plus className="h-4 w-4" /> Add stack
            </button>
            <p className="flex items-start gap-2 px-1 pt-2 text-xs leading-relaxed text-muted-foreground/80">
              <Lock className="mt-0.5 h-3 w-3 shrink-0" />
              Stored in this browser only. Use Export to back up or move to another device.
            </p>
          </aside>

          {active && (
            <StackView
              key={active.id}
              stack={active}
              checking={checking.has(active.id)}
              onCheck={() => checkStack(active.id)}
              onDelete={() => deleteStack(active.id)}
              onRename={(n) => renameStack(active.id, n)}
            />
          )}
        </div>
      )}
    </div>
  );
}

const btnGhost =
  "inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card/60 px-3 text-sm font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground disabled:opacity-40";

// ───────────────────────────────────────────────────────────────────────────

function StackListItem({ stack, active, checking, onClick }: { stack: Stack; active: boolean; checking: boolean; onClick: () => void }) {
  const r = stack.lastResult;
  const exploited = r?.exploited_count ?? 0;
  const status = !r
    ? { label: checking ? "Checking…" : "Not checked", cls: "text-muted-foreground" }
    : r.vulnerable_count === 0
      ? { label: "All clear", cls: "text-primary" }
      : {
          label: `${r.vulnerable_count} vulnerable`,
          cls: exploited ? "text-sev-critical" : r.critical_count ? "text-sev-critical" : r.high_count ? "text-sev-high" : "text-sev-medium",
        };

  return (
    <button
      onClick={onClick}
      className={cn(
        "w-full rounded-xl border p-3.5 text-left transition-all",
        active ? "border-primary/50 bg-primary/[0.06] shadow-[0_0_0_1px_hsl(var(--primary)/0.2)]" : "border-border bg-card/50 hover:border-primary/30"
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-sm font-semibold">{stack.name}</span>
        {checking ? (
          <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin text-primary" />
        ) : exploited > 0 ? (
          <Flame className="h-3.5 w-3.5 shrink-0 text-sev-critical" />
        ) : r && r.vulnerable_count === 0 ? (
          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-primary" />
        ) : null}
      </div>
      <div className="mt-1 flex items-center justify-between gap-2 text-xs">
        <span className="truncate font-mono text-muted-foreground">
          {stack.packages.length} pkgs{stack.source ? ` · ${stack.source}` : ""}
        </span>
        <span className={cn("shrink-0 font-medium", status.cls)}>{status.label}</span>
      </div>
      {r && r.vulnerability_count > 0 && (
        <SeverityBar
          className="mt-2.5 h-1"
          counts={{ CRITICAL: r.critical_count, HIGH: r.high_count, MEDIUM: r.medium_count, LOW: r.low_count, UNKNOWN: r.unrated_count }}
        />
      )}
    </button>
  );
}

// ───────────────────────────────────────────────────────────────────────────

function AddStackPanel({
  onAdd,
  onError,
  onCancel,
  onImport,
}: {
  onAdd: (name: string, packages: ParsedPackage[], source?: string) => void;
  onError: (msg: string) => void;
  onCancel?: () => void;
  onImport: () => void;
}) {
  const [mode, setMode] = useState<"file" | "paste">("file");
  const [pasteName, setPasteName] = useState("");
  const [pasteText, setPasteText] = useState("");
  const [pasteEco, setPasteEco] = useState("npm");

  const onDrop = useCallback(
    async (files: File[]) => {
      const file = files[0];
      if (!file) return;
      try {
        const text = await file.text();
        const { format, packages } = parseDependencyFile(file.name, text);
        const base = file.name.replace(/\.(json|lock|txt|toml|ya?ml|mod|xml|kts|gradle|csproj)$/i, "");
        onAdd(base && base !== "package" && base !== "requirements" ? base : `${format} stack`, packages, format);
      } catch (err) {
        onError(err instanceof Error ? err.message : "Could not read file");
      }
    },
    [onAdd, onError]
  );

  const { getRootProps, getInputProps, isDragActive, open } = useDropzone({
    onDrop,
    multiple: false,
    noClick: true,
    maxSize: 20 * 1024 * 1024,
    onDropRejected: (r) => onError(r[0]?.errors[0]?.message ?? "File rejected"),
  });

  const pasted = useMemo(
    () => pasteText.split("\n").map((l) => parsePastedLine(l, pasteEco)).filter((p): p is ParsedPackage => p !== null),
    [pasteText, pasteEco]
  );

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[1.25fr_1fr]">
      <div className="surface overflow-hidden">
        <div className="flex items-center justify-between border-b border-border px-4 py-2">
          <div className="flex gap-1">
            {(
              [
                ["file", "Upload file", FileUp],
                ["paste", "Paste list", ClipboardPaste],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                onClick={() => setMode(id)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors",
                  mode === id ? "bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Icon className="h-3.5 w-3.5" /> {label}
              </button>
            ))}
          </div>
          {onCancel && (
            <button onClick={onCancel} className="rounded-md p-1.5 text-muted-foreground hover:text-foreground" aria-label="Cancel">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {mode === "file" ? (
          <div className="p-4 sm:p-5">
            <div
              {...getRootProps()}
              className={cn(
                "relative flex min-h-[280px] flex-col items-center justify-center overflow-hidden rounded-xl border-2 border-dashed p-8 text-center transition-all",
                isDragActive ? "border-primary bg-primary/10" : "border-border bg-background/40"
              )}
            >
              <input {...getInputProps()} />
              {isDragActive && <div className="pointer-events-none absolute inset-x-0 top-0 h-1/2 animate-scan bg-gradient-to-b from-transparent via-primary/15 to-transparent" />}
              <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-primary/30 bg-primary/10 text-primary">
                <FileUp className="h-6 w-6" />
              </div>
              <p className="font-display text-xl font-semibold">{isDragActive ? "Drop it" : "Drop a dependency file"}</p>
              <p className="mt-2 max-w-sm text-sm text-muted-foreground">
                Lockfiles give the most accurate results. The file is parsed right here in your browser.
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-2">
                <button
                  onClick={open}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
                >
                  <Upload className="h-4 w-4" /> Choose file
                </button>
                <button onClick={() => onAdd("Demo stack", DEMO_PACKAGES, "demo")} className={btnGhost + " h-10"}>
                  <Sparkles className="h-4 w-4" /> Try a demo stack
                </button>
              </div>
              <button onClick={onImport} className="mt-4 text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
                or import an OpenThreat export
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3 p-4 sm:p-5">
            <div className="flex flex-col gap-2 sm:flex-row">
              <input value={pasteName} onChange={(e) => setPasteName(e.target.value)} placeholder="Stack name, e.g. Web backend" className="input" />
              <select value={pasteEco} onChange={(e) => setPasteEco(e.target.value)} className="input sm:w-40">
                {ECOSYSTEMS.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.label}
                  </option>
                ))}
              </select>
            </div>
            <textarea
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              rows={9}
              spellCheck={false}
              placeholder={"One package per line:\nlodash@4.17.15\ndjango==3.2.0\ngithub.com/gin-gonic/gin v1.9.0"}
              className="input h-auto resize-y py-2.5 font-mono text-[13px] leading-relaxed"
            />
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-muted-foreground">
                {pasted.length} package{pasted.length === 1 ? "" : "s"}
                {pasted.some((p) => !p.version) && " · lines without a version can't be checked"}
              </span>
              <button
                disabled={pasted.length === 0}
                onClick={() => onAdd(pasteName.trim() || `${ecosystemLabel(pasteEco)} stack`, pasted, "manual")}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
              >
                Check {pasted.length > 0 ? pasted.length : ""} packages <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="space-y-4">
        <div className="surface p-5">
          <h3 className="mb-4 text-base font-semibold">How it works</h3>
          <ol className="space-y-4">
            {[
              ["Read locally", "Your file is parsed in the browser. Only package names and versions are sent for checking. Nothing is stored on our side."],
              ["Version-exact matching", "We check each version against the OSV.dev advisory database, so already-patched versions don't show up."],
              ["Prioritized fixes", "Results are enriched with CVSS scores and CISA's list of actively exploited vulnerabilities, with the version that fixes each issue."],
            ].map(([t, d], i) => (
              <li key={t} className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-primary/30 bg-primary/10 font-mono text-[11px] font-semibold text-primary">
                  {i + 1}
                </span>
                <div>
                  <p className="text-sm font-medium">{t}</p>
                  <p className="mt-0.5 text-sm text-muted-foreground">{d}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
        <div className="surface p-5">
          <h3 className="mb-3 text-base font-semibold">Supported files</h3>
          <div className="flex flex-wrap gap-1.5">
            {SUPPORTED_FORMATS.map((f) => (
              <span
                key={f.file}
                title={`${f.ecosystem}${f.note ? ` · ${f.note}` : ""}${f.exact ? " · exact versions" : ""}`}
                className={cn(
                  "rounded-md border px-2 py-1 font-mono text-[11px]",
                  f.exact ? "border-primary/25 bg-primary/[0.07] text-foreground/90" : "border-border text-muted-foreground"
                )}
              >
                {f.file}
              </span>
            ))}
          </div>
          <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="h-2 w-2 rounded-sm border border-primary/40 bg-primary/20" /> pins exact versions: best results
          </p>
        </div>
      </div>
    </div>
  );
}

// ───────────────────────────────────────────────────────────────────────────

type Filter = "vulnerable" | "all" | "unknown";

function StackView({
  stack,
  checking,
  onCheck,
  onDelete,
  onRename,
}: {
  stack: Stack;
  checking: boolean;
  onCheck: () => void;
  onDelete: () => void;
  onRename: (name: string) => void;
}) {
  const r = stack.lastResult;
  const [filter, setFilter] = useState<Filter>("vulnerable");
  const [showDev, setShowDev] = useState(true);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState(false);
  const [nameDraft, setNameDraft] = useState(stack.name);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const known = useMemo(() => (stack.knownVulnKeys ? new Set(stack.knownVulnKeys) : null), [stack.knownVulnKeys]);

  const packages = useMemo(() => {
    if (!r) return [];
    const q = query.trim().toLowerCase();
    return r.packages
      .filter((p) => (filter === "all" ? true : p.status === filter))
      .filter((p) => showDev || !p.dev)
      .filter((p) => !q || p.name.toLowerCase().includes(q))
      .sort((a, b) => (a.status === "vulnerable" && b.status === "vulnerable" ? sortVulnerable(a, b) : a.status === "vulnerable" ? -1 : b.status === "vulnerable" ? 1 : a.name.localeCompare(b.name)));
  }, [r, filter, showDev, query]);

  const fixable = r ? r.packages.filter((p) => p.status === "vulnerable" && p.fixed_version).length : 0;
  const hasDev = stack.packages.some((p) => p.dev);
  const worst = r
    ? r.exploited_count > 0
      ? "EXPLOITED"
      : r.critical_count > 0
        ? "CRITICAL"
        : r.high_count > 0
          ? "HIGH"
          : r.medium_count > 0
            ? "MEDIUM"
            : r.vulnerable_count > 0
              ? "LOW"
              : "CLEAR"
    : null;

  const allCommands = useMemo(
    () =>
      r
        ? r.packages
            .filter((p) => p.status === "vulnerable")
            .sort(sortVulnerable)
            .map(upgradeCommand)
            .filter(Boolean)
            .join("\n")
        : "",
    [r]
  );

  return (
    <section className="min-w-0 space-y-5">
      {/* Header */}
      <div className="surface flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          {editing ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (nameDraft.trim()) onRename(nameDraft.trim());
                setEditing(false);
              }}
              className="flex gap-2"
            >
              <input autoFocus value={nameDraft} onChange={(e) => setNameDraft(e.target.value)} className="input h-9 max-w-xs" />
              <button type="submit" className={btnGhost}>
                <Check className="h-4 w-4" />
              </button>
            </form>
          ) : (
            <h2 className="group flex items-center gap-2 truncate text-2xl font-semibold">
              {stack.name}
              <button
                onClick={() => {
                  setNameDraft(stack.name);
                  setEditing(true);
                }}
                className="text-muted-foreground opacity-0 transition-opacity hover:text-foreground group-hover:opacity-100"
                aria-label="Rename stack"
              >
                <Pencil className="h-4 w-4" />
              </button>
            </h2>
          )}
          <p className="mt-1 font-mono text-xs text-muted-foreground">
            {stack.packages.length} packages
            {stack.source && stack.source !== "manual" && stack.source !== "demo" && ` · from ${stack.source}`}
            {stack.lastCheckedAt && ` · checked ${timeAgo(stack.lastCheckedAt)}`}
          </p>
        </div>
        <div className="relative flex shrink-0 gap-2">
          <button
            onClick={onCheck}
            disabled={checking}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            <RefreshCw className={cn("h-4 w-4", checking && "animate-spin")} />
            {checking ? "Checking…" : "Check now"}
          </button>
          <button onClick={() => setMenuOpen(!menuOpen)} className={btnGhost} aria-label="More actions">
            <MoreHorizontal className="h-4 w-4" />
          </button>
          {menuOpen && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => (setMenuOpen(false), setConfirmDelete(false))} />
              <div className="absolute right-0 top-11 z-20 w-52 overflow-hidden rounded-xl border border-border bg-popover p-1 shadow-2xl">
                <button
                  onClick={() => {
                    setNameDraft(stack.name);
                    setEditing(true);
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-accent"
                >
                  <Pencil className="h-4 w-4" /> Rename
                </button>
                <button
                  onClick={() => (confirmDelete ? onDelete() : setConfirmDelete(true))}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm",
                    confirmDelete ? "bg-sev-critical/15 text-sev-critical" : "text-sev-critical hover:bg-sev-critical/10"
                  )}
                >
                  <Trash2 className="h-4 w-4" /> {confirmDelete ? "Click again to delete" : "Delete stack"}
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Loading state for first check */}
      {checking && !r && <ScanningPanel count={stack.packages.length} />}

      {r && (
        <>
          {/* Verdict */}
          <Verdict worst={worst!} result={r} fixable={fixable} />

          {/* Tiles */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile label="Vulnerable packages" value={`${r.vulnerable_count}`} sub={`of ${r.checked_count} checked`} tone={r.vulnerable_count ? "warn" : "ok"} />
            <Tile label="Advisories" value={`${r.vulnerability_count}`} sub={`${r.critical_count} critical · ${r.high_count} high`} tone={r.critical_count ? "bad" : r.vulnerability_count ? "warn" : "ok"} />
            <Tile label="Exploited in the wild" value={`${r.exploited_count}`} sub="per CISA KEV" tone={r.exploited_count ? "bad" : "ok"} icon={Flame} />
            <Tile label="Fix available" value={`${fixable}`} sub={`of ${r.vulnerable_count} packages`} tone={fixable ? "ok" : "neutral"} icon={Wrench} />
          </div>

          {/* Controls */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex rounded-lg border border-border bg-card/60 p-1">
              {(
                [
                  ["vulnerable", `Needs action`, r.vulnerable_count],
                  ["all", "All packages", r.package_count],
                  ["unknown", "Unchecked", r.unknown_count],
                ] as const
              ).map(([id, label, n]) => (
                <button
                  key={id}
                  onClick={() => setFilter(id)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors",
                    filter === id ? "bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {label}
                  <span className="font-mono text-[11px] opacity-70">{n}</span>
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              {hasDev && (
                <label className="flex cursor-pointer select-none items-center gap-2 text-xs text-muted-foreground">
                  <input type="checkbox" checked={showDev} onChange={(e) => setShowDev(e.target.checked)} className="accent-[hsl(var(--primary))]" />
                  dev deps
                </label>
              )}
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter packages" className="input h-9 w-44 pl-8 text-[13px]" />
              </div>
              {filter === "vulnerable" && allCommands && <CopyButton text={allCommands} label="Copy all fixes" />}
            </div>
          </div>

          {filter === "unknown" && r.unknown_count > 0 && (
            <p className="flex items-start gap-2 rounded-xl border border-border bg-card/50 p-4 text-sm text-muted-foreground">
              <HelpCircle className="mt-0.5 h-4 w-4 shrink-0" />
              These packages have no concrete version (e.g. <code className="font-mono">*</code>, <code className="font-mono">latest</code> or a git
              URL), so they can&apos;t be matched reliably. Upload a lockfile instead to check them.
            </p>
          )}

          {/* Package list */}
          <div className={cn("space-y-2.5 transition-opacity", checking && "opacity-60")}>
            {packages.length === 0 ? (
              filter === "vulnerable" && r.vulnerable_count === 0 ? null : (
                <div className="surface p-10 text-center text-sm text-muted-foreground">No packages match.</div>
              )
            ) : (
              packages.slice(0, 400).map((p) => <PackageCard key={`${p.ecosystem}|${p.name}|${p.version}`} pkg={p} known={known} />)
            )}
            {packages.length > 400 && (
              <p className="text-center text-xs text-muted-foreground">Showing 400 of {packages.length}. Use the filter to narrow down.</p>
            )}
          </div>

          <p className="text-xs leading-relaxed text-muted-foreground/80">
            Advisory data from{" "}
            <a href="https://osv.dev" target="_blank" rel="noopener noreferrer" className="underline-offset-4 hover:underline">
              OSV.dev
            </a>{" "}
            (GitHub Advisory Database, PyPA, Go, RustSec and more), enriched with NVD scores and CISA KEV. Version ranges in manifests are
            checked at their lowest allowed version.
          </p>
        </>
      )}
    </section>
  );
}

function ScanningPanel({ count }: { count: number }) {
  return (
    <div className="surface relative flex flex-col items-center overflow-hidden px-6 py-16 text-center">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-full animate-scan bg-gradient-to-b from-transparent via-primary/[0.07] to-transparent" />
      <div className="relative mb-5 flex h-16 w-16 items-center justify-center">
        <span className="absolute inset-0 animate-ping2 rounded-full border border-primary/40" />
        <span className="absolute inset-2 rounded-full border border-primary/30" />
        <Layers className="h-6 w-6 text-primary" />
      </div>
      <p className="font-display text-lg font-semibold">Checking {count.toLocaleString("en-US")} packages</p>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">
        Matching every version against known advisories. Large lockfiles can take a few seconds the first time.
      </p>
    </div>
  );
}

function Verdict({ worst, result, fixable }: { worst: string; result: CheckResult; fixable: number }) {
  if (worst === "CLEAR") {
    return (
      <div className="relative overflow-hidden rounded-xl border border-primary/30 bg-gradient-to-r from-primary/[0.12] to-transparent p-6">
        <div className="flex items-start gap-4">
          <CheckCircle2 className="h-8 w-8 shrink-0 text-primary" />
          <div>
            <p className="font-display text-xl font-semibold">All clear</p>
            <p className="mt-1 text-sm text-muted-foreground">
              None of the {result.checked_count} checked packages has a known vulnerability at its version.
              {result.unknown_count > 0 && ` ${result.unknown_count} package${result.unknown_count === 1 ? "" : "s"} couldn't be checked (no version).`}
            </p>
          </div>
        </div>
      </div>
    );
  }
  const exploited = worst === "EXPLOITED";
  const sev = exploited ? "CRITICAL" : (worst as "CRITICAL" | "HIGH" | "MEDIUM" | "LOW");
  const s = SEVERITY_STYLES[sev];
  return (
    <div className={cn("relative overflow-hidden rounded-xl border p-6", s.border, exploited ? "bg-gradient-to-r from-sev-critical/[0.16] to-transparent" : "bg-gradient-to-r from-card to-transparent")}>
      <div className="flex items-start gap-4">
        {exploited ? <Flame className="h-8 w-8 shrink-0 text-sev-critical" /> : <AlertTriangle className={cn("h-8 w-8 shrink-0", s.text)} />}
        <div>
          <p className="font-display text-xl font-semibold">
            {exploited
              ? `${result.exploited_count} vulnerabilit${result.exploited_count === 1 ? "y is" : "ies are"} being actively exploited`
              : `${result.vulnerable_count} package${result.vulnerable_count === 1 ? " needs" : "s need"} attention`}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {exploited
              ? "Attackers are using these right now. Upgrade the flagged packages first."
              : `Highest severity: ${s.label.toLowerCase()}.`}{" "}
            {fixable > 0 && `${fixable} of ${result.vulnerable_count} can be fixed by upgrading.`}
          </p>
        </div>
      </div>
    </div>
  );
}

function Tile({
  label,
  value,
  sub,
  tone,
  icon: Icon,
}: {
  label: string;
  value: string;
  sub: string;
  tone: "ok" | "warn" | "bad" | "neutral";
  icon?: typeof Flame;
}) {
  const color = { ok: "text-primary", warn: "text-sev-high", bad: "text-sev-critical", neutral: "text-foreground" }[tone];
  return (
    <div className="surface p-4">
      <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        {Icon && <Icon className="h-3.5 w-3.5" />}
        {label}
      </p>
      <p className={cn("mt-1.5 font-display text-3xl font-semibold tabular", value === "0" ? "text-foreground/70" : color)}>{value}</p>
      <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>
    </div>
  );
}

function CopyButton({ text, label, small }: { text: string; label?: string; small?: boolean }) {
  const [done, setDone] = useState(false);
  return (
    <button
      onClick={(e) => {
        e.stopPropagation();
        navigator.clipboard?.writeText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        });
      }}
      className={cn(
        small
          ? "inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
          : btnGhost
      )}
      title="Copy to clipboard"
    >
      {done ? <Check className="h-3.5 w-3.5 text-primary" /> : <Copy className="h-3.5 w-3.5" />}
      {label && <span>{done ? "Copied" : label}</span>}
    </button>
  );
}

function PackageCard({ pkg, known }: { pkg: StackPackageResult; known: Set<string> | null }) {
  const [open, setOpen] = useState(false);
  const vulnerable = pkg.status === "vulnerable";
  const worst = vulnerable ? worstSeverity(pkg) : null;
  const exploited = pkg.vulnerabilities.some((v) => v.exploited);
  const cmd = upgradeCommand(pkg);
  const newCount = known ? pkg.vulnerabilities.filter((v) => !known.has(vulnKey(pkg.name, v))).length : 0;
  const counts = pkg.vulnerabilities.reduce<Record<string, number>>((acc, v) => {
    const s = normalizeSeverity(v.severity);
    acc[s] = (acc[s] || 0) + 1;
    return acc;
  }, {});

  if (!vulnerable) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-border bg-card/40 px-4 py-3">
        {pkg.status === "safe" ? (
          <ShieldCheck className="h-4 w-4 shrink-0 text-primary/80" />
        ) : (
          <HelpCircle className="h-4 w-4 shrink-0 text-muted-foreground" />
        )}
        <span className="truncate font-mono text-sm">{pkg.name}</span>
        <span className="font-mono text-xs text-muted-foreground">{pkg.version ?? "no version"}</span>
        <span className="ml-auto flex items-center gap-2">
          {pkg.dev && <span className="rounded border border-border px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">dev</span>}
          <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground/70">{ecosystemLabel(pkg.ecosystem)}</span>
        </span>
      </div>
    );
  }

  return (
    <div className={cn("overflow-hidden rounded-xl border bg-card/60 transition-colors", exploited ? "border-sev-critical/40" : "border-border", open && "bg-card")}>
      <button onClick={() => setOpen(!open)} className="flex w-full items-center gap-4 p-4 text-left">
        <span className={cn("h-10 w-1 shrink-0 rounded-full", SEVERITY_STYLES[normalizeSeverity(worst)].bar)} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate font-mono text-[15px] font-semibold">{pkg.name}</span>
            {exploited && <ExploitedBadge />}
            {newCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-md border border-primary/30 bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-primary">
                <Sparkles className="h-3 w-3" /> {newCount} new
              </span>
            )}
            {pkg.dev && <span className="rounded border border-border px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">dev</span>}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <span className="font-mono">
              <span className="text-sev-high">{pkg.version}</span>
              {pkg.fixed_version && (
                <>
                  <span className="mx-1.5 text-muted-foreground">→</span>
                  <span className="text-primary">{pkg.fixed_version}</span>
                </>
              )}
            </span>
            {!pkg.fixed_version && <span className="text-muted-foreground">no fixed version published</span>}
            {pkg.fixed_version && !pkg.all_fixable && <span className="text-muted-foreground">fixes some issues</span>}
            <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground/70">{ecosystemLabel(pkg.ecosystem)}</span>
          </div>
        </div>
        <div className="hidden items-center gap-1.5 sm:flex">
          {(["CRITICAL", "HIGH", "MEDIUM", "LOW", "UNKNOWN"] as const).map((s) =>
            counts[s] ? (
              <span key={s} className={cn("inline-flex h-6 min-w-6 items-center justify-center rounded-md border px-1.5 font-mono text-[11px] font-semibold", SEVERITY_STYLES[s].text, SEVERITY_STYLES[s].bg, SEVERITY_STYLES[s].border)} title={SEVERITY_STYLES[s].label}>
                {counts[s]}
              </span>
            ) : null
          )}
        </div>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div className="border-t border-border">
          {cmd && (
            <div className="flex items-center gap-2 border-b border-border bg-background/50 px-4 py-2.5">
              <Wrench className="h-3.5 w-3.5 shrink-0 text-primary" />
              <code className="flex-1 overflow-x-auto whitespace-nowrap font-mono text-xs text-foreground/90 scrollbar-thin">{cmd}</code>
              <CopyButton text={cmd} small />
            </div>
          )}
          <ul className="divide-y divide-border">
            {pkg.vulnerabilities.map((v) => {
              const href = v.cve_id && v.in_database ? `/vulnerabilities/${v.cve_id}` : v.url;
              const internal = href.startsWith("/");
              const isNew = known && !known.has(vulnKey(pkg.name, v));
              const content = (
                <>
                  <CvssRing score={v.cvss_score} severity={v.severity} size={36} stroke={3} className="mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[13px] font-semibold text-primary">{v.cve_id ?? v.id}</span>
                      <SeverityBadge severity={v.severity} />
                      {v.exploited && <ExploitedBadge />}
                      {isNew && <span className="font-mono text-[10px] font-semibold uppercase text-primary">new</span>}
                    </div>
                    <p className="mt-1 text-sm text-foreground/90">{v.title}</p>
                    <p className="mt-1 font-mono text-[11px] text-muted-foreground">
                      {v.fixed_version ? (
                        <>
                          fixed in <span className="text-primary">{v.fixed_version}</span>
                        </>
                      ) : (
                        "no fix released"
                      )}
                      {v.cve_id && v.id !== v.cve_id && <> · {v.id}</>}
                    </p>
                  </div>
                  {internal ? (
                    <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-muted-foreground" />
                  ) : (
                    <ExternalLink className="mt-1 h-4 w-4 shrink-0 text-muted-foreground" />
                  )}
                </>
              );
              const cls = "flex items-start gap-3 px-4 py-3 transition-colors hover:bg-accent/50";
              return (
                <li key={v.id}>
                  {internal ? (
                    <Link href={href} className={cls}>
                      {content}
                    </Link>
                  ) : (
                    <a href={href} target="_blank" rel="noopener noreferrer" className={cls}>
                      {content}
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
