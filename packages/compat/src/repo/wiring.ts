/**
 * Where a deployed service's settings say what it talks to: environment
 * variables in docker-compose files and Kubernetes manifests, example .env
 * files, and Spring configuration. A connection string names the database
 * it opens, a broker setting the topics a service publishes or consumes,
 * and a URL pointing at another service's host is a call to it.
 */
import { parse, parseAllDocuments } from 'yaml';

export type EnvPairs = Array<{ name: string; value: string }>;

/** A running service as a compose file or Kubernetes manifest describes it. */
export interface Workload {
  /** Its name there (compose service, Deployment), also its host name. */
  name: string;
  /** Other host names it answers to (Kubernetes Services). */
  aliases: string[];
  image: string | null;
  /** compose `build` context (normalized against the compose file's folder). */
  build: string | null;
  /** The service it starts from (compose `extends`), in this file or another. */
  extends?: { file: string | null; service: string };
  /** The Dockerfile it's built with, when that's written down (from the same folder). */
  dockerfile?: string;
  env: EnvPairs;
  dependsOn: string[];
  /** The file that describes it. */
  file: string;
  /** Deployed to a cluster (not only run on a developer's computer). */
  deployed?: boolean;
  /** Other names it could be a component under (its chart's, without the release's). */
  names?: string[];
  /** The Helm chart it's from (its folder). */
  chart?: string;
  /** Where its code is in the repository, when that's written down. */
  source?: string;
  /** Resources it's given (Terraform): a technology's rule id, a topic's or database's name. */
  uses?: Array<{
    technology: string;
    name?: string;
    how?: 'publishes' | 'consumes';
    /** The setting or resource that says so. */
    setting: string;
  }>;
}

const MAX_ENTRIES = 500;
const MAX_VALUE = 2000;

/** (What a file says oddly isn't something for the browser's console.) */
const yamlOptions = { maxAliasCount: 20, prettyErrors: false, logLevel: 'error' } as const;

const record = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v.slice(0, MAX_ENTRIES) : []);
const scalar = (v: unknown): string | null =>
  typeof v === 'string'
    ? v.slice(0, MAX_VALUE)
    : typeof v === 'number' || typeof v === 'boolean'
      ? String(v)
      : null;

/** `${NAME:-default}` as its default, which is what it is unless someone says otherwise. */
const withDefaults = (value: string) =>
  value.replace(/\$\{\w{1,100}:?-([^${}]{0,500})\}/g, (_, fallback: string) => fallback);

/**
 * compose `environment:` as a map or a list of `KEY=value`. A name on its
 * own takes its value from wherever compose is run: known by name only.
 */
function composeEnv(v: unknown): EnvPairs {
  const out: EnvPairs = [];
  const map = record(v);
  if (map) {
    for (const [name, value] of Object.entries(map).slice(0, MAX_ENTRIES)) {
      const s = value === null ? '' : scalar(value);
      if (s !== null) out.push({ name, value: withDefaults(s) });
    }
    return out;
  }
  for (const item of list(v)) {
    const s = scalar(item);
    const eq = s?.indexOf('=') ?? -1;
    if (s && eq > 0) out.push({ name: s.slice(0, eq), value: withDefaults(s.slice(eq + 1)) });
    else if (s && /^\w+$/.test(s)) out.push({ name: s, value: '' });
  }
  return out;
}

/** Settings copied by `<<` in one file, at most (each counts as often as it's copied). */
const MAX_MERGED = 200_000;

/**
 * Reads maps with what their `<<: *defaults` bring (their own settings win).
 * Done here rather than by the YAML reader, which works a map out again
 * wherever it's merged: files made of merges in merges would never end.
 */
function mergeReader(): (v: unknown) => Record<string, unknown> | null {
  const done = new Map<object, Record<string, unknown>>();
  let left = MAX_MERGED;
  const read = (v: unknown): Record<string, unknown> | null => {
    const map = record(v);
    if (!map || !('<<' in map)) return map;
    const known = done.get(map);
    if (known) return known;
    const { '<<': from, ...own } = map;
    done.set(map, own); // (one that merges itself: only its own)
    const all: Record<string, unknown> = {};
    // The first to say something wins, among those it's merged from
    for (const source of (Array.isArray(from) ? from : [from]).slice(0, 100).reverse()) {
      const settings = read(source) ?? {};
      left -= Object.keys(settings).length;
      if (left > 0) Object.assign(all, settings);
    }
    Object.assign(all, own);
    done.set(map, all);
    return all;
  };
  return read;
}

/** Services in a docker-compose file. */
export function composeWorkloads(text: string, file: string): Workload[] {
  let doc: unknown;
  try {
    // An alias is the same object again, not a copy, so many cost nothing: a
    // file for 70 services repeats its defaults in each
    doc = parse(text, { ...yamlOptions, maxAliasCount: 20_000 });
  } catch {
    return [];
  }
  const merged = mergeReader();
  const services = merged(record(doc)?.services);
  if (!services) return [];
  const out: Workload[] = [];
  for (const [name, raw] of Object.entries(services).slice(0, MAX_ENTRIES)) {
    const s = merged(raw) ?? {};
    const build = merged(s.build);
    const needs = merged(s.depends_on);
    const dependsOn = needs
      ? Object.keys(needs)
      : list(s.depends_on)
          .map(scalar)
          .filter((d): d is string => !!d);
    const image = scalar(s.image);
    const dockerfile = scalar(build?.dockerfile);
    const base = merged(s.extends);
    const from = scalar(base?.service);
    out.push({
      name,
      aliases: [],
      image: image && withDefaults(image),
      build: scalar(s.build) ?? (build ? (scalar(build.context) ?? '.') : null),
      ...(from ? { extends: { file: scalar(base?.file), service: from } } : {}),
      ...(dockerfile && !dockerfile.includes('$') ? { dockerfile } : {}),
      env: composeEnv(merged(s.environment) ?? s.environment),
      dependsOn,
      file,
    });
  }
  return out;
}

/** Settings as a chart's values give them: `NAME: value`, `- name/value` pairs, `NAME: {value}`. */
export function envPairsOf(v: unknown): EnvPairs {
  if (Array.isArray(v)) return containerEnv(v, () => null);
  const out: EnvPairs = [];
  for (const [name, value] of Object.entries(record(v) ?? {}).slice(0, MAX_ENTRIES)) {
    const s = scalar(value) ?? scalar(record(value)?.value);
    if (s !== null) out.push({ name, value: s });
  }
  return out;
}

/** A container's `env`; `lookUp` finds what a ConfigMap or Secret says ('' when it isn't here). */
function containerEnv(env: unknown, lookUp: (map: string, key: string) => string | null): EnvPairs {
  const out: EnvPairs = [];
  for (const e of list(env)) {
    const pair = record(e);
    const name = scalar(pair?.name);
    if (!name) continue;
    const from = record(pair?.valueFrom);
    const ref = record(from?.configMapKeyRef) ?? record(from?.secretKeyRef);
    const value =
      scalar(pair?.value) ??
      (ref ? (lookUp(scalar(ref.name) ?? '', scalar(ref.key) ?? '') ?? '') : null);
    if (value !== null) out.push({ name, value });
  }
  return out;
}

const WORKLOAD_KINDS = ['Deployment', 'StatefulSet', 'DaemonSet', 'Job', 'CronJob', 'Rollout'];

/**
 * Workloads (Deployments, StatefulSets, Jobs...) in Kubernetes manifests
 * applied together: what one file says of a Service or ConfigMap holds for
 * the Deployment in another.
 */
export function manifestWorkloads(files: Array<{ text: string; file: string }>): Workload[] {
  const docs: Array<{ doc: Record<string, unknown>; file: string }> = [];
  for (const { text, file } of files) {
    try {
      for (const d of parseAllDocuments(text, yamlOptions).slice(0, MAX_ENTRIES)) {
        const doc = d.errors.length ? null : record(d.toJS({ maxAliasCount: 20 }));
        // `kind: List` holds others
        if (doc?.kind === 'List')
          for (const item of list(doc.items)) docs.push({ doc: record(item) ?? {}, file });
        else if (doc) docs.push({ doc, file });
      }
    } catch {
      // Not YAML
    }
  }
  /** ConfigMaps and Secrets, by name. */
  const maps = new Map<string, EnvPairs>();
  const services: Array<{ name: string; selector: Record<string, unknown> }> = [];
  const found: Array<{ workload: Workload; labels: Record<string, unknown>; pods: unknown[] }> = [];
  for (const { doc: d, file } of docs) {
    const kind = scalar(d.kind);
    const name = scalar(record(d.metadata)?.name);
    if (!kind || !name) continue;
    if (kind === 'ConfigMap' || kind === 'Secret') {
      // (a Secret's `data` is encoded: only what's written plainly counts)
      const pairs = composeEnv(kind === 'Secret' ? d.stringData : d.data);
      maps.set(name, [...(maps.get(name) ?? []), ...pairs]);
      continue;
    }
    if (kind === 'Service') {
      services.push({ name, selector: record(record(d.spec)?.selector) ?? {} });
      continue;
    }
    if (!WORKLOAD_KINDS.includes(kind)) continue;
    const podSpec =
      kind === 'CronJob'
        ? record(record(record(record(d.spec)?.jobTemplate)?.spec)?.template)
        : record(record(d.spec)?.template);
    const labels = record(record(podSpec?.metadata)?.labels) ?? {};
    const containers = list(record(podSpec?.spec)?.containers)
      .map(record)
      .filter((c): c is Record<string, unknown> => !!c);
    const image = containers.map((c) => scalar(c.image)).find((i) => i !== null) ?? null;
    found.push({
      workload: {
        name,
        aliases: [],
        image,
        build: null,
        env: [],
        dependsOn: [],
        file,
        deployed: true,
      },
      labels,
      pods: containers,
    });
  }
  const lookUp = (map: string, key: string) =>
    maps.get(map)?.find((p) => p.name === key)?.value ?? null;
  for (const { workload, labels, pods } of found) {
    for (const c of pods.map(record)) {
      workload.env.push(...containerEnv(c?.env, lookUp));
      for (const from of list(c?.envFrom).map(record)) {
        const ref = scalar(record(from?.configMapRef ?? from?.secretRef)?.name);
        workload.env.push(...((ref && maps.get(ref)) || []));
      }
    }
    // A Service selecting its pods makes its name a host name for them
    for (const s of services) {
      const keys = Object.keys(s.selector);
      if (
        keys.length &&
        keys.every((k) => labels[k] === s.selector[k]) &&
        s.name !== workload.name
      ) {
        workload.aliases.push(s.name);
      }
    }
  }
  return found.map((f) => f.workload);
}

/** Workloads in one Kubernetes manifest. */
export const kubernetesWorkloads = (text: string, file: string): Workload[] =>
  manifestWorkloads([{ text, file }]);

/** `KEY=value` lines of an example .env file. */
export function dotenvPairs(text: string): EnvPairs {
  const out: EnvPairs = [];
  for (const raw of text.split('\n').slice(0, 5000)) {
    if (raw.length > MAX_VALUE) continue;
    const line = raw.trim().replace(/^export\s+/, '');
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const name = line.slice(0, eq).trim();
    const value = line
      .slice(eq + 1)
      .trim()
      .replace(/^["']|["']$/g, '');
    if (/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(name)) out.push({ name, value });
  }
  return out.slice(0, MAX_ENTRIES);
}

/**
 * Spring `application.yml` / `application.properties` as environment-style
 * pairs: `spring.kafka.bootstrap-servers` becomes
 * `SPRING_KAFKA_BOOTSTRAP_SERVERS`, and `${KAFKA:localhost:9092}` its default.
 */
export function springPairs(base: string, text: string): EnvPairs {
  const flat: EnvPairs = [];
  const add = (key: string, value: string) => {
    if (flat.length >= MAX_ENTRIES) return;
    flat.push({
      name: key
        .toUpperCase()
        .replace(/[.\-[\]]+/g, '_')
        .replace(/_+$/, ''),
      value: resolvePlaceholder(value),
    });
  };
  if (base.endsWith('.properties')) {
    for (const raw of text.split('\n').slice(0, 5000)) {
      if (raw.length > MAX_VALUE) continue;
      const line = raw.trim();
      if (!line || line.startsWith('#') || line.startsWith('!')) continue;
      const m = /^([\w.\-[\]]+)\s*[=:]\s*(.*)$/.exec(line);
      if (m) add(m[1], m[2]);
    }
    return flat;
  }
  let docs: unknown[];
  try {
    docs = parseAllDocuments(text, yamlOptions)
      .slice(0, 20)
      .map((d) => (d.errors.length ? null : d.toJS({ maxAliasCount: 20 })));
  } catch {
    return flat;
  }
  const walk = (prefix: string, v: unknown, depth: number) => {
    if (depth > 12 || flat.length >= MAX_ENTRIES) return;
    const map = record(v);
    if (map) {
      for (const [k, child] of Object.entries(map))
        walk(prefix ? `${prefix}.${k}` : k, child, depth + 1);
      return;
    }
    if (Array.isArray(v)) {
      v.slice(0, 50).forEach((child, i) => walk(`${prefix}[${i}]`, child, depth + 1));
      return;
    }
    const s = scalar(v);
    if (s !== null && prefix) add(prefix, s);
  };
  for (const doc of docs) walk('', doc, 0);
  return flat;
}

/** `${NAME:default}` → its default (or the placeholder's name when it has none). */
function resolvePlaceholder(value: string): string {
  const m = /^\$\{([\w.-]+)(?::([^}]*))?\}$/.exec(value.trim());
  if (!m) return value.trim();
  return m[2] !== undefined ? m[2] : m[1];
}

/** `orders.shop.svc.cluster.local` → "orders", as another service in the cluster calls it. */
const inCluster = (host: string) => /^([a-z0-9-]+)\.[a-z0-9-]+\.svc(\.|$)/.exec(host)?.[1] ?? host;

/** Host names a setting's value points at: URLs, `host:port` lists, bare hosts. */
export function hostsIn(value: string): string[] {
  const hosts: string[] = [];
  for (const part of value.split(',').slice(0, 20)) {
    const v = part.trim().replace(/^jdbc:/, '');
    const url = /^[a-z][a-z0-9+.-]*:\/\/(?:[^@/\s]*@)?([A-Za-z0-9.-]+)/i.exec(v);
    if (url) {
      hosts.push(inCluster(url[1].toLowerCase()));
      continue;
    }
    const hostPort = /^([A-Za-z][A-Za-z0-9.-]*):\d{2,5}$/.exec(v);
    if (hostPort) hosts.push(inCluster(hostPort[1].toLowerCase()));
  }
  return hosts;
}

/** The database a connection string opens (`postgres://…/orders` → "orders"). */
export function databaseIn(value: string): string | null {
  const v = value.trim().replace(/^jdbc:/, '');
  const m = /^[a-z][a-z0-9+.-]*:\/\/[^/\s?]+\/([A-Za-z0-9_-]{1,63})(?:[?#].*)?$/i.exec(v);
  return m ? m[1] : null;
}
