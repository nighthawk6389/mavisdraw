import type {
  ConnectorBinding,
  LinearElement,
  MavisElement,
  Point,
  RoutingMode,
} from '@mavisdraw/types';
import { outlineOfCorners, outlineSpot, outlineExit, outlineOf } from '@mavisdraw/export/library';
import { evaluateBezier, smoothCurveSegments } from '@mavisdraw/math';
import type { ExcalidrawBinding, ExcalidrawElement } from './types';

/** Ends this near each other are one: Excalidraw fills such a line. */
const CLOSED = 8;
/** At most this far from its shape an arrow's end is kept. */
const FARTHEST = 40;
/** How far off where it would go by itself an arrow's end may be, before it's pinned there. */
const OFF = 12;
/** The most corners a shape read from a line has. */
const CORNERS = 180;

const at = ([x, y]: readonly [number, number]): Point => ({ x, y });

/** Whether a line comes back to where it starts. */
export function isLoop({ points }: ExcalidrawElement): boolean {
  if (!points || points.length < 3) return false;
  const [[x0, y0], [x1, y1]] = [points[0], points[points.length - 1]];
  return Math.hypot(x1 - x0, y1 - y0) <= CLOSED;
}

/** Whether something's drawn inside a line: only one that's closed has an inside. */
export const isFilled = (el: ExcalidrawElement): boolean =>
  isLoop(el) && !!el.backgroundColor && el.backgroundColor !== 'transparent';

/** The box and the outline of the shape a closed line draws (a curved one as many short sides). */
export function loopShape(el: ExcalidrawElement) {
  const corners = (el.points ?? []).map(at);
  // (The last is the first again)
  corners.pop();
  const drawn = el.type !== 'freedraw' && el.roundness ? rounded(corners) : corners;
  const step = Math.max(1, Math.ceil(drawn.length / CORNERS));
  const kept = drawn.filter((_, i) => i % step === 0);
  const [xs, ys] = [kept.map((p) => p.x), kept.map((p) => p.y)];
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  const [width, height] = [Math.max(...xs) - left, Math.max(...ys) - top];
  if (kept.length < 3 || !(width > 0) || !(height > 0)) return null;
  return {
    x: el.x + left,
    y: el.y + top,
    width,
    height,
    stencil: outlineOfCorners(kept.map((p) => [(p.x - left) / width, (p.y - top) / height])),
  };
}

/** A curve through corners and back to the first, as points along it. */
function rounded(corners: Point[]): Point[] {
  const n = corners.length;
  // (On past the first at both ends: it comes round as smoothly as it goes on)
  const round = [corners[n - 1], ...corners, corners[0], corners[1 % n]];
  const sides = smoothCurveSegments(round).slice(1, -1);
  const each = Math.max(2, Math.min(8, Math.floor(CORNERS / n)));
  return sides.flatMap(({ cp1, cp2, end }, i) =>
    Array.from({ length: each }, (_, k) => evaluateBezier([round[i + 1], cp1, cp2, end], k / each)),
  );
}

/** How a line goes between its points. */
export function routingOf(el: ExcalidrawElement): RoutingMode {
  if (el.elbowed) return 'elbow';
  // (Through two it's straight, rounded or not)
  return el.roundness && (el.points?.length ?? 0) > 2 ? 'curved' : 'straight';
}

/**
 * A right-angled arrow's way: its corners where someone put them, else where
 * it turns between its shapes (see `elbowTurns`), so that arrows beside each
 * other still are.
 */
export function wayOf(el: ExcalidrawElement): Partial<LinearElement> {
  const points = el.points ?? [];
  if (!el.elbowed || points.length < 3) return {};
  if (el.fixedSegments?.length || !el.startBinding || !el.endBinding) {
    return { elbowManualRoute: true };
  }
  const [first, last] = [points[0], points[points.length - 1]];
  const along = Math.abs(points[1][0] - first[0]) >= Math.abs(points[1][1] - first[1]) ? 0 : 1;
  const over = last[along] - first[along];
  // (An odd number of corners, or none: there's one way to go)
  if (points.length % 2 === 1 || over === 0) return {};
  const aside = 1 - along;
  const middle = (first[aside] + last[aside]) / 2;
  const elbowTurns = points
    .slice(1, -2)
    .map((p, i) => (i % 2 === 0 ? (p[along] - first[along]) / over : p[aside] - middle));
  return elbowTurns.length > 0 && elbowTurns.length <= 9 ? { elbowTurns } : {};
}

/**
 * An arrow's end on a shape, as ours: how far off it stands, and where it is
 * when that isn't where it would go by itself, towards the shape's middle.
 * What the file says of it differs by version (`gap`, or a point it aims at
 * and nothing else): where its end is drawn is the same in all of them.
 */
export function joined(
  arrow: LinearElement,
  end: 'start' | 'end',
  given: ExcalidrawBinding,
  shape: MavisElement,
): ConnectorBinding {
  const points = end === 'start' ? arrow.points : [...arrow.points].reverse();
  const [tip, near] = points.map(([x, y]) => ({ x: arrow.x + x, y: arrow.y + y }));
  const spot = arrow.angle || !tip ? null : outlineSpot(shape, tip);
  const off = !spot || spot.inside ? 0 : spot.distance;
  const gap = Math.min(FARTHEST, Math.max(0, Number.isFinite(given.gap) ? given.gap! : off));
  const binding = { elementId: shape.id, gap: Math.round(gap * 100) / 100 };
  if (arrow.routingMode === 'elbow') {
    const said = given.fixedPoint?.every(Number.isFinite) ? given.fixedPoint : null;
    const inside = (v: number) => Math.min(1, Math.max(0, v));
    const anchor = said && ([inside(said[0]), inside(said[1])] as [number, number]);
    const isOnEdge = anchor?.some((v) => v === 0 || v === 1);
    const pinned = isOnEdge ? anchor : (spot?.anchor ?? anchor);
    return { ...binding, ...(pinned ? { anchor: pinned } : {}) };
  }
  if (!spot || !near || shape.angle) return binding;
  const middle = { x: shape.x + shape.width / 2, y: shape.y + shape.height / 2 };
  const itself = outlineExit(outlineOf(shape), middle.x, middle.y, near.x, near.y);
  const isThere = itself && Math.hypot(itself[0] - spot.point.x, itself[1] - spot.point.y) <= OFF;
  return isThere || spot.distance > FARTHEST ? binding : { ...binding, anchor: spot.anchor };
}
