import * as dagreNs from '@dagrejs/dagre';
import { describe, expect, it } from 'vitest';
import { layOutLayers } from '../layers';
import { settle, type LaidOut } from '../settle';

const dagre = (dagreNs as unknown as { default?: typeof dagreNs }).default ?? dagreNs;

type Links = Array<[string, string]>;
type Size = { width: number; height: number };

/** Shapes laid out as the editor does it: in layers, then settled. */
function laidOut(links: Links, direction: 'LR' | 'TB', size: Size = { width: 260, height: 220 }) {
  const g = new dagre.graphlib.Graph({ multigraph: true });
  g.setGraph({ rankdir: direction, nodesep: 60, ranksep: 80, edgesep: 30 });
  const ids = [...new Set(links.flat())];
  for (const id of ids) g.setNode(id, { ...size });
  links.forEach(([a, b], i) => g.setEdge(a, b, {}, `e${i}`));
  layOutLayers(dagre, g, direction);
  const at = settle(
    ids.map((id) => ({ id, ...size, ...(g.node(id) as LaidOut) })),
    g.edges().map((e) => ({ from: e.v, to: e.w, points: g.edge(e).points })),
    direction,
  );
  const boxes = ids.map((id) => ({ id, ...size, ...at.get(id)! }));
  const whole = {
    width: Math.max(...boxes.map((b) => b.x + b.width)),
    height: Math.max(...boxes.map((b) => b.y + b.height)),
  };
  const of = (id: string) => boxes.find((b) => b.id === id)!;
  return { boxes, whole, of, columns: new Set(boxes.map((b) => Math.round(b.x))).size };
}
const hub = (n: number): Links => Array.from({ length: n }, (_, i) => ['hub', `u${i}`]);

describe('layers with too much in them', () => {
  it('go in several, so what everything’s joined to isn’t beside a strip', () => {
    const { boxes, whole, of } = laidOut(hub(80), 'LR');
    // (One layer of them would be 80 × 270 high)
    expect(whole.height).toBeLessThan(8000);
    expect(whole.width / whole.height).toBeGreaterThan(0.6);
    expect(whole.width / whole.height).toBeLessThan(3);
    for (const b of boxes) if (b.id !== 'hub') expect(b.x).toBeGreaterThan(of('hub').x);
    for (const [i, a] of boxes.entries()) {
      for (const b of boxes.slice(i + 1)) {
        const apart =
          a.x + a.width <= b.x ||
          b.x + b.width <= a.x ||
          a.y + a.height <= b.y ||
          b.y + b.height <= a.y;
        expect(apart, `${a.id} and ${b.id}`).toBe(true);
      }
    }
  });

  it('down the page, in several rows', () => {
    const { whole } = laidOut(hub(60), 'TB', { width: 180, height: 80 });
    expect(whole.width).toBeLessThan(5000);
    expect(whole.height).toBeGreaterThan(600);
  });

  it('the connectors to what’s further on go between what’s nearer', () => {
    const { boxes, of } = laidOut(hub(24), 'LR', { width: 180, height: 80 });
    const middle = (id: string) => of(id).y + 40;
    const leaves = boxes.filter((b) => b.id !== 'hub');
    const columns = [...new Set(leaves.map((b) => Math.round(b.x)))].sort((a, b) => a - b);
    expect(columns.length).toBeGreaterThan(1);
    // Each column's about the middle of the hub, rather than a flight of stairs
    for (const x of columns) {
      const ys = leaves.filter((b) => Math.round(b.x) === x).map((b) => b.y + 40);
      expect(Math.abs((Math.min(...ys) + Math.max(...ys)) / 2 - middle('hub'))).toBeLessThan(140);
    }
    // Top to bottom they're in the order they're written, whichever column they're in
    const ids = leaves.sort((a, b) => a.y - b.y).map((b) => Number(b.id.slice(1)));
    ids.forEach((id, i) => expect(Math.abs(id - i)).toBeLessThanOrEqual(3));
  });

  it('keep going one way: what comes after something is still after it', () => {
    const links: Links = [
      ...hub(70),
      ...Array.from({ length: 30 }, (_, i): [string, string] => [`u${i * 2}`, `v${i % 9}`]),
      ['v0', 'w'],
    ];
    const { of } = laidOut(links, 'LR');
    for (const [a, b] of links) expect(of(a).x + 260, `${a} to ${b}`).toBeLessThan(of(b).x);
  });

  it('are left alone when they can be read as they are', () => {
    expect(laidOut(hub(6), 'LR').columns).toBe(2);
    expect(laidOut(hub(12), 'LR', { width: 180, height: 80 }).columns).toBe(2);
    // A long chain is one, however long
    const chain = Array.from({ length: 40 }, (_, i): [string, string] => [`c${i}`, `c${i + 1}`]);
    expect(laidOut(chain, 'LR').columns).toBe(41);
  });
});
