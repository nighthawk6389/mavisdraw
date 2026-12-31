import type { Point } from '@mavisdraw/types';
import { packRows } from './packRows.js';

/**
 * What a layered layout (dagre's) is made into: it says which column (or row,
 * down the page) each shape is in and in what order, and this where they are
 * exactly. Each is as near what it's joined to as those beside it let it be,
 * the gaps between columns are wide enough for the connectors that turn in
 * them, and groups not joined to one another are packed to a screen's shape.
 */
export interface SettleNode {
  id: string;
  /** Its middle, as laid out. */
  x: number;
  y: number;
  width: number;
  height: number;
  /**
   * Where it was across the flow with everything alike in one layer, when
   * that's since been spread over several (see `layOutLayers`).
   */
  was?: number;
}

/** What a layout says of a shape: where its middle is, and where it was (see `was`). */
export type LaidOut = Pick<SettleNode, 'x' | 'y' | 'was'>;

export interface SettleEdge {
  from: string;
  to: string;
  /** Its way through the layers, as laid out. */
  points?: Point[];
  /** Its label's width (or height, down the page) with the room round it. */
  label?: { width: number; height: number };
}

/** Between two shapes in a column. */
const BESIDE = 50;
/** …between a shape and a connector going past it, and between two of those. */
const PAST = 24;
const PASSING = 14;
/** Connectors going past a column each have room of their own when they're no more than this… */
const MOST_PAST = 24;
/** …and otherwise share this many lanes, between two shapes. */
const MOST_LANES = 3;
/** Between two columns, at least; and round a label between them. */
const COLUMN = 80;
const ROUND_LABEL = 70;
/** What each connector turning in a gap needs of it. */
const LANE = 20;
/** Between the ends of several on one side of a shape, and how much of the side they're on. */
const PORT = 30;
const SIDE = 0.76;
/** How far out a connector from a shape to itself goes, without a label. */
const LOOP_OUT = 24;
/** Labels one after another along a gap: room for this many, at most. */
const MOST_LABELS = 5;

/** A shape in a column, or a connector on its way past one. */
interface Item {
  /** The shape's; null for a connector. */
  id: string | null;
  size: number;
  at: number;
  joined: Array<{ item: Item; weight: number }>;
  /** Where it was before its layer was spread; a connector's, by the shape it's by. */
  was?: number;
}

interface Laid {
  id: string;
  main: number;
  cross: number;
  long: number;
  wide: number;
  was?: number;
}

/** A connector across a gap, between a shape on its left and one on its right. */
interface Turning {
  a: Item;
  b: Item;
  /** Its label, along the flow and across it (0 without one), and which of the two it's by. */
  label: { long: number; wide: number };
  by: Item;
}

/** Where each shape goes (its top left corner), from (0, 0). */
export function settle(
  shapes: SettleNode[],
  edges: SettleEdge[],
  direction: 'TB' | 'BT' | 'LR' | 'RL',
): Map<string, Point> {
  const across = direction === 'LR' || direction === 'RL';
  // Across the flow, those with a connector to themselves have room for it
  // on both sides, so they stay in line
  const beside = new Map<string, number>();
  for (const { from, to, label } of edges) {
    if (from !== to) continue;
    const out = across ? LOOP_OUT + (label?.height ?? 0) / 2 : (label?.width ?? LOOP_OUT);
    beside.set(from, Math.max(beside.get(from) ?? 0, out));
  }
  const nodes = shapes.map((n) => {
    const out = 2 * (beside.get(n.id) ?? 0);
    return across ? { ...n, height: n.height + out } : { ...n, width: n.width + out };
  });
  const groups = groupsOf(nodes, edges).map((group) => {
    const at = settleGroup(
      group.nodes.map((n) => ({
        id: n.id,
        main: across ? n.x : n.y,
        cross: across ? n.y : n.x,
        long: across ? n.width : n.height,
        wide: across ? n.height : n.width,
        was: n.was,
      })),
      group.edges.map((e) => ({
        from: e.from,
        to: e.to,
        points: (e.points ?? []).map((p): [number, number] => (across ? [p.x, p.y] : [p.y, p.x])),
        label: {
          long: (across ? e.label?.width : e.label?.height) ?? 0,
          wide: (across ? e.label?.height : e.label?.width) ?? 0,
        },
      })),
    );
    const boxes = group.nodes.map((n) => {
      const { main, cross } = at.get(n.id)!;
      const [x, y] = across ? [main, cross] : [cross, main];
      return { ...n, x: x - n.width / 2, y: y - n.height / 2 };
    });
    const x = Math.min(...boxes.map((b) => b.x));
    const y = Math.min(...boxes.map((b) => b.y));
    return {
      boxes: boxes.map((b) => ({ id: b.id, x: b.x - x, y: b.y - y })),
      width: Math.max(...boxes.map((b) => b.x + b.width)) - x,
      height: Math.max(...boxes.map((b) => b.y + b.height)) - y,
    };
  });
  // What nothing's joined to comes after what is
  const ordered = [
    ...groups.filter((g) => g.boxes.length > 1),
    ...groups.filter((g) => g.boxes.length === 1),
  ];
  // Beside one another across the flow, or, when that's too long a strip, in rows
  const strip: Point[] = [];
  let along = 0;
  for (const g of ordered) {
    strip.push(across ? { x: 0, y: along } : { x: along, y: 0 });
    along += (across ? g.height : g.width) + BESIDE;
  }
  const widest = Math.max(0, ...ordered.map((g) => (across ? g.width : g.height)));
  const asIs = across
    ? { width: widest, height: along - BESIDE }
    : { width: along - BESIDE, height: widest };
  const loose = ordered.filter((g) => g.boxes.length === 1).length;
  const rows = packRows(ordered, asIs, loose) ?? strip;
  const result = new Map<string, Point>();
  ordered.forEach((g, i) => {
    for (const b of g.boxes) {
      const out = beside.get(b.id) ?? 0;
      const [x, y] = [b.x + rows[i].x, b.y + rows[i].y];
      result.set(b.id, across ? { x, y: y + out } : { x: x + out, y });
    }
  });
  return result;
}

/** The shapes joined to one another, directly or not, with what joins them. */
export function groupsOf<E extends Pick<SettleEdge, 'from' | 'to'>>(
  nodes: SettleNode[],
  edges: E[],
) {
  const parent = new Map(nodes.map((n) => [n.id, n.id]));
  const rootOf = (id: string): string => {
    let at = id;
    while (parent.get(at) !== at) {
      parent.set(at, parent.get(parent.get(at)!)!);
      at = parent.get(at)!;
    }
    return at;
  };
  const real = edges.filter((e) => e.from !== e.to && parent.has(e.from) && parent.has(e.to));
  for (const e of real) parent.set(rootOf(e.from), rootOf(e.to));
  const groups = new Map<string, { nodes: SettleNode[]; edges: E[] }>();
  for (const n of nodes) {
    const root = rootOf(n.id);
    if (!groups.has(root)) groups.set(root, { nodes: [], edges: [] });
    groups.get(root)!.nodes.push(n);
  }
  for (const e of real) groups.get(rootOf(e.from))!.edges.push(e);
  return Array.from(groups.values());
}

function settleGroup(
  nodes: Laid[],
  edges: Array<{
    from: string;
    to: string;
    points: Array<[number, number]>;
    label: Turning['label'];
  }>,
): Map<string, { main: number; cross: number }> {
  // The columns, by where their middles are
  const columns: Array<{ main: number; long: number; items: Item[] }> = [];
  const columnOf = new Map<string, number>();
  const itemOf = new Map<string, Item>();
  for (const n of [...nodes].sort((a, b) => a.main - b.main)) {
    let last = columns[columns.length - 1];
    if (!last || n.main - last.main > 1)
      columns.push((last = { main: n.main, long: 0, items: [] }));
    const item: Item = { id: n.id, size: n.wide, at: n.cross, joined: [], was: n.was };
    last.long = Math.max(last.long, n.long);
    last.items.push(item);
    itemOf.set(n.id, item);
    columnOf.set(n.id, columns.length - 1);
  }

  // How many leave each shape on each side: a long connector goes straight
  // from the one of its ends that has fewer, and turns by the other
  const busy = new Map<string, number>();
  const sideKey = (id: string, right: boolean) => `${id}\u0000${right}`;
  const spans = edges
    .filter((e) => columnOf.get(e.from) !== columnOf.get(e.to))
    .map((e) => {
      const forward = columnOf.get(e.from)! < columnOf.get(e.to)!;
      const [left, right] = forward ? [e.from, e.to] : [e.to, e.from];
      for (const key of [sideKey(left, true), sideKey(right, false)])
        busy.set(key, (busy.get(key) ?? 0) + 1);
      return { ...e, left, right };
    });
  /** Where each turns: the gap after this column. */
  const turnsIn: Turning[][] = columns.map(() => []);
  /** What's joined to what across each gap, those going past included. */
  const links: Array<[Item, Item]>[] = columns.map(() => []);
  for (const { left, right, points, label } of spans) {
    const [from, to] = [columnOf.get(left)!, columnOf.get(right)!];
    const [a, b] = [itemOf.get(left)!, itemOf.get(right)!];
    const byLeft = busy.get(sideKey(left, true))! > busy.get(sideKey(right, false))!;
    turnsIn[byLeft ? from : to - 1].push({ a, b, label, by: byLeft ? b : a });
    const weight = 1 / Math.max(1, Math.min(3, to - from));
    a.joined.push({ item: b, weight });
    b.joined.push({ item: a, weight });
    const straightFrom = byLeft ? b : a;
    let last = a;
    for (let c = from + 1; c < to; c++) {
      const past: Item = {
        id: null,
        size: 2,
        at: crossAt(points, columns[c].main) ?? (a.at + b.at) / 2,
        joined: [{ item: straightFrom, weight: 4 }],
        was: straightFrom.was,
      };
      columns[c].items.push(past);
      links[c - 1].push([last, past]);
      last = past;
      straightFrom.joined.push({ item: past, weight: 1 });
    }
    links[to - 1].push([last, b]);
  }

  if (nodes.some((n) => n.was !== undefined)) {
    inOrder(
      columns.map((column) => column.items),
      links,
    );
  }

  // Together to begin with, in order; then each by what it's joined to
  const into = new Map<Item, Item>();
  for (const column of columns) {
    column.items.sort((a, b) => a.at - b.at);
    const items = (column.items = bundled(column.items, into));
    let at = 0;
    items.forEach((item, i) => {
      if (i > 0) at += apart(items[i - 1], item);
      item.at = at;
    });
    const middle = at / 2;
    for (const item of items) item.at -= middle;
  }
  for (const item of into.size > 0 ? itemOf.values() : []) {
    for (const other of item.joined) other.item = into.get(other.item) ?? other.item;
  }
  const passes = Math.min(24, 8 + columns.length * 2);
  for (let pass = 0; pass < passes; pass++) {
    const order = pass % 2 === 0 ? columns : [...columns].reverse();
    for (const { items } of order) place(items);
  }

  // The gaps as wide as what turns in them needs
  const at = new Map<string, { main: number; cross: number }>();
  let main = 0;
  columns.forEach((column, i) => {
    main += column.long / 2;
    for (const item of column.items) if (item.id) at.set(item.id, { main, cross: item.at });
    const turning = turnsIn[i];
    const label = roomForLabels(turning);
    const plain = Math.max(COLUMN, label ? label + ROUND_LABEL : 0);
    main += column.long / 2 + plain + extraFor(turning);
  });
  return at;
}

/** How many times it goes over them all to have fewer connectors cross. */
const SWEEPS = 8;

/**
 * Puts what's in columns in the order that has fewest connectors cross: as
 * it's laid out, as it was before its layers were spread, or that improved by
 * going back and forth, each item to the middle of what it's joined to. With
 * as few either way, those of one shape stay in the order they were: the
 * connectors to what's further on go between what's nearer.
 */
function inOrder(columns: Item[][], links: Array<[Item, Item]>[]): void {
  const before = new Map<Item, Item[]>();
  const after = new Map<Item, Item[]>();
  const add = (to: Map<Item, Item[]>, item: Item, other: Item) => {
    const list = to.get(item);
    if (list) list.push(other);
    else to.set(item, [other]);
  };
  for (const [a, b] of links.flat()) {
    add(after, a, b);
    add(before, b, a);
  }
  const number = () => columns.forEach((items) => items.forEach((item, i) => (item.at = i)));
  const crossings = () => links.reduce((sum, across) => sum + crossingsIn(across), 0);
  let best: { order: Item[][]; crossings: number } | null = null;
  const keep = () => {
    number();
    const now = crossings();
    if (!best || now < best.crossings) best = { order: columns.map((c) => [...c]), crossings: now };
  };

  const laid = columns.map((items) => [...items].sort((a, b) => a.at - b.at));
  for (const items of columns) items.sort((a, b) => (a.was ?? a.at) - (b.was ?? b.at));
  keep();
  for (let sweep = 0; sweep < SWEEPS; sweep++) {
    const onwards = sweep % 2 === 0;
    const joined = onwards ? before : after;
    for (const items of onwards ? columns : [...columns].reverse()) {
      const middle = new Map(
        items.map((item) => {
          const others = joined.get(item);
          if (!others) return [item, item.at];
          return [item, others.reduce((sum, o) => sum + o.at, 0) / others.length];
        }),
      );
      // (Those joined to nothing on that side stay where they are among the rest)
      const moving = items.filter((item) => joined.has(item));
      moving.sort((a, b) => middle.get(a)! - middle.get(b)! || a.at - b.at);
      let next = 0;
      items.forEach((item, i) => {
        if (joined.has(item)) items[i] = moving[next++];
      });
      items.forEach((item, i) => (item.at = i));
    }
    keep();
  }
  laid.forEach((items, c) => columns[c].splice(0, items.length, ...items));
  keep();
  best!.order.forEach((items, c) => columns[c].splice(0, items.length, ...items));
  number();
}

/** How many of the connectors in a gap cross, by the order of what they join. */
function crossingsIn(links: Array<[Item, Item]>): number {
  const sorted = [...links].sort((p, q) => p[0].at - q[0].at || p[1].at - q[1].at);
  // (How many so far end at each place, summed as a tree)
  const size = Math.max(0, ...links.map(([, b]) => b.at)) + 2;
  const ended = new Int32Array(size + 1);
  let crossings = 0;
  sorted.forEach(([, b], i) => {
    let above = 0;
    for (let k = b.at + 1; k > 0; k -= k & -k) above += ended[k];
    crossings += i - above;
    for (let k = b.at + 1; k <= size; k += k & -k) ended[k]++;
  });
  return crossings;
}

/**
 * A column's items, in order, with the connectors that go past it between the
 * same two shapes as one when they're many: they share a few lanes there, and
 * the shapes aren't kept apart to have each go straight.
 */
function bundled(items: Item[], into: Map<Item, Item>): Item[] {
  if (items.filter((item) => !item.id).length <= MOST_PAST) return items;
  const result: Item[] = [];
  for (const item of items) {
    const last = result[result.length - 1];
    if (item.id || !last || last.id) {
      result.push(item);
      continue;
    }
    last.size = Math.min(last.size + PASSING, MOST_LANES * PASSING);
    last.joined.push(...item.joined);
    into.set(item, last);
  }
  return result;
}

/**
 * How long a gap has to be for the labels in it: as the longest, or as those
 * together that would be on each other side by side, one after another. (Of
 * several by the same shape, the first and the last can be to either side of
 * their lines.)
 */
function roomForLabels(turning: Turning[]): number {
  const said = turning.filter((t) => t.label.long > 0);
  const longest = Math.max(0, ...said.map((t) => t.label.long));
  const byShape = new Map<Item, Turning[]>();
  for (const t of said) byShape.set(t.by, [...(byShape.get(t.by) ?? []), t]);
  const ends: Array<[number, number]> = [];
  for (const [shape, theirs] of byShape) {
    const other = (t: Turning) => (t.a === shape ? t.b : t.a).at;
    theirs.sort((p, q) => other(p) - other(q));
    const apart = Math.min(PORT, (shape.size * SIDE) / Math.max(1, theirs.length - 1));
    theirs.forEach(({ label }, k) => {
      const half = Math.max(1, label.wide / 2 - 3);
      const last = theirs.length - 1;
      const onEdge = last > 0 && half * 2 > apart;
      const aside = !onEdge ? 0 : k === 0 ? -half : k === last ? half : 0;
      const at = shape.at + (k - last / 2) * apart + aside;
      ends.push([at - half, label.long], [at + half, -label.long]);
    });
  }
  ends.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  let together = 0;
  let most = 0;
  for (const [, change] of ends) most = Math.max(most, (together += change));
  return Math.min(Math.max(longest, most), longest * MOST_LABELS);
}

/** What more than a few lanes side by side take. */
function extraFor(turning: Turning[]): number {
  const ends = turning
    .filter(({ a, b }) => Math.abs(a.at - b.at) > 4)
    .flatMap(({ a, b }): Array<[number, number]> => [
      [Math.min(a.at, b.at), 1],
      [Math.max(a.at, b.at), -1],
    ])
    .sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  let depth = 0;
  let most = 0;
  for (const [, change] of ends) most = Math.max(most, (depth += change));
  return Math.max(0, Math.min(most, 24) - 3) * LANE;
}

/** Where a connector's way is across the flow, this far along it. */
function crossAt(points: Array<[number, number]>, main: number): number | null {
  for (let i = 1; i < points.length; i++) {
    const [p, q] =
      points[i - 1][0] < points[i][0] ? [points[i - 1], points[i]] : [points[i], points[i - 1]];
    if (main < p[0] || main > q[0]) continue;
    const t = q[0] === p[0] ? 0 : (main - p[0]) / (q[0] - p[0]);
    return p[1] + (q[1] - p[1]) * t;
  }
  return null;
}

/** Between the middles of two next to each other, at least. */
const apart = (a: Item, b: Item): number =>
  (a.size + b.size) / 2 + (a.id && b.id ? BESIDE : a.id || b.id ? PAST : PASSING);

/**
 * Puts a column's items as near as they can be, all told, to where each would
 * be on its own (amid what it's joined to), in their order and clear of each
 * other: those that would be too close are moved as one, about their mean.
 */
function place(items: Item[]): void {
  const blocks: Array<{ sum: number; weight: number; count: number }> = [];
  const offsets: number[] = [];
  let offset = 0;
  items.forEach((item, i) => {
    if (i > 0) offset += apart(items[i - 1], item);
    offsets.push(offset);
    let [sum, weight] = [item.at * 0.05, 0.05];
    for (const { item: other, weight: w } of item.joined) {
      sum += other.at * w;
      weight += w;
    }
    // (Where it'd be, less where it'd be if they were all together)
    let block = { sum: sum - offset * weight, weight, count: 1 };
    while (blocks.length > 0) {
      const before = blocks[blocks.length - 1];
      if (before.sum / before.weight <= block.sum / block.weight) break;
      blocks.pop();
      block = {
        sum: before.sum + block.sum,
        weight: before.weight + block.weight,
        count: before.count + block.count,
      };
    }
    blocks.push(block);
  });
  let i = 0;
  for (const { sum, weight, count } of blocks) {
    for (let k = 0; k < count; k++, i++) items[i].at = sum / weight + offsets[i];
  }
}
