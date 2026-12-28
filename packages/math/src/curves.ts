import type { LinearElement, Point } from '@mavisdraw/types';
import { getCubicControlPoints, smoothCurveSegments } from './bezier.js';
import { anchorSide, type ElbowBox, OUTWARD, pinnedSide } from './elbow.js';

/** A stretch of a curve: from where the last one ended (the first from the connector's start). */
export interface CurveSegment {
  cp1: Point;
  cp2: Point;
  end: Point;
}

/** How far beside its shapes a curve that joins two on the same side is seen, at least. */
const LEAST_BESIDE = 40;
const MOST_BESIDE = 80;
/** How much of the way between its ends one that has to turn back bows aside. */
const LEAN = 0.4;

/**
 * A curved connector as it's drawn, in its own coordinates: through its
 * bends if it has any, and straight out of the side of the shape, or of a
 * table's row, where an end is at a dot. One whose ends just face each
 * other bows.
 */
export function curveSegments(
  el: Pick<LinearElement, 'x' | 'y' | 'points' | 'startBinding' | 'endBinding'>,
  /** The shapes it joins (left out, its ends are where their dots are, and nothing's turned). */
  shapeOf: (id: string) => (ElbowBox & { angle?: number }) | null | undefined = () => null,
): CurveSegment[] {
  const points = el.points.map(([x, y]): Point => ({ x, y }));
  if (points.length < 2) return [];
  const out = (binding: LinearElement['startBinding'], end: Point): Point | null => {
    if (!binding?.anchor) return null;
    const shape = shapeOf(binding.elementId);
    const side = shape
      ? pinnedSide(binding.anchor, shape, [el.x + end.x, el.y + end.y])
      : anchorSide(binding.anchor);
    if (!side) return null;
    const [x, y] = OUTWARD[side];
    const angle = shape?.angle ?? 0;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    return { x: x * cos - y * sin, y: x * sin + y * cos };
  };
  const from = out(el.startBinding, points[0]);
  const to = out(el.endBinding, points[points.length - 1]);
  if (points.length === 2) return [between(points[0], points[1], from, to)];
  const segments = smoothCurveSegments(points);
  const last = segments.length - 1;
  if (from) segments[0].cp1 = leaving(points[0], points[1], from);
  if (to) segments[last].cp2 = leaving(points[last + 1], points[last], to);
  return segments;
}

const r2 = (n: number): number => Math.round(n * 100) / 100;

/** A curve as an SVG path. */
export function curvePath(
  [x, y]: readonly [number, number],
  segments: readonly CurveSegment[],
): string {
  const at = (p: Point) => `${r2(p.x)} ${r2(p.y)}`;
  return [
    `M ${r2(x)} ${r2(y)}`,
    ...segments.map((s) => `C ${at(s.cp1)} ${at(s.cp2)} ${at(s.end)}`),
  ].join(' ');
}

/** A curve without bends, that sets off towards `from` and comes in against `to`. */
function between(start: Point, end: Point, from: Point | null, to: Point | null): CurveSegment {
  if (!from && !to) {
    const [, cp1, cp2] = getCubicControlPoints(start, end);
    return { cp1, cp2, end };
  }
  const sameSide = !!from && !!to && from.x * to.x + from.y * to.y > 0.99;
  const least = sameSide ? LEAST_BESIDE : 0;
  let cp1 = from && leaving(start, end, from, least);
  let cp2 = to && leaving(end, start, to, least);
  // (A loose end comes from where the other sets off to)
  cp1 ??= halfway(start, cp2!);
  cp2 ??= halfway(end, cp1);
  const [dx, dy] = [end.x - start.x, end.y - start.y];
  if (from && to && dx * from.x + dy * from.y < 0 && dx * to.x + dy * to.y > 0) {
    // Both set off away from the other: around, not back through their shapes
    const length = Math.hypot(dx, dy);
    const across = dx * from.y - dy * from.x;
    const by = Math.max(0, LEAN * length - Math.abs(across)) * (across > 0 ? -1 : 1);
    const aside = { x: (dy / length) * by, y: (-dx / length) * by };
    cp1 = { x: cp1.x + aside.x, y: cp1.y + aside.y };
    cp2 = { x: cp2.x + aside.x, y: cp2.y + aside.y };
  }
  return { cp1, cp2, end };
}

/** Where a curve heads as it leaves `p` towards `out`, on its way to `next`. */
function leaving(p: Point, next: Point, out: Point, least = 0): Point {
  const [dx, dy] = [next.x - p.x, next.y - p.y];
  const ahead = dx * out.x + dy * out.y;
  const across = Math.abs(dx * out.y - dy * out.x);
  const beside = Math.max(least, Math.min(MOST_BESIDE, across * 0.4));
  const reach = ahead >= 0 ? Math.max(ahead / 2, beside) : beside + 6 * Math.sqrt(-ahead);
  return { x: p.x + out.x * reach, y: p.y + out.y * reach };
}

const halfway = (p: Point, q: Point): Point => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
