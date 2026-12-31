import type { Point } from '@mavisdraw/types';
import { groupsOf, type SettleNode } from './settle.js';

/** What's used of a dagre graph: its shapes and connectors, with what's known of each. */
interface Graph {
  nodes(): string[];
  node(id: string): unknown;
  edges(): Array<{ v: string; w: string; name?: string }>;
  edge(e: { v: string; w: string; name?: string }): unknown;
}

/** About a screen: what's laid out is looked at in one. */
const SCREEN = { width: 1400, height: 850 };
/** Read well enough at this size of it, whatever its shape. */
const READABLE = 0.4;
/** …and easily at this. */
const EASY = 0.5;
/** Laid out anew only to be seen at least this much larger. */
const MUCH = 1.3;
/** Between two shapes in a layer; and for each connector going past them. */
const BESIDE = 50;
const PASSING = 14;

interface Shape {
  id: string;
  /** Along the flow, and across it. */
  long: number;
  wide: number;
  layer: number;
  cross: number;
}

/** How large something can be drawn with all of it on a screen. */
const seenAt = (long: number, wide: number, across: boolean) =>
  across
    ? Math.min(SCREEN.width / long, SCREEN.height / wide)
    : Math.min(SCREEN.width / wide, SCREEN.height / long);

/**
 * Lays a graph out with dagre, and again when one of its layers has so much in
 * it that the whole is a strip far longer than a screen (everything that's
 * joined to one busy shape lands in one layer): that goes in several, one
 * after another. (Then each shape's `was` says where it was across that one.)
 */
export function layOutLayers<G extends Graph>(
  dagre: { layout(graph: G): unknown },
  graph: G,
  direction: 'TB' | 'BT' | 'LR' | 'RL',
): void {
  dagre.layout(graph);
  const across = direction === 'LR' || direction === 'RL';
  const nodes = graph.nodes().map((id) => ({ ...(graph.node(id) as SettleNode), id }));
  const edges = graph.edges().map((e) => ({ from: e.v, to: e.w, e }));
  let changed = false;
  for (const group of groupsOf(nodes, edges)) {
    const layers = spreadLayers(group.nodes, group.edges, across);
    if (!layers) continue;
    changed = true;
    for (const n of group.nodes) (graph.node(n.id) as SettleNode).was = across ? n.y : n.x;
    for (const { from, to, e } of group.edges) {
      const minlen = Math.abs(layers.get(to)! - layers.get(from)!);
      (graph.edge(e) as { minlen?: number }).minlen = minlen;
    }
  }
  if (changed) dagre.layout(graph);
}

/** The layer each of a group's shapes is in with the crowded ones spread; null when it's fine as it is. */
export function spreadLayers(
  nodes: SettleNode[],
  edges: Array<{ from: string; to: string; points?: Point[] }>,
  across: boolean,
): Map<string, number> | null {
  if (nodes.length < 8) return null;
  const mainOf = (n: SettleNode) => (across ? n.x : n.y);
  const sorted = [...nodes].sort((a, b) => mainOf(a) - mainOf(b));
  const shapes: Shape[] = [];
  const middles: number[] = [];
  for (const n of sorted) {
    if (middles.length === 0 || mainOf(n) - middles[middles.length - 1] > 1)
      middles.push(mainOf(n));
    shapes.push({
      id: n.id,
      long: across ? n.width : n.height,
      wide: across ? n.height : n.width,
      layer: middles.length - 1,
      cross: across ? n.y : n.x,
    });
  }
  if (middles.length < 2) return null;
  const byId = new Map(shapes.map((s) => [s.id, s]));

  // (Every connector goes on from one layer to a later one, whichever way it points)
  const before = new Map<string, Shape[]>(shapes.map((s) => [s.id, []]));
  const after = new Map<string, Shape[]>(shapes.map((s) => [s.id, []]));
  for (const { from, to } of edges) {
    const [a, b] = [byId.get(from)!, byId.get(to)!];
    if (a.layer === b.layer) return null;
    const [first, second] = a.layer < b.layer ? [a, b] : [b, a];
    before.get(second.id)!.push(first);
    after.get(first.id)!.push(second);
  }
  /** How many layers have to come after each. */
  const depth = new Map<string, number>();
  for (const s of [...shapes].reverse()) {
    depth.set(s.id, Math.max(0, ...after.get(s.id)!.map((n) => depth.get(n.id)! + 1)));
  }

  // How far apart layers are, by those there are now
  const longOf = (list: Shape[]) => Math.max(0, ...list.map((s) => s.long));
  const now = layersOf(shapes, (s) => s.layer);
  const gap = Math.max(
    80,
    now.slice(1).reduce((sum, layer, i) => {
      const half = (longOf(layer) + longOf(now[i])) / 2;
      return sum + middles[i + 1] - middles[i] - half;
    }, 0) /
      (now.length - 1),
  );
  const sizeOf = (layers: Shape[][], at: (s: Shape) => number) => {
    const long = layers.reduce((sum, layer) => sum + longOf(layer) + gap, -gap);
    const past = layers.map(() => 0);
    for (const [id, nexts] of after) {
      for (const next of nexts) for (let l = at(byId.get(id)!) + 1; l < at(next); l++) past[l] += 1;
    }
    const wide = layers.map(
      (layer, l) => layer.reduce((sum, s) => sum + s.wide + BESIDE, -BESIDE) + past[l] * PASSING,
    );
    return seenAt(long, Math.max(...wide), across);
  };
  const asIs = sizeOf(now, (s) => s.layer);
  if (asIs >= READABLE) return null;

  /**
   * Layers with that much in each, at most. What more comes after goes first;
   * of those that are the same, some from all along the layer, so that the
   * connectors to the rest go between them.
   */
  const within = (most: number): Map<string, number> => {
    const placed = new Map<string, number>();
    let left = [...shapes].sort((a, b) => depth.get(b.id)! - depth.get(a.id)! || a.cross - b.cross);
    for (let layer = 0; left.length > 0; layer++) {
      const isReady = (s: Shape) =>
        s.layer <= layer && before.get(s.id)!.every((b) => (placed.get(b.id) ?? layer) < layer);
      const ready = left.filter(isReady);
      const here = new Set<Shape>();
      let room = most + BESIDE;
      for (let i = 0, next = 0; i < ready.length && room > 0; i = next) {
        while (next < ready.length && depth.get(ready[next].id) === depth.get(ready[i].id)) next++;
        const alike = ready.slice(i, next);
        const all = alike.reduce((sum, s) => sum + s.wide + BESIDE, 0);
        const share = Math.min(1, room / all);
        // (one whenever that much more of them has gone by, the first half a step in)
        let owed = share < 1 ? 0.5 : 1;
        for (const s of alike) {
          owed += share;
          if (owed < 1 || (here.size > 0 && s.wide + BESIDE > room)) continue;
          owed -= 1;
          here.add(s);
          room -= s.wide + BESIDE;
        }
      }
      // (One too large for any layer is on its own)
      if (here.size === 0 && ready.length > 0) here.add(ready[0]);
      for (const s of here) placed.set(s.id, layer);
      left = left.filter((s) => !here.has(s));
    }
    return placed;
  };
  const widest = Math.max(...now.map((l) => l.reduce((sum, s) => sum + s.wide + BESIDE, -BESIDE)));
  let best: { at: Map<string, number>; seen: number } | null = null;
  // (No more layers than it takes to be easy to read)
  for (let most = widest * 0.8; most > widest / 40 && !(best && best.seen >= EASY); most *= 0.8) {
    const at = within(most);
    const layerOf = (s: Shape) => at.get(s.id)!;
    const seen = sizeOf(layersOf(shapes, layerOf), layerOf);
    if (!best || seen > best.seen) best = { at, seen };
  }
  return best && best.seen >= asIs * MUCH ? best.at : null;
}

function layersOf(shapes: Shape[], at: (s: Shape) => number): Shape[][] {
  const layers: Shape[][] = [];
  for (const s of shapes) (layers[at(s)] ??= []).push(s);
  return Array.from(layers, (l) => l ?? []);
}
