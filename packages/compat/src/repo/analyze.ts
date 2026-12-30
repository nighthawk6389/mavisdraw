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
import {
  aspireParts,
  goPrograms,
  gradleModules,
  gradleProjectBlocks,
  gradleProjectDeps,
  isAspireHost,
  isAspireHostProject,
  isGradleSettings,
  normalizePath,
  projectReferences,
  runsOnDotnet,
} from './modules.js';
import { helmWorkloads, isChartFile, isHelmFile } from './helm.js';
import { EVERYTHING, shortened } from './unread.js';
import { isTerraformFile, terraformWorkloads } from './terraform.js';
import {
  apisIn,
  frameworkOf,
  grpcOwners,
  isSchemaFile,
  tablesIn,
  type RepoApi,
} from './describe.js';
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
  /** The services it's run as, when there are several ("web", "worker"). */
  runs?: string[];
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
    isGradleSettings(path) ||
    isAspireHost(path) ||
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
const TEST_DIR =
  /(^|\/)(e2e|e2e-[\w-]+|__tests__|tests?|testdata|test-data|fixtures|examples?|samples?|docs?)(\/|$)/;
/**
 * Folders whose build files aren't parts of the system: hidden ones (CI
 * actions, editor settings), other people's code, what new projects are made
 * from, and suites of tests, examples and benchmarks with a name of their own
 * ("kubernetes-tests", "docker-examples").
 */
const NOT_A_PART =
  /(^|\/)(\.[^/]+|third[-_]party|cookiecutter[^/]*|[^/]*(\{\{|<%)[^/]*|(templates?|boilerplates?|testing|__\w+__)(?=\/)|[^/]*[-_](tests?|e2e|testdata|fixtures|examples|samples|benchmarks)([-_]?\d+)*)(\/|$)/;

/** Paths worth looking at (no dependencies, build output or test fixtures). */
export function isRelevantPath(path: string): boolean {
  return !IGNORED_DIR.test(path);
}

const dirOf = (path: string) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '.');
/** In a folder of tests, fixtures or examples (its name aside): not part of what runs. */
const inTests = (path: string) => path.includes('/') && TEST_DIR.test(`${dirOf(path)}/`);
const baseName = (path: string) => (path === '.' ? '' : path.split('/').pop()!);
/** How deep in a repository its parts' build files are looked for. */
const MAX_DEPTH = 5;
/** A folder that could be one of the repository's parts. */
const couldBePart = (dir: string) =>
  dir === '.' || (dir.split('/').length <= MAX_DEPTH && !NOT_A_PART.test(dir));

const CODE =
  /\.(tsx?|jsx?|mjs|cjs|vue|svelte|py|rb|php|go|rs|java|kt|kts|scala|cs|fs|ex|exs|swift|c|cc|cpp|h|hpp|clj|erl|dart)$/;
/** Folders at the top that help with the work: code there says nothing of what the root is. */
const HELPERS = /^(\.[^/]+|tools?|scripts?|hack|contrib|dev|ci|build[-_]?tools|config|etc|misc)\//;
/** With this much code of its own, a repository's root is one of its parts, not just what holds them. */
const ROOT_CODE_FILES = 15;

// ── Manifest readers ───────────────────────────────────────────────────

interface PackageJson {
  name?: string;
  description?: string;
  private?: boolean;
  workspaces?: string[] | { packages?: string[] };
  scripts?: Record<string, string>;
  /** Said by packages others install: what they get. */
  publishConfig?: unknown;
  exports?: unknown;
  types?: unknown;
  files?: unknown;
  module?: unknown;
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
function modulesOf(inside: string[], root: string): Array<{ name: string; files: number }> {
  const prefix = root === '.' ? '' : `${root}/`;
  const own = inside.filter((f) => !TEST_DIR.test(f.slice(prefix.length)));
  const base = own.some((f) => f.startsWith(`${prefix}src/`)) ? `${prefix}src/` : prefix;
  const counts = new Map<string, number>();
  for (const f of own) {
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

/** The files inside each folder, looked up without going through them all. */
function filesByFolder(files: string[]): (folder: string) => string[] {
  const sorted = [...files].sort();
  const from = (key: string) => {
    let lo = 0;
    let hi = sorted.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sorted[mid] < key) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  // ("0" comes right after "/")
  return (folder) =>
    folder === '.' ? sorted : sorted.slice(from(`${folder}/`), from(`${folder}0`));
}

function displayName(pkgName: string | undefined, path: string, repoName: string): string {
  const name = pkgName?.replace(/^@[^/]+\//, '');
  if (/^(root|main|app|monorepo|workspace)$/.test(name ?? '')) {
    if (path === '.') return repoName;
    if (name === 'root' || name === 'monorepo' || name === 'workspace') return baseName(path);
  }
  return name || (path === '.' ? repoName : baseName(path));
}

/** Names that say nothing outside the folder they're in. */
const UNTELLING = new Set(['internal', 'main', 'src', 'app', 'server', 'core', 'module', 'root']);

/** A Go module's name: "github.com/acme/orders/v2" → "orders". */
function goModuleName(module: string, path: string, repoName: string): string | undefined {
  const name = module
    .split('/')
    .filter((part) => !/^v\d+$/.test(part))
    .pop();
  if (!name || !UNTELLING.has(name)) return name;
  // (at the top it's the repository; elsewhere, its folder)
  return path === '.' ? repoName : baseName(path);
}

/** What a build file says about whether its folder is something that runs. */
const RUNS: Array<[RegExp, RegExp]> = [
  [/(^|\/)pom\.xml$/, /spring-boot-maven-plugin|quarkus-maven-plugin/],
  [
    /(^|\/)build\.gradle(\.kts)?$/,
    /org\.springframework\.boot["'`]|com\.android\.application|\bid\s*\(?\s*["']application["']|^\s*application\s*$/m,
  ],
];
/** A file only something that runs has, by its place in the folder. */
const MAINS = ['Dockerfile', 'src/main.rs', 'main.go', 'manage.py', 'config.ru', 'artisan'];

function kindOf(
  path: string,
  pkg: PackageJson | null,
  files: Set<string>,
  buildFiles: Array<{ path: string; text: string }>,
): ComponentKind {
  if (/^(packages|libs?|shared|modules)\//.test(path)) return 'library';
  if (/^(apps|services|servers?|web|api|cmd)(\/|$)/.test(path)) return 'app';
  const prefix = path === '.' ? '' : `${path}/`;
  if (MAINS.some((file) => files.has(prefix + file))) return 'app';
  if (
    buildFiles.some(
      (f) =>
        (f.path.endsWith('.csproj') && runsOnDotnet(f.text)) ||
        RUNS.some(([file, says]) => file.test(f.path) && says.test(f.text)),
    )
  ) {
    return 'app';
  }
  // (a library can have a script that starts something too, to work on it)
  const published =
    pkg && (pkg.publishConfig || pkg.exports || pkg.types || pkg.files || pkg.module);
  const scripts = pkg?.scripts ?? {};
  if (!published && (scripts.start || scripts.dev || scripts.serve)) return 'app';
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
  /^[A-Za-z][A-Za-z0-9._:/-]{0,119}$/.test(value) &&
  !value.includes('://') &&
  !/^(true|false|null|none|yes|no|on|off|enabled|disabled)$/i.test(value);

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

/** Services kept per component, of those it's run as. */
const MAX_RUNS = 60;
/** Compose files for working on the system, not for running it. */
const DEV_COMPOSE = /[.-](dev|devel|development|test|tests|ci|e2e|local|override|debug)[.-]/;
/** A file that runs the system itself: not one part's, nor for trying something out. */
const forReal = (file: string) =>
  !isCompose(file) ||
  (file.split('/').length <= 3 && !/(^|\/)\./.test(file) && !DEV_COMPOSE.test(file));
/** What people call the service that runs a database, cache or broker → the rule it is. */
const INFRASTRUCTURE = new Map(
  Object.entries({
    postgres: ['postgresql', 'pg'],
    mysql: ['mariadb'],
    mongodb: ['mongo'],
    redis: ['valkey', 'keydb'],
    memcached: [],
    kafka: ['redpanda'],
    rabbitmq: [],
    nats: [],
    elasticsearch: ['opensearch'],
    clickhouse: [],
    cassandra: ['scylla', 'scylladb'],
    neo4j: [],
    influxdb: [],
    etcd: [],
    s3: ['minio'],
    qdrant: [],
  }).flatMap(([id, also]) => [id, ...also].map((name) => [name, id] as const)),
);
/** Steps that come before a system runs, not parts of it. */
const ONE_OFF =
  /(^|[-_])(init|setup|wait|waiter|migrate|migrations?|seed|bootstrap|start[-_]dependencies)([-_]|$)/i;
/** Programs beside a system rather than in it: consoles, test mailboxes, one-off steps. */
const ASIDE_IMAGE =
  /(^|\/)(adminer|pgadmin4?|phpmyadmin|mailhog|mailpit|mailcatcher|maildev|smtp4dev|busybox|alpine|ubuntu|debian|curl|wait-for[\w-]*|dockerize|kafka-ui|akhq|redis-commander|redisinsight|mongo-express|cadvisor|watchtower|ofelia|autoheal|node|python|ruby|golang|php|openjdk|maven|gradle)(?=[:@]|$)/;

/**
 * Of what a compose file runs from other people's images, the programs that
 * are part of the system: joined to its services, or to each other. Those of
 * one image together.
 */
function othersThatMatter(
  others: Workload[],
  owned: ReadonlyMap<Workload, RepoComponent>,
): Array<[Workload[], string]> {
  const mine = others.filter((w) => !ONE_OFF.test(w.name) && !ASIDE_IMAGE.test(w.image!));
  if (mine.length === 0) return [];
  const running = [...owned.keys(), ...mine];
  const names = new Set(running.map((w) => w.name.toLowerCase()));
  const joined = new Set<string>();
  for (const w of running) {
    const to = [
      ...w.dependsOn,
      ...w.env.flatMap(({ name, value }) => [...hostsIn(value), ...hostsNamed(name)]),
    ];
    for (const raw of to) {
      const other = raw.toLowerCase();
      if (other === w.name.toLowerCase() || !names.has(other)) continue;
      joined.add(other);
      joined.add(w.name.toLowerCase());
    }
  }
  const byImage = new Map<string, Workload[]>();
  for (const w of mine) {
    if (!joined.has(w.name.toLowerCase())) continue;
    // (the same service in files used together, or one instead of the other)
    const key = w.image!;
    byImage.set(key, [...(byImage.get(key) ?? []), w]);
  }
  return Array.from(byImage.values(), (all) => [all, all[0].image!]);
}

/** What several services of one image are called together: what their names start with, or the image's. */
function commonName(names: string[], image: string): string {
  const words = names.map((n) => n.split(/[-_]/));
  const shared = words[0].filter((word, i) => words.every((w) => w[i] === word));
  const start = words[0].slice(0, shared.length);
  if (start.length > 0 && start.every((word, i) => word === shared[i])) return start.join('-');
  const name = image
    .replace(/[:@].*$/, '')
    .split('/')
    .pop()!;
  const variable = /^\$\{?(\w+?)(_IMAGE)?\}?$/.exec(name);
  return variable ? variable[1].toLowerCase().replace(/_/g, '-') : name;
}

/** Settings that say where another service is. */
const ADDRESS =
  /^(?:NEXT_PUBLIC_|VITE_|REACT_APP_)?([A-Z][A-Z0-9_]*?)_(?:(?:SERVICE|SERVER|API|GRPC|HTTP|BASE)_)*(?:ADDR|ADDRESS|HOST|HOSTNAME|URL|URI|ENDPOINT)$/;

/** The hosts a setting's name says it's for: `PRODUCT_CATALOG_SERVICE_ADDR` → "product-catalog"… */
function hostsNamed(setting: string): string[] {
  const name = ADDRESS.exec(setting)?.[1].toLowerCase().replace(/_/g, '-');
  if (!name) return [];
  const plain = name.replace(/-/g, '');
  return Array.from(new Set([name, plain, `${name}-service`, `${plain}service`]));
}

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
    /** One of a Go module's programs: the module's folder. */
    programOf?: string;
    declared?: { name?: string; kind?: ComponentKind };
    /** Its build files (for its dependencies). */
    buildFiles: string[];
    /** Folders it depends on, where a build file says so by path rather than by name. */
    folders: Set<string>;
  };
  const found = new Map<string, Found>();
  const entry = (dir: string): Found => {
    let f = found.get(dir);
    if (!f) {
      f = { path: dir, pkg: null, buildFiles: [], folders: new Set() };
      found.set(dir, f);
    }
    return f;
  };
  for (const f of files) {
    const base = f.split('/').pop()!;
    const dir = dirOf(f);
    if (inTests(f) || !couldBePart(dir)) continue;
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
      const text = readManifest(snapshot, f) ?? '';
      // (a .NET Aspire host starts the others: it's read below, like a compose file)
      if (base.endsWith('.csproj') && isAspireHostProject(text)) continue;
      const c = entry(dir);
      c.buildName ??= nameIn(base, text);
      c.buildFiles.push(f);
      for (const other of projectReferences(text)) c.folders.add(dirOf(normalizePath(dir, other)));
    }
  }
  // Gradle: the modules a build includes, and which each depends on (said in
  // the module's own build file, or for all of them in the root's)
  for (const settings of files.filter((f) => isGradleSettings(f) && !inTests(f))) {
    const top = dirOf(settings);
    const modules = gradleModules(readManifest(snapshot, settings) ?? '');
    const folderOf = (module: string) => {
      const dir = modules.get(module);
      return dir === undefined ? undefined : normalizePath(top, dir);
    };
    const withFiles = new Set<string>();
    for (const f of files) {
      for (let dir = dirOf(f); dir !== '.'; dir = dirOf(dir)) {
        if (withFiles.has(dir)) break;
        withFiles.add(dir);
      }
    }
    const rootBuild = ['build.gradle', 'build.gradle.kts']
      .map((name) => normalizePath(top, name))
      .find((f) => fileSet.has(f));
    const blocks = gradleProjectBlocks((rootBuild && readManifest(snapshot, rootBuild)) || '');
    for (const module of modules.keys()) {
      const dir = folderOf(module)!;
      if (dir === top || !withFiles.has(dir) || !couldBePart(dir) || inTests(`${dir}/x`)) continue;
      const c = entry(dir);
      const own = ['build.gradle', 'build.gradle.kts']
        .map((name) => `${dir}/${name}`)
        .find((f) => fileSet.has(f));
      const said = `${blocks.get(module) ?? ''}\n${(own && readManifest(snapshot, own)) || ''}`;
      for (const other of gradleProjectDeps(said)) {
        const target = folderOf(other);
        if (target && target !== dir) c.folders.add(target);
      }
    }
  }
  // Go: a module of several programs is a part for each, all on its code
  for (const c of Array.from(found.values())) {
    if (!c.goModule) continue;
    for (const program of goPrograms(files, c.path)) {
      if (inTests(`${program}/x`) || !couldBePart(program)) continue;
      const own = entry(program);
      if (own.buildFiles.length > 0) continue;
      own.programOf = c.path;
      own.folders.add(c.path);
    }
  }
  // What new projects are made from: a name still to be filled in
  for (const c of Array.from(found.values())) {
    if (/\{\{|<%|\$\{/.test(c.pkg?.name ?? c.buildName ?? '')) found.delete(c.path);
  }
  // Components the repository declares (no manifest the analyzer reads)
  for (const declared of rules.components) {
    entry(declared.path).declared = { name: declared.name, kind: declared.kind };
  }

  // A workspace root (npm/yarn/pnpm workspaces, a parent pom) is a container, not a component,
  // unless there's a program there too: code that's in none of the others
  const root = found.get('.');
  if (root && found.size > 1 && !root.declared) {
    let own = 0;
    for (const f of files) {
      if (!CODE.test(f) || !f.includes('/') || inTests(f) || HELPERS.test(f)) continue;
      let dir = dirOf(f);
      while (dir !== '.' && !(found.has(dir) && !found.get(dir)!.programOf)) dir = dirOf(dir);
      if (dir === '.' && couldBePart(dirOf(f)) && ++own >= ROOT_CODE_FILES) break;
    }
    if (own < ROOT_CODE_FILES) {
      found.delete('.');
      for (const c of found.values()) c.folders.delete('.');
    }
  }

  const byPackageName = new Map<string, string>();
  for (const c of found.values()) {
    if (c.pkg?.name) byPackageName.set(c.pkg.name, c.path);
    if (c.goModule) byPackageName.set(c.goModule, c.path);
    if (c.cargoName) byPackageName.set(c.cargoName, c.path);
    for (const file of c.buildFiles.filter((f) => f.endsWith('pom.xml'))) {
      const text = readManifest(snapshot, file) ?? '';
      const [group, artifact] = [groupIn(text), nameIn('pom.xml', text)];
      if (group && artifact) byPackageName.set(`${group}:${artifact}`.toLowerCase(), c.path);
    }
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
  /** (Temporal's own code uses Temporal's libraries: it isn't a service outside it) */
  const isItself = (t: TechnologyRule) => t.id === snapshot.name.toLowerCase();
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

  const filesIn = filesByFolder(files);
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
        if (t && isItself(t)) continue;
        if (t) link(c.path, technology(t), DEFAULT_HOW[t.kind], `${file}: ${dep}`);
        else if (inHouse(dep))
          lead({ kind: 'library', component: c.path, subject: dep, where: file });
      }
    }
    for (const dir of c.folders) if (dir !== c.path && found.has(dir)) internal.add(dir);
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
          pkg?.name ??
            c.cargoName ??
            c.buildName ??
            (c.goModule && goModuleName(c.goModule, c.path, snapshot.name)),
          c.path,
          snapshot.name,
        ),
      path: c.path,
      kind:
        c.declared?.kind ??
        (c.programOf !== undefined
          ? 'app'
          : kindOf(
              c.path,
              pkg,
              fileSet,
              c.buildFiles.map((f) => ({ path: f, text: readManifest(snapshot, f) ?? '' })),
            )),
      description: pkg?.description?.trim() || null,
      modules: modulesOf(filesIn(c.path), c.path),
      dependsOn: [],
      uses: [],
    });
  }

  // ── Running services: docker-compose and Kubernetes, and which component each is
  const workloads: Workload[] = [];
  /** A compose service with what the one it starts from says. */
  const extended = (w: Workload): Workload => {
    if (!w.extends) return w;
    const from = w.extends.file ? normalizePath(dirOf(w.file), w.extends.file) : w.file;
    const base = composeWorkloads(readManifest(snapshot, from) ?? '', from).find(
      (b) => b.name === w.extends!.service,
    );
    if (!base) return w;
    return {
      ...w,
      image: w.image ?? base.image,
      build: w.build ?? base.build,
      env: [...w.env, ...base.env],
      dependsOn: [...w.dependsOn, ...base.dependsOn],
    };
  };
  /** Kubernetes manifests by folder: they're applied together. */
  const manifestsIn = new Map<string, Array<{ text: string; file: string }>>();
  const chartDirs = files.filter(isChartFile).map(dirOf);
  const inChart = (f: string) => chartDirs.some((d) => d === '.' || f.startsWith(`${d}/`));
  for (const f of files) {
    if (inTests(f)) continue;
    if (isCompose(f)) {
      for (const own of composeWorkloads(readManifest(snapshot, f) ?? '', f)) {
        const w = extended(own);
        const build = w.build ? normalizePath(dirOf(f), w.build) : null;
        const at = build && w.dockerfile ? normalizePath(build, w.dockerfile) : undefined;
        workloads.push({ ...w, build, ...(at ? { dockerfile: at } : {}) });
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
  // .NET Aspire: a host that starts the repository's projects and what they use
  const projectDir = new Map<string, string>();
  for (const f of files) {
    if (f.endsWith('.csproj'))
      projectDir.set(
        f
          .split('/')
          .pop()!
          .replace(/\.csproj$/, '')
          .replace(/\W/g, '_'),
        dirOf(f),
      );
  }
  for (const f of files) {
    if (!isAspireHost(f) || inTests(f)) continue;
    const parts = aspireParts(readManifest(snapshot, f) ?? '');
    const byName = new Map(parts.map((part) => [part.name, part]));
    for (const part of parts) {
      const source =
        (part.project && projectDir.get(part.project)) ||
        (part.folder && normalizePath(dirOf(f), part.folder));
      if (!source && !part.runs) continue;
      const given = part.references.map((name) => byName.get(name)!);
      workloads.push({
        name: part.name,
        aliases: [],
        image: null,
        build: null,
        env: [],
        dependsOn: given.filter((g) => !g.technology).map((g) => g.name),
        file: f,
        ...(source ? { source } : { deployed: true }),
        uses: given.flatMap((g) =>
          g.technology
            ? [
                {
                  technology: g.technology,
                  ...(g.database ? { name: g.database } : {}),
                  setting: g.name,
                },
              ]
            : [],
        ),
      });
    }
  }
  const terraform = terraformWorkloads(
    files.filter((f) => isTerraformFile(f) && !inTests(f)),
    (f) => readManifest(snapshot, f),
  );
  workloads.push(...terraform.workloads);
  for (const id of terraform.technologies) {
    const t = rules.technologies.find((r) => r.id === id);
    if (t) technology(t);
  }
  /** The component whose folder this is in, the deepest. */
  const holding = (path: string) =>
    components
      .filter((c) => c.path !== '.' && (c.path === path || path.startsWith(`${c.path}/`)))
      .sort((a, b) => b.path.length - a.path.length)[0];
  // Folders with a Dockerfile and no build file that's known (a C++ service, a
  // proxy's settings): parts when something that runs is made from them
  const dockerDirs = new Map<string, string>();
  for (const f of files) {
    const dir = dirOf(f);
    if (dir === '.' || !/^Dockerfile(\.[\w-]+)?$/.test(f.split('/').pop()!)) continue;
    if (!inTests(f) && couldBePart(dir) && !dockerDirs.has(baseName(dir).toLowerCase()))
      dockerDirs.set(baseName(dir).toLowerCase(), dir);
  }
  const fromDocker = (dir: string): RepoComponent => {
    const comp: RepoComponent = {
      id: dir,
      name: baseName(dir),
      path: dir,
      kind: 'app',
      description: null,
      modules: modulesOf(filesIn(dir), dir),
      dependsOn: [],
      uses: [],
    };
    components.push(comp);
    deps.set(dir, new Set());
    entry(dir);
    return comp;
  };
  /** Which component a workload is (`fresh`: a folder with only a Dockerfile becomes one). */
  const componentOf = (w: Workload, fresh = true): RepoComponent | undefined => {
    // The deepest folder its code is in
    const { source } = w;
    const home =
      source && (holding(source) ?? components.find((c) => c.path === source || c.path === '.'));
    if (home) return home;
    // Where its Dockerfile is, when that's in a folder of its own
    const dockerDir = w.dockerfile ? dirOf(w.dockerfile) : '.';
    if (dockerDir !== '.' && dockerDir !== w.build) {
      const here = holding(dockerDir) ?? components.find((c) => c.path.startsWith(`${dockerDir}/`));
      if (here) return here;
    }
    if (w.build && w.build !== '.') {
      const ctx = w.build;
      const here =
        components.find((c) => c.path === ctx) ??
        components.find((c) => c.path.startsWith(`${ctx}/`) || ctx.startsWith(`${c.path}/`));
      if (here) return here;
      const dir = dockerDirs.get(baseName(ctx).toLowerCase());
      return dir === ctx && fresh ? fromDocker(ctx) : undefined;
    }
    // By name: the workload, or its image's last segment ("acme/orders:1.2" → "orders")
    const imageName = w.image
      ?.replace(/[:@].*$/, '')
      .split('/')
      .pop()
      ?.toLowerCase();
    const names = [w.name, ...(w.names ?? []), imageName].flatMap((n) =>
      n ? [n.toLowerCase()] : [],
    );
    const named = components.find(
      (c) => names.includes(c.name.toLowerCase()) || names.includes(baseName(c.path).toLowerCase()),
    );
    if (named) return named;
    const dir = names.map((n) => dockerDirs.get(n)).find((d) => d !== undefined);
    if (dir && !holding(dir)) return fresh ? fromDocker(dir) : undefined;
    return (
      // Its chart is in the component's own folder
      components.find((c) => w.chart && c.path !== '.' && w.chart.startsWith(`${c.path}/`)) ??
      // Built from the whole repository, or its own image: the program at its root
      (w.build === '.' || imageName === snapshot.name.toLowerCase()
        ? components.find((c) => c.path === '.')
        : undefined)
    );
  };
  const hostToComponent = new Map<string, string>();
  const hostToTech = new Map<string, TechnologyRule>();
  /** Hosts running an image nothing explains. */
  const hostImage = new Map<string, string>();
  const workloadOwner = new Map<Workload, RepoComponent>();
  /** What each component is run as, by its names there ("web", "worker"). */
  const runsAs = new Map<RepoComponent, Set<string>>();
  const runs = (w: Workload, comp: RepoComponent) => {
    comp.kind = 'app';
    workloadOwner.set(w, comp);
    if (forReal(w.file)) runsAs.set(comp, (runsAs.get(comp) ?? new Set()).add(w.name));
    for (const h of [w.name, ...w.aliases]) {
      if (!hostToComponent.has(h.toLowerCase())) hostToComponent.set(h.toLowerCase(), comp.id);
    }
  };
  /** Things a compose file runs that nothing here explains: other people's programs. */
  const others: Workload[] = [];
  /**
   * The database, cache or broker something runs, by its image; or, when
   * there's no code of its own here, by the name it goes by: an image named
   * in a setting (`$POSTGRES_IMAGE`), or a folder that only sets one up.
   */
  const technologyRun = (w: Workload): TechnologyRule | null => {
    const called = (name: string) => {
      const id = INFRASTRUCTURE.get(name.toLowerCase());
      return rules.technologies.find((t) => t.id === id) ?? null;
    };
    if (!w.build) {
      const variable = /^\$\{?([A-Z][A-Z0-9]*)[A-Z0-9_]*_IMAGE\}?$/.exec(w.image ?? '')?.[1];
      return (
        (w.image && technologyForImage(rules, w.image)) || (variable ? called(variable) : null)
      );
    }
    return componentOf(w, false) ? null : called(w.name);
  };
  for (const w of workloads) {
    const tech = technologyRun(w);
    const hosts = [w.name, ...w.aliases].map((h) => h.toLowerCase());
    if (tech) {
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
    if (!comp) {
      if (w.image && !w.build && isCompose(w.file) && forReal(w.file)) others.push(w);
      continue;
    }
    runs(w, comp);
    if (w.build && w.image) {
      provides.images.push({
        name: w.image.replace(/[:@].*$/, '').toLowerCase(),
        component: comp.id,
      });
    }
  }
  for (const [comps, image] of othersThatMatter(others, workloadOwner)) {
    // One for each program, however many services run it ("snuba-api", "snuba-consumer"…)
    const name =
      comps.length > 1
        ? commonName(
            comps.map((w) => w.name),
            image,
          )
        : comps[0].name;
    const id = `${comps[0].file}#${name}`;
    const same = components.find(
      (c) => c.name.toLowerCase() === name.toLowerCase() && c.id.includes('#'),
    );
    if (same) {
      for (const w of comps) runs(w, same);
      continue;
    }
    const shown = image.includes('$') ? null : image;
    const comp: RepoComponent = {
      id,
      name,
      path: comps[0].file,
      kind: 'app',
      description: shown ? `Runs ${shown}` : null,
      modules: [],
      dependsOn: [],
      uses: [],
    };
    components.push(comp);
    deps.set(id, new Set());
    for (const w of comps) runs(w, comp);
  }
  for (const [comp, names] of runsAs) {
    if (names.size > 1) comp.runs = Array.from(names).sort().slice(0, MAX_RUNS);
    // Known by what it's deployed as, when that's its folder's name too
    const [only] = names;
    if (names.size === 1 && only === baseName(comp.path) && !found.get(comp.path)?.declared)
      comp.name = only;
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
    // One whose value isn't here (`CART_ADDR`, set wherever it's run) still names the service
    const unsaid = hosts.length === 0 && (!value.trim() || value.includes('$'));
    const meant = unsaid ? hostsNamed(name) : [];
    const callee = meant.map((h) => hostToComponent.get(h)).find((id) => id !== undefined);
    if (callee && callee !== comp.id) {
      link(comp.id, callee, 'calls', evidence);
      deps.get(comp.id)?.add(callee);
      return;
    }
    // A technology: by its URL scheme, the host running it, or the setting's name
    const tech =
      technologyForScheme(rules, value) ??
      [...hosts, ...meant].map((h) => hostToTech.get(h)).find((t): t is TechnologyRule => !!t) ??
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
      // (one for tests says only what they run on)
      if (db && !/(^|[-_])tests?(ing|db)?$|^test[-_]/i.test(db))
        link(comp.id, channel(tech, db, 'database'), 'reads-writes', evidence);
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
  const atPath = new Map(bySpecificity.map((c) => [c.path, c]));
  const ownerOf = (file: string): RepoComponent | undefined => {
    for (let dir = dirOf(file); ; dir = dirOf(dir)) {
      const here = atPath.get(dir);
      if (here || dir === '.') return here;
    }
  };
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
  const grpc: Array<{ by: RepoComponent | null; api: RepoApi }> = [];
  for (const f of files) {
    if (!isSchemaFile(f) || inTests(f)) continue;
    const owner = ownerOf(f) ?? null;
    const proto = /\.proto$/i.test(f);
    const text = owner || proto ? snapshot.read(f) : undefined;
    if (text === undefined) continue;
    if (proto) for (const api of apisIn(f, text)) grpc.push({ by: owner, api });
    else if (owner) described.set(owner, [...(described.get(owner) ?? []), { path: f, text }]);
  }
  const grpcOf = grpcOwners(
    grpc,
    new Map(components.map((c) => [c, [c.name, baseName(c.path), ...(c.runs ?? [])]])),
  );
  for (const comp of components) {
    const framework = frameworkOf(libraries.get(comp.path) ?? []);
    if (framework) comp.framework = framework;
    const mine = described.get(comp) ?? [];
    const apis = [
      ...mine.flatMap((d) => apisIn(d.path, d.text)),
      ...(grpcOf.get(comp) ?? []),
    ].slice(0, MAX_APIS);
    if (apis.length > 0) comp.apis = apis;
    const tables = tablesIn(mine).slice(0, MAX_TABLES);
    if (tables.length > 0) comp.tables = tables;
  }

  // Many side by side that say again where they are ("apache-airflow-providers-amazon",
  // in providers/amazon) go by their folder's name
  const siblings = new Map<string, RepoComponent[]>();
  for (const c of components) {
    if (c.path === '.' || c.id.includes('#')) continue;
    const parent = dirOf(c.path);
    siblings.set(parent, [...(siblings.get(parent) ?? []), c]);
  }
  const plain = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '');
  for (const [parent, side] of siblings) {
    if (parent === '.') continue;
    const longer = side.filter(
      (c) =>
        c.name.length > baseName(c.path).length + 1 &&
        plain(c.name).endsWith(plain(baseName(c.path))) &&
        !found.get(c.path)?.declared?.name,
    );
    if (longer.length < 4 || longer.length < side.length * 0.7) continue;
    for (const c of longer) c.name = baseName(c.path);
    // (…and those further in: "apache-airflow-providers-dbt-cloud", in providers/dbt/cloud)
    for (const c of components) {
      const inside = c.path.startsWith(`${parent}/`) ? c.path.slice(parent.length + 1) : '';
      if (inside.includes('/') && !c.id.includes('#') && plain(c.name).endsWith(plain(inside)))
        c.name = inside.replace(/\//g, '-');
    }
  }
  // Two of one name are told apart by the folder they're in ("connect/api", "storage/api")
  const byName = new Map<string, RepoComponent[]>();
  for (const c of components)
    byName.set(c.name.toLowerCase(), [...(byName.get(c.name.toLowerCase()) ?? []), c]);
  for (const alike of byName.values()) {
    if (alike.length < 2) continue;
    const apps = alike.filter((c) => c.kind === 'app');
    for (const c of alike) {
      if (found.get(c.path)?.declared?.name || c.id.includes('#')) continue;
      // (what runs keeps the name, when only one of them does)
      if (apps.length === 1 && c === apps[0]) continue;
      const parent = baseName(dirOf(c.path));
      if (parent) c.name = `${parent}/${c.name}`;
    }
    // (still alike: the same folder's, by their own)
    const still = alike.filter((c) => alike.some((o) => o !== c && o.name === c.name));
    for (const c of still) if (!c.id.includes('#')) c.name = c.path;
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
