/**
 * What the Helm charts in a repository deploy: each chart rendered with its
 * own values (and its production ones, when it has them), and read like any
 * Kubernetes manifest. Charts from elsewhere (Bitnami's postgresql, a
 * company's shared service chart) aren't here to render: they're known by
 * name, or by the values they're given.
 */
import { parse as parseYaml } from 'yaml';
import {
  BudgetError,
  dict,
  isDict,
  mergeData,
  parseTemplate,
  Renderer,
  toData,
  truthy,
  type Budget,
  type Defines,
  type Dict,
} from './gotemplate.js';
import { envPairsOf, manifestWorkloads, type EnvPairs, type Workload } from './wiring.js';

/** Templates that say nothing about what runs or what it talks to. */
const UNINTERESTING =
  /(hpa|autoscal|ingress|serviceaccount|pdb|disruption|networkpolic|servicemonitor|podmonitor|prometheus|grafana|role|rbac|certificate|issuer|virtualservice|destinationrule|gateway|httproute|pvc|persistentvolume|storageclass|namespace|podsecurity|psp|limitrange|quota|crd)[\w-]*\.ya?ml$/i;
const PRODUCTION = /^values[-.](prod|production|live)\.ya?ml$/;

export const isChartFile = (path: string) => /(^|\/)Chart\.ya?ml$/.test(path);

/** A chart's own file, its values, or one of its templates (by its path alone). */
export function isHelmFile(path: string): boolean {
  const base = path.split('/').pop() ?? '';
  return (
    isChartFile(path) ||
    /^values\.ya?ml$/.test(base) ||
    PRODUCTION.test(base) ||
    (/(^|\/)templates\//.test(path) &&
      /\.(ya?ml|tpl)$/.test(base) &&
      !/(^|\/)templates\/tests\//.test(path) &&
      !UNINTERESTING.test(base))
  );
}

/** All the rendering one repository gets (about a second at worst). */
const BUDGET = 3_000_000;
const MAX_CHARTS = 100;
const MAX_LEVELS = 5;

interface Chart {
  dir: string;
  name: string;
  library: boolean;
  dependencies: Array<{ name: string; alias?: string; repository: string; condition?: string }>;
  meta: Dict;
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const dirOf = (path: string) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '.');
const inside = (dir: string, path: string) => dir === '.' || path.startsWith(`${dir}/`);
/** "charts/shop" + "../common" → "charts/common". */
function resolvePath(dir: string, to: string): string {
  const parts = dir === '.' ? [] : dir.split('/');
  for (const p of to.split('/')) {
    if (p === '..') parts.pop();
    else if (p && p !== '.') parts.push(p);
  }
  return parts.join('/') || '.';
}

export function helmWorkloads(
  files: string[],
  read: (path: string) => string | undefined,
  /** Is this image a technology the rules know? */
  isTechnology: (image: string) => boolean,
): { workloads: Workload[]; complete: boolean } {
  const budget: Budget = { left: BUDGET };
  const data = (path: string | undefined): Dict => {
    try {
      const text = path && read(path);
      if (!text) return dict();
      const parsed: unknown = parseYaml(text, {
        maxAliasCount: 20,
        prettyErrors: false,
        logLevel: 'error',
      });
      const v = toData(parsed, budget);
      return isDict(v) ? v : dict();
    } catch (err) {
      if (err instanceof BudgetError) throw err;
      return dict();
    }
  };

  const out: Workload[] = [];
  let complete = files.filter(isChartFile).length <= MAX_CHARTS;
  try {
    const charts = new Map<string, Chart>();
    for (const f of files.filter(isChartFile).slice(0, MAX_CHARTS)) {
      const meta = data(f);
      const dir = dirOf(f);
      const own = data([`${dir}/requirements.yaml`].find((r) => files.includes(r)));
      const listed = meta.dependencies ?? own.dependencies;
      charts.set(dir, {
        dir,
        name: str(meta.name) || dir.split('/').pop()!,
        library: meta.type === 'library',
        meta,
        dependencies: (Array.isArray(listed) ? listed : []).filter(isDict).map((d) => ({
          name: str(d.name),
          repository: str(d.repository),
          ...(str(d.alias) ? { alias: str(d.alias) } : {}),
          ...(str(d.condition) ? { condition: str(d.condition) } : {}),
        })),
      });
    }

    // Each chart's own files (not those of the charts inside it)
    const deepest = Array.from(charts.keys()).sort((a, b) => b.length - a.length);
    const filesOf = new Map<string, string[]>();
    for (const f of files) {
      const dir = deepest.find((d) => inside(d, f));
      if (dir !== undefined) filesOf.set(dir, [...(filesOf.get(dir) ?? []), f]);
    }
    const localOf = (chart: Chart, d: Chart['dependencies'][number]): Chart | undefined =>
      (d.repository.startsWith('file://')
        ? charts.get(resolvePath(chart.dir, d.repository.slice('file://'.length)))
        : undefined) ??
      charts.get(chart.dir === '.' ? `charts/${d.name}` : `${chart.dir}/charts/${d.name}`);
    /** The charts it brings along: those it lists, and those in its charts/ folder. */
    const partsOf = (chart: Chart) => {
      const parts = chart.dependencies.map((d) => ({ ...d, chart: localOf(chart, d) }));
      const listed = new Set(parts.map((p) => p.chart?.dir));
      const folder = chart.dir === '.' ? 'charts' : `${chart.dir}/charts`;
      for (const c of charts.values()) {
        if (dirOf(c.dir) === folder && !listed.has(c.dir))
          parts.push({ name: c.dir.split('/').pop()!, repository: '', chart: c });
      }
      return parts;
    };
    // One that another chart brings along is deployed by that one
    const brought = new Set<string>();
    for (const c of charts.values())
      for (const p of partsOf(c)) if (p.chart && p.chart !== c) brought.add(p.chart.dir);

    const valuesOf = (chart: Chart): unknown => {
      const own = filesOf.get(chart.dir) ?? [];
      const at = (test: (base: string) => boolean) =>
        own.find((f) => dirOf(f) === chart.dir && test(f.split('/').pop()!));
      return mergeData(
        data(at((b) => /^values\.ya?ml$/.test(b))),
        data(at((b) => PRODUCTION.test(b))),
        budget,
      );
    };

    const deploy = (chart: Chart, given: unknown, release: string, as: string, level: number) => {
      const values = mergeData(valuesOf(chart), given, budget) as Dict;
      const parts = level < MAX_LEVELS ? partsOf(chart) : [];
      const enabled = (p: { name: string; alias?: string; condition?: string }) => {
        const key = p.alias ?? p.name;
        const paths = (p.condition ?? `${key}.enabled`).split(',').map((c) => c.trim().split('.'));
        for (const path of paths) {
          const v = path.reduce<unknown>((x, k) => (isDict(x) ? x[k] : undefined), values);
          if (v !== undefined) return truthy(v);
        }
        return true;
      };

      const needs: string[] = [];
      for (const p of parts) {
        if (!enabled(p) || p.chart === chart) continue;
        const key = p.alias ?? p.name;
        const own = isDict(values[key]) ? (values[key] as Dict) : dict();
        const passed = mergeData(own, dict([['global', values.global]]), budget);
        if (p.chart) {
          if (!p.chart.library) deploy(p.chart, passed, release, key, level + 1);
          continue;
        }
        // A well-known one (bitnami/postgresql): what it runs, under the names it gives it
        const kind = p.name.replace(/-(ha|cluster|replicaset)$/, '');
        const image = [`bitnami/${kind}`, kind].find(isTechnology);
        const name = key === release || release.includes(key) ? release : `${release}-${key}`;
        const file = `${chart.dir === '.' ? '' : `${chart.dir}/`}Chart.yaml`;
        if (image) {
          needs.push(name);
          out.push({
            ...workload(name, image, file),
            aliases: [key, ...['master', 'primary', 'headless', 'svc'].map((s) => `${name}-${s}`)],
          });
          continue;
        }
        // A shared one the company keeps elsewhere: the values say what it runs
        const guess = fromValues(own, p.alias ?? as, file);
        if (guess) out.push(guess);
      }

      const found = render(chart, values, release, as);
      for (const w of found) {
        w.dependsOn = needs;
        w.chart = chart.dir;
        const short = w.name.startsWith(`${release}-`) ? w.name.slice(release.length + 1) : w.name;
        // The chart's only one goes by the chart's name
        w.names = Array.from(new Set([...(found.length === 1 ? [as] : []), short]));
        out.push(w);
      }
      if (found.length === 0) {
        const file = `${chart.dir === '.' ? '' : `${chart.dir}/`}values.yaml`;
        // (not what it passes to the charts it brings along)
        const passed = new Set(parts.map((p) => p.alias ?? p.name));
        const own = dict(Object.entries(values).filter(([k]) => !passed.has(k) && k !== 'global'));
        const guess = fromValues(own, as, file);
        if (guess) out.push({ ...guess, dependsOn: needs, chart: chart.dir });
      }
    };

    const render = (chart: Chart, values: Dict, release: string, as: string): Workload[] => {
      const defines: Defines = new Map();
      const templates = (c: Chart) =>
        (filesOf.get(c.dir) ?? []).filter((f) =>
          inside(c.dir === '.' ? 'templates' : `${c.dir}/templates`, f),
        );
      const main: Array<{ file: string; nodes: ReturnType<typeof parseTemplate> }> = [];
      const load = (c: Chart, level: number) => {
        if (level > MAX_LEVELS) return;
        // Helpers of the charts it brings along can be used here too
        for (const p of partsOf(c)) if (p.chart && p.chart !== c) load(p.chart, level + 1);
        for (const file of templates(c)) {
          try {
            const nodes = parseTemplate(read(file) ?? '', defines);
            budget.left -= 100;
            if (c === chart && !file.split('/').pop()!.startsWith('_')) main.push({ file, nodes });
          } catch {
            // Not one this can read
          }
        }
      };
      load(chart, 0);
      const renderer = new Renderer(defines, budget);
      const context = dict([
        ['Values', values],
        [
          'Chart',
          dict([
            ...Object.entries(chart.meta).map(
              ([k, v]) => [k[0].toUpperCase() + k.slice(1), v] as [string, unknown],
            ),
            ['Name', as],
          ]),
        ],
        [
          'Release',
          dict([
            ['Name', release],
            ['Namespace', 'default'],
            ['Service', 'Helm'],
            ['Revision', 1],
            ['IsInstall', true],
            ['IsUpgrade', false],
          ]),
        ],
        [
          'Capabilities',
          dict([
            [
              'KubeVersion',
              dict([
                ['Version', 'v1.30.0'],
                ['GitVersion', 'v1.30.0'],
                ['Major', '1'],
                ['Minor', '30'],
              ]),
            ],
            ['APIVersions', dict([['Has', () => true]])],
          ]),
        ],
        [
          'Files',
          dict([
            ['Get', () => ''],
            ['Glob', () => dict()],
            ['Lines', () => []],
          ]),
        ],
      ]);
      const rendered: Array<{ text: string; file: string }> = [];
      for (const { file, nodes } of main) {
        context.Template = dict([
          ['Name', file],
          ['BasePath', dirOf(file)],
        ]);
        try {
          rendered.push({ file, text: renderer.render(nodes, context) });
        } catch (err) {
          if (err instanceof BudgetError) throw err;
        }
      }
      return manifestWorkloads(rendered);
    };

    for (const chart of charts.values()) {
      if (!chart.library && !brought.has(chart.dir))
        deploy(chart, undefined, chart.name, chart.name, 0);
    }
  } catch (err) {
    // Out of budget: what was found so far still counts
    if (!(err instanceof BudgetError)) throw err;
    complete = false;
  }
  return { workloads: out, complete };
}

const workload = (name: string, image: string | null, file: string): Workload => ({
  name,
  aliases: [],
  image,
  build: null,
  env: [],
  dependsOn: [],
  file,
  deployed: true,
});

const ENV_KEYS =
  /^(env|envs|envVars|extraEnv|extraEnvs|extraEnvVars|environment|environmentVariables|config|configMap|configmap|configData|secrets?|settings|variables)$/;

/** A service known only by the values a chart would run it with: its image and settings. */
function fromValues(values: Dict, name: string, file: string): Workload | null {
  const { image } = values;
  const repository = isDict(image)
    ? [str(image.registry), str(image.repository) || str(image.name)].filter(Boolean).join('/')
    : str(image);
  const env: EnvPairs = [];
  const look = (d: Dict, depth: number) => {
    for (const [key, v] of Object.entries(d)) {
      if (ENV_KEYS.test(key)) env.push(...envPairsOf(v));
      if (isDict(v) && depth < 3) look(v, depth + 1);
    }
  };
  look(values, 0);
  const settings = env.filter((e) => /^[A-Z][A-Z0-9_]+$/.test(e.name));
  if (!repository && settings.length === 0) return null;
  return { ...workload(name, repository || null, file), env: settings.slice(0, 500) };
}
