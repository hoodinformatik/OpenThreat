/**
 * Client-side dependency file parsers for /my-stack. Parsing happens in the
 * browser so the raw file never leaves the user's machine; only the
 * resulting name/version list is sent for checking.
 */

export interface ParsedPackage {
  name: string;
  version: string | null;
  ecosystem: string;
  dev: boolean;
  /** false for transitive dependencies coming from a lockfile */
  direct?: boolean;
}

export interface ParseResult {
  format: string;
  packages: ParsedPackage[];
}

export interface SupportedFormat {
  file: string;
  ecosystem: string;
  note: string;
  exact: boolean;
}

/** Shown in the UI. "exact" = pins concrete versions, gives the best results. */
export const SUPPORTED_FORMATS: SupportedFormat[] = [
  { file: "package-lock.json", ecosystem: "npm", note: "incl. transitive deps", exact: true },
  { file: "yarn.lock", ecosystem: "npm", note: "Yarn v1 and Berry", exact: true },
  { file: "pnpm-lock.yaml", ecosystem: "npm", note: "", exact: true },
  { file: "package.json", ecosystem: "npm", note: "uses the lowest allowed version", exact: false },
  { file: "requirements.txt", ecosystem: "PyPI", note: "", exact: false },
  { file: "poetry.lock / uv.lock", ecosystem: "PyPI", note: "", exact: true },
  { file: "Pipfile / pyproject.toml", ecosystem: "PyPI", note: "", exact: false },
  { file: "go.mod", ecosystem: "Go", note: "", exact: true },
  { file: "Cargo.lock", ecosystem: "crates.io", note: "", exact: true },
  { file: "Cargo.toml", ecosystem: "crates.io", note: "", exact: false },
  { file: "composer.lock", ecosystem: "Packagist", note: "", exact: true },
  { file: "composer.json", ecosystem: "Packagist", note: "", exact: false },
  { file: "Gemfile.lock", ecosystem: "RubyGems", note: "", exact: true },
  { file: "Gemfile", ecosystem: "RubyGems", note: "", exact: false },
  { file: "pom.xml", ecosystem: "Maven", note: "resolves ${properties}", exact: true },
  { file: "build.gradle(.kts)", ecosystem: "Maven", note: "", exact: true },
  { file: "*.csproj / packages.config", ecosystem: "NuGet", note: "", exact: true },
  { file: "CycloneDX / SPDX SBOM (.json)", ecosystem: "any", note: "via package URLs", exact: true },
];

export const ECOSYSTEMS = [
  { id: "npm", label: "npm" },
  { id: "pypi", label: "PyPI" },
  { id: "go", label: "Go" },
  { id: "cargo", label: "crates.io" },
  { id: "maven", label: "Maven" },
  { id: "packagist", label: "Packagist" },
  { id: "rubygems", label: "RubyGems" },
  { id: "nuget", label: "NuGet" },
];

export function ecosystemLabel(id: string): string {
  return ECOSYSTEMS.find((e) => e.id === id)?.label ?? id;
}

// ---------------------------------------------------------------------------

const lines = (s: string) => s.replace(/\r\n?/g, "\n").split("\n");
const stripQuotes = (s: string) => s.trim().replace(/^['"]|['"]$/g, "");

function pkg(name: string, version: string | null | undefined, ecosystem: string, dev = false, direct = true): ParsedPackage {
  return { name: name.trim(), version: version ? version.trim() : null, ecosystem, dev, direct };
}

/** Collapse duplicates, keeping the first (direct beats transitive). */
function dedupe(list: ParsedPackage[]): ParsedPackage[] {
  const seen = new Map<string, ParsedPackage>();
  for (const p of list) {
    if (!p.name) continue;
    const key = `${p.ecosystem}|${p.name.toLowerCase()}|${p.version ?? ""}`;
    const prev = seen.get(key);
    if (!prev) seen.set(key, p);
    else if (p.direct && !prev.direct) seen.set(key, { ...prev, direct: true, dev: prev.dev && p.dev });
  }
  return Array.from(seen.values());
}

// --- npm -------------------------------------------------------------------

function parsePackageJson(text: string): ParsedPackage[] {
  const json = JSON.parse(text);
  const out: ParsedPackage[] = [];
  for (const [section, dev] of [
    ["dependencies", false],
    ["devDependencies", true],
    ["optionalDependencies", false],
    ["peerDependencies", false],
  ] as const) {
    for (const [name, spec] of Object.entries<string>(json[section] || {})) {
      if (typeof spec !== "string" || /^(file:|link:|workspace:|git|https?:|github:)/.test(spec)) continue;
      // "npm:real-name@^1.0.0" aliases
      const alias = spec.match(/^npm:((?:@[^/]+\/)?[^@]+)@(.+)$/);
      out.push(alias ? pkg(alias[1], alias[2], "npm", dev) : pkg(name, spec, "npm", dev));
    }
  }
  return out;
}

function parsePackageLock(text: string): ParsedPackage[] {
  const json = JSON.parse(text);
  const out: ParsedPackage[] = [];
  const root = json.packages?.[""] ?? {};
  const directNames = new Set([
    ...Object.keys(root.dependencies || {}),
    ...Object.keys(root.devDependencies || {}),
    ...Object.keys(root.optionalDependencies || {}),
  ]);

  if (json.packages) {
    // lockfile v2/v3
    for (const [path, info] of Object.entries<any>(json.packages)) {
      if (!path || !info?.version || info.link) continue;
      const name = info.name || path.slice(path.lastIndexOf("node_modules/") + "node_modules/".length);
      const direct = path === `node_modules/${name}` && (directNames.size === 0 || directNames.has(name));
      out.push(pkg(name, info.version, "npm", !!info.dev, direct));
    }
  } else if (json.dependencies) {
    // lockfile v1: nested tree
    const walk = (deps: Record<string, any>, depth: number) => {
      for (const [name, info] of Object.entries<any>(deps)) {
        if (info?.version && !String(info.version).startsWith("file:")) {
          out.push(pkg(name, info.version, "npm", !!info.dev, depth === 0));
        }
        if (info?.dependencies) walk(info.dependencies, depth + 1);
      }
    };
    walk(json.dependencies, 0);
  }
  return out;
}

function parseYarnLock(text: string): ParsedPackage[] {
  const out: ParsedPackage[] = [];
  let current: string | null = null;
  for (const line of lines(text)) {
    if (!line.trim() || line.startsWith("#")) continue;
    if (!line.startsWith(" ") && line.trimEnd().endsWith(":")) {
      // "lodash@^4.17.0, lodash@^4.17.21:"  or  "@babel/core@npm:^7.0.0":
      const first = stripQuotes(line.trimEnd().slice(0, -1).split(",")[0]);
      const at = first.lastIndexOf("@");
      current = at > 0 ? first.slice(0, at) : null;
      if (current === "__metadata") current = null;
      continue;
    }
    const m = line.match(/^\s+version:?\s+"?([^"\s]+)"?/);
    if (m && current) {
      out.push(pkg(current, m[1], "npm", false, false));
      current = null;
    }
  }
  return out;
}

function parsePnpmLock(text: string): ParsedPackage[] {
  const out: ParsedPackage[] = [];
  let inPackages = false;
  for (const line of lines(text)) {
    if (/^\S/.test(line)) {
      inPackages = /^(packages|snapshots):/.test(line);
      continue;
    }
    if (!inPackages) continue;
    // "  /lodash@4.17.21:"  "  '@babel/core@7.24.0':"  "  /lodash/4.17.21:" (v5)
    const m = line.match(/^ {2}['"]?\/?((?:@[^/\s]+\/)?[^@/\s'"(]+)[@/](\d[^:('"\s]*)/);
    if (m) out.push(pkg(m[1], m[2], "npm", false, false));
  }
  return out;
}

// --- Python ----------------------------------------------------------------

/** "requests[socks]>=2.31,<3 ; python_version>'3.8'" -> requests, ">=2.31" */
function parsePep508(spec: string): { name: string; version: string | null } | null {
  const clean = spec.split(";")[0].split("#")[0].trim();
  const m = clean.match(/^([A-Za-z0-9][A-Za-z0-9._-]*)\s*(?:\[[^\]]*\])?\s*(?:\(?\s*((?:===|==|>=|~=|>|<=|<|!=)\s*[^,\s)]+))?/);
  if (!m) return null;
  return { name: m[1], version: m[2] && !m[2].startsWith("<") && !m[2].startsWith("!=") ? m[2].replace(/\s/g, "") : null };
}

function parseRequirements(text: string): ParsedPackage[] {
  const out: ParsedPackage[] = [];
  for (const raw of lines(text)) {
    const line = raw.trim();
    if (!line || line.startsWith("#") || line.startsWith("-") || /^(git\+|https?:|file:|\.)/.test(line)) continue;
    const parsed = parsePep508(line.includes(" @ ") ? line.split(" @ ")[0] : line);
    if (parsed) out.push(pkg(parsed.name, parsed.version, "pypi"));
  }
  return out;
}

/** Minimal TOML section reader: returns [section, key, value] for simple key = value lines. */
function tomlEntries(text: string): { section: string; key: string; value: string }[] {
  const out: { section: string; key: string; value: string }[] = [];
  let section = "";
  let pendingKey: string | null = null;
  let pendingValue = "";
  for (const raw of lines(text)) {
    const line = raw.replace(/\s+#.*$/, "");
    if (pendingKey !== null) {
      pendingValue += " " + line.trim();
      if (/\]\s*$/.test(line.trim())) {
        out.push({ section, key: pendingKey, value: pendingValue.trim() });
        pendingKey = null;
      }
      continue;
    }
    const sec = line.match(/^\s*\[\[?([^\]]+)\]\]?\s*$/);
    if (sec) {
      section = sec[1].trim();
      continue;
    }
    const kv = line.match(/^\s*("?[A-Za-z0-9_.@/-]+"?)\s*=\s*(.*)$/);
    if (kv) {
      const value = kv[2].trim();
      if (value.startsWith("[") && !value.endsWith("]")) {
        pendingKey = stripQuotes(kv[1]);
        pendingValue = value;
      } else {
        out.push({ section, key: stripQuotes(kv[1]), value });
      }
    }
  }
  return out;
}

function tomlVersion(value: string): string | null {
  if (value.startsWith("{")) {
    const m = value.match(/version\s*=\s*["']([^"']+)["']/);
    return m ? m[1] : null;
  }
  const v = stripQuotes(value);
  return v === "*" ? null : v;
}

function tomlStringArray(value: string): string[] {
  return Array.from(value.matchAll(/["']([^"']+)["']/g)).map((m) => m[1]);
}

function parsePipfile(text: string): ParsedPackage[] {
  return tomlEntries(text)
    .filter((e) => e.section === "packages" || e.section === "dev-packages")
    .map((e) => pkg(e.key, tomlVersion(e.value), "pypi", e.section === "dev-packages"));
}

function parsePyproject(text: string): ParsedPackage[] {
  const out: ParsedPackage[] = [];
  for (const e of tomlEntries(text)) {
    if (e.section === "project" && e.key === "dependencies") {
      for (const spec of tomlStringArray(e.value)) {
        const p = parsePep508(spec);
        if (p) out.push(pkg(p.name, p.version, "pypi"));
      }
    } else if (e.section === "project.optional-dependencies" || e.section === "dependency-groups") {
      for (const spec of tomlStringArray(e.value)) {
        const p = parsePep508(spec);
        if (p) out.push(pkg(p.name, p.version, "pypi", true));
      }
    } else if (/^tool\.poetry\.(dependencies|dev-dependencies|group\.[^.]+\.dependencies)$/.test(e.section)) {
      if (e.key === "python") continue;
      out.push(pkg(e.key, tomlVersion(e.value), "pypi", e.section !== "tool.poetry.dependencies"));
    }
  }
  return out;
}

/** poetry.lock, uv.lock and Cargo.lock all use [[package]] name/version blocks. */
function parsePackageBlocks(text: string, ecosystem: string): ParsedPackage[] {
  const out: ParsedPackage[] = [];
  let name: string | null = null;
  for (const raw of lines(text)) {
    const line = raw.trim();
    if (line === "[[package]]") {
      name = null;
      continue;
    }
    const n = line.match(/^name\s*=\s*"([^"]+)"/);
    if (n) {
      name = n[1];
      continue;
    }
    const v = line.match(/^version\s*=\s*"([^"]+)"/);
    if (v && name) {
      out.push(pkg(name, v[1], ecosystem, false, false));
      name = null;
    }
  }
  return out;
}

// --- Go / Rust -------------------------------------------------------------

function parseGoMod(text: string): ParsedPackage[] {
  const out: ParsedPackage[] = [];
  let inBlock = false;
  for (const raw of lines(text)) {
    const line = raw.trim();
    if (/^require\s*\($/.test(line)) {
      inBlock = true;
      continue;
    }
    if (inBlock && line === ")") {
      inBlock = false;
      continue;
    }
    const m = inBlock ? line.match(/^(\S+)\s+(v\S+)(.*)$/) : line.match(/^require\s+(\S+)\s+(v\S+)(.*)$/);
    if (m) {
      const version = m[2].replace(/\+incompatible$/, "");
      out.push(pkg(m[1], version, "go", false, !m[3].includes("// indirect")));
    }
  }
  return out;
}

function parseCargoToml(text: string): ParsedPackage[] {
  return tomlEntries(text)
    .filter((e) => /(^|\.)(dependencies|dev-dependencies|build-dependencies)$/.test(e.section))
    // local path / git deps aren't published crates
    .filter((e) => !/\b(path|git)\s*=/.test(e.value))
    .map((e) => {
      const renamed = e.value.match(/package\s*=\s*["']([^"']+)["']/);
      return pkg(renamed ? renamed[1] : e.key, tomlVersion(e.value), "cargo", e.section.endsWith("dev-dependencies"));
    });
}

// --- PHP / Ruby ------------------------------------------------------------

function parseComposerJson(text: string): ParsedPackage[] {
  const json = JSON.parse(text);
  const out: ParsedPackage[] = [];
  for (const [section, dev] of [
    ["require", false],
    ["require-dev", true],
  ] as const) {
    for (const [name, spec] of Object.entries<string>(json[section] || {})) {
      if (name === "php" || name.startsWith("ext-") || !name.includes("/")) continue;
      out.push(pkg(name, spec, "packagist", dev));
    }
  }
  return out;
}

function parseComposerLock(text: string): ParsedPackage[] {
  const json = JSON.parse(text);
  const out: ParsedPackage[] = [];
  for (const [section, dev] of [
    ["packages", false],
    ["packages-dev", true],
  ] as const) {
    for (const p of json[section] || []) {
      if (p?.name && p?.version) out.push(pkg(p.name, String(p.version).replace(/^v/, ""), "packagist", dev));
    }
  }
  return out;
}

function parseGemfile(text: string): ParsedPackage[] {
  const out: ParsedPackage[] = [];
  let devGroup = false;
  for (const raw of lines(text)) {
    const line = raw.trim();
    if (/^group\s.*(:development|:test)/.test(line)) devGroup = true;
    if (line === "end") devGroup = false;
    const m = line.match(/^gem\s+['"]([^'"]+)['"](?:\s*,\s*['"]([^'"]+)['"])?/);
    if (m) out.push(pkg(m[1], m[2] ?? null, "rubygems", devGroup));
  }
  return out;
}

function parseGemfileLock(text: string): ParsedPackage[] {
  const out: ParsedPackage[] = [];
  let inSpecs = false;
  for (const line of lines(text)) {
    if (/^ {2}specs:/.test(line)) {
      inSpecs = true;
      continue;
    }
    if (/^\S/.test(line)) inSpecs = false;
    const m = inSpecs && line.match(/^ {4}([^\s(]+) \(([^)-]+)(?:-[^)]+)?\)/);
    if (m) out.push(pkg(m[1], m[2], "rubygems", false, false));
  }
  return out;
}

// --- Java / .NET -----------------------------------------------------------

function parsePom(text: string): ParsedPackage[] {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new Error("pom.xml is not valid XML");
  const props: Record<string, string> = {};
  const propsEl = doc.getElementsByTagName("properties")[0];
  if (propsEl) {
    for (const el of Array.from(propsEl.children)) props[el.tagName] = el.textContent?.trim() ?? "";
  }
  const projectVersion = doc.querySelector("project > version")?.textContent?.trim();
  if (projectVersion) props["project.version"] = projectVersion;
  const resolve = (v: string | null | undefined) =>
    v ? v.replace(/\$\{([^}]+)\}/g, (_, k) => props[k] ?? `\${${k}}`).trim() : null;

  const out: ParsedPackage[] = [];
  for (const dep of Array.from(doc.getElementsByTagName("dependency"))) {
    const child = (tag: string) => Array.from(dep.children).find((c) => c.tagName === tag)?.textContent?.trim();
    const group = resolve(child("groupId"));
    const artifact = resolve(child("artifactId"));
    let version = resolve(child("version"));
    if (!group || !artifact) continue;
    if (version?.includes("${")) version = null;
    // [1.0,2.0) style ranges: use the lower bound
    version = version?.replace(/^[[(]\s*([^,\])]*).*$/, "$1") || version;
    out.push(pkg(`${group}:${artifact}`, version, "maven", child("scope") === "test"));
  }
  return out;
}

function parseGradle(text: string): ParsedPackage[] {
  const out: ParsedPackage[] = [];
  const re =
    /\b(implementation|api|compile|compileOnly|runtimeOnly|annotationProcessor|kapt|testImplementation|testCompile|testRuntimeOnly|classpath)\s*\(?\s*["']([^:"'\s]+):([^:"'\s]+):([^"'\s@]+)["']/g;
  for (const m of Array.from(text.matchAll(re))) {
    if (m[4].includes("$")) continue;
    out.push(pkg(`${m[2]}:${m[3]}`, m[4], "maven", m[1].startsWith("test")));
  }
  return out;
}

function parseNuget(text: string): ParsedPackage[] {
  const out: ParsedPackage[] = [];
  // <PackageReference Include="X" Version="1.2.3" />, <package id="X" version="1.2.3" />
  const re = /<(?:PackageReference|PackageVersion|package)\b[^>]*?(?:Include|id)="([^"]+)"[^>]*?(?:Version|version)="([^"]+)"/g;
  for (const m of Array.from(text.matchAll(re))) out.push(pkg(m[1], m[2].replace(/^\[|\]$/g, ""), "nuget"));
  // Version as child element
  const re2 = /<PackageReference\b[^>]*?Include="([^"]+)"[^>]*?>\s*<Version>([^<]+)<\/Version>/g;
  for (const m of Array.from(text.matchAll(re2))) out.push(pkg(m[1], m[2], "nuget"));
  return out;
}

// --- SBOM ------------------------------------------------------------------

const PURL_TYPES: Record<string, string> = {
  npm: "npm",
  pypi: "pypi",
  gem: "rubygems",
  composer: "packagist",
  maven: "maven",
  golang: "go",
  cargo: "cargo",
  nuget: "nuget",
};

/** pkg:npm/%40scope/name@1.2.3?x=y -> {ecosystem, name, version} */
export function parsePurl(purl: string): ParsedPackage | null {
  const m = purl.match(/^pkg:([^/]+)\/([^@?#]+)(?:@([^?#]+))?/);
  if (!m) return null;
  const ecosystem = PURL_TYPES[m[1].toLowerCase()];
  if (!ecosystem) return null;
  const path = decodeURIComponent(m[2]);
  let name = path;
  if (ecosystem === "maven") name = path.replace("/", ":");
  return pkg(name, m[3] ? decodeURIComponent(m[3]) : null, ecosystem, false, false);
}

function parseSbom(json: any): ParsedPackage[] {
  const purls: string[] = [];
  if (json.bomFormat === "CycloneDX") {
    const walk = (components: any[]) => {
      for (const c of components || []) {
        if (c.purl) purls.push(c.purl);
        if (c.components) walk(c.components);
      }
    };
    walk(json.components);
  } else if (json.spdxVersion) {
    for (const p of json.packages || []) {
      for (const ref of p.externalRefs || []) {
        if (ref.referenceType === "purl" && ref.referenceLocator) purls.push(ref.referenceLocator);
      }
    }
  }
  return purls.map(parsePurl).filter((p): p is ParsedPackage => p !== null);
}

// ---------------------------------------------------------------------------

/**
 * Parse a dependency file. Throws an Error with a user-facing message when
 * the format is unknown or nothing could be read from it.
 */
export function parseDependencyFile(fileName: string, text: string): ParseResult {
  const name = fileName.toLowerCase().split(/[\\/]/).pop() || "";
  let result: ParseResult;

  const run = (format: string, fn: () => ParsedPackage[]): ParseResult => {
    try {
      return { format, packages: fn() };
    } catch (e) {
      throw new Error(`Could not read ${fileName}: ${e instanceof Error ? e.message : "invalid file"}`);
    }
  };

  if (name === "package-lock.json" || name === "npm-shrinkwrap.json") result = run("package-lock.json", () => parsePackageLock(text));
  else if (name === "yarn.lock") result = run("yarn.lock", () => parseYarnLock(text));
  else if (name === "pnpm-lock.yaml") result = run("pnpm-lock.yaml", () => parsePnpmLock(text));
  else if (name === "composer.lock") result = run("composer.lock", () => parseComposerLock(text));
  else if (name === "composer.json") result = run("composer.json", () => parseComposerJson(text));
  else if (name === "poetry.lock" || name === "uv.lock" || name === "pdm.lock") result = run(name, () => parsePackageBlocks(text, "pypi"));
  else if (name === "cargo.lock") result = run("Cargo.lock", () => parsePackageBlocks(text, "cargo"));
  else if (name === "cargo.toml") result = run("Cargo.toml", () => parseCargoToml(text));
  else if (name === "pipfile") result = run("Pipfile", () => parsePipfile(text));
  else if (name === "pyproject.toml") result = run("pyproject.toml", () => parsePyproject(text));
  else if (name === "go.mod") result = run("go.mod", () => parseGoMod(text));
  else if (name === "gemfile.lock") result = run("Gemfile.lock", () => parseGemfileLock(text));
  else if (name === "gemfile" || name.endsWith(".gemfile")) result = run("Gemfile", () => parseGemfile(text));
  else if (name === "pom.xml" || name.endsWith(".pom")) result = run("pom.xml", () => parsePom(text));
  else if (name.endsWith(".gradle") || name.endsWith(".gradle.kts")) result = run("build.gradle", () => parseGradle(text));
  else if (name.endsWith(".csproj") || name.endsWith(".fsproj") || name.endsWith(".vbproj") || name === "packages.config" || name === "directory.packages.props")
    result = run("NuGet", () => parseNuget(text));
  else if (name.endsWith(".json")) {
    let json: any;
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error(`${fileName} is not valid JSON`);
    }
    if (json.bomFormat === "CycloneDX" || json.spdxVersion) result = run(json.spdxVersion ? "SPDX SBOM" : "CycloneDX SBOM", () => parseSbom(json));
    else if (json.lockfileVersion) result = run("package-lock.json", () => parsePackageLock(text));
    else if (json.dependencies || json.devDependencies) result = run("package.json", () => parsePackageJson(text));
    else if (json.require || json["require-dev"]) result = run("composer.json", () => parseComposerJson(text));
    else throw new Error(`Don't know how to read ${fileName}. See the list of supported files.`);
  } else if (name.endsWith(".txt") || name.endsWith(".in")) result = run("requirements.txt", () => parseRequirements(text));
  else throw new Error(`Unsupported file: ${fileName}. See the list of supported files.`);

  result.packages = dedupe(result.packages);
  if (result.packages.length === 0) {
    throw new Error(`No dependencies found in ${fileName}.`);
  }
  return result;
}
