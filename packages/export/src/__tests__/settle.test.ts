import { describe, expect, it } from 'vitest';
import type { Point } from '@mavisdraw/types';
import { packRows } from '../packRows';
import { settle, type SettleEdge, type SettleNode } from '../settle';

const box = (id: string, x: number, y: number, height = 80, width = 160): SettleNode => ({
  id,
  x,
  y,
  width,
  height,
});
const boxesOf = (nodes: SettleNode[], at: Map<string, Point>) =>
  nodes.map((n) => ({ ...n, ...at.get(n.id)! }));
const middle = (b: { y: number; height: number }) => b.y + b.height / 2;
const overlapping = (boxes: SettleNode[]) =>
  boxes.some((a, i) =>
    boxes
      .slice(i + 1)
      .some(
        (b) =>
          a.x < b.x + b.width &&
          b.x < a.x + a.width &&
          a.y < b.y + b.height &&
          b.y < a.y + a.height,
      ),
  );

describe('settling a layered layout', () => {
  it('closes the holes: shapes stand by what they’re joined to', () => {
    // As dagre might leave them: a hub's users spread far apart
    const users = [0, 500, 900, 2400].map((y, i) => box(`u${i}`, 0, y));
    const nodes = [...users, box('hub', 400, 1200)];
    const edges = users.map((u): SettleEdge => ({ from: u.id, to: 'hub' }));
    const placed = boxesOf(nodes, settle(nodes, edges, 'LR'));
    const tall = Math.max(...placed.map((b) => b.y + b.height));
    expect(tall).toBe(4 * 80 + 3 * 50);
    // In the order they were, the hub in the middle of them
    expect(placed.slice(0, 4).map((b) => b.y)).toEqual([0, 130, 260, 390]);
    expect(middle(placed[4])).toBeCloseTo(tall / 2);
    expect(Math.min(...placed.map((b) => b.x))).toBe(0);
  });

  it('a line of them is straight, whichever way it runs', () => {
    const nodes = [box('a', 0, 40, 80), box('b', 300, 90, 200), box('c', 600, 10, 60)];
    const edges = [
      { from: 'a', to: 'b' },
      { from: 'b', to: 'c' },
    ];
    const across = boxesOf(nodes, settle(nodes, edges, 'LR'));
    for (const b of across) expect(middle(b)).toBeCloseTo(middle(across[0]));
    const down = nodes.map((n) => ({ ...n, x: n.y, y: n.x }));
    const at = boxesOf(down, settle(down, edges, 'TB'));
    for (const b of at) expect(b.x + b.width / 2).toBeCloseTo(at[0].x + at[0].width / 2);
    expect(at[0].y).toBeLessThan(at[1].y);
  });

  it('makes a gap that many turn in wider, with or without labels', () => {
    const gap = (users: number, label?: { width: number; height: number }) => {
      const nodes = [
        ...Array.from({ length: users }, (_, i) => box(`u${i}`, 0, i * 130)),
        box('hub', 400, users * 60),
      ];
      const edges = nodes
        .slice(0, users)
        .map((u): SettleEdge => ({ from: u.id, to: 'hub', label }));
      const at = settle(nodes, edges, 'LR');
      return at.get('hub')!.x - 160;
    };
    expect(gap(2)).toBe(80);
    expect(gap(16)).toBeGreaterThanOrEqual(160);
    const label = { width: 120, height: 30 };
    expect(gap(16, label) - gap(2, label)).toBeGreaterThanOrEqual(80);
  });

  it('labels that would be on each other go one after another: the gap is that long', () => {
    // Down the page, where a label's width is across its line
    const nodes = [box('a', 200, 0), box('b', 200, 300)];
    const label = { width: 180, height: 40 };
    const gap = (links: number) => {
      const edges = Array.from({ length: links }, (): SettleEdge => ({
        from: 'a',
        to: 'b',
        label,
      }));
      return settle(nodes, edges, 'TB').get('b')!.y - 80;
    };
    // Two have a side each; more than that, and those between are in a row
    expect(gap(2)).toBe(gap(1));
    expect(gap(4)).toBeGreaterThanOrEqual(gap(2) + 40);
    // …which goes only so far
    expect(gap(40)).toBeLessThan(400);
  });

  it('one with a connector to itself has room for that beside it, and stays in line', () => {
    const nodes = [box('top', 200, 0), box('a', 100, 200), box('b', 400, 200)];
    const edges: SettleEdge[] = [
      { from: 'top', to: 'a' },
      { from: 'top', to: 'b' },
    ];
    const label = { width: 150, height: 30 };
    const plain = boxesOf(nodes, settle(nodes, edges, 'TB'));
    const own = [...edges, { from: 'a', to: 'a', label }, { from: 'top', to: 'top' }];
    const looped = boxesOf(nodes, settle(nodes, own, 'TB'));
    const between = ([, a, b]: SettleNode[]) => b.x - (a.x + a.width);
    expect(between(looped)).toBeGreaterThanOrEqual(between(plain) + 150);
    const centre = (b: SettleNode) => b.x + b.width / 2;
    const [top, a, b] = looped.map(centre);
    expect(top).toBeCloseTo((a + b) / 2, 0);
    expect(overlapping(looped)).toBe(false);
  });

  it('leaves a way through for a connector that passes a column', () => {
    const nodes = [
      box('a', 0, 100),
      box('m1', 300, 0),
      box('m2', 300, 130),
      box('m3', 300, 260),
      box('z', 600, 100),
    ];
    const edges: SettleEdge[] = [
      { from: 'a', to: 'm1' },
      { from: 'a', to: 'm2' },
      { from: 'a', to: 'm3' },
      { from: 'm1', to: 'z' },
      {
        from: 'a',
        to: 'z',
        points: [
          { x: 80, y: 100 },
          { x: 300, y: 65 },
          { x: 520, y: 100 },
        ],
      },
    ];
    const placed = boxesOf(nodes, settle(nodes, edges, 'LR'));
    expect(overlapping(placed)).toBe(false);
    // …between the first two, where it was
    expect(placed[2].y - (placed[1].y + placed[1].height)).toBeGreaterThanOrEqual(50);
  });

  it('a gap many connectors turn in is wider', () => {
    const layout = (n: number) => {
      const left = Array.from({ length: n }, (_, i) => box(`l${i}`, 0, i * 130));
      const right = Array.from({ length: n }, (_, i) => box(`r${i}`, 400, i * 130));
      const nodes = [...left, ...right];
      const edges = left.flatMap((l) => right.map((r) => ({ from: l.id, to: r.id })));
      const at = settle(nodes, edges, 'LR');
      return at.get('r0')!.x - 160;
    };
    expect(layout(6)).toBeGreaterThan(layout(2));
  });

  it('what isn’t joined to anything comes after what is, in line with one another', () => {
    const chain = [box('a', 0, 0), box('b', 300, 0)];
    const loose = Array.from({ length: 12 }, (_, i) => box(`x${i}`, 0, 200 + i * 130));
    const nodes = [...loose.slice(0, 5), ...chain, ...loose.slice(5)];
    const placed = boxesOf(nodes, settle(nodes, [{ from: 'a', to: 'b' }], 'LR'));
    expect(overlapping(placed)).toBe(false);
    const at = new Map(placed.map((b) => [b.id, b]));
    expect(at.get('a')).toMatchObject({ x: 0, y: 0 });
    const columns = new Set(loose.map((l) => at.get(l.id)!.x));
    expect(columns.size).toBeLessThanOrEqual(6);
    for (const x of columns) expect(x % 240).toBe(0);
  });

  it('nothing is no trouble, nor is a connector to nowhere or to itself', () => {
    expect(settle([], [], 'LR').size).toBe(0);
    const nodes = [box('a', 0, 0), box('b', 0, 200)];
    const edges = [
      { from: 'a', to: 'a' },
      { from: 'a', to: 'gone' },
    ];
    expect(settle(nodes, edges, 'LR').size).toBe(2);
  });

  it('hundreds, tangled, never land on one another', () => {
    let seed = 7;
    const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const nodes = Array.from({ length: 300 }, (_, i) =>
      box(`n${i}`, (i % 12) * 400, next(9000), 60 + next(200), 120 + next(200)),
    );
    const edges = Array.from({ length: 500 }, () => {
      const [a, b] = [next(300), next(300)];
      const points = [nodes[a], nodes[b]].map(({ x, y }) => ({ x, y }));
      return { from: nodes[a].id, to: nodes[b].id, points };
    });
    for (const direction of ['LR', 'TB'] as const) {
      const given =
        direction === 'LR'
          ? nodes
          : nodes.map((n) => ({ ...n, x: n.y, y: n.x, width: n.height, height: n.width }));
      expect(overlapping(boxesOf(given, settle(given, edges, direction)))).toBe(false);
    }
  });
});

describe('packing groups in rows', () => {
  it('small ones fill in beside a tall one', () => {
    const tall = { width: 400, height: 2000 };
    const small = Array.from({ length: 24 }, () => ({ width: 200, height: 100 }));
    const at = packRows([tall, ...small], { width: 400, height: 6400 }, 24)!;
    expect(at[0]).toEqual({ x: 0, y: 0 });
    expect(at[1].y).toBe(0);
    expect(at.slice(1).every((p) => p.x >= 480 || p.y >= 2080)).toBe(true);
    const width = Math.max(...at.slice(1).map((p) => p.x + 200));
    expect(width / 2000).toBeLessThan(2.4);
  });
});
