import { describe, it, expect, beforeEach, vi } from 'vitest';
import type {
  Diagram,
  DiagramProposal,
  LinearElement,
  MavisElement,
  PortalElement,
  RectangleElement,
  TextElement,
} from '@mavisdraw/types';
import { parseMermaidFlowchart } from '@mavisdraw/compat';
import { useElementsStore } from '../stores/elementsStore';
import { lastStep } from '../editor/undoAction';
import { useDiagramStore } from '../stores/diagramStore';
import { linearMidpoint } from '../stores/elementBindings';
import { findDirtyDiagrams, recordSaved, resetSaveTracking } from '../services/saveTracker';
import { computeLayout, tidyUpDiagram } from '../layout/autoLayout';
import { importMermaidGraph } from '../import/mermaidImport';
import { applyProposal } from '../components/agent/applyProposal';
import { segmentCrossesRect } from '@mavisdraw/math';
import { computeElbowPoints, connectorLabelPoint } from '../components/canvas/HitTesting';

// Creating nested diagrams also creates them on the server; not under test here
const saveRelationship = vi.hoisted(() => vi.fn(async () => ({})));
vi.mock('../services/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/api')>()),
  apiSaveRelationship: saveRelationship,
}));

const catchUpLevels = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('../services/diagramSync', () => ({
  registerNewDiagram: vi.fn(),
  catchUpLevels,
}));

const ROOT = 'root-diagram';

function resetStores() {
  useElementsStore.setState({ elements: new Map(), history: [], historyIndex: -1, clipboard: null });
  const root: Diagram = {
    id: ROOT,
    projectId: 'p1',
    parentDiagramId: null,
    parentPortalId: null,
    title: 'Root',
    viewBackgroundColor: '#fff',
    gridEnabled: true,
    gridSize: 20,
    renderMode: 'clean',
    layers: [],
    createdBy: 'u1',
    createdAt: 1,
    updatedAt: 1,
  };
  useDiagramStore.setState({ diagrams: new Map([[ROOT, root]]), activeDiagramId: ROOT, diagramPath: [ROOT] });
  resetSaveTracking();
}

const store = () => useElementsStore.getState();
const all = () => Array.from(store().elements.values()).filter((e) => !e.isDeleted);
const textOf = (el: MavisElement) => (el as TextElement).text;

function labelOfBox(el: MavisElement): string {
  const label = el.boundElements.find((b) => b.type === 'text');
  return label ? textOf(store().elements.get(label.id)!) : el.id;
}

function labelled(diagramId: string): Map<string, MavisElement> {
  const els = Array.from(store().elements.values()).filter((e) => e.diagramId === diagramId && !e.isDeleted);
  const out = new Map<string, MavisElement>();
  for (const t of els) {
    if (t.type === 'text' && t.containerId) out.set(textOf(t), store().elements.get(t.containerId)!);
  }
  for (const p of els) if (p.type === 'portal') out.set((p as PortalElement).label, p);
  return out;
}

/** A connector's route as it's drawn, in canvas coordinates. */
const routeOf = (arrow: LinearElement) =>
  computeElbowPoints(arrow, useElementsStore.getState().elements).map(([x, y]) => ({
    x: arrow.x + x,
    y: arrow.y + y,
  }));

describe('connector labels', () => {
  beforeEach(resetStores);

  it('computes the midpoint along a polyline', () => {
    const arrow = store().createElement('arrow', ROOT, 100, 100, 200, 0) as LinearElement;
    arrow.points = [
      [0, 0],
      [100, 0],
      [100, 100],
    ];
    expect(linearMidpoint(arrow)).toEqual({ x: 200, y: 100 });
  });

  it('keeps a label centred on its connector as shapes move', () => {
    const a = store().createElement('rectangle', ROOT, 0, 0, 100, 60);
    const b = store().createElement('rectangle', ROOT, 400, 0, 100, 60);
    store().addElement(a);
    store().addElement(b);
    const arrow = store().createElement('arrow', ROOT, 100, 30, 300, 0) as LinearElement;
    store().addElement(arrow);
    store().bindArrow(arrow.id, 'start', a.id, 0);
    store().bindArrow(arrow.id, 'end', b.id, 0);
    const label = store().createBoundText(arrow.id, 'REST');
    store().updateElement(label.id, { width: 40, height: 20 } as Partial<MavisElement>);

    store().moveElementWithBindings(b.id, 400, 300);

    const movedArrow = store().elements.get(arrow.id) as LinearElement;
    const movedLabel = store().elements.get(label.id)!;
    const mid = linearMidpoint(movedArrow);
    expect(movedLabel.x + movedLabel.width / 2).toBeCloseTo(mid.x, 5);
    expect(movedLabel.y + movedLabel.height / 2).toBeCloseTo(mid.y, 5);
  });
});

describe('save tracking across diagrams', () => {
  beforeEach(resetStores);

  it('reports only diagrams whose elements changed since load/save', () => {
    const a = store().createElement('rectangle', ROOT, 0, 0, 10, 10);
    const b = store().createElement('rectangle', 'child', 0, 0, 10, 10);
    useElementsStore.setState({ elements: new Map([[a.id, a], [b.id, b]]) });
    const diagrams = new Map(useDiagramStore.getState().diagrams);
    diagrams.set('child', { ...diagrams.get(ROOT)!, id: 'child', parentDiagramId: ROOT });
    recordSaved(ROOT, [a]);
    recordSaved('child', [b]);

    expect(findDirtyDiagrams(store().elements, diagrams)).toEqual([]);

    store().updateElement(b.id, { x: 50 });
    expect(findDirtyDiagrams(store().elements, diagrams).map((d) => d.diagram.id)).toEqual(['child']);
  });

  it('treats a deletion as a change', () => {
    const a = store().createElement('rectangle', ROOT, 0, 0, 10, 10);
    useElementsStore.setState({ elements: new Map([[a.id, a]]) });
    recordSaved(ROOT, [a]);
    store().deleteElements([a.id]);
    const dirty = findDirtyDiagrams(store().elements, useDiagramStore.getState().diagrams);
    expect(dirty.map((d) => [d.diagram.id, d.elements.length])).toEqual([[ROOT, 0]]);
  });

  it('ignores diagrams that were never loaded and are empty', () => {
    expect(findDirtyDiagrams(store().elements, useDiagramStore.getState().diagrams)).toEqual([]);
  });
});

describe('auto-layout', () => {
  beforeEach(resetStores);

  it('lays a chain out along the requested direction without overlaps', async () => {
    const nodes = ['a', 'b', 'c'].map((id) => ({ id, width: 100, height: 60 }));
    const edges = [
      { from: 'a', to: 'b' },
      { from: 'b', to: 'c' },
    ];
    const lr = await computeLayout(nodes, edges, 'LR');
    expect(lr.get('a')!.x).toBeLessThan(lr.get('b')!.x);
    expect(lr.get('b')!.x).toBeLessThan(lr.get('c')!.x);
    const tb = await computeLayout(nodes, edges, 'TB');
    expect(tb.get('a')!.y).toBeLessThan(tb.get('c')!.y);
    // Normalized to start at the origin
    expect(Math.min(...Array.from(tb.values()).map((p) => p.x))).toBe(0);
  });

  it('tidy up lays a flow out left to right, its connectors at right angles', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) {
      // Piled up: no direction to keep
      const el = store().createElement('rectangle', ROOT, 10 * i, 10 * i, 120, 80);
      store().addElement(el);
      ids.push(el.id);
    }
    // Two from the first: they leave its right side at different points
    const links: Array<[number, number]> = [
      [0, 1],
      [0, 2],
    ];
    const arrows = links.map(([a, b]) => {
      const arrow = store().createElement('arrow', ROOT, 0, 0, 10, 10);
      store().addElement(arrow);
      store().updateElement(arrow.id, { autoRoute: true } as Partial<MavisElement>);
      store().bindArrow(arrow.id, 'start', ids[a], 0);
      store().bindArrow(arrow.id, 'end', ids[b], 0);
      return arrow.id;
    });
    expect(await tidyUpDiagram(ROOT)).toBe(true);
    const [first, second, third] = ids.map((id) => store().elements.get(id)!);
    expect(second.x).toBeGreaterThan(first.x + first.width);
    expect(third.x).toBeGreaterThan(first.x + first.width);
    const laid = arrows.map((id) => store().elements.get(id) as LinearElement);
    for (const a of laid) {
      expect(a.routingMode).toBe('elbow');
      expect(a.autoRoute).toBe(false);
      expect(a.startBinding?.anchor?.[0]).toBe(1);
    }
    expect(laid[0].startBinding!.anchor![1]).not.toBe(laid[1].startBinding!.anchor![1]);
  });

  it('tidy up separates overlapping connected shapes in one undo step', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) {
      const el = store().createElement('rectangle', ROOT, 10 * i, 10 * i, 120, 80);
      store().addElement(el);
      ids.push(el.id);
    }
    for (let i = 0; i < 2; i++) {
      const arrow = store().createElement('arrow', ROOT, 0, 0, 10, 10);
      store().addElement(arrow);
      store().bindArrow(arrow.id, 'start', ids[i], 0);
      store().bindArrow(arrow.id, 'end', ids[i + 1], 0);
    }
    const before = ids.map((id) => ({ ...store().elements.get(id)! }));

    expect(await tidyUpDiagram(ROOT)).toBe(true);
    const after = ids.map((id) => store().elements.get(id)!);
    for (let i = 0; i < after.length; i++) {
      for (let j = i + 1; j < after.length; j++) {
        const p = after[i];
        const q = after[j];
        const overlap = p.x < q.x + q.width && q.x < p.x + p.width && p.y < q.y + q.height && q.y < p.y + p.height;
        expect(overlap).toBe(false);
      }
    }
    store().undo();
    expect(ids.map((id) => store().elements.get(id)!.x)).toEqual(before.map((b) => b.x));
  });

  it('tidy up puts a label that was dragged off its line back on it', async () => {
    const ids = [0, 1].map((i) => {
      const el = store().createElement('rectangle', ROOT, 400 * i, 200 * i, 120, 80);
      store().addElement(el);
      return el.id;
    });
    const arrow = store().createElement('arrow', ROOT, 0, 0, 10, 10);
    store().addElement(arrow);
    store().bindArrow(arrow.id, 'start', ids[0], 0);
    store().bindArrow(arrow.id, 'end', ids[1], 0);
    store().createBoundText(arrow.id, 'calls');
    store().updateElement(arrow.id, { labelOffset: [0, -90] } as Partial<MavisElement>);
    expect(await tidyUpDiagram(ROOT)).toBe(true);
    expect((store().elements.get(arrow.id) as LinearElement).labelOffset).toBeUndefined();
  });

  it('tidy up leaves room for the names below icons', async () => {
    const [from, ...others] = ['Gateway', 'Object storage', 'Search index'].map((name) => {
      const el = store().createElement('rectangle', ROOT, 0, 0, 64, 64);
      store().addElement({ ...el, icon: 'bucket', labelSide: 'bottom' } as MavisElement);
      return { id: el.id, label: store().createBoundText(el.id, name).id };
    });
    for (const { id } of others) {
      const arrow = store().createElement('arrow', ROOT, 0, 0, 10, 10);
      store().addElement(arrow);
      store().bindArrow(arrow.id, 'start', from.id, 0);
      store().bindArrow(arrow.id, 'end', id, 0);
    }
    expect(await tidyUpDiagram(ROOT)).toBe(true);
    const at = (id: string) => store().elements.get(id)!;
    const [upper, lower] = others.sort((a, b) => at(a.id).y - at(b.id).y);
    const label = at(upper.label);
    expect(label.y).toBeGreaterThan(at(upper.id).y + 64);
    expect(at(lower.id).y).toBeGreaterThan(label.y + label.height + 20);
  });
});

describe('Mermaid import', () => {
  beforeEach(resetStores);

  const SOURCE = `flowchart LR
    user((User)) -->|HTTPS| web[Web]
    web --> api
    web --> db
    subgraph backend [Backend]
      api[API] -->|SQL| db[(DB)]
    end`;

  it('turns subgraphs into portals with nested diagrams', async () => {
    const result = await importMermaidGraph(parseMermaidFlowchart(SOURCE), { x: 0, y: 0 });
    expect(result.diagrams).toBe(1);
    const root = labelled(ROOT);
    const portal = root.get('Backend') as PortalElement;
    expect(portal.type).toBe('portal');
    const child = useDiagramStore.getState().diagrams.get(portal.targetDiagramId)!;
    expect(child.parentDiagramId).toBe(ROOT);
    expect(child.parentPortalId).toBe(portal.id);
    // Shapes API and DB, plus the SQL connector label between them
    expect(Array.from(labelled(child.id).keys()).sort()).toEqual(['API', 'DB', 'SQL']);
  });

  it('lifts cross-boundary links to the portal and merges duplicates', async () => {
    await importMermaidGraph(parseMermaidFlowchart(SOURCE), { x: 0, y: 0 });
    const root = labelled(ROOT);
    const web = root.get('Web')!;
    const portal = root.get('Backend')!;
    // web --> api and web --> db both become one Web → Backend arrow
    const rootArrows = all().filter((e) => e.diagramId === ROOT && e.type === 'arrow') as LinearElement[];
    const webToPortal = rootArrows.filter(
      (a) => a.startBinding?.elementId === web.id && a.endBinding?.elementId === portal.id,
    );
    expect(webToPortal).toHaveLength(1);
    expect(rootArrows).toHaveLength(2); // + User → Web
  });

  it('no connector runs through a shape it doesn’t join, and no label sits on one', async () => {
    // The services map a new user generated, where lines crossed boxes
    const graph = parseMermaidFlowchart(`flowchart LR
      orders[orders] -->|calls| stripe[Stripe]
      orders -->|publishes| op[order-placed]
      orders -->|calls| ledger[ledger]
      op -->|consumed by| billing[billing]
      op -->|consumed by| notifications[notifications]
      billing -->|uses| ledger
      billing -->|publishes| ii[invoice-issued]
      ii -->|consumed by| notifications
      notifications -->|calls| sendgrid[SendGrid]`);
    await importMermaidGraph(graph, { x: 0, y: 0 });
    const shapes = all().filter((e) => e.type === 'rectangle');
    expect(shapes).toHaveLength(8);
    const arrows = all().filter((e) => e.type === 'arrow') as LinearElement[];
    for (const arrow of arrows) {
      const joins = [arrow.startBinding?.elementId, arrow.endBinding?.elementId];
      const others = shapes.filter((s) => !joins.includes(s.id));
      // As drawn: its route at right angles
      const route = routeOf(arrow);
      for (let i = 1; i < route.length; i++) {
        const [p, q] = [route[i - 1], route[i]];
        for (const s of others) {
          expect(segmentCrossesRect(p, q, s), `${arrow.id} × ${s.id}`).toBe(false);
        }
      }
    }
    // Labels where they're drawn
    const labels = all().flatMap((e) => {
      const arrow = arrows.find((a) => e.type === 'text' && a.id === e.containerId);
      if (!arrow) return [];
      const at = connectorLabelPoint(arrow, useElementsStore.getState().elements);
      return [{ ...e, x: at.x - e.width / 2, y: at.y - e.height / 2 }];
    });
    expect(labels).toHaveLength(9);
    for (const label of labels) {
      for (const s of shapes) {
        const overlaps =
          label.x < s.x + s.width &&
          label.x + label.width > s.x &&
          label.y < s.y + s.height &&
          label.y + label.height > s.y;
        expect(overlaps, `${textOf(label)} on a shape`).toBe(false);
      }
    }
    // …or on another label
    for (const [i, l] of labels.entries()) {
      for (const m of labels.slice(i + 1)) {
        const clash =
          l.x < m.x + m.width &&
          l.x + l.width > m.x &&
          l.y < m.y + m.height &&
          l.y + l.height > m.y;
        expect(clash, `${textOf(l)} on ${textOf(m)}`).toBe(false);
      }
    }
  });

  it('a connector whose straight line would cut through shapes bends around them', async () => {
    await importMermaidGraph(
      parseMermaidFlowchart(`flowchart TB
        a[A] --> b[B] --> c[C] --> d[D]
        a --> d`),
      { x: 0, y: 0 },
    );
    const root = labelled(ROOT);
    const [a, b, c, d] = ['A', 'B', 'C', 'D'].map((n) => root.get(n)!);
    const arrows = all().filter((e) => e.type === 'arrow') as LinearElement[];
    const skip = arrows.find(
      (x) => x.startBinding?.elementId === a.id && x.endBinding?.elementId === d.id,
    )!;
    expect(skip.routingMode).toBe('elbow');
    const route = routeOf(skip);
    expect(route.length).toBeGreaterThan(2);
    for (let i = 1; i < route.length; i++) {
      const [p, q] = [route[i - 1], route[i]];
      // Right angles only
      expect(Math.abs(p.x - q.x) < 0.5 || Math.abs(p.y - q.y) < 0.5).toBe(true);
      expect(segmentCrossesRect(p, q, b)).toBe(false);
      expect(segmentCrossesRect(p, q, c)).toBe(false);
    }
    // Still on the shapes it joins
    expect(skip.startBinding?.elementId).toBe(a.id);
    expect(skip.endBinding?.elementId).toBe(d.id);
    // Neighbours: a line, or one step at most
    for (const x of arrows.filter((y) => y !== skip)) {
      expect(routeOf(x).length).toBeLessThanOrEqual(4);
    }
  });

  it('gives a database or a queue room for its label inside its lid and ends', async () => {
    const graph = parseMermaidFlowchart(`flowchart LR
      svc[Orders] --> db[orders PostgreSQL database]
      svc --> topic[order-placed Kafka topic]
      svc --> box[order-placed Kafka topic]`);
    await importMermaidGraph(graph, { x: 0, y: 0 }, {
      nodeExtras: (id) =>
        id === 'db' ? { type: 'cylinder' } : id === 'topic' ? { type: 'queue' } : undefined,
    });
    const shapes = all().filter((e) => e.diagramId === ROOT && e.type !== 'text');
    const label = (shape: MavisElement) =>
      all().find(
        (e) => e.type === 'text' && (e as TextElement).containerId === shape.id,
      ) as TextElement;
    const db = shapes.find((e) => e.type === 'cylinder')!;
    const queue = shapes.find((e) => e.type === 'queue')!;
    const plain = shapes.find((e) => e.type === 'rectangle' && label(e).text.includes('Kafka'))!;
    // Bigger than the same label in a box, by the ends
    expect(queue.width).toBeGreaterThan(plain.width);
    expect(db.height).toBeGreaterThan(70);
    // The labels sit inside, clear of the lid and the ends
    const inside = (text: TextElement, top: number, left: number, right: number) => {
      const shape = all().find((e) => e.id === text.containerId)!;
      expect(text.y).toBeGreaterThanOrEqual(shape.y + top);
      expect(text.x).toBeGreaterThanOrEqual(shape.x + left);
      expect(text.x + text.width).toBeLessThanOrEqual(shape.x + shape.width - right);
    };
    inside(label(db), 20, 0, 0);
    inside(label(queue), 0, 15, 30);
  });

  it('draws a node as a pattern, at least its own size, its label clear of the glyph', async () => {
    const graph = parseMermaidFlowchart(`flowchart LR
      svc[Orders] --> dlq[orders-dlq]`);
    await importMermaidGraph(graph, { x: 0, y: 0 }, {
      nodeExtras: (id) => (id === 'dlq' ? { type: 'rectangle', stencil: 'dead-letter' } : undefined),
    });
    const dlq = all().find(
      (e) => e.type === 'rectangle' && (e as RectangleElement).stencil === 'dead-letter',
    )!;
    expect(dlq.width).toBeGreaterThanOrEqual(230);
    // In its colours: what couldn't be delivered is red
    expect(dlq.strokeColor).toBe('#e03131');
    // The service it's next to is left as it was
    const svc = all().find((e) => e.type === 'rectangle' && e.id !== dlq.id)!;
    expect(svc.strokeColor).toBe('#1e1e1e');
    expect(dlq.height).toBeGreaterThanOrEqual(72);
    const text = all().find(
      (e) => e.type === 'text' && (e as TextElement).containerId === dlq.id,
    ) as TextElement;
    expect(text.text).toBe('orders-dlq');
    // Its ⊗ is on the left
    expect(text.x).toBeGreaterThan(dlq.x + 40);
  });

  it('is a single undo step', async () => {
    await importMermaidGraph(parseMermaidFlowchart(SOURCE), { x: 0, y: 0 });
    expect(all().length).toBeGreaterThan(5);
    store().undo();
    expect(all()).toHaveLength(0);
  });
});

describe('applying AI proposals', () => {
  beforeEach(resetStores);

  it('connects new shapes to existing ones by label, only within the diagram', async () => {
    // An "API" exists here and in another diagram
    const api = store().createElement('rectangle', ROOT, 0, 0, 140, 70);
    store().addElement(api);
    store().createBoundText(api.id, 'API');
    const elsewhere = store().createElement('rectangle', 'other-diagram', 0, 0, 140, 70);
    store().addElement(elsewhere);
    store().createBoundText(elsewhere.id, 'Cache');

    const result = await applyProposal({
      proposalId: 'p1',
      description: 'Add a cache',
      status: 'pending',
      changes: [{ action: 'add', elementType: 'rectangle', label: 'Cache' }],
      connections: [{ fromLabel: 'API', toLabel: 'Cache', label: 'reads' }],
    });

    expect(result).toEqual({
      added: 1,
      modified: 0,
      deleted: 0,
      connected: 1,
      recorded: 0,
      step: lastStep(),
    });
    const arrow = all().find((e) => e.type === 'arrow') as LinearElement;
    expect(arrow.diagramId).toBe(ROOT);
    expect(arrow.startBinding?.elementId).toBe(api.id);
    const cache = store().elements.get(arrow.endBinding!.elementId)!;
    expect(cache.diagramId).toBe(ROOT);
    expect(cache.id).not.toBe(elsewhere.id);
    // Beside the API it connects to, not on it
    const apart =
      cache.x >= api.x + api.width ||
      cache.x + cache.width <= api.x ||
      cache.y >= api.y + api.height ||
      cache.y + cache.height <= api.y;
    expect(apart).toBe(true);
    expect(Math.hypot(cache.x - api.x, cache.y - api.y)).toBeLessThan(400);
  });

  it('removes a component gone from the code everywhere it is drawn, only when told to', async () => {
    // "billing" here, and standing in on another component's level: one component
    const shape = (diagramId: string) => {
      const el = {
        ...store().createElement('rectangle', diagramId, 0, 0, 140, 70),
        componentId: 'c_billing',
      };
      store().addElement(el);
      store().createBoundText(el.id, 'billing');
      return el;
    };
    const proposal = (everywhere: boolean) => ({
      proposalId: 'p-gone',
      description: 'billing is gone from the code',
      status: 'pending' as const,
      changes: [
        { action: 'delete' as const, elementId: here.id, ...(everywhere ? { everywhere } : {}) },
      ],
      connections: [],
    });
    let here = shape(ROOT);
    let there = shape('api-level');
    await applyProposal(proposal(false));
    expect(store().elements.get(here.id)?.isDeleted).toBe(true);
    expect(store().elements.get(there.id)?.isDeleted).toBeFalsy();

    resetStores();
    here = shape(ROOT);
    there = shape('api-level');
    // Not with a level that didn't load: it would be left there
    catchUpLevels.mockRejectedValueOnce(new Error('offline'));
    await expect(applyProposal(proposal(true))).rejects.toThrow(/didn’t load/);
    expect(store().elements.get(here.id)?.isDeleted).toBe(false);
    const result = await applyProposal(proposal(true));
    expect(result.deleted).toBe(1);
    expect(store().elements.get(here.id)?.isDeleted).toBe(true);
    expect(store().elements.get(there.id)?.isDeleted).toBe(true);
  });

  it('sets and removes links, on shapes and connectors, in one undo step', async () => {
    const [api, db] = ['API', 'DB'].map((name, i) => {
      const el = store().createElement('rectangle', ROOT, i * 400, 0, 140, 70);
      store().addElement({ ...el, link: 'https://old.dev/' });
      store().createBoundText(el.id, name);
      return el;
    });
    await applyProposal({
      proposalId: 'p-l',
      description: 'Links',
      status: 'pending',
      changes: [
        { action: 'add', elementType: 'cylinder', label: 'Ledger', link: 'https://l.dev/' },
        { action: 'modify', elementId: api.id, link: null },
        { action: 'modify', elementId: db.id, link: 'javascript:alert(1)' },
      ],
      connections: [
        { fromLabel: 'API', toLabel: 'DB', link: `diagram:${ROOT}#${db.id}` },
        { fromLabel: 'DB', toLabel: 'Ledger', link: 'diagram:gone' },
      ],
    });
    const linkOf = (id: string) => store().elements.get(id)?.link;
    expect(linkOf(api.id)).toBeUndefined();
    expect(linkOf(db.id)).toBe('https://old.dev/');
    expect(all().find((e) => e.type === 'cylinder')?.link).toBe('https://l.dev/');
    const arrows = all().filter((e) => e.type === 'arrow');
    expect(arrows.map((a) => a.link)).toEqual([`diagram:${ROOT}#${db.id}`, undefined]);

    await applyProposal({
      proposalId: 'p-l2',
      description: 'The contract',
      status: 'pending',
      changes: [{ action: 'modify', elementId: arrows[1].id, link: 'https://api.dev/' }],
      connections: [],
    });
    expect(linkOf(arrows[1].id)).toBe('https://api.dev/');
    store().undo();
    expect(linkOf(arrows[1].id)).toBeUndefined();
    store().undo();
    expect(linkOf(api.id)).toBe('https://old.dev/');
  });

  it('uses a shape the diagram already has, not a second one with the same name', async () => {
    const api = store().createElement('rectangle', ROOT, 0, 0, 140, 70);
    store().addElement(api);
    store().createBoundText(api.id, 'API');

    // The model re-proposes the API it was told about
    const result = await applyProposal({
      proposalId: 'p-dup',
      description: 'Add a cache in front of the API',
      status: 'pending',
      changes: [
        { action: 'add', elementType: 'rectangle', label: 'api' },
        { action: 'add', elementType: 'rectangle', label: 'Redis Cache' },
      ],
      connections: [{ fromLabel: 'API', toLabel: 'Redis Cache', label: 'reads' }],
    });

    expect(result.added).toBe(1);
    const apis = all().filter((e) => e.type === 'text' && textOf(e).toLowerCase() === 'api');
    expect(apis).toHaveLength(1);
    const arrow = all().find((e) => e.type === 'arrow') as LinearElement;
    expect(arrow.startBinding?.elementId).toBe(api.id);
  });

  it('shows a component from another diagram here as the same one, opening the same diagram', async () => {
    const detail = useDiagramStore.getState().createDiagram(ROOT, 'orig', 'Payments');
    const result = await applyProposal({
      proposalId: 'p3',
      description: 'Show Payments here',
      status: 'pending',
      changes: [
        {
          action: 'add',
          elementType: 'portal',
          label: 'Payments',
          componentId: 'c-payments',
          drawnOn: 'Shop',
          detailDiagramId: detail.id,
        },
      ],
      connections: [],
    });
    expect(result.added).toBe(1);
    const portal = all().find((e) => e.type === 'portal') as PortalElement;
    expect(portal).toMatchObject({ componentId: 'c-payments', targetDiagramId: detail.id });
  });

  it('records a connection to a component drawn on another diagram, and draws the rest', async () => {
    const { useModelStore } = await import('../stores/modelStore');
    useModelStore.setState({ projectId: 'p1', model: null, fetchedAt: 0 });
    saveRelationship.mockClear();
    const api = store().createElement('rectangle', ROOT, 0, 0, 140, 70);
    store().addElement(api);
    store().createBoundText(api.id, 'API');

    const result = await applyProposal({
      proposalId: 'p4',
      description: 'API charges through Stripe; a new queue feeds it',
      status: 'pending',
      changes: [{ action: 'add', elementType: 'rectangle', label: 'Queue' }],
      connections: [
        // Stripe is drawn on another diagram
        { fromLabel: 'API', toLabel: 'Stripe', label: 'charges', toComponentId: 'c-stripe' },
        { fromLabel: 'Queue', toLabel: 'Stripe', toComponentId: 'c-stripe' },
        { fromLabel: 'Queue', toLabel: 'API' },
      ],
    });
    expect(result).toMatchObject({ added: 1, connected: 1, recorded: 2 });
    const queue = all().find(
      (e) => e.type === 'rectangle' && e.id !== api.id,
    )!;
    expect(saveRelationship.mock.calls).toEqual([
      ['p1', { sourceId: api.id, targetId: 'c-stripe', description: 'charges' }],
      // A shape this proposal added: its own id is its component
      ['p1', { sourceId: queue.id, targetId: 'c-stripe' }],
    ]);
    // Only the connection with both ends here became an arrow
    expect(all().filter((e) => e.type === 'arrow')).toHaveLength(1);
  });

  it('a failure part-way leaves nothing behind (so a retry can’t double it)', async () => {
    const api = store().createElement('rectangle', ROOT, 0, 0, 140, 70);
    store().addElement(api);
    store().createBoundText(api.id, 'API');
    const before = { elements: store().elements, historyIndex: store().historyIndex };
    const diagramsBefore = useDiagramStore.getState().diagrams.size;
    // The last change fails, after the shapes, a portal and a connection went in
    const failing = vi.spyOn(store(), 'deleteElements').mockImplementation(() => {
      throw new Error('disk on fire');
    });
    await expect(
      applyProposal({
        proposalId: 'p5',
        description: 'Half of this would be bad',
        status: 'pending',
        changes: [
          { action: 'add', elementType: 'rectangle', label: 'Cache' },
          { action: 'add', elementType: 'portal', label: 'Billing' },
          { action: 'delete', elementId: api.id },
        ],
        connections: [{ fromLabel: 'API', toLabel: 'Cache' }],
      }),
    ).rejects.toThrow('disk on fire');
    failing.mockRestore();
    expect(store().elements).toBe(before.elements);
    expect(store().historyIndex).toBe(before.historyIndex);
    expect(useDiagramStore.getState().diagrams.size).toBe(diagramsBefore);
  });

  it('draws a pattern it was given, at least its own size, and no unknown one', async () => {
    await applyProposal({
      proposalId: 'p3',
      description: 'Add the topic and the cache',
      status: 'pending',
      changes: [
        { action: 'add', elementType: 'rectangle', label: 'Orders', properties: { stencil: 'topic' } },
        { action: 'add', elementType: 'rectangle', label: 'Sessions', properties: { stencil: 'nope' } },
        // Only a box is drawn as a pattern
        { action: 'add', elementType: 'cylinder', label: 'Ledger', properties: { stencil: 'cache' } },
      ],
      connections: [],
    });
    const byLabel = labelled(ROOT);
    const topic = byLabel.get('Orders') as RectangleElement;
    expect(topic).toMatchObject({ type: 'rectangle', stencil: 'topic' });
    expect(topic.width).toBeGreaterThanOrEqual(210);
    expect((byLabel.get('Sessions') as RectangleElement).stencil ?? null).toBeNull();
    expect(byLabel.get('Ledger')).not.toHaveProperty('stencil');
  });

  it('draws an existing box as a pattern, or plain again, and removes a connector', async () => {
    const bus = store().createElement('rectangle', ROOT, 100, 100, 140, 70);
    store().addElement(bus);
    store().createBoundText(bus.id, 'order.events');
    const db = store().createElement('rectangle', ROOT, 400, 100, 140, 70);
    store().addElement(db);
    store().createBoundText(db.id, 'Orders DB');
    await applyProposal({
      proposalId: 'p3',
      description: 'It is a topic',
      status: 'pending',
      changes: [
        { action: 'modify', elementId: bus.id, properties: { stencil: 'topic' } },
        // Not a pattern: left as it is
        { action: 'modify', elementId: db.id, properties: { stencil: 'kafka' } },
      ],
      connections: [{ fromLabel: 'order.events', toLabel: 'Orders DB' }],
    });
    const topic = store().elements.get(bus.id) as RectangleElement;
    expect(topic.stencil).toBe('topic');
    // Its own size at least, about its centre, in its colours
    expect(topic.width).toBeGreaterThanOrEqual(140);
    expect(topic.x + topic.width / 2).toBeCloseTo(170);
    expect(topic.strokeColor).not.toBe('#1e1e1e');
    expect((store().elements.get(db.id) as RectangleElement).stencil).toBeUndefined();
    const arrow = all().find((e) => e.type === 'arrow')!;

    await applyProposal({
      proposalId: 'p4',
      description: 'Plain again, and not connected',
      status: 'pending',
      changes: [
        { action: 'modify', elementId: bus.id, properties: { stencil: null } },
        { action: 'delete', elementId: arrow.id },
      ],
      connections: [],
    });
    const plain = store().elements.get(bus.id) as RectangleElement;
    expect(plain.stencil ?? null).toBeNull();
    expect(plain.strokeColor).toBe('#1e1e1e');
    expect(all().some((e) => e.type === 'arrow')).toBe(false);
  });

  const shape = (label: string, x: number, y: number, type: 'rectangle' | 'cylinder' = 'rectangle') => {
    const el = store().createElement(type, ROOT, x, y, 160, 80);
    store().addElement(el);
    store().createBoundText(el.id, label);
    return el.id;
  };
  const proposing = (rest: Pick<DiagramProposal, 'changes'> & Partial<DiagramProposal>) =>
    applyProposal({
      proposalId: 'p',
      description: 'x',
      status: 'pending',
      connections: [],
      ...rest,
    });
  const INSIDE = {
    markdown: `### Elements

- [rectangle] "Labels" (pattern: function)
- [portal] "Carriers" → drills into "Carriers"

### Connections

- "Labels" -->[books] "Carriers"

## Carriers

### Elements

- [rectangle] "UPS"
`,
    shapes: ['Labels', 'UPS', 'Carriers'],
    total: 3,
  };

  it('adds a system with everything inside it, as one step', async () => {
    shape('Orders', 0, 0);
    await proposing({
      changes: [
        { action: 'add', elementType: 'portal', label: 'Shipping', contents: INSIDE },
      ],
      connections: [{ fromLabel: 'Orders', toLabel: 'Shipping' }],
    });
    const system = all().find((e) => e.type === 'portal' && e.diagramId === ROOT) as PortalElement;
    const diagrams = useDiagramStore.getState().diagrams;
    const level = diagrams.get(system.targetDiagramId)!;
    expect(level).toMatchObject({ title: 'Shipping', parentDiagramId: ROOT, parentPortalId: system.id });
    const labels = labelled(level.id).get('Labels') as RectangleElement;
    expect(labels.stencil).toBe('function');
    const carriers = all().find(
      (e) => e.type === 'portal' && e.diagramId === level.id,
    ) as PortalElement;
    expect(diagrams.get(carriers.targetDiagramId)).toMatchObject({
      title: 'Carriers',
      parentDiagramId: level.id,
      projectId: 'p1',
    });
    expect(labelled(carriers.targetDiagramId).has('UPS')).toBe(true);
    // Laid out, joined, and not on each other
    const arrow = all().find((e) => e.type === 'arrow' && e.diagramId === level.id) as LinearElement;
    expect(arrow.startBinding!.elementId).toBe(labels.id);
    expect(arrow.endBinding!.elementId).toBe(carriers.id);
    expect(carriers.x).toBeGreaterThan(labels.x + labels.width);

    store().undo();
    expect(all().map((e) => e.diagramId)).toEqual([ROOT, ROOT]);
  });

  it('links what it makes to the rest of the map, and to the rest of what it makes', async () => {
    const orders = shape('Orders', 0, 0);
    const billing = useDiagramStore.getState().createDiagram(ROOT, null, 'Billing');
    const contents = {
      markdown: `### Elements

- [rectangle] "Labels"
  - link: "Bills (2)"
- [rectangle] "Rates"
  - link: "Main" › "Jobs"
- [rectangle] "Carriers"
  - link: "Returns" › "Desk"
- [rectangle] "Docs"
  - link: https://acme.com/docs
- [rectangle] "Lost"
  - link: "Nowhere"
- [portal] "Tracking" → drills into "Tracking"

### Connections

- "Labels" --> "Rates"
  - link: "Tracking" › "Pings"

## Tracking

### Elements

- [rectangle] "Pings"
  - link: "Main" › "Orders"
`,
      shapes: [],
      total: 6,
      links: { '"Bills (2)"': `diagram:${billing.id}` },
    };
    useDiagramStore.getState().updateDiagram(ROOT, { title: 'Main' });
    const desk = { markdown: '### Elements\n\n- [rectangle] "Desk"\n', shapes: ['Desk'], total: 1 };
    await proposing({
      changes: [
        { action: 'add', elementType: 'portal', label: 'Shipping', contents },
        { action: 'add', elementType: 'portal', label: 'Returns', contents: desk },
        { action: 'add', elementType: 'queue', label: 'Jobs', link: '"Shipping" › "Rates"' },
        { action: 'modify', elementId: orders, link: '"Tracking"' },
      ],
      connections: [{ fromLabel: 'Orders', toLabel: 'Jobs', link: '"Returns" › "Desk"' }],
    });
    const level = (title: string) =>
      Array.from(useDiagramStore.getState().diagrams.values()).find((d) => d.title === title)!.id;
    const on = (title: string) => labelled(level(title));
    const to = (title: string, name: string) => `diagram:${level(title)}#${on(title).get(name)!.id}`;
    const [inside, main] = [on('Shipping'), on('Main')];
    expect(inside.get('Labels')!.link).toBe(`diagram:${billing.id}`);
    expect(inside.get('Rates')!.link).toBe(to('Main', 'Jobs'));
    expect(inside.get('Carriers')!.link).toBe(to('Returns', 'Desk'));
    expect(inside.get('Docs')!.link).toBe('https://acme.com/docs');
    expect(inside.get('Lost')).not.toHaveProperty('link');
    expect(on('Tracking').get('Pings')!.link).toBe(to('Main', 'Orders'));
    expect(main.get('Jobs')!.link).toBe(to('Shipping', 'Rates'));
    expect(main.get('Orders')!.link).toBe(`diagram:${level('Tracking')}`);
    const arrow = (title: string) =>
      all().find((e) => e.type === 'arrow' && e.diagramId === level(title))!;
    expect(arrow('Shipping').link).toBe(to('Tracking', 'Pings'));
    expect(arrow('Main').link).toBe(to('Returns', 'Desk'));
  });

  it('leaves out a link to what another proposal adds, until that’s there', async () => {
    const orders = shape('Orders', 0, 0);
    store().updateElement(orders, { link: 'https://acme.com/orders' });
    const changes: DiagramProposal['changes'] = [
      { action: 'modify', elementId: orders, link: '"Refunds"' },
    ];
    await proposing({ changes });
    expect(store().elements.get(orders)!.link).toBe('https://acme.com/orders');
    const refunds = useDiagramStore.getState().createDiagram(ROOT, null, 'Refunds');
    await proposing({ changes });
    expect(store().elements.get(orders)!.link).toBe(`diagram:${refunds.id}`);
  });

  it('draws a shape as another type, keeping its name and connections', async () => {
    const api = shape('API', 0, 0);
    const store_ = shape('Orders DB', 400, 0);
    await proposing({
      changes: [
        { action: 'modify', elementId: store_, elementType: 'cylinder' },
        // Not a shape there is: left as it is
        { action: 'modify', elementId: api, elementType: 'arrow' },
      ],
      connections: [{ fromLabel: 'API', toLabel: 'Orders DB' }],
    });
    const db = store().elements.get(store_)!;
    expect(db.type).toBe('cylinder');
    expect(db.strokeColor).not.toBe('#1e1e1e');
    expect(labelled(ROOT).get('Orders DB')?.id).toBe(store_);
    expect(store().elements.get(api)!.type).toBe('rectangle');
    const arrow = all().find((e) => e.type === 'arrow') as LinearElement;
    expect(arrow.endBinding!.elementId).toBe(store_);
  });

  it('makes a box a system that opens, its name on the card and its connectors on it', async () => {
    const api = shape('API', 0, 0);
    const orders = shape('Orders', 500, 0);
    await proposing({ changes: [], connections: [{ fromLabel: 'API', toLabel: 'Orders' }] });
    await proposing({
      changes: [
        { action: 'modify', elementId: orders, elementType: 'portal', contents: INSIDE },
        { action: 'modify', elementId: orders, label: 'Order Service' },
      ],
    });
    const system = store().elements.get(orders) as PortalElement;
    expect(system).toMatchObject({ type: 'portal', label: 'Order Service' });
    // The words it had in it are the card's now, not on it twice
    expect(system.boundElements.map((b) => b.type)).toEqual(['arrow']);
    expect(all().filter((e) => e.type === 'text' && e.diagramId === ROOT).map(textOf)).toEqual(['API']);
    expect(system.x + system.width / 2).toBeCloseTo(580);
    expect(labelled(system.targetDiagramId).has('Labels')).toBe(true);
    const arrow = all().find((e) => e.type === 'arrow' && e.diagramId === ROOT) as LinearElement;
    expect([arrow.startBinding!.elementId, arrow.endBinding!.elementId]).toEqual([api, orders]);

    store().undo();
    expect(store().elements.get(orders)!.type).toBe('rectangle');
    expect(labelled(ROOT).get('Orders')?.id).toBe(orders);
  });

  it('puts each new shape near what it connects to, on nothing', async () => {
    // Two rows, far apart: what's new for one shouldn't be put by the other
    const names = ['Web', 'Orders', 'Payments', 'Search'];
    names.forEach((name, i) => shape(name, (i % 2) * 420, Math.floor(i / 2) * 900));
    const added = ['Order events', 'Fraud check', 'Index', 'Index builder', 'Alone A', 'Alone B'];
    await proposing({
      changes: added.map((label) => ({ action: 'add' as const, elementType: 'rectangle', label })),
      connections: [
        { fromLabel: 'Orders', toLabel: 'Order events', label: 'publishes' },
        { fromLabel: 'Fraud check', toLabel: 'Payments' },
        { fromLabel: 'Search', toLabel: 'Index' },
        { fromLabel: 'Index builder', toLabel: 'Index' },
      ],
    });
    const at = labelled(ROOT);
    const box = (name: string) => at.get(name)!;
    const boxes = [...names, ...added].map(box);
    for (const a of boxes) {
      for (const b of boxes) {
        if (a === b) continue;
        const apart =
          a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
        expect(apart, `${labelOfBox(a)} on ${labelOfBox(b)}`).toBe(true);
      }
    }
    // After what sends to it, before what it sends to
    expect(box('Order events').x).toBeGreaterThan(box('Orders').x + box('Orders').width);
    expect(Math.abs(box('Order events').y - box('Orders').y)).toBeLessThan(200);
    expect(box('Fraud check').x + box('Fraud check').width).toBeLessThan(box('Payments').x);
    // The two that go together, beside the one they join
    expect(Math.abs(box('Index').y - box('Search').y)).toBeLessThan(300);
    expect(Math.abs(box('Index builder').y - box('Search').y)).toBeLessThan(300);
    // What connects to nothing: side by side, not in one tall column
    expect(box('Alone A').y).toBe(box('Alone B').y);
  });

  it('applies as one undo step and ignores unsafe property changes', async () => {
    const api = store().createElement('rectangle', ROOT, 0, 0, 140, 70);
    store().addElement(api);
    store().createBoundText(api.id, 'API');
    await applyProposal({
      proposalId: 'p2',
      description: 'Restyle',
      status: 'pending',
      changes: [
        { action: 'modify', elementId: 'API', label: 'Gateway', properties: { strokeColor: '#f00', isDeleted: true } },
        { action: 'add', elementType: 'ellipse', label: 'Users' },
      ],
      connections: [],
    });
    const restyled = store().elements.get(api.id)!;
    expect(restyled.strokeColor).toBe('#f00');
    expect(restyled.isDeleted).toBe(false);
    expect(labelled(ROOT).has('Gateway')).toBe(true);

    store().undo();
    expect(store().elements.get(api.id)!.strokeColor).toBe('#1e1e1e');
    expect(labelled(ROOT).has('API')).toBe(true);
    expect(all().some((e) => e.type === 'ellipse')).toBe(false);
  });
});
