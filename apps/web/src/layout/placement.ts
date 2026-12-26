import type { MavisElement, Point } from '@mavisdraw/types';
import { segmentCrossesRect } from '@mavisdraw/math';

const SHAPES = new Set([
  'rectangle',
  'ellipse',
  'diamond',
  'triangle',
  'cylinder',
  'queue',
  'portal',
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
