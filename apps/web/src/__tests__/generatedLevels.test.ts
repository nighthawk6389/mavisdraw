import { describe, it, expect, beforeEach, vi } from 'vitest';
import type {
  Diagram,
  LinearElement,
  MavisElement,
  PortalElement,
  TextElement,
} from '@mavisdraw/types';
import { buildProjectModel } from '@mavisdraw/llm';
import { useElementsStore } from '../stores/elementsStore';
import { useDiagramStore } from '../stores/diagramStore';
import { applyDrift, generateMapFromRepo } from '../repo/repoMap';
import { useRepoStore } from '../repo/repoStore';
import { analyzeRepo, diffModels } from '@mavisdraw/compat';
import { portalContents } from '@mavisdraw/export/portal-contents';

// Creating nested diagrams also creates them on the server; not under test here
vi.mock('../services/diagramSync', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/diagramSync')>()),
  registerNewDiagram: vi.fn(),
  catchUpLevels: vi.fn(async () => {}),
}));

const ROOT = 'root-diagram';

beforeEach(() => {
  useElementsStore.setState({
    elements: new Map(),
    history: [],
    historyIndex: -1,
    clipboard: null,
  });
  const root: Diagram = {
    id: ROOT,
    projectId: 'p1',
    parentDiagramId: null,
    parentPortalId: null,
    title: 'Shop',
    viewBackgroundColor: '#fff',
    gridEnabled: true,
    gridSize: 20,
    renderMode: 'clean',
    layers: [],
    createdBy: 'u1',
    createdAt: 1,
    updatedAt: 1,
  };
  useDiagramStore.setState({
    diagrams: new Map([[ROOT, root]]),
    activeDiagramId: ROOT,
    diagramPath: [ROOT],
  });
});

const pkg = (o: Record<string, unknown>) => JSON.stringify(o);
const SHOP: Record<string, string> = {
  'package.json': pkg({ name: 'shop', private: true, workspaces: ['apps/*', 'packages/*'] }),
  'apps/api/package.json': pkg({
    name: '@shop/api',
    description: 'Orders and payments API',
    scripts: { start: 'node .' },
    dependencies: { '@shop/core': 'workspace:*', fastify: '^5', pg: '^8' },
  }),
  'apps/api/src/routes/orders.ts': '',
  'apps/api/openapi.yaml':
    'openapi: 3.0.0\ninfo: { title: Shop API }\npaths:\n  /orders: { get: {}, post: {} }\n',
  'apps/api/migrations/0001_init.sql': 'CREATE TABLE orders (id int);',
  'packages/core/package.json': pkg({ name: '@shop/core' }),
};

const live = () =>
  Array.from(useElementsStore.getState().elements.values()).filter((e) => !e.isDeleted);
const labelOf = (el: MavisElement) =>
  live().find((t) => t.type === 'text' && (t as TextElement).containerId === el.id) as
    | TextElement
    | undefined;
const named = (diagramId: string, label: string) =>
  live().find((e) => e.diagramId === diagramId && labelOf(e)?.text === label);

async function generate() {
  await generateMapFromRepo(
    { name: 'shop', files: Object.keys(SHOP), read: (p) => SHOP[p] },
    { kind: 'folder', label: 'shop' },
  );
  const api = live().find(
    (e): e is PortalElement => e.type === 'portal' && (e as PortalElement).label === 'api',
  )!;
  return { api, level: api.targetDiagramId };
}

describe('a generated component’s level', () => {
  it('shows the component, what it offers and uses, its tables, and a note on what it is', async () => {
    const { api, level } = await generate();
    const here = live().filter((e) => e.diagramId === level);
    const labels = here
      .filter((e) => e.type === 'text' && (e as TextElement).containerId)
      .map((e) => (e as TextElement).text)
      .filter((t) => t !== 'reads/writes')
      .sort();
    expect(labels).toEqual(['PostgreSQL', 'Shop API\n2 endpoints: /orders', 'api', 'core']);
    // Notes are free text: what it is, and its tables
    const notes = here
      .filter((e) => e.type === 'text' && !(e as TextElement).containerId)
      .map((e) => (e as TextElement).text);
    expect(notes).toEqual(
      expect.arrayContaining([
        'Orders and payments API\nFastify · apps/api\nCode: routes (1 file)',
        'Tables: orders',
      ]),
    );
    // Connected as on the level above; the notes aren't
    const self = named(level, 'api')!;
    const pg = named(level, 'PostgreSQL')!;
    const arrows = here.filter((e) => e.type === 'arrow') as LinearElement[];
    expect(
      arrows.some(
        (a) => a.startBinding?.elementId === self.id && a.endBinding?.elementId === pg.id,
      ),
    ).toBe(true);
    expect(arrows.every((a) => a.startBinding && a.endBinding)).toBe(true);
    expect(arrows).toHaveLength(3);
    // The portal and the shape inside are the same component
    expect(self.componentId).toBeTruthy();
    expect(self.componentId).toBe(api.componentId);
  });

  it('every shape for one thing is one component of the model, on every level', async () => {
    const { api, level } = await generate();
    const scene = {
      rootDiagramId: ROOT,
      diagrams: Array.from(useDiagramStore.getState().diagrams.values()),
      elements: live(),
    };
    const model = buildProjectModel(scene);
    const byName = (name: string) => model.components.filter((c) => c.name === name);
    // PostgreSQL at the top and inside api: one component, drawn twice
    expect(byName('PostgreSQL')).toHaveLength(1);
    expect(
      byName('PostgreSQL')[0]
        .appearances.map((a) => a.diagramId)
        .sort(),
    ).toEqual([ROOT, level].sort());
    // api is one component (its card and itself on its level), not inside itself
    expect(byName('api')).toHaveLength(1);
    expect(byName('api')[0].parents).toEqual([]);
    // core is drawn on api's level as context: not a part of api
    expect(byName('core')[0].parents).toEqual([]);
    // What api offers is part of it
    const http = model.components.find((c) => c.name.startsWith('Shop API'))!;
    expect(http.parents).toEqual([api.componentId]);
  });

  it('its card lists what’s in it: not itself, nor what it works with', async () => {
    const { level } = await generate();
    const { elements } = useElementsStore.getState();
    expect(portalContents(elements, level)).toEqual(['Shop API']);
    // …and with nothing of its own, what it is
    const core = live().find((e) => (e as PortalElement).label === 'core') as PortalElement;
    expect(portalContents(elements, core.targetDiagramId)).toEqual(['packages/core']);
  });

  it('itself stands out there, and what it works with leads to its own level', async () => {
    const { level } = await generate();
    const core = live().find((e) => (e as PortalElement).label === 'core') as PortalElement;
    const other = named(level, 'core')!;
    expect(other.link).toBe(`diagram:${core.targetDiagramId}`);
    expect(other.componentId).toBe(core.componentId);
    const self = named(level, 'api')!;
    expect(self.link ?? null).toBeNull();
    expect(self.strokeWidth).toBeGreaterThan(other.strokeWidth);
    expect(self.strokeColor).not.toBe(other.strokeColor);
  });
});

describe('a drift fix keeps a component’s own level in step', () => {
  const NOW = {
    ...SHOP,
    'apps/api/package.json': JSON.stringify({
      name: '@shop/api',
      description: 'Orders and payments API',
      scripts: { start: 'node .' },
      dependencies: { fastify: '^5', pg: '^8', ioredis: '^5' },
    }),
  };
  const model = (files: Record<string, string>) =>
    analyzeRepo({ name: 'shop', files: Object.keys(files), read: (p) => files[p] });

  async function setUp() {
    const { api, level } = await generate();
    const before = model(SHOP);
    useRepoStore.setState({
      source: {
        kind: 'folder',
        label: 'shop',
        model: before,
        generatedAt: '2026-11-30T00:00:00.000Z',
        generatedBy: 'u1',
      },
    } as Partial<ReturnType<typeof useRepoStore.getState>>);
    return { api, level, drift: diffModels(before, model(NOW)) };
  }
  const shapeNamed = (diagramId: string, label: string) => named(diagramId, label);
  const connected = (a: MavisElement, b: MavisElement) =>
    live().some(
      (e) =>
        e.type === 'arrow' &&
        (e as LinearElement).startBinding?.elementId === a.id &&
        (e as LinearElement).endBinding?.elementId === b.id,
    );

  it('a new cache: drawn above, and on the component’s level as the same component', async () => {
    const { api, level, drift } = await setUp();
    const caches = drift.find((d) => d.kind === 'resource-added')!;
    expect(await applyDrift(caches)).toBeNull();
    const top = shapeNamed(ROOT, 'Redis')!;
    const inside = shapeNamed(level, 'Redis')!;
    expect(inside.componentId ?? inside.id).toBe(top.componentId ?? top.id);
    expect(connected(named(level, 'api')!, inside)).toBe(true);
    expect(connected(api, top)).toBe(true);
  });

  it('a new app: drawn with what it works with, a change at a time', async () => {
    const { api } = await setUp();
    const drift = diffModels(
      model(SHOP),
      model({
        ...SHOP,
        'apps/refunds/package.json': JSON.stringify({
          name: '@shop/refunds',
          scripts: { start: 'node .' },
          dependencies: { '@shop/api': 'workspace:*', ioredis: '^5' },
        }),
      }),
    );
    expect(drift.map((d) => d.kind)).toEqual([
      'component-added',
      'dependency-added',
      'resource-added',
    ]);
    for (const change of drift) expect(await applyDrift(change)).toBeNull();
    const refunds = live().find(
      (e): e is PortalElement => e.type === 'portal' && (e as PortalElement).label === 'refunds',
    )!;
    expect(connected(refunds, api)).toBe(true);
    expect(connected(refunds, shapeNamed(ROOT, 'Redis')!)).toBe(true);
  });

  it('a dependency dropped: gone from both components’ levels, stand-ins too', async () => {
    const { level } = await setUp();
    const core = live().find(
      (e): e is PortalElement => e.type === 'portal' && (e as PortalElement).label === 'core',
    )!;
    expect(named(level, 'core')).toBeTruthy();
    expect(named(core.targetDiagramId, 'api')).toBeTruthy();
    const dropped = diffModels(model(SHOP), {
      ...model(SHOP),
      components: model(SHOP).components.map((c) =>
        c.id === 'apps/api' ? { ...c, dependsOn: [] } : c,
      ),
    }).find((d) => d.kind === 'dependency-removed')!;
    expect(await applyDrift(dropped)).toBeNull();
    expect(named(level, 'core')).toBeUndefined();
    expect(named(core.targetDiagramId, 'api')).toBeUndefined();
    // …and back: drawn again on both
    const added = diffModels(
      { ...model(SHOP), components: model(SHOP).components.map((c) => ({ ...c, dependsOn: [] })) },
      model(SHOP),
    ).find((d) => d.kind === 'dependency-added')!;
    expect(await applyDrift(added)).toBeNull();
    expect(connected(named(level, 'api')!, named(level, 'core')!)).toBe(true);
    expect(
      connected(named(core.targetDiagramId, 'api')!, named(core.targetDiagramId, 'core')!),
    ).toBe(true);
  });
});

describe('a drift fix on a map nested by folder', () => {
  const lib = (path: string, dependencies: string[] = [], name = path.split('/').pop()!) => ({
    [`${path}/package.json`]: pkg({
      name: `@big/${name}`,
      dependencies: Object.fromEntries(dependencies.map((d) => [d, d.startsWith('@') ? '*' : '1'])),
    }),
    [`${path}/src/index.ts`]: '',
  });
  const files = (more: Record<string, string> = {}): Record<string, string> => ({
    'package.json': pkg({
      name: 'big',
      workspaces: ['apps/*', 'providers/google/*', 'providers/amazon/*', 'sdk/*'],
    }),
    ...['web', 'api', 'worker'].reduce(
      (all, a) => ({
        ...all,
        [`apps/${a}/package.json`]: pkg({ name: `@big/${a}`, scripts: { start: 'node .' } }),
      }),
      {},
    ),
    ...Object.assign({}, ...Array.from({ length: 12 }, (_, i) => lib(`providers/google/g${i}`))),
    ...Object.assign({}, ...Array.from({ length: 9 }, (_, i) => lib(`providers/amazon/a${i}`))),
    ...Object.assign({}, ...Array.from({ length: 7 }, (_, i) => lib(`sdk/s${i}`))),
    ...more,
  });
  const snapshotOf = (more?: Record<string, string>) => {
    const all = files(more);
    return { name: 'big', files: Object.keys(all), read: (p: string) => all[p] };
  };
  const modelOf = (more?: Record<string, string>) => analyzeRepo(snapshotOf(more));
  const connected = (a: MavisElement, b: MavisElement) =>
    live().some(
      (e) =>
        e.type === 'arrow' &&
        (e as LinearElement).startBinding?.elementId === a.id &&
        (e as LinearElement).endBinding?.elementId === b.id,
    );
  const portal = (label: string) =>
    live().find(
      (e): e is PortalElement => e.type === 'portal' && (e as PortalElement).label === label,
    )!;
  const apply = async (before?: Record<string, string>, after?: Record<string, string>) => {
    const drift = diffModels(modelOf(before), modelOf(after));
    useRepoStore.setState({
      source: {
        kind: 'folder',
        label: 'big',
        model: modelOf(after),
        generatedAt: '2026-11-30T00:00:00.000Z',
        generatedBy: 'u1',
      },
    } as Partial<ReturnType<typeof useRepoStore.getState>>);
    expect(drift.length).toBeGreaterThan(0);
    for (const change of drift) expect(await applyDrift(change)).toBeNull();
    return drift.map((d) => d.kind);
  };
  const map = async (more?: Record<string, string>) => {
    await generateMapFromRepo(snapshotOf(more), { kind: 'folder', label: 'big' });
    expect(portal('g1').diagramId).not.toBe(portal('a1').diagramId);
    expect(portal('s1').diagramId).not.toBe(portal('a1').diagramId);
  };

  it('a new part joins those in its folder, however deep', async () => {
    await map();
    expect(await apply({}, lib('providers/amazon/bedrock'))).toEqual(['component-added']);
    expect(portal('bedrock').diagramId).toBe(portal('a1').diagramId);
  });

  it('a dependency across levels is drawn between what holds them, and stays while others need it', async () => {
    await map();
    const one = lib('providers/amazon/a1', ['@big/s1']);
    const two = { ...one, ...lib('providers/amazon/a2', ['@big/s3']) };
    expect(await apply({}, one)).toEqual(['dependency-added']);
    const [providers, sdk] = [portal('providers'), portal('sdk')];
    expect(providers.diagramId).toBe(sdk.diagramId);
    expect(connected(providers, sdk)).toBe(true);
    // …and on both parts' own levels, by name
    expect(named(portal('a1').targetDiagramId, 's1')).toBeTruthy();
    expect(named(portal('s1').targetDiagramId, 'a1')).toBeTruthy();

    // Another needs it too: when one's gone the arrow stays, and goes with the last
    await apply(one, two);
    await apply(two, lib('providers/amazon/a2', ['@big/s3']));
    expect(connected(portal('providers'), portal('sdk'))).toBe(true);
    await apply(lib('providers/amazon/a2', ['@big/s3']), {});
    expect(connected(portal('providers'), portal('sdk'))).toBe(false);
  });

  it('a database that parts of several levels use is found where it’s drawn', async () => {
    const both = {
      ...lib('providers/amazon/a1', ['ioredis']),
      ...lib('sdk/s1', ['ioredis']),
    };
    await map(both);
    const redis = () => live().filter((e) => labelOf(e)?.text === 'Redis');
    const above = () => redis().filter((e) => e.diagramId === portal('providers').diagramId);
    expect(above()).toHaveLength(1);
    // Another of the providers uses it: nothing more to draw up there
    await apply(both, { ...both, ...lib('providers/amazon/a3', ['ioredis']) });
    expect(above()).toHaveLength(1);
    expect(named(portal('a3').targetDiagramId, 'Redis')).toBeTruthy();
  });
});
