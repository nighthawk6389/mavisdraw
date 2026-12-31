import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  Diagram,
  LinearElement,
  MavisElement,
  PortalElement,
  TableElement,
} from '@mavisdraw/types';
import { insertTracks, removeTracks, tableLayout } from '@mavisdraw/math';
import { parseMermaid } from '@mavisdraw/compat';
import { computeElbowPoints } from '../components/canvas/HitTesting';
import * as actions from '../editor/actions';
import { installCopiedSystems } from '../editor/copiedSystems';
import { canOpenUp, nestSelection, openUp, unpack } from '../editor/nesting';
import { importMermaidGraph } from '../import/mermaidImport';
import { followMovedLevels, movedLevels } from '../services/levelMoves';
import { useDiagramStore } from '../stores/diagramStore';
import { useElementsStore } from '../stores/elementsStore';
import { sameElementContent } from '../stores/history';
import { useSelectionStore } from '../stores/selectionStore';

/**
 * Anything done in any order leaves a map whole: connectors and labels on
 * what they belong to, a level of its own in every nested system, and undo
 * and redo that come back to exactly what was.
 */

vi.mock('../services/diagramSync', () => ({
  registerNewDiagram: vi.fn(),
  forgetNewDiagram: vi.fn(),
  isDiagramLoaded: () => true,
  isUpToDate: () => true,
  catchUp: vi.fn(async () => {}),
  saveMoves: vi.fn(),
}));

const MAP = `flowchart LR
  web[Web app] --> gw{Gateway}
  subgraph core [Core]
    api[API] -->|writes| db[(Postgres)]
    api --> worker[Worker] --> queue[[Queue]]
  end
  subgraph obs [Observability]
    prom[Prometheus] --> graf[Grafana]
  end
  gw -->|routes| api
  api -.-> prom`;
const TABLES = `erDiagram
  users { uuid id PK
   text email }
  orders { uuid id PK
   uuid user_id FK }
  users ||--o{ orders : places
`;

const store = () => useElementsStore.getState();
const live = () => Array.from(store().elements.values()).filter((el) => !el.isDeleted);
const isConnector = (el: MavisElement): el is LinearElement =>
  el.type === 'arrow' || el.type === 'line';

/** What's wrong with the map, in words: nothing, if it's whole. */
function broken(): string[] {
  const { elements } = store();
  const there = (id: string) => {
    const el = elements.get(id);
    return el && !el.isDeleted ? el : null;
  };
  const wrong: string[] = [];
  const { diagrams } = useDiagramStore.getState();
  const opens = new Map<string, string>();
  for (const el of live()) {
    if (el.type === 'portal') {
      const { id, label, diagramId, targetDiagramId } = el as PortalElement;
      const component = el.componentId ?? id;
      if (!diagrams.has(targetDiagramId)) wrong.push(`${label} opens nothing`);
      if (targetDiagramId === diagramId) wrong.push(`${label} opens where it is`);
      // (The same system shown on several levels opens into the same one)
      if ((opens.get(targetDiagramId) ?? component) !== component)
        wrong.push(`${label} opens another one’s level`);
      opens.set(targetDiagramId, component);
    }
    const box = [el.x, el.y, el.width, el.height];
    if (!box.every(Number.isFinite)) wrong.push(`${el.type} at ${box.join()}`);
    for (const { id } of el.boundElements) {
      const bound = there(id);
      if (!bound) wrong.push(`${el.type} keeps something that’s gone`);
      else if (isConnector(bound)) {
        const ends = [bound.startBinding, bound.endBinding].map((b) => b?.elementId);
        if (!ends.includes(el.id)) wrong.push(`${el.type} keeps a connector that’s elsewhere`);
      }
    }
    if (el.type === 'text' && el.containerId) {
      const holder = there(el.containerId);
      if (!holder?.boundElements.some((b) => b.id === el.id)) wrong.push('a label of nothing');
    }
    if (!isConnector(el)) continue;
    const route = el.routingMode === 'elbow' ? computeElbowPoints(el, elements) : el.points;
    const ends = [
      [el.startBinding, route[0]],
      [el.endBinding, route[route.length - 1]],
    ] as const;
    for (const [binding, [x, y]] of ends) {
      if (!binding) continue;
      const on = there(binding.elementId);
      if (!on?.boundElements.some((b) => b.id === el.id)) {
        wrong.push('a connector on nothing');
      } else if (!on.angle) {
        const away = Math.hypot(
          Math.max(on.x - el.x - x, 0, el.x + x - on.x - on.width),
          Math.max(on.y - el.y - y, 0, el.y + y - on.y - on.height),
        );
        if (away > 30) wrong.push(`a connector ${Math.round(away)} px from its ${on.type}`);
      }
    }
  }
  const astray = movedLevels(diagrams.keys(), diagrams, elements, () => true);
  for (const id of astray.keys()) wrong.push(`${diagrams.get(id)!.title} isn’t where its card is`);
  return wrong;
}

/** The ids of what's there in one and not the other, or not the same. */
function unlike(a: Map<string, MavisElement>, b: Map<string, MavisElement>): string[] {
  const kept = (map: Map<string, MavisElement>, id: string) =>
    map.get(id)?.isDeleted ? undefined : map.get(id);
  return Array.from(new Set([...a.keys(), ...b.keys()])).filter(
    (id) => !sameElementContent(kept(a, id), kept(b, id)),
  );
}

type Random = () => number;
/** The same numbers every time for a seed (mulberry32). */
function seeded(seed: number): Random {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}
const one = <T>(random: Random, of: readonly T[]): T | undefined =>
  of[Math.floor(random() * of.length)];

/** Everything on the open diagram that can be picked. */
const pickable = () => {
  const { activeDiagramId } = useDiagramStore.getState();
  return live().filter(
    (el) => el.diagramId === activeDiagramId && !(el.type === 'text' && el.containerId),
  );
};
const shapes = () => pickable().filter((el) => !isConnector(el));
function pick(random: Random, from = pickable(), most = 5): MavisElement[] {
  const picked = new Set<MavisElement>();
  const count = 1 + Math.floor(random() * most);
  for (let i = 0; i < count && from.length > 0; i++) picked.add(one(random, from)!);
  useSelectionStore.getState().selectMultiple(Array.from(picked, (el) => el.id));
  return Array.from(picked);
}
/** What a change to a table's rows or columns leaves it as. */
function onTable(random: Random, change: (table: TableElement) => Partial<TableElement> | null) {
  const table = one(
    random,
    shapes().filter((el) => el.type === 'table'),
  );
  const changes = table && change(table as TableElement);
  if (changes) store().updateElement(table.id, changes as Partial<MavisElement>);
}

const EDITS: Record<string, (random: Random) => unknown> = {
  drag: (random) => {
    const picked = pick(random);
    store().beginHistoryBatch();
    for (let i = 0; i < 3; i++) {
      const [dx, dy] = [random() * 300 - 150, random() * 300 - 150];
      store().updateElementsSilent(
        picked.map(({ id }) => {
          const { x, y } = store().elements.get(id)!;
          return { id, changes: { x: x + dx, y: y + dy } };
        }),
      );
    }
    store().endHistoryBatch();
  },
  resize: (random) => {
    const [el] = pick(random, shapes(), 1);
    if (!el) return;
    const [width, height] = [el.width * (0.5 + random()), el.height * (0.5 + random())];
    store().updateElement(el.id, { width, height });
  },
  delete: (random) => {
    pick(random, pickable(), 2);
    actions.deleteSelection();
  },
  duplicate: (random) => {
    pick(random);
    actions.duplicate();
  },
  copy: (random) => {
    pick(random, pickable(), 8);
    actions.copySelection();
  },
  cut: (random) => {
    pick(random);
    actions.cut();
  },
  paste: (random) => void actions.pasteInternal({ x: random() * 900, y: random() * 900 }),
  'another level': (random) => {
    const { diagrams } = useDiagramStore.getState();
    useDiagramStore.setState({ activeDiagramId: one(random, Array.from(diagrams.keys()))! });
    useSelectionStore.getState().clearSelection();
  },
  group: (random) => {
    pick(random);
    if (actions.canGroup()) actions.group();
  },
  ungroup: (random) => {
    pick(random);
    if (actions.canUngroup()) actions.ungroup();
  },
  reorder: (random) => {
    pick(random);
    actions.reorder(one(random, ['front', 'forward', 'backward', 'back'] as const)!);
  },
  align: (random) => {
    pick(random);
    actions.align(one(random, ['left', 'bottom', 'center-vertical'] as const)!);
  },
  flip: (random) => {
    pick(random);
    actions.flip(random() < 0.5 ? 'horizontal' : 'vertical');
  },
  reverse: (random) => {
    pick(random, pickable().filter(isConnector));
    actions.reverseConnectors();
  },
  connect: (random) => {
    const [from, to] = [one(random, shapes()), one(random, shapes())];
    if (!from || !to || from === to) return;
    const arrow = store().createElement('arrow', from.diagramId, from.x, from.y, 0, 0);
    const routingMode = one(random, ['straight', 'elbow', 'curved'] as const);
    const end = [to.x - from.x, to.y - from.y];
    store().beginHistoryBatch();
    store().addElement({ ...arrow, points: [[0, 0], end], routingMode } as MavisElement);
    store().bindArrow(arrow.id, 'start', from.id, 4);
    store().bindArrow(arrow.id, 'end', to.id, 4);
    store().endHistoryBatch();
  },
  'connect to another': (random) => {
    const [arrow, to] = [one(random, pickable().filter(isConnector)), one(random, shapes())];
    if (arrow && to) store().bindArrow(arrow.id, random() < 0.5 ? 'start' : 'end', to.id, 4);
  },
  'add next': (random) => {
    const [from] = pick(random, shapes(), 1);
    if (from) actions.addConnectedShape({ x: 1, y: 0 });
  },
  'put in a nested diagram': (random) => {
    pick(random);
    nestSelection();
  },
  'make a box a nested diagram': (random) => {
    const el = one(random, shapes().filter(canOpenUp));
    if (el) openUp(el.id);
  },
  'replace with what’s inside': (random) => {
    const card = one(
      random,
      shapes().filter((el) => el.type === 'portal'),
    );
    return card && unpack(card.id);
  },
  'add a row': (random) =>
    onTable(random, (table) => insertTracks(table, 'row', 1, [`row${random()}`])),
  'remove a row': (random) =>
    onTable(random, (table) => {
      const { rows } = tableLayout(table);
      return rows.length > 1 ? removeTracks(table, 'row', [one(random, rows)!.id]) : null;
    }),
};

/** Levels follow their cards: at once, or when they're next looked over. */
async function settled(): Promise<void> {
  await Promise.resolve();
  vi.advanceTimersByTime(5000);
}

let uninstall: Array<() => void>;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  uninstall = [installCopiedSystems(), followMovedLevels()];
  useElementsStore.setState({ elements: new Map(), clipboard: null });
  useDiagramStore.setState({
    diagrams: new Map([['root', { id: 'root', title: 'Root', layers: [] } as unknown as Diagram]]),
    activeDiagramId: 'root',
    diagramPath: ['root'],
  });
  await importMermaidGraph(parseMermaid(MAP), { x: 0, y: 0 });
  await importMermaidGraph(parseMermaid(TABLES), { x: 0, y: 900 });
  useElementsStore.setState({ history: [], historyIndex: -1 });
});

afterEach(() => {
  uninstall.forEach((fn) => fn());
  vi.useRealTimers();
});

describe('a map after any edits, in any order', () => {
  it.each([1, 2, 3, 4])('is whole, and undone and redone exactly (%i)', async (seed) => {
    const random = seeded(seed);
    const start = store().elements;
    expect(broken()).toEqual([]);
    const done: string[] = [];
    for (let i = 0; i < 60; i++) {
      const name = one(random, Object.keys(EDITS))!;
      const before = store().elements;
      await EDITS[name](random);
      await settled();
      done.push(name);
      const after = store().elements;
      expect({ done, broken: broken() }).toEqual({ done, broken: [] });
      // (Undoing after something that changed nothing takes back what came before it)
      if (unlike(before, after).length === 0) continue;
      store().undo();
      expect({ done, unlike: unlike(before, store().elements) }).toEqual({ done, unlike: [] });
      store().redo();
      expect({ done, unlike: unlike(after, store().elements) }).toEqual({ done, unlike: [] });
    }
    while (store().canUndo()) store().undo();
    await settled();
    expect(unlike(start, store().elements)).toEqual([]);
    expect(broken()).toEqual([]);
  });
});
