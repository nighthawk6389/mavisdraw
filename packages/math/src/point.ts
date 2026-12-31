import type { Point } from '@mavisdraw/types';

/**
 * Compute the Euclidean distance between two points.
 */
export function distance(a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return Math.sqrt(dx * dx + dy * dy);
}

/**
 * Compute the midpoint between two points.
 */
export function midpoint(a: Point, b: Point): Point {
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
  };
}

/**
 * Add two points (component-wise addition).
 */
export function add(a: Point, b: Point): Point {
  return {
    x: a.x + b.x,
    y: a.y + b.y,
  };
}

/**
 * Subtract point b from point a (component-wise subtraction).
 */
export function subtract(a: Point, b: Point): Point {
  return {
    x: a.x - b.x,
    y: a.y - b.y,
  };
}

/**
 * Scale a point by a scalar factor.
 */
export function scale(p: Point, factor: number): Point {
  return {
    x: p.x * factor,
    y: p.y * factor,
  };
}

/**
 * Rotate a point around a center point by a given angle in radians.
 */
export function rotate(p: Point, center: Point, angle: number): Point {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const dx = p.x - center.x;
  const dy = p.y - center.y;
  return {
    x: center.x + dx * cos - dy * sin,
    y: center.y + dx * sin + dy * cos,
  };
}

/**
 * Linear interpolation between two points.
 * At t=0 returns a, at t=1 returns b.
 */
export function lerp(a: Point, b: Point, t: number): Point {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  };
}

/**
 * Perpendicular distance from a point to the line defined by lineStart and lineEnd.
 */
function perpendicularDistance(point: Point, lineStart: Point, lineEnd: Point): number {
  const dx = lineEnd.x - lineStart.x;
  const dy = lineEnd.y - lineStart.y;
  const lenSq = dx * dx + dy * dy;

  if (lenSq === 0) {
    return distance(point, lineStart);
  }

  const num = Math.abs(dy * point.x - dx * point.y + lineEnd.x * lineStart.y - lineEnd.y * lineStart.x);
  return num / Math.sqrt(lenSq);
}

/**
 * Simplify a polyline using the Ramer-Douglas-Peucker algorithm.
 * Reduces the number of points while preserving the overall shape.
 *
 * @param points - Array of points forming a polyline
 * @param tolerance - Maximum distance a point can deviate from the simplified line.
 *                    Higher values produce fewer points.
 * @returns Simplified array of points
 */
export function simplifyPoints(points: Point[], tolerance: number): Point[] {
  if (points.length <= 2) {
    return points.slice();
  }

  return rdpSimplify(points, 0, points.length - 1, tolerance);
}

/**
 * Recursive Ramer-Douglas-Peucker implementation.
 */
function rdpSimplify(points: Point[], startIdx: number, endIdx: number, tolerance: number): Point[] {
  if (endIdx - startIdx < 2) {
    return [points[startIdx], points[endIdx]];
  }

  let maxDist = 0;
  let maxIdx = startIdx;

  const lineStart = points[startIdx];
  const lineEnd = points[endIdx];

  for (let i = startIdx + 1; i < endIdx; i++) {
    const dist = perpendicularDistance(points[i], lineStart, lineEnd);
    if (dist > maxDist) {
      maxDist = dist;
      maxIdx = i;
    }
  }

  if (maxDist > tolerance) {
    const left = rdpSimplify(points, startIdx, maxIdx, tolerance);
    const right = rdpSimplify(points, maxIdx, endIdx, tolerance);
    // Remove the duplicate point at the junction
    return [...left.slice(0, -1), ...right];
  }

  return [points[startIdx], points[endIdx]];
}

/**
 * Simplify a polyline from tuple format [x, y][] using Ramer-Douglas-Peucker.
 *
 * @param points - Array of [x, y] tuples
 * @param tolerance - Maximum distance tolerance
 * @returns Simplified [x, y] tuples
 */
export function simplifyTuplePoints(
  points: [number, number][],
  tolerance: number,
): [number, number][] {
  const asPoints: Point[] = points.map(([x, y]) => ({ x, y }));
  const simplified = simplifyPoints(asPoints, tolerance);
  return simplified.map((p) => [p.x, p.y] as [number, number]);
}

/** What a stroke is put down with: a canvas is one. */
interface Pen {
  moveTo(x: number, y: number): void;
  quadraticCurveTo(cx: number, cy: number, x: number, y: number): void;
  lineTo(x: number, y: number): void;
}

/** A stroke drawn by hand, smooth: towards each of its points, from halfway to halfway. */
export function traceStroke(points: readonly [number, number][], pen: Pen): void {
  if (points.length === 0) return;
  pen.moveTo(...points[0]);
  for (let i = 1; i < points.length - 1; i++) {
    const [[x, y], [nextX, nextY]] = [points[i], points[i + 1]];
    pen.quadraticCurveTo(x, y, (x + nextX) / 2, (y + nextY) / 2);
  }
  if (points.length > 1) pen.lineTo(...points[points.length - 1]);
}

/** A polyline's length. */
function polylineLength(points: readonly [number, number][]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  }
  return total;
}

/**
 * The point `t` (0–1) of the way along a polyline, by length: 0.5 is its
 * middle. Where a connector's label sits.
 */
export function pointAlongPolyline(
  points: readonly [number, number][],
  t: number,
): [number, number] {
  if (points.length === 0) return [0, 0];
  if (points.length === 1) return [points[0][0], points[0][1]];
  const target = polylineLength(points) * Math.min(1, Math.max(0, t));
  let walked = 0;
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1];
    const [bx, by] = points[i];
    const len = Math.hypot(bx - ax, by - ay);
    if (len > 0 && walked + len >= target) {
      const k = (target - walked) / len;
      return [ax + (bx - ax) * k, ay + (by - ay) * k];
    }
    walked += len;
  }
  const last = points[points.length - 1];
  return [last[0], last[1]];
}

/**
 * How far along a polyline (0–1, by length) the point on it nearest to `p`
 * is: where a connector's label goes when it's dragged to `p`.
 */
export function fractionAlongPolyline(points: readonly [number, number][], p: Point): number {
  const total = polylineLength(points);
  if (points.length < 2 || total === 0) return 0.5;
  let best = Infinity;
  let at = 0;
  let walked = 0;
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1];
    const [bx, by] = points[i];
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const k = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.y - ay) * dy) / len2));
    const d = Math.hypot(p.x - (ax + dx * k), p.y - (ay + dy * k));
    if (d < best) {
      best = d;
      at = walked + Math.sqrt(len2) * k;
    }
    walked += Math.sqrt(len2);
  }
  return at / total;
}
