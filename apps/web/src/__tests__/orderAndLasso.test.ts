import { describe, it, expect, beforeEach } from 'vitest';
import type { MavisElement } from '@mavisdraw/types';
import { sortByStacking, useElementsStore } from '../stores/elementsStore';
import { zIndexesFor } from '../editor/stacking';
import { hitTestLasso } from '../components/canvas/HitTesting';

const store = () => useElementsStore.getState();
const D = 'diagram-1';

beforeEach(() => {
  useElementsStore.setState({
    elements: new Map(),
    history: [],
    historyIndex: -1,
    clipboard: null,
  });
});

describe('new stacking values', () => {
  const current = new Map([
    ['a', 10],
    ['b', 20],
    ['c', 30],
    ['d', 40],
  ]);

  it('only the moved get one, between their new neighbours', () => {
    // b forward: a, c, b, d
    expect(zIndexesFor(['a', 'c', 'b', 'd'], current, new Set(['b']))).toEqual(
      new Map([['b', 35]]),
    );
    // a and b to the front, keeping their order
    expect(zIndexesFor(['c', 'd', 'a', 'b'], current, new Set(['a', 'b']))).toEqual(
      new Map([
        ['a', 41],
        ['b', 42],
      ]),
    );
    // d to the back
    expect(zIndexesFor(['d', 'a', 'b', 'c'], current, new Set(['d']))).toEqual(new Map([['d', 9]]));
  });

  it('gives up (renumber) when values tie or have no room between them', () => {
    const tied = new Map([
      ['a', 10],
      ['b', 10],
      ['c', 30],
    ]);
    expect(zIndexesFor(['a', 'b', 'c'], tied, new Set(['c']))).toBeNull();
    const tight = new Map([
      ['a', 2 ** 52],
      ['b', 2 ** 52 + 1],
      ['c', 2 ** 52 + 2],
    ]);
    expect(zIndexesFor(['a', 'c', 'b'], tight, new Set(['c']))).toBeNull();
  });
});

describe('bringing forward and sending back', () => {
  function addRects(n: number): MavisElement[] {
    return Array.from({ length: n }, (_, i) => {
      const el = store().createElement('rectangle', D, i * 10, 0, 10, 10);
      store().addElement(el);
      return el;
    });
  }

  it('changes the moved shape (and its label) only, not the whole diagram', () => {
    const shapes = addRects(500);
    const label = store().createBoundText(shapes[10].id, 'API');
    const before = new Map(Array.from(store().elements.values()).map((el) => [el.id, el.version]));
    store().reorderElements([shapes[10].id], 'forward');
    const changed = Array.from(store().elements.values()).filter(
      (el) => el.version !== before.get(el.id),
    );
    expect(changed.map((el) => el.id).sort()).toEqual([shapes[10].id, label.id].sort());
    const order = sortByStacking(
      Array.from(store().elements.values()).filter((el) => el.type !== 'text'),
    ).map((el) => el.id);
    expect(order.indexOf(shapes[10].id)).toBe(order.indexOf(shapes[11].id) + 1);
  });

  it('to the front and back, and undo puts it back', () => {
    const [a, b, c] = addRects(3);
    store().reorderElements([a.id], 'front');
    const top = () => sortByStacking(Array.from(store().elements.values())).map((el) => el.id);
    expect(top()).toEqual([b.id, c.id, a.id]);
    store().reorderElements([c.id], 'back');
    expect(top()).toEqual([c.id, b.id, a.id]);
    store().undo();
    expect(top()).toEqual([b.id, c.id, a.id]);
  });
});

describe('lasso selection', () => {
  // A square lasso around (0..300, 0..300)
  const lasso = [
    { x: 0, y: 0 },
    { x: 300, y: 0 },
    { x: 300, y: 300 },
    { x: 0, y: 300 },
  ];

  it('takes what it encloses, not what pokes out of it', () => {
    const inside = store().createElement('rectangle', D, 50, 50, 100, 60);
    const across = store().createElement('rectangle', D, 250, 50, 100, 60);
    const far = store().createElement('rectangle', D, 2000, 2000, 10, 10);
    const line = store().createElement('line', D, 10, 10, 100, 100);
    const hits = hitTestLasso(lasso, [inside, across, far, line]).map((el) => el.id);
    expect(hits).toEqual([inside.id, line.id]);
  });

  it('stays quick with thousands of shapes and a long lasso', () => {
    const shapes = Array.from({ length: 5000 }, (_, i) =>
      store().createElement('rectangle', D, (i % 100) * 40, Math.floor(i / 100) * 40, 20, 20),
    );
    const long = Array.from({ length: 2000 }, (_, i) => {
      const a = (i / 2000) * Math.PI * 2;
      return { x: 150 + 140 * Math.cos(a), y: 150 + 140 * Math.sin(a) };
    });
    const t0 = performance.now();
    const hits = hitTestLasso(long, shapes);
    expect(performance.now() - t0).toBeLessThan(200);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.length).toBeLessThan(100);
  });
});
