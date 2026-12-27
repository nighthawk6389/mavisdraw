/**
 * Repository → architecture model.
 *
 * Works from a file list plus the contents of manifests and configuration
 * (build files in every common ecosystem, docker-compose, Kubernetes
 * manifests, Helm charts, Terraform, example .env files, Spring configuration, and the
 * repo's own topology rules), so it can run on a GitHub tree or a local
 * folder. Source code is read only in services that use a message broker, and
 * only for the names of their topics and queues (`sources.ts`). It finds the
 * deployable services and shared libraries, and what each talks to: the
 * databases it opens, the caches it uses, the topics and queues it publishes
 * to or consumes, and the other services it calls. What counts as a database, cache or broker comes from
 * topology rules (`rules.ts`): a built-in pack, plus the repository's own in
 * `.mavisdraw/topology.yml` for in-house technology.
 */
import {
  BUILTIN_RULES,
  isIgnored,
  isInternalPackage,
  isRulesFile,
  mergeRules,
  parseRules,
  technologyForEnv,
  technologyForImage,
  technologyForPackage,
  technologyForScheme,
  matchWildcard,
  type TechnologyRule,
  type TopologyRules,
} from './rules.js';
import { dependenciesIn, groupIn, isDependencyFile, nameIn } from './ecosystems.js';
import {
  channelsIn,
  isServiceSource,
  MAX_SOURCE_CHARS,
  MAX_SOURCE_FILES,
  MESSAGING_PATH,
  readSource,
  SOURCE_BROKERS,
  type SourceFacts,
} from './sources.js';
import { helmWorkloads, isChartFile, isHelmFile } from './helm.js';
import { EVERYTHING, shortened } from './unread.js';
import { isTerraformFile, terraformWorkloads } from './terraform.js';
import { apisIn, frameworkOf, isSchemaFile, tablesIn, type RepoApi } from './describe.js';
import {
  composeWorkloads,
  databaseIn,
  dotenvPairs,
  hostsIn,
  manifestWorkloads,
  springPairs,
  type EnvPairs,
  type Workload,
} from './wiring.js';

export interface RepoSnapshot {
  /** Repository (or folder) name. */
  name: string;
  /** Every file path, posix, relative to the repo root. */
  files: string[];
  /** Contents of a file, when available (manifests, and what sourcesToRead lists). */
  read: (path: string) => string | undefined;
  /** Source files to read besides its own selection, where they matter (a pull request's). */
  alsoRead?: string[];
  /** The list of files itself is cut short. */
  partial?: boolean;
  /** Who owns it (the GitHub organization or user), when known: their libraries are in-house. */
  owner?: string;
}

/**
 * Something the analyzer saw but couldn't explain, where an investigation
 * starts: an in-house library no rule knows, an image nothing says what it
 * is, a setting pointing at a host that's none of ours, a service with no
 * connections at all.
 */
export interface RepoLead {
  kind: 'library' | 'image' | 'address' | 'unconnected';
  /** The component it's about (its id), if any. */
  component: string | null;
  /** The library, the image, the setting's name, or the component's name. */
  subject: string;
  /** Where it was seen: a file, or "file: SETTING". */
  where: string;
  /** For an address: the host it points at (never the whole value). */
  host?: string;
  /** For an address: the image that host runs, when a compose or Kubernetes service says. */
  image?: string;
}

export type ComponentKind = 'app' | 'library';
export type ResourceKind = 'datastore' | 'cache' | 'queue' | 'external';

/** How a component uses what it's linked to. */
export type LinkHow = 'reads-writes' | 'caches' | 'publishes' | 'consumes' | 'uses' | 'calls';

export interface RepoLink {
  /** A resource id, or (for `calls`) another component's id. */
  to: string;
  how: LinkHow;
  /** Where it was found, by file and setting or library name (never a value). */
  evidence: string[];
}

export interface RepoComponent {
  /** Stable id: the component's path ('.' for the repo root). */
  id: string;
  name: string;
  path: string;
  kind: ComponentKind;
  description: string | null;
  /** Main folders inside it, with how many files each has (for its nested level). */
  modules: Array<{ name: string; files: number }>;
  /** Other components it depends on (ids): libraries it imports, services it calls. */
  dependsOn: string[];
  /** Resources it uses (ids). */
  uses: string[];
  /** What it uses and how, with the evidence (absent in models made before links). */
  links?: RepoLink[];
  /** In a map of several repositories: the repository it's in ("owner/name"). */
  repo?: string;
  /** The framework it's built on ("Fastify", "Spring Boot"), from its dependencies. */
  framework?: string;
  /** What it offers, from OpenAPI specs, .proto files and GraphQL schemas in its folder. */
  apis?: RepoApi[];
  /** Its tables, from migrations, schema dumps, Prisma and schema.rb in its folder. */
  tables?: string[];
  /**
   * Some of its code that could name topics or queues wasn't read (too many
   * files, one GitHub didn't give, or the repository asks for none to be):
   * one that isn't in `uses` may still be in the code.
   */
  unread?: boolean;
  /**
   * Settings ("file: NAME") for a host nothing that was read explains. Only
   * kept when something wasn't (see RepoModel.unread).
   */
  unexplained?: string[];
}

export interface RepoResource {
  id: string;
  name: string;
  kind: ResourceKind;
  /** For a database, topic or queue: the technology it's on ("PostgreSQL"). */
  technology?: string;
  /** What it is on that technology. */
  detail?: 'database' | 'topic' | 'queue';
  /** The technology's own resource id ("postgres"). */
  on?: string;
}

export interface RepoModel {
  name: string;
  components: RepoComponent[];
  resources: RepoResource[];
  /** What other repositories can know this one by (maps of several repositories). */
  provides?: RepoInterface;
  /** What it points at but doesn't explain: perhaps another repository's. */
  refers?: RepoReferences;
  /** Build and deployment files that weren't read, when some weren't (see unread.ts). */
  unread?: string[];
}

/** The names a repository's components go by, outside it. */
export interface RepoInterface {
  /** Libraries and modules they publish ("@acme/ledger-client", "com.acme:ledger"). */
  packages: Array<{ name: string; component: string }>;
  /** Host names its services answer to (compose services, Kubernetes workloads and Services). */
  hosts: Array<{ name: string; component: string }>;
  /** Images its services are built as (compose `build` with `image`, without the tag). */
  images: Array<{ name: string; component: string }>;
}

/** Hosts and in-house libraries a repository's components use that it doesn't explain. */
export interface RepoReferences {
  hosts: Array<{ host: string; component: string; setting: string; where: string; image?: string }>;
  packages: Array<{ name: string; component: string; where: string }>;
}

/** Example .env files (never `.env` itself: that's where secrets live). */
const DOTENV_EXAMPLE = /^\.env\.(example|sample|template|dist|defaults)$/;
/** Folders whose YAML files are Kubernetes manifests. */
const KUBERNETES_DIR =
  /(^|\/)(k8s|kubernetes|kube|deploy|deployment|deployments|manifests|kustomize|overlays|base)\//;
const SPRING_CONFIG =
  /(^|\/)(src\/main\/resources|config)\/application([-.][\w-]+)?\.(ya?ml|properties)$/;

const isCompose = (path: string) =>
  /^(docker-)?compose(\.[\w-]+)?\.ya?ml$/.test(path.split('/').pop() ?? '');
const isKubernetes = (path: string) =>
  KUBERNETES_DIR.test(path) &&
  /\.ya?ml$/.test(path) &&
  !isCompose(path) &&
  !isHelmFile(path) &&
  !/(^|\/)charts?\//.test(path);
const isSpringConfig = (path: string) => SPRING_CONFIG.test(path);

/** Files the analyzer reads (callers fetch only these). */
export function isManifest(path: string): boolean {
  const base = path.split('/').pop() ?? '';
  return (
    base === 'package.json' ||
    base === 'pnpm-workspace.yaml' ||
    isDependencyFile(base) ||
    isCompose(path) ||
    DOTENV_EXAMPLE.test(base) ||
    isKubernetes(path) ||
    isHelmFile(path) ||
    isTerraformFile(path) ||
    isSpringConfig(path) ||
    isRulesFile(path)
  );
}

/**
 * Manifests in the order to read them when there are too many: what says
 * which services there are first, shallow before deep (a repository's many
 * chart templates don't crowd out its build files).
 */
export function manifestsInOrder(paths: string[]): string[] {
  return paths
    .filter(isManifest)
    .map((path) => ({
      path,
      late: (isHelmFile(path) && !isChartFile(path)) || isTerraformFile(path) ? 1 : 0,
      depth: path.split('/').length,
    }))
    .sort((a, b) => a.late - b.late || a.depth - b.depth)
    .map((m) => m.path);
}

const IGNORED_DIR =
  /(^|\/)(node_modules|\.git|dist|build|out|coverage|vendor|target|\.next|\.turbo|__pycache__|\.venv)(\/|$)/;
const TEST_DIR = /(^|\/)(e2e|e2e-[\w-]+|__tests__|tests?|fixtures|examples?|docs?)(\/|$)/;

/** Paths worth looking at (no dependencies, build output or test fixtures). */
export function isRelevantPath(path: string): boolean {
  return !IGNORED_DIR.test(path);
}

const dirOf = (path: string) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '.');
/** In a folder of tests, fixtures or examples (its name aside): not part of what runs. */
const inTests = (path: string) => path.includes('/') && TEST_DIR.test(`${dirOf(path)}/`);
const baseName = (path: string) => (path === '.' ? '' : path.split('/').pop()!);

// ── Manifest readers ───────────────────────────────────────────────────

interface PackageJson {
  name?: string;
  description?: string;
  private?: boolean;
  workspaces?: string[] | { packages?: string[] };
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

function parseJson<T>(text: string | undefined): T | null {
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

/** `name = "…"` in Cargo.toml's [package] section, without a backtracking regex. */
function cargoPackageName(text: string): string | undefined {
  let inPackage = false;
  for (const raw of text.split('\n')) {
    if (raw.length > MAX_LINE_CHARS) continue;
    const line = raw.trim();
    if (line.startsWith('[')) {
      inPackage = line === '[package]';
      continue;
    }
    if (!inPackage) continue;
    const m = /^name[ \t]*=[ \t]*"([^"]+)"/.exec(line);
    if (m) return m[1];
  }
  return undefined;
}

/** A docker-compose file's services: image, build context and depends_on. */
export function parseCompose(
  text: string,
): Array<{ name: string; image: string | null; build: string | null; dependsOn: string[] }> {
  return composeWorkloads(text, '').map(({ name, image, build, dependsOn }) => ({
    name,
    image,
    build,
    dependsOn,
  }));
}

/** Directories (relative to `root`) that hold source, with their file counts. */
function modulesOf(files: string[], root: string): Array<{ name: string; files: number }> {
  const prefix = root === '.' ? '' : `${root}/`;
  const inside = files.filter(
    (f) => f.startsWith(prefix) && !TEST_DIR.test(f.slice(prefix.length)),
  );
  const hasSrc = inside.some((f) => f.startsWith(`${prefix}src/`));
  const base = hasSrc ? `${prefix}src/` : prefix;
  const counts = new Map<string, number>();
  for (const f of inside) {
    if (!f.startsWith(base)) continue;
    const rest = f.slice(base.length);
    const slash = rest.indexOf('/');
    if (slash <= 0) continue;
    const dir = rest.slice(0, slash);
    if (dir.startsWith('.')) continue;
    counts.set(dir, (counts.get(dir) ?? 0) + 1);
  }
  return Array.from(counts, ([name, n]) => ({ name, files: n }))
    .sort((a, b) => b.files - a.files || a.name.localeCompare(b.name))
    .slice(0, 8);
}

function displayName(pkgName: string | undefined, path: string, repoName: string): string {
  if (pkgName) return pkgName.replace(/^@[^/]+\//, '');
  return path === '.' ? repoName : baseName(path);
}

function kindOf(path: string, pkg: PackageJson | null, files: Set<string>): ComponentKind {
  if (/^(packages|libs?|shared|modules)\//.test(path)) return 'library';
  if (/^(apps|services|servers?|web|api|cmd)\b/.test(path)) return 'app';
  const prefix = path === '.' ? '' : `${path}/`;
  if (files.has(`${prefix}Dockerfile`)) return 'app';
  const scripts = pkg?.scripts ?? {};
  if (scripts.start || scripts.dev || scripts.serve) return 'app';
  return 'library';
}

/**
 * Manifests are small; anything bigger is not one worth reading (and the
 * analyzer runs on files from pull requests, so input sizes must be bounded).
 */
export const MAX_MANIFEST_CHARS = 256 * 1024;
const MAX_LINE_CHARS = 4000;

/** A manifest's text, or undefined when missing or too big to be a real one. */
function readManifest(snapshot: RepoSnapshot, path: string): string | undefined {
  const text = snapshot.read(path);
  return text !== undefined && text.length <= MAX_MANIFEST_CHARS ? text : undefined;
}

/** How a component uses a technology when nothing says more. */
const DEFAULT_HOW: Record<ResourceKind, LinkHow> = {
  datastore: 'reads-writes',
  cache: 'caches',
  queue: 'uses',
  external: 'calls',
};

/** Brokers whose named channels are topics (the rest: queues). */
const TOPIC_BROKERS = new Set(['kafka', 'sns', 'pulsar', 'nats', 'pubsub', 'kinesis']);

const PUBLISHING = new Set([
  'PUBLISH',
  'PUBLISHER',
  'PRODUCE',
  'PRODUCER',
  'OUT',
  'OUTPUT',
  'OUTBOUND',
  'SEND',
  'SENDER',
  'EMIT',
  'DEST',
  'DESTINATION',
  'SINK',
]);
const CONSUMING = new Set([
  'CONSUME',
  'CONSUMER',
  'SUBSCRIBE',
  'SUBSCRIBER',
  'SUBSCRIPTION',
  'LISTEN',
  'LISTENER',
  'IN',
  'INPUT',
  'INBOUND',
  'SOURCE',
  'RECEIVE',
  'RECEIVER',
  'WORKER',
]);

/** Publishing or consuming, from the setting's name (`ORDERS_PRODUCER_TOPIC`). */
function directionOf(setting: string): LinkHow {
  const words = setting.toUpperCase().split(/[^A-Z]+/);
  if (words.some((w) => PUBLISHING.has(w))) return 'publishes';
  if (words.some((w) => CONSUMING.has(w))) return 'consumes';
  return 'uses';
}

/** A plausible topic or queue name (not a URL, a number or a sentence). */
const isChannelName = (value: string) =>
  /^[A-Za-z][A-Za-z0-9._:/-]{0,119}$/.test(value) && !value.includes('://');

/**
 * What's wrong with a repository's `.mavisdraw/topology.yml` (rules it had
 * to skip), so whoever wrote it finds out. Empty when it has none.
 */
export function rulesProblems(snapshot: RepoSnapshot): string[] {
  const rulesPath = snapshot.files.find(isRulesFile);
  if (!rulesPath) return [];
  return parseRules(readManifest(snapshot, rulesPath) ?? '').problems.map((p) =>
    p.startsWith(rulesPath) ? p : `${rulesPath}: ${p}`,
  );
}

/** Interfaces and tables kept per component. */
const MAX_APIS = 20;
const MAX_TABLES = 200;

/** Leads of one investigation at most (the first of each kind come first). */
const MAX_LEADS = 60;
const LEAD_ORDER: RepoLead['kind'][] = ['library', 'address', 'image', 'unconnected'];

/** Hosts that are never another service: this machine, an IP address. */
const isLocalOrIp = (host: string) =>
  host === 'localhost' || host === '0.0.0.0' || /^[\d.]+$/.test(host) || host.includes(':');

/** Build the architecture model of a repository. */
export function analyzeRepo(snapshot: RepoSnapshot): RepoModel {
  return analyzeRepoWithLeads(snapshot).model;
}

/**
 * The source files to read before analyzing a repository, once its manifests
 * can be: those that could name the topics and queues its services use.
 * Everyone who analyzes a repository reads these same files, so that a map, a
 * check and a pull request see the same things.
 */
export function sourcesToRead(snapshot: RepoSnapshot): string[] {
  return analyzeRepoWithLeads(snapshot).sources;
}

/**
 * A snapshot with the source files it needs, given one with its manifests
 * (`fetch` returns what it can: a file that's missing isn't counted as read).
 */
export async function withSources(
  snapshot: RepoSnapshot,
  fetch: (paths: string[]) => Promise<ReadonlyMap<string, string>>,
): Promise<RepoSnapshot> {
  const wanted = sourcesToRead(snapshot);
  if (wanted.length === 0) return snapshot;
  const sources = await fetch(wanted);
  return { ...snapshot, read: (p) => snapshot.read(p) ?? sources.get(p) };
}

/** The model, and what the analyzer couldn't explain (for an investigation). */
export function analyzeRepoWithLeads(snapshot: RepoSnapshot): {
  model: RepoModel;
  leads: RepoLead[];
  /** The source files it reads (see sourcesToRead). */
  sources: string[];
} {
  // ── The repository's own topology rules on top of the built-in ones
  const rulesPath = snapshot.files.find(isRulesFile);
  const repoRules = rulesPath ? parseRules(readManifest(snapshot, rulesPath) ?? '').rules : null;
  const rules: TopologyRules = repoRules ? mergeRules(BUILTIN_RULES, repoRules) : BUILTIN_RULES;

  const files = snapshot.files.filter((f) => isRelevantPath(f) && !isIgnored(rules, f));
  const fileSet = new Set(files);

  // ── Components: every package/build manifest outside tests and build output
  type Found = {
    path: string;
    pkg: PackageJson | null;
    goModule?: string;
    cargoName?: string;
    buildName?: string;
    declared?: { name?: string; kind?: ComponentKind };
    /** Its build files (for its dependencies). */
    buildFiles: string[];
  };
  const found = new Map<string, Found>();
  const entry = (dir: string): Found => {
    let f = found.get(dir);
    if (!f) {
      f = { path: dir, pkg: null, buildFiles: [] };
      found.set(dir, f);
    }
    return f;
  };
  for (const f of files) {
    const base = f.split('/').pop()!;
    const dir = dirOf(f);
    if (inTests(f)) continue;
    if (dir.split('/').length > 4) continue;
    if (base === 'package.json') {
      const c = entry(dir);
      c.pkg = parseJson<PackageJson>(readManifest(snapshot, f));
      c.buildFiles.push(f);
    } else if (base === 'go.mod') {
      const text = readManifest(snapshot, f) ?? '';
      const c = entry(dir);
      c.goModule = /^module[ \t]+(\S+)/m.exec(text)?.[1];
      c.buildFiles.push(f);
    } else if (base === 'Cargo.toml') {
      const name = cargoPackageName(readManifest(snapshot, f) ?? '');
      if (name || found.has(dir)) {
        const c = entry(dir);
        c.cargoName = name;
        c.buildFiles.push(f);
      }
    } else if (base === 'pyproject.toml') {
      const name = /^[ \t]*name[ \t]*=[ \t]*"([^"\n]+)"/m.exec(
        readManifest(snapshot, f) ?? '',
      )?.[1];
      const c = entry(dir);
      if (name && !c.pkg) c.pkg = { name };
      c.buildFiles.push(f);
    } else if (isDependencyFile(base)) {
      // requirements.txt, pom.xml, build.gradle, *.csproj
      const c = entry(dir);
      c.buildName ??= nameIn(base, readManifest(snapshot, f) ?? '');
      c.buildFiles.push(f);
    }
  }
  // Components the repository declares (no manifest the analyzer reads)
  for (const declared of rules.components) {
    entry(declared.path).declared = { name: declared.name, kind: declared.kind };
  }

  // A workspace root (npm/yarn/pnpm workspaces, a parent pom) is a container, not a component
  const root = found.get('.');
  const rootIsWorkspace =
    !!root?.pkg?.workspaces || fileSet.has('pnpm-workspace.yaml') || (found.size > 1 && !!root);
  if (root && rootIsWorkspace && found.size > 1 && !root.declared) found.delete('.');

  const byPackageName = new Map<string, string>();
  for (const c of found.values()) {
    if (c.pkg?.name) byPackageName.set(c.pkg.name, c.path);
    if (c.goModule) byPackageName.set(c.goModule, c.path);
    if (c.cargoName) byPackageName.set(c.cargoName, c.path);
  }

  // ── Leads: what the analyzer sees but can't explain
  const leads = new Map<string, RepoLead>();
  const lead = (l: RepoLead) => {
    const key = `${l.kind}|${l.component}|${l.subject}`;
    if (!leads.has(key)) leads.set(key, l);
  };
  // Whose libraries are in-house: the owner's, and those sharing a scope,
  // module path or Maven group with the repository's own
  const owner = snapshot.owner?.toLowerCase();
  const ownScopes = new Set<string>();
  const ownModulePrefixes = new Set<string>();
  const ownGroups = new Set<string>();
  for (const c of found.values()) {
    const scope = /^(@[^/]+)\//.exec(c.pkg?.name ?? '')?.[1];
    if (scope) ownScopes.add(scope.toLowerCase());
    if (c.goModule)
      ownModulePrefixes.add(c.goModule.split('/').slice(0, 2).join('/').toLowerCase());
    for (const file of c.buildFiles) {
      if (!file.endsWith('pom.xml')) continue;
      const group = groupIn(readManifest(snapshot, file) ?? '');
      if (group) ownGroups.add(group.split('.').slice(0, 2).join('.').toLowerCase());
    }
  }
  const inHouse = (dep: string): boolean => {
    const d = dep.toLowerCase();
    if (isInternalPackage(rules, dep)) return true;
    const scope = /^(@[^/]+)\//.exec(d)?.[1];
    if (scope) return ownScopes.has(scope) || (!!owner && scope === `@${owner}`);
    if (d.includes(':')) {
      // Maven "group:artifact"
      const group = d.split(':')[0];
      return (
        Array.from(ownGroups).some((g) => group === g || group.startsWith(`${g}.`)) ||
        (!!owner && group.split('.').includes(owner))
      );
    }
    if (d.includes('/')) {
      // A Go module path
      const prefix = d.split('/').slice(0, 2).join('/');
      return ownModulePrefixes.has(prefix) || (!!owner && d.split('/')[1] === owner);
    }
    return (
      !!owner &&
      (d.startsWith(`${owner}-`) || d.startsWith(`${owner}_`) || d.startsWith(`${owner}.`))
    );
  };
  /** An image from a private registry, or the owner's own on a public one. */
  const privateImage = (image: string) => {
    const first = image.split('/')[0].toLowerCase();
    return (
      (image.includes('/') && (first.includes('.') || first.includes(':'))) ||
      (!!owner && first === owner)
    );
  };

  // ── Links: what each component uses, how, and the evidence
  const resources = new Map<string, RepoResource>();
  const links = new Map<string, Map<string, RepoLink>>(); // component → `${how} ${to}` → link
  const deps = new Map<string, Set<string>>();
  const link = (from: string, to: string, how: LinkHow, evidence: string) => {
    let mine = links.get(from);
    if (!mine) links.set(from, (mine = new Map()));
    const key = `${how} ${to}`;
    const existing = mine.get(key);
    if (existing) {
      if (existing.evidence.length < 5 && !existing.evidence.includes(evidence)) {
        existing.evidence.push(evidence);
      }
    } else {
      mine.set(key, { to, how, evidence: [evidence] });
    }
  };
  const technology = (t: TechnologyRule): string => {
    if (!resources.has(t.id)) resources.set(t.id, { id: t.id, name: t.name, kind: t.kind });
    return t.id;
  };
  const channel = (t: TechnologyRule, name: string, detail: 'database' | 'topic' | 'queue') => {
    const id = `${t.id}/${name}`;
    if (!resources.has(id)) {
      resources.set(id, {
        id,
        name,
        kind: detail === 'database' ? 'datastore' : 'queue',
        technology: t.name,
        detail,
        on: t.id,
      });
    }
    return id;
  };

  const components: RepoComponent[] = [];
  const provides: RepoInterface = { packages: [], hosts: [], images: [] };
  /** Every library each component depends on (for its framework). */
  const libraries = new Map<string, string[]>();
  for (const c of found.values()) {
    const internal = new Set<string>();
    deps.set(c.path, internal);
    const pkg = c.pkg;
    const workspaceDev = Object.entries(pkg?.devDependencies ?? {})
      .filter(([, v]) => v.startsWith('workspace:'))
      .map(([k]) => k);
    for (const file of c.buildFiles) {
      const base = file.split('/').pop()!;
      const names = dependenciesIn(base, readManifest(snapshot, file) ?? '');
      libraries.set(c.path, [...(libraries.get(c.path) ?? []), ...names]);
      if (base === 'package.json') names.push(...workspaceDev);
      for (const dep of names) {
        const internalPath = byPackageName.get(dep);
        if (internalPath && internalPath !== c.path) {
          internal.add(internalPath);
          continue;
        }
        const t = technologyForPackage(rules, dep);
        if (t) link(c.path, technology(t), DEFAULT_HOW[t.kind], `${file}: ${dep}`);
        else if (inHouse(dep))
          lead({ kind: 'library', component: c.path, subject: dep, where: file });
      }
    }
    // Go: internal modules this one requires
    if (c.goModule) {
      const text = readManifest(snapshot, c.path === '.' ? 'go.mod' : `${c.path}/go.mod`) ?? '';
      for (const [mod, path] of byPackageName) {
        if (
          path !== c.path &&
          new RegExp(`\\b${mod.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(text)
        ) {
          internal.add(path);
        }
      }
    }
    // The names it's published under, for other repositories to depend on
    const published = new Set([pkg?.name, c.goModule, c.cargoName].filter((n): n is string => !!n));
    for (const file of c.buildFiles.filter((f) => f.endsWith('pom.xml'))) {
      const text = readManifest(snapshot, file) ?? '';
      const group = groupIn(text);
      const artifact = nameIn('pom.xml', text);
      if (group && artifact) published.add(`${group}:${artifact}`.toLowerCase());
    }
    for (const name of published) provides.packages.push({ name, component: c.path });
    components.push({
      id: c.path,
      name:
        c.declared?.name ??
        displayName(
          pkg?.name ?? c.cargoName ?? c.buildName ?? c.goModule?.split('/').pop(),
          c.path,
          snapshot.name,
        ),
      path: c.path,
      kind: c.declared?.kind ?? kindOf(c.path, pkg, fileSet),
      description: pkg?.description?.trim() || null,
      modules: modulesOf(files, c.path),
      dependsOn: [],
      uses: [],
    });
  }

  // ── Running services: docker-compose and Kubernetes, and which component each is
  const workloads: Workload[] = [];
  /** Kubernetes manifests by folder: they're applied together. */
  const manifestsIn = new Map<string, Array<{ text: string; file: string }>>();
  const chartDirs = files.filter(isChartFile).map(dirOf);
  const inChart = (f: string) => chartDirs.some((d) => d === '.' || f.startsWith(`${d}/`));
  for (const f of files) {
    if (inTests(f)) continue;
    if (isCompose(f)) {
      for (const w of composeWorkloads(readManifest(snapshot, f) ?? '', f)) {
        workloads.push({ ...w, build: w.build ? normalizePath(dirOf(f), w.build) : null });
      }
    } else if (isKubernetes(f) && !inChart(f)) {
      const text = readManifest(snapshot, f) ?? '';
      manifestsIn.set(dirOf(f), [...(manifestsIn.get(dirOf(f)) ?? []), { text, file: f }]);
    }
  }
  for (const manifests of manifestsIn.values()) workloads.push(...manifestWorkloads(manifests));
  const helm = helmWorkloads(
    files.filter((f) => isHelmFile(f) && !inTests(f)),
    (f) => readManifest(snapshot, f),
    (image) => technologyForImage(rules, image) !== null,
  );
  workloads.push(...helm.workloads);
  const terraform = terraformWorkloads(
    files.filter((f) => isTerraformFile(f) && !inTests(f)),
    (f) => readManifest(snapshot, f),
  );
  workloads.push(...terraform.workloads);
  for (const id of terraform.technologies) {
    const t = rules.technologies.find((r) => r.id === id);
    if (t) technology(t);
  }
  const componentOf = (w: Workload): RepoComponent | undefined => {
    // The deepest folder its code is in
    const { source } = w;
    const home =
      source &&
      components
        .filter((c) => c.path === source || source.startsWith(`${c.path}/`))
        .sort((a, b) => b.path.length - a.path.length)[0];
    if (home) return home;
    if (w.build) {
      const ctx = w.build;
      return (
        components.find((c) => c.path === ctx) ??
        components.find(
          (c) => ctx !== '.' && (c.path.startsWith(`${ctx}/`) || ctx.startsWith(`${c.path}/`)),
        )
      );
    }
    // By name: the workload, or its image's last segment ("acme/orders:1.2" → "orders")
    const imageName = w.image
      ?.replace(/[:@].*$/, '')
      .split('/')
      .pop()
      ?.toLowerCase();
    const names = [w.name, ...(w.names ?? []), imageName].map((n) => n?.toLowerCase());
    return (
      components.find(
        (c) =>
          names.includes(c.name.toLowerCase()) || names.includes(baseName(c.path).toLowerCase()),
      ) ??
      // Its chart is in the component's own folder
      components.find((c) => w.chart && c.path !== '.' && w.chart.startsWith(`${c.path}/`))
    );
  };
  const hostToComponent = new Map<string, string>();
  const hostToTech = new Map<string, TechnologyRule>();
  /** Hosts running an image nothing explains. */
  const hostImage = new Map<string, string>();
  const workloadOwner = new Map<Workload, RepoComponent>();
  for (const w of workloads) {
    const tech = w.image ? technologyForImage(rules, w.image) : null;
    const hosts = [w.name, ...w.aliases].map((h) => h.toLowerCase());
    if (tech && !w.build) {
      technology(tech);
      for (const h of hosts) hostToTech.set(h, tech);
      continue;
    }
    let comp = componentOf(w);
    const unexplained = !comp && !!w.image && !w.build && privateImage(w.image);
    // A Kubernetes workload with no source here (an infra repository): a service of its own
    const ownId = `${w.file}#${w.name}`;
    // (one module can be applied more than once)
    comp ??= components.find((c) => c.id === ownId);
    if (!comp && !w.build && w.deployed) {
      comp = {
        id: ownId,
        name: w.names?.[0] ?? w.name,
        path: w.file,
        kind: 'app',
        description: w.image ? `Runs ${w.image}` : null,
        modules: [],
        dependsOn: [],
        uses: [],
      };
      components.push(comp);
      deps.set(comp.id, new Set());
    }
    // Something runs here that no rule and no source in this repository explains
    if (unexplained) {
      lead({ kind: 'image', component: comp?.id ?? null, subject: w.image!, where: w.file });
      for (const h of hosts) hostImage.set(h, w.image!);
    }
    if (!comp) continue;
    comp.kind = 'app';
    workloadOwner.set(w, comp);
    for (const h of hosts) hostToComponent.set(h, comp.id);
    if (w.build && w.image) {
      provides.images.push({
        name: w.image.replace(/[:@].*$/, '').toLowerCase(),
        component: comp.id,
      });
    }
  }
  for (const [name, component] of hostToComponent) provides.hosts.push({ name, component });

  // ── Settings: what each component's configuration points at
  const queueTechsOf = (compId: string) =>
    rules.technologies.filter(
      (t) =>
        t.kind === 'queue' &&
        Array.from(links.get(compId)?.values() ?? []).some(
          (l) => l.to === t.id || resources.get(l.to)?.on === t.id,
        ),
    );
  /** Each component's settings, for the code that reads a topic's name from one. */
  const settingsOf = new Map<string, Map<string, string>>();
  const applySetting = (comp: RepoComponent, name: string, value: string, where: string) => {
    const known = settingsOf.get(comp.id) ?? new Map<string, string>();
    settingsOf.set(comp.id, known);
    if (value && !known.has(name)) known.set(name, value);
    const evidence = `${where}: ${name}`;
    const hosts = hostsIn(value);
    // Another of our services: a call
    for (const h of hosts) {
      const target = hostToComponent.get(h);
      if (target && target !== comp.id) {
        link(comp.id, target, 'calls', evidence);
        deps.get(comp.id)?.add(target);
      }
    }
    // A technology: by its URL scheme, the host running it, or the setting's name
    const tech =
      technologyForScheme(rules, value) ??
      hosts.map((h) => hostToTech.get(h)).find((t): t is TechnologyRule => !!t) ??
      technologyForEnv(rules, name);
    // DATABASE_URL with no value could be any database: not a second one
    const guess = !value.trim() && tech?.kind === 'datastore';
    const hasDatabase = () =>
      Array.from(links.get(comp.id)?.values() ?? []).some(
        (l) => resources.get(l.to)?.kind === 'datastore',
      );
    if (tech && guess && hasDatabase()) return;
    if (tech) {
      const db = tech.kind === 'datastore' ? databaseIn(value) : null;
      if (db) link(comp.id, channel(tech, db, 'database'), 'reads-writes', evidence);
      else link(comp.id, technology(tech), DEFAULT_HOW[tech.kind], evidence);
    } else {
      // A host that's none of ours and no known technology: what is it?
      for (const h of hosts) {
        if (hostToComponent.has(h) || isLocalOrIp(h)) continue;
        const image = hostImage.get(h);
        lead({
          kind: 'address',
          component: comp.id,
          subject: name,
          where,
          host: h,
          ...(image ? { image } : {}),
        });
      }
    }
    // A topic or queue it publishes to or consumes
    const value1 = value.trim();
    if (!isChannelName(value1)) return;
    const candidates = rules.technologies.filter(
      (t) => t.kind === 'queue' && t.topicEnv?.some((p) => matchWildcard(p, name)),
    );
    if (candidates.length === 0) return;
    const used = queueTechsOf(comp.id);
    const broker =
      candidates.find((t) => used.includes(t)) ?? (used.length === 0 ? candidates[0] : null);
    if (!broker) return;
    const detail = TOPIC_BROKERS.has(broker.id) ? 'topic' : 'queue';
    link(comp.id, channel(broker, value1, detail), directionOf(name), evidence);
  };
  const applyAll = (comp: RepoComponent, pairs: EnvPairs, where: string) => {
    for (const { name, value } of pairs) applySetting(comp, name, value, where);
  };

  for (const [w, comp] of workloadOwner) {
    applyAll(comp, w.env, w.file);
    for (const use of w.uses ?? []) {
      const t = rules.technologies.find((r) => r.id === use.technology);
      if (!t) continue;
      const evidence = `${w.file}: ${use.setting}`;
      if (!use.name || !isChannelName(use.name)) {
        link(comp.id, technology(t), use.how ?? DEFAULT_HOW[t.kind], evidence);
      } else if (t.kind === 'datastore') {
        link(comp.id, channel(t, use.name, 'database'), DEFAULT_HOW[t.kind], evidence);
      } else {
        const detail = TOPIC_BROKERS.has(t.id) ? 'topic' : 'queue';
        link(comp.id, channel(t, use.name, detail), use.how ?? directionOf(use.setting), evidence);
      }
    }
    // compose depends_on: a database or broker it needs, or another service
    for (const d of w.dependsOn) {
      const tech = hostToTech.get(d.toLowerCase());
      if (tech)
        link(comp.id, technology(tech), DEFAULT_HOW[tech.kind], `${w.file}: depends_on ${d}`);
      const other = hostToComponent.get(d.toLowerCase());
      if (other && other !== comp.id) deps.get(comp.id)?.add(other);
    }
  }
  for (const f of files) {
    if (inTests(f)) continue;
    const base = f.split('/').pop()!;
    const settings = DOTENV_EXAMPLE.test(base)
      ? dotenvPairs(readManifest(snapshot, f) ?? '')
      : isSpringConfig(f)
        ? springPairs(base, readManifest(snapshot, f) ?? '')
        : null;
    if (!settings) continue;
    // The component whose folder holds the file (the deepest)
    const owner = components
      .filter((c) => !c.id.includes('#') && (c.path === '.' || f.startsWith(`${c.path}/`)))
      .sort((x, y) => y.path.length - x.path.length)[0];
    if (owner) applyAll(owner, settings, f);
  }

  // ── Topics and queues named in the code of the services that use a broker
  const bySpecificity = components
    .filter((c) => found.has(c.path))
    .sort((a, b) => b.path.length - a.path.length);
  const ownerOf = (file: string) =>
    bySpecificity.find((c) => c.path === '.' || file.startsWith(`${c.path}/`));
  const brokersOf = new Map<RepoComponent, Set<string>>();
  for (const c of bySpecificity) {
    const uses = Array.from(
      links.get(c.id)?.values() ?? [],
      (l) => resources.get(l.to)?.on ?? l.to,
    );
    const brokers = new Set(uses.filter((id) => SOURCE_BROKERS.has(id)));
    if (brokers.size > 0) brokersOf.set(c, brokers);
  }
  // Their own files, and those of the packages they use that give topics their names
  const readFor = new Map<RepoComponent, string[]>();
  if (brokersOf.size > 0) {
    const sharedBy = new Map<string, RepoComponent[]>();
    for (const c of brokersOf.keys()) {
      for (const d of deps.get(c.id) ?? []) sharedBy.set(d, [...(sharedBy.get(d) ?? []), c]);
    }
    for (const f of files) {
      if (!isServiceSource(f)) continue;
      const owner = ownerOf(f);
      if (!owner) continue;
      const inside = owner.path === '.' ? f : f.slice(owner.path.length + 1);
      const readers = brokersOf.has(owner)
        ? [owner]
        : /topic|queue|event|channel|messag|constant/i.test(inside)
          ? (sharedBy.get(owner.id) ?? [])
          : [];
      for (const c of readers) {
        const mine = readFor.get(c);
        if (mine) mine.push(f);
        else readFor.set(c, [f]);
      }
    }
  }
  const sources = new Set<string>();
  if (rules.source !== false) {
    const likely = (f: string) => (MESSAGING_PATH.test(f) ? 0 : 1);
    const queues = Array.from(readFor.values(), (own) =>
      own
        .map((path) => ({ path, likely: likely(path), depth: path.split('/').length }))
        .sort((a, b) => a.likely - b.likely || a.depth - b.depth || (a.path < b.path ? -1 : 1))
        .map((f) => f.path),
    );
    // One of each service's in turn, so a big one doesn't crowd out the others
    const most = Math.max(0, ...queues.map((q) => q.length));
    for (let i = 0; i < most && sources.size < MAX_SOURCE_FILES; i++) {
      for (const q of queues) {
        if (i < q.length && sources.size < MAX_SOURCE_FILES) sources.add(q[i]);
      }
    }
    const also = new Set(snapshot.alsoRead);
    if (also.size > 0) {
      for (const q of queues) for (const f of q) if (also.has(f)) sources.add(f);
    }
  }
  const facts = new Map<string, SourceFacts>();
  for (const f of sources) {
    const text = snapshot.read(f);
    if (text !== undefined && text.length <= MAX_SOURCE_CHARS) facts.set(f, readSource(f, text));
  }
  for (const [comp, mine] of readFor) {
    const read = mine.flatMap((path) => {
      const said = facts.get(path);
      return said ? [{ path, facts: said }] : [];
    });
    if (read.length < mine.length) comp.unread = true;
    const brokers = brokersOf.get(comp)!;
    const isOwn = (path: string) => ownerOf(path) === comp;
    for (const use of channelsIn(read, settingsOf.get(comp.id) ?? new Map(), isOwn)) {
      const id = use.on.find((b) => brokers.has(b));
      const broker = id && rules.technologies.find((t) => t.id === id);
      if (!broker || !isChannelName(use.name)) continue;
      const detail = TOPIC_BROKERS.has(broker.id) ? 'topic' : 'queue';
      link(comp.id, channel(broker, use.name, detail), use.how, `${use.path}: ${use.at}`);
    }
  }

  // ── Finish: the most specific links only, sorted
  const used = new Set<string>();
  for (const comp of components) {
    const mine = Array.from(links.get(comp.id)?.values() ?? []);
    // A database, topic or queue named on a technology says more than the
    // technology itself; a direction more than "uses"
    const specificOn = new Set(mine.map((l) => resources.get(l.to)?.on).filter(Boolean));
    const directed = new Set(mine.filter((l) => l.how !== 'uses').map((l) => l.to));
    const kept = mine
      .filter((l) => !specificOn.has(l.to))
      .filter((l) => l.how !== 'uses' || !directed.has(l.to))
      .sort((x, y) => x.to.localeCompare(y.to) || x.how.localeCompare(y.how));
    comp.links = kept;
    comp.uses = Array.from(
      new Set(kept.filter((l) => resources.has(l.to)).map((l) => l.to)),
    ).sort();
    for (const u of comp.uses) used.add(u);
    comp.dependsOn = Array.from(deps.get(comp.id) ?? [])
      .filter((d) => d !== comp.id)
      .sort();
  }

  // ── What each component offers and keeps: its interfaces and tables, from
  // the files in its folder that describe them (the innermost component owns
  // a file), and the framework it's built on
  const described = new Map<RepoComponent, Array<{ path: string; text: string }>>();
  for (const f of files) {
    if (!isSchemaFile(f) || inTests(f)) continue;
    const owner = ownerOf(f);
    const text = owner ? snapshot.read(f) : undefined;
    if (!owner || text === undefined) continue;
    described.set(owner, [...(described.get(owner) ?? []), { path: f, text }]);
  }
  for (const comp of components) {
    const framework = frameworkOf(libraries.get(comp.path) ?? []);
    if (framework) comp.framework = framework;
    const mine = described.get(comp) ?? [];
    const apis = mine.flatMap((d) => apisIn(d.path, d.text)).slice(0, MAX_APIS);
    if (apis.length > 0) comp.apis = apis;
    const tables = tablesIn(mine).slice(0, MAX_TABLES);
    if (tables.length > 0) comp.tables = tables;
  }

  components.sort((a, b) =>
    a.kind === b.kind ? a.path.localeCompare(b.path) : a.kind === 'app' ? -1 : 1,
  );
  // A service connected to nothing at all: its code knows what it talks to
  const dependedOn = new Set(components.flatMap((c) => c.dependsOn));
  for (const c of components) {
    if (c.kind === 'app' && !c.links?.length && !c.dependsOn.length && !dependedOn.has(c.id)) {
      lead({ kind: 'unconnected', component: c.id, subject: c.name, where: c.path });
    }
  }
  // ── What wasn't read
  const missed = files.filter(
    (f) => isManifest(f) && !inTests(f) && readManifest(snapshot, f) === undefined,
  );
  const unread = new Set<string>();
  for (const f of missed) {
    if (isRulesFile(f)) unread.add(EVERYTHING);
    // A folder's manifests are applied together, and so are charts, and all of Terraform
    else if (isKubernetes(f)) unread.add(dirOf(f) === '.' ? f : `${dirOf(f)}/`);
    else if (!isHelmFile(f) && !isTerraformFile(f)) unread.add(f);
  }
  if (!helm.complete || missed.some(isHelmFile))
    for (const d of chartDirs) unread.add(d === '.' ? EVERYTHING : `${d}/`);
  if (!terraform.complete || missed.some(isTerraformFile)) unread.add('*.tf');
  if (snapshot.partial) unread.add(EVERYTHING);
  if (unread.size > 0) {
    for (const l of leads.values()) {
      if (l.kind !== 'address' || !l.component) continue;
      const comp = components.find((c) => c.id === l.component);
      if (comp) (comp.unexplained ??= []).push(`${l.where}: ${l.subject}`);
    }
  }

  const model: RepoModel = {
    name: snapshot.name,
    ...(unread.size > 0 ? { unread: shortened(unread) } : {}),
    components,
    // Running infrastructure nobody uses still shows (a database in compose), unless
    // its databases or topics already stand for it
    resources: Array.from(resources.values())
      .filter(
        (r) =>
          used.has(r.id) ||
          (!r.on && !Array.from(resources.values()).some((o) => o.on === r.id && used.has(o.id))),
      )
      .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)),
    provides,
    refers: {
      hosts: Array.from(leads.values())
        .filter((l) => l.kind === 'address' && l.component && l.host)
        .map((l) => ({
          host: l.host!,
          component: l.component!,
          setting: l.subject,
          where: l.where,
          ...(l.image ? { image: l.image } : {}),
        })),
      packages: Array.from(leads.values())
        .filter((l) => l.kind === 'library' && l.component)
        .map((l) => ({ name: l.subject, component: l.component!, where: l.where })),
    },
  };
  return {
    model,
    leads: Array.from(leads.values())
      .sort((a, b) => LEAD_ORDER.indexOf(a.kind) - LEAD_ORDER.indexOf(b.kind))
      .slice(0, MAX_LEADS),
    sources: Array.from(sources),
  };
}

function normalizePath(base: string, rel: string): string {
  const parts = (base === '.' ? [] : base.split('/')).concat(rel.split('/'));
  const out: string[] = [];
  for (const p of parts) {
    if (!p || p === '.') continue;
    if (p === '..') out.pop();
    else out.push(p);
  }
  return out.length ? out.join('/') : '.';
}
