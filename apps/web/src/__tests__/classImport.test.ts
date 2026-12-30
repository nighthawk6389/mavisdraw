import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  Diagram,
  LinearElement,
  MavisElement,
  PortalElement,
  TableElement,
  TextElement,
} from '@mavisdraw/types';
import { exportToMermaid } from '@mavisdraw/compat';
import { tableLayout, tableName, tableWords } from '@mavisdraw/math';
import { useElementsStore } from '../stores/elementsStore';
import { useDiagramStore } from '../stores/diagramStore';
import { useSelectionStore } from '../stores/selectionStore';
import { importMermaidText } from '../import/diagramAsCode';
import { shelves } from '../layout/shelves';

vi.mock('../services/diagramSync', () => ({
  registerNewDiagram: vi.fn(),
  flushPendingSaves: () => Promise.resolve(),
}));
const toast = vi.hoisted(() => vi.fn());
vi.mock('../stores/toastStore', () => ({ toast }));

const ROOT = 'root';
const start = () => {
  useElementsStore.setState({ elements: new Map(), history: [] });
  useSelectionStore.getState().clearSelection();
  useDiagramStore.setState({
    diagrams: new Map([[ROOT, { id: ROOT, title: 'Root', layers: [] } as unknown as Diagram]]),
    activeDiagramId: ROOT,
    diagramPath: [ROOT],
  });
};
beforeEach(() => {
  start();
  toast.mockClear();
});

const all = () => [...useElementsStore.getState().elements.values()].filter((e) => !e.isDeleted);
const tables = () => all().filter((e): e is TableElement => e.type === 'table');
const arrows = () => all().filter((e): e is LinearElement => e.type === 'arrow');
const called = (name: string) => tables().find((t) => tableName(t) === name)!;
const written = () => {
  const by = new Map<string, MavisElement[]>();
  for (const el of all()) by.set(el.diagramId, [...(by.get(el.diagramId) ?? []), el]);
  return exportToMermaid(ROOT, by);
};
const apart = (a: MavisElement, b: MavisElement) =>
  a.x >= b.x + b.width || b.x >= a.x + a.width || a.y >= b.y + b.height || b.y >= a.y + a.height;
const drop = (text: string) => importMermaidText(text, { x: 0, y: 0 });

const SHOP = `classDiagram
  direction TB
  class Order {
    <<entity>>
    +Date placedAt
    +total() Money
  }
  class Payment {
    +pay()* bool
  }
  Order "1" *-- "1..*" Payment : paid by
  Order <|-- WebOrder`;

describe('a class diagram on the canvas', () => {
  it('has a table for each class: its kind and name, what it has, what it does', async () => {
    expect(await drop(SHOP)).toBe(true);
    expect(tables().map(tableName).sort()).toEqual(['Order', 'Payment', 'WebOrder']);
    const order = called('Order');
    expect(tableWords(order)).toEqual([
      ['«entity»\nOrder'],
      ['+Date placedAt'],
      ['+total() : Money'],
    ]);
    // Its name stands out, and each line fits on one
    const { rows } = tableLayout(order);
    expect(rows[0].header).toBe(true);
    expect(order.width).toBeGreaterThanOrEqual(120);
    expect(toast).toHaveBeenCalledWith(
      'Imported 3 classes from Mermaid',
      'success',
      expect.anything(),
    );
  });

  it('joins them by what they are to each other', async () => {
    await drop(SHOP);
    const [whole, parent] = [called('Order').id, called('WebOrder').id];
    const kinds = arrows().map(({ startArrowhead, endArrowhead, startBinding, endBinding }) => ({
      ends: [startBinding?.elementId, endBinding?.elementId],
      heads: [startArrowhead ?? 'none', endArrowhead ?? 'none'],
    }));
    const between = (id: string) => kinds.find((k) => k.ends.includes(id))!;
    const owns = between(called('Payment').id);
    expect(owns.heads[owns.ends.indexOf(whole)]).toBe('diamond');
    const is = between(parent);
    expect(is.heads[is.ends.indexOf(whole)]).toBe('triangle-outline');
  });

  it('comes back from Mermaid the same, and is undone in one step', async () => {
    await drop(SHOP);
    const once = written();
    expect(once).toMatch(/^classDiagram\n/);
    expect(once).toContain('Order "1" *-- "1..*" Payment : paid by');
    useElementsStore.getState().undo();
    expect(all()).toEqual([]);

    start();
    await drop(once);
    expect(written()).toBe(once);
  });

  it('has a level for each namespace', async () => {
    await drop('classDiagram\n  namespace Shapes {\n    class Circle\n    class Square\n  }');
    const [portal] = all().filter((e): e is PortalElement => e.type === 'portal');
    expect(portal.label).toBe('Shapes');
    expect(tables().map((t) => t.diagramId)).toEqual([
      portal.targetDiagramId,
      portal.targetDiagramId,
    ]);
  });
});

describe('a document with several Mermaid diagrams', () => {
  const README = [
    '# Shop',
    '## Orders',
    '```mermaid',
    'flowchart LR',
    '  web[Web] --> api[API]',
    '```',
    '## Paying',
    '```mermaid',
    'sequenceDiagram',
    '  Web->>API: pay',
    '```',
    '## When',
    '```mermaid',
    'gantt',
    '  title Plan',
    '```',
    '## Model',
    '```mermaid',
    SHOP,
    '```',
  ].join('\n');

  it('has them beside each other under their headings; what can’t be read is said', async () => {
    expect(await drop(README)).toBe(true);
    const titles = all().filter(
      (e): e is TextElement => e.type === 'text' && !e.containerId && /^[A-Z]\w+$/.test(e.text),
    );
    expect(titles.map((t) => t.text).sort()).toEqual(['Model', 'Orders', 'Paying']);
    const shapes = all().filter((e) => e.type === 'rectangle' || e.type === 'table');
    for (const [i, a] of shapes.entries()) {
      for (const b of shapes.slice(i + 1)) expect(apart(a, b)).toBe(true);
    }
    expect(toast.mock.calls.map(([said]) => said)).toEqual([
      'Imported 3 diagrams from Mermaid',
      expect.stringMatching(/^1 diagram left out\. “When”: Gantt charts can’t be imported yet\./),
    ]);
    // Picked, all of them, and undone together
    expect(useSelectionStore.getState().selectedIds.size).toBeGreaterThan(8);
    useElementsStore.getState().undo();
    expect(all()).toEqual([]);
  });

  it('goes aside from what’s there', async () => {
    const box = useElementsStore.getState().createElement('rectangle', ROOT, -100, -100, 200, 200);
    useElementsStore.getState().addElement(box);
    await drop('flowchart LR\n  web[Web] --> api[API]');
    const [own, ...others] = all().filter((e) => e.type === 'rectangle');
    expect(own).toMatchObject({ x: -100, y: -100 });
    for (const el of others) expect(apart(own, el)).toBe(true);
  });
});

describe('diagrams side by side', () => {
  it('go in rows, in their order, about as wide as a window', () => {
    const size = { width: 100, height: 60 };
    const spots = shelves(
      Array.from({ length: 6 }, () => size),
      20,
    );
    expect(spots[0]).toEqual({ x: 0, y: 0 });
    expect(new Set(spots.map((s) => s.y)).size).toBeGreaterThan(1);
    expect(spots.slice(1).every((s, i) => s.y > spots[i].y || s.x > spots[i].x)).toBe(true);
    // One wider than all the rest has a row to itself
    expect(shelves([size, { width: 900, height: 60 }, size], 20).map((s) => s.y)).toEqual([
      0, 80, 160,
    ]);
  });
});
