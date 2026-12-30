import type { MavisElement, Point, RectangleElement } from '@mavisdraw/types';
import { anchorPoint, anchorSide, OUTWARD } from '@mavisdraw/math';
import { cylinderPaths, queuePaths } from './library.js';
import {
  outlineExit,
  pathPolygons,
  pointInOutline,
  stencilOutline,
  type Polygon,
} from './stencils.js';

/**
 * A shape's drawn outline as polygons, and where things meet it: arrows end
 * on what you see (a drum's curved lid, a triangle's side, a rounded
 * corner), not on the box around it.
 */

/** Points round a full ellipse: enough that a chord is never visibly off the curve. */
const ELLIPSE_STEPS = 96;

/** A quarter circle at a rounded box's corner, from angle `from` (clockwise on screen). */
function cornerArc(cx: number, cy: number, r: number, from: number): Polygon {
  return Array.from({ length: 7 }, (_, i) => {
    const t = from + (i / 6) * (Math.PI / 2);
    return [cx + r * Math.cos(t), cy + r * Math.sin(t)] as [number, number];
  });
}

/** The outline from (0, 0), for shapes that aren't a plain or rounded box. */
function drawnOutline(el: MavisElement): Polygon[] | null {
  const { width: w, height: h } = el;
  if (!(w > 0) || !(h > 0)) return null;
  switch (el.type) {
    case 'rectangle':
      return stencilOutline((el as RectangleElement).stencil, w, h);
    case 'triangle':
      return [
        [
          [w / 2, 0],
          [w, h],
          [0, h],
        ],
      ];
    case 'cylinder':
      return pathPolygons(cylinderPaths(w, h).body);
    case 'queue':
      return pathPolygons(queuePaths(w, h).body);
    default:
      return null;
  }
}

/** Whether a shape's outline is its box (maybe with rounded corners). */
export function isBoxShaped(el: MavisElement): boolean {
  return el.type !== 'ellipse' && el.type !== 'diamond' && !drawnOutline(el);
}

/** A shape's outline as polygons, in canvas coordinates (unturned). */
export function outlineOf(el: MavisElement): Polygon[] {
  const { x, y, width: w, height: h } = el;
  const drawn = drawnOutline(el);
  if (drawn) return drawn.map((poly) => poly.map(([px, py]) => [x + px, y + py]));
  if (el.type === 'ellipse') {
    return [
      Array.from({ length: ELLIPSE_STEPS }, (_, i) => {
        const t = (i / ELLIPSE_STEPS) * Math.PI * 2;
        return [x + (w / 2) * (1 + Math.cos(t)), y + (h / 2) * (1 + Math.sin(t))];
      }),
    ];
  }
  if (el.type === 'diamond') {
    return [
      [
        [x + w / 2, y],
        [x + w, y + h / 2],
        [x + w / 2, y + h],
        [x, y + h / 2],
      ],
    ];
  }
  const rounded = el.type === 'rectangle' ? ((el as RectangleElement).roundness ?? 0) : 0;
  const r = Math.min(rounded, w / 2, h / 2);
  if (r > 0) {
    return [
      [
        ...cornerArc(x + r, y + r, r, Math.PI),
        ...cornerArc(x + w - r, y + r, r, -Math.PI / 2),
        ...cornerArc(x + w - r, y + h - r, r, 0),
        ...cornerArc(x + r, y + h - r, r, Math.PI / 2),
      ],
    ];
  }
  return [
    [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
    ],
  ];
}

/**
 * Where the line from a shape's middle towards (toX, toY) leaves its drawn
 * outline, `gap` further out. Null for ellipses, diamonds and boxes, whose
 * edge is worked out directly. Unturned frame.
 */
export function drawnExit(
  element: MavisElement,
  toX: number,
  toY: number,
  gap: number,
): Point | null {
  const polys = drawnOutline(element);
  if (!polys) return null;
  const { x, y, width, height } = element;
  const hit = outlineExit(polys, width / 2, height / 2, toX - x, toY - y);
  if (!hit) return null;
  const dx = toX - (x + width / 2);
  const dy = toY - (y + height / 2);
  const len = Math.hypot(dx, dy) || 1;
  return { x: x + hit[0] + (dx / len) * gap, y: y + hit[1] + (dy / len) * gap };
}

/** The point of an outline nearest to (x, y), and how far away it is. */
export function nearestOnOutline(
  polys: Polygon[],
  x: number,
  y: number,
): { x: number; y: number; distance: number } | null {
  let best: { x: number; y: number; distance: number } | null = null;
  for (const poly of polys) {
    for (let i = 0; i < poly.length; i++) {
      const [ax, ay] = poly[i];
      const [bx, by] = poly[(i + 1) % poly.length];
      const ex = bx - ax;
      const ey = by - ay;
      const len2 = ex * ex + ey * ey;
      const t = len2 ? Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / len2)) : 0;
      const px = ax + ex * t;
      const py = ay + ey * t;
      const distance = Math.hypot(x - px, y - py);
      if (!best || distance < best.distance) best = { x: px, y: py, distance };
    }
  }
  return best;
}

/** A point turned about a shape's middle: into its own frame (`back`), or out of it. */
export function turnAbout(element: MavisElement, p: Point, back = false): Point {
  if (!element.angle) return p;
  const cx = element.x + element.width / 2;
  const cy = element.y + element.height / 2;
  const angle = back ? -element.angle : element.angle;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const dx = p.x - cx;
  const dy = p.y - cy;
  return { x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos };
}

/** A point near a shape's outline, as something a connector's end can be pinned to. */
export interface OutlineSpot {
  /** The nearest point on the outline (canvas coordinates, turned with the shape). */
  point: Point;
  /** The same point as a fixed attachment: 0–1 across the shape's box. */
  anchor: [number, number];
  /** How far (x, y) is from it. */
  distance: number;
  /** (x, y) is within the outline. */
  inside: boolean;
}

/** The spot on a shape's outline nearest to a canvas point (turned shapes included). */
export function outlineSpot(element: MavisElement, at: Point): OutlineSpot | null {
  if (!(element.width > 0) || !(element.height > 0)) return null;
  const p = turnAbout(element, at, true);
  const polys = outlineOf(element);
  const near = nearestOnOutline(polys, p.x, p.y);
  if (!near) return null;
  return {
    point: turnAbout(element, near),
    anchor: [(near.x - element.x) / element.width, (near.y - element.y) / element.height],
    distance: near.distance,
    inside: pointInOutline(polys, p.x, p.y),
  };
}

const DOTS: ReadonlyArray<readonly [number, number]> = [
  [0.5, 0],
  [1, 0.5],
  [0.5, 1],
  [0, 0.5],
];

/** Whether a fixed attachment is one of the four connection dots (the middle of a side). */
export function isDotAnchor(anchor: readonly [number, number]): boolean {
  return DOTS.some(([x, y]) => x === anchor[0] && y === anchor[1]);
}

/** Off it by no more than rounding is. */
const SAME = 1e-6;

/**
 * Where a fixed attachment (0–1 across a shape's box) is, `gap` outside what's
 * drawn: a connection dot where its side's middle meets the outline, a spot
 * along a side of the box straight in from there (on a diamond too: a
 * connector that comes square to that side then needs no step aside at the
 * end), any other at the nearest point (a resize can carry it a little off).
 * Unturned frame.
 */
export function anchorOnOutline(
  element: MavisElement,
  anchor: [number, number],
  gap: number,
): Point {
  const [bx, by] = anchorPoint(element, anchor, 0);
  const at = ([x, y]: readonly [number, number]): Point => ({ x, y });
  if (isDotAnchor(anchor)) {
    return drawnExit(element, bx, by, gap) ?? at(anchorPoint(element, anchor, gap));
  }
  const polys = outlineOf(element);
  const near = nearestOnOutline(polys, bx, by);
  if (!near) return at(anchorPoint(element, anchor, gap));
  const [nx, ny] = OUTWARD[anchorSide(anchor)];
  const along = nx ? anchor[0] : anchor[1];
  const aside = Math.abs(nx ? near.y - by : near.x - bx) > SAME;
  if (aside && (along === 0 || along === 1)) {
    const [x, y] = nx ? [element.x + element.width / 2, by] : [bx, element.y + element.height / 2];
    const far = element.width + element.height;
    const hit = pointInOutline(polys, x, y) && outlineExit(polys, x, y, x + nx * far, y + ny * far);
    if (hit) return nx ? { x: hit[0] + nx * gap, y: by } : { x: bx, y: hit[1] + ny * gap };
  }
  return { x: near.x + nx * gap, y: near.y + ny * gap };
}
