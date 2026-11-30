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
import { generateMapFromRepo } from '../repo/repoMap';
import { portalContents } from '../editor/portalContents';

// Creating nested diagrams also creates them on the server; not under test here
vi.mock('../services/diagramSync', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/diagramSync')>()),
  registerNewDiagram: vi.fn(),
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
      .filter((t) => !['reads/writes', 'uses'].includes(t))
      .sort();
    expect(labels).toEqual(['PostgreSQL', 'Shop API (2 endpoints)\n/orders', 'api', 'core']);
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

  it('its card lists what’s on its level, not itself', async () => {
    const { level } = await generate();
    const names = portalContents(useElementsStore.getState().elements, level);
    expect(names).not.toContain('api');
    expect(names).toEqual(expect.arrayContaining(['PostgreSQL', 'core']));
  });
});
