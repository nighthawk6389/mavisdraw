import type { LinearElement, MavisElement, Point } from '@mavisdraw/types';
import { contentsOf, isFrame, segmentCrossesRect } from '@mavisdraw/math';

const SHAPES = new Set([
  'rectangle',
  'ellipse',
  'diamond',
  'triangle',
  'cylinder',
  'queue',
  'portal',
  'table',
  'image',
  'text',
]);

/** Space kept around a new shape */
const CLEARANCE = 32;

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const overlaps = (a: Box, b: Box, pad: number) =>
  a.x < b.x + b.width + pad &&
  a.x + a.width + pad > b.x &&
  a.y < b.y + b.height + pad &&
  a.y + a.height + pad > b.y;

const centre = (b: Box): Point => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });

/**
 * Where to put a new shape of `size` beside `near` (the shape it will be
 * connected to): the nearest spot around it, in rings (below, right, above,
 * left, then the corners), where it overlaps nothing on the diagram and a
 * straight connector from `near` to it crosses nothing. Without one close by,
 * to the right of everything.
 */
export function spotBeside(
  near: Box,
  size: { width: number; height: number },
  /** What's on the diagram (shapes, labels; anything else is ignored) */
  elements: Iterable<MavisElement>,
  /** Shapes it may touch: `near` itself, and its own label */
  ignore: Set<string> = new Set(),
): Point {
  const obstacles: Box[] = [];
  let right = near.x + near.width;
  let top = near.y;
  for (const el of elements) {
    if (el.isDeleted || ignore.has(el.id) || !SHAPES.has(el.type)) continue;
    // A shape's own label is inside it already
    if (el.type === 'text' && 'containerId' in el && el.containerId) {
      const container = (el as { containerId: string }).containerId;
      if (ignore.has(container)) continue;
    }
    obstacles.push(el);
    right = Math.max(right, el.x + el.width);
    top = Math.min(top, el.y);
  }
  const from = centre(near);
  const fits = (spot: Box) =>
    !obstacles.some((o) => overlaps(spot, o, CLEARANCE)) &&
    !obstacles.some((o) => segmentCrossesRect(from, centre(spot), o, 8));

  const cx = near.x + near.width / 2 - size.width / 2;
  const cy = near.y + near.height / 2 - size.height / 2;
  for (let ring = 0; ring < 6; ring++) {
    const gap = 120 + ring * 140;
    const below = near.y + near.height + gap;
    const above = near.y - gap - size.height;
    const after = near.x + near.width + gap;
    const before = near.x - gap - size.width;
    const candidates: Point[] = [
      { x: cx, y: below },
      { x: after, y: cy },
      { x: cx, y: above },
      { x: before, y: cy },
      { x: after, y: below },
      { x: before, y: below },
      { x: after, y: above },
      { x: before, y: above },
    ];
    for (const c of candidates) {
      if (fits({ x: c.x, y: c.y, ...size })) return { x: Math.round(c.x), y: Math.round(c.y) };
    }
  }
  return { x: Math.round(right + 160), y: Math.round(top) };
}

/** A shape something new connects to, and which way: `out` runs from it to what's new. */
export interface Partner {
  box: MavisElement;
  flow: 'out' | 'in';
  /** Its connector is at a table's row: it leaves from a side, not from above or below. */
  row?: boolean;
  /** Which of several laid out together it connects to (its place among them); all if unset. */
  to?: Box;
}

/**
 * Where something new of `size` (a shape, or a few laid out together) goes
 * among the shapes it connects to: near them, on nothing, its connectors
 * clear of other shapes where they can be, after what sends to it and before
 * what it sends to (a system's data moves across). Null when there's no room
 * near any of them.
 */
export function spotAmong(
  size: { width: number; height: number },
  partners: Partner[],
  /** What's on the diagram: shapes, labels, frames and connectors */
  elements: Iterable<MavisElement>,
  /** Room between it and them (for a connector's label) */
  gap = 120,
): Point | null {
  const all = Array.from(elements).filter((el) => !el.isDeleted);
  const own = new Set(partners.map((p) => p.box.id));
  const obstacles: Array<Box & { id: string }> = [];
  const lines: Point[][] = [];
  for (const el of all) {
    if (el.type === 'arrow' || el.type === 'line') {
      lines.push((el as LinearElement).points.map(([x, y]) => ({ x: el.x + x, y: el.y + y })));
    } else if (isFrame(el)) {
      // Not half onto an area that none of them is in: it would join it
      if (!contentsOf(el, all).some((inside) => own.has(inside.id))) obstacles.push(el);
    } else if (SHAPES.has(el.type)) {
      // A shape's own label is inside it already
      const holder =
        el.type === 'text' ? (el as { containerId?: string | null }).containerId : null;
      if (!holder || !own.has(holder)) obstacles.push(el);
    }
  }

  const cost = (spot: Box): number => {
    let total = 0;
    for (const { box, flow, row, to } of partners) {
      const from = centre(box);
      const at = to ? centre({ ...to, x: spot.x + to.x, y: spot.y + to.y }) : centre(spot);
      total += Math.hypot(at.x - from.x, at.y - from.y);
      const ahead = flow === 'out' ? at.x - from.x : from.x - at.x;
      if (ahead < 0) total += 350;
      else if (ahead < box.width / 2) total += 120;
      if (row && spot.x < box.x + box.width + 40 && spot.x + spot.width + 40 > box.x) total += 400;
      for (const o of obstacles) {
        if (o.id !== box.id && segmentCrossesRect(from, at, o, 8)) total += 400;
      }
    }
    for (const line of lines) {
      if (line.some((p, i) => i > 0 && segmentCrossesRect(line[i - 1], p, spot, 8))) total += 250;
    }
    return total;
  };

  let best: { at: Point; cost: number } | null = null;
  for (const { box, to } of partners) {
    // In line with it: the one of them it connects to
    const own = to ? centre(to) : { x: size.width / 2, y: size.height / 2 };
    const cx = box.x + box.width / 2 - own.x;
    const cy = box.y + box.height / 2 - own.y;
    for (let ring = 0; ring < 5; ring++) {
      const away = gap + ring * 120;
      const candidates: Point[] = [];
      for (let k = -3; k <= 3; k++) {
        // In a column beside it, or a row above or below it
        const y = cy + k * (size.height + 48);
        candidates.push({ x: box.x + box.width + away, y }, { x: box.x - away - size.width, y });
        const x = cx + k * (size.width + 64);
        candidates.push({ x, y: box.y + box.height + away }, { x, y: box.y - away - size.height });
      }
      for (const c of candidates) {
        const spot = { x: Math.round(c.x), y: Math.round(c.y), ...size };
        if (obstacles.some((o) => overlaps(spot, o, CLEARANCE))) continue;
        const total = cost(spot);
        if (!best || total < best.cost) best = { at: { x: spot.x, y: spot.y }, cost: total };
      }
    }
  }
  return best?.at ?? null;
}

/** The area a set of elements covers (deleted ones aside), if any. */
function boundsOf(elements: Iterable<MavisElement>): Box | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const el of elements) {
    if (el.isDeleted) continue;
    minX = Math.min(minX, el.x);
    minY = Math.min(minY, el.y);
    maxX = Math.max(maxX, el.x + el.width);
    maxY = Math.max(maxY, el.y + el.height);
  }
  return minX === Infinity ? null : { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/**
 * How far to move what's coming in so it doesn't land on what's there: to
 * the right of it, tops level. Null when the two don't meet.
 */
export function shiftClearOf(
  incoming: Iterable<MavisElement>,
  existing: Iterable<MavisElement>,
): Point | null {
  const a = boundsOf(incoming);
  const b = boundsOf(existing);
  if (!a || !b || !overlaps(a, b, CLEARANCE)) return null;
  return { x: Math.round(b.x + b.width + 160 - a.x), y: Math.round(b.y - a.y) };
}
