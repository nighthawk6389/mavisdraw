import type { Arrowhead, Point } from '@mavisdraw/types';
import { getCubicControlPoints, smoothCurveSegments } from './bezier.js';

/**
 * How a connector's ends are drawn, once for the canvas, for SVG and for the
 * pickers' icons, so they can't drift apart.
 */
export interface HeadPart {
  /** An SVG path, in the coordinates of the tip. */
  d: string;
  /** Filled with the line's colour, with the page's (so the line stops at it), or only outlined. */
  fill: 'ink' | 'paper' | null;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * The parts of an arrowhead whose tip is at `tip`, on a line arriving at
 * `angle` (radians). Drawn in order, each stroked at the line's width.
 */
export function arrowheadParts(
  kind: Arrowhead | string | null | undefined,
  tip: readonly [number, number],
  angle: number,
  strokeWidth: number,
): HeadPart[] {
  const size = Math.max(10, strokeWidth * 4);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  /** `back` along the line from the tip, `side` across it. */
  const at = (back: number, side: number) =>
    `${r2(tip[0] - back * cos - side * sin)} ${r2(tip[1] - back * sin + side * cos)}`;
  const path = (points: [number, number][], close = false) =>
    `M ${points.map(([b, s]) => at(b, s)).join(' L ')}${close ? ' Z' : ''}`;
  const circle = (near: number, radius: number) => {
    const r = r2(radius);
    return `M ${at(near, 0)} A ${r} ${r} 0 1 0 ${at(near + radius * 2, 0)} A ${r} ${r} 0 1 0 ${at(near, 0)} Z`;
  };
  const back = size * Math.cos(Math.PI / 6);
  const half = size / 2;
  const triangle = (k = 1) =>
    path(
      [
        [0, 0],
        [back * k, half * k],
        [back * k, -half * k],
      ],
      true,
    );
  const diamond = path(
    [
      [0, 0],
      [size * 0.8, size * 0.45],
      [size * 1.6, 0],
      [size * 0.8, -size * 0.45],
    ],
    true,
  );
  const bar = (b: number): HeadPart => ({
    d: path([
      [b, half],
      [b, -half],
    ]),
    fill: null,
  });
  // Spreading towards the shape it's many of
  const foot = size * 1.15;
  const crow: HeadPart = {
    d: `${path([
      [0, half],
      [foot, 0],
      [0, -half],
    ])}`,
    fill: null,
  };

  switch (kind) {
    case 'arrow':
      return [
        {
          d: path([
            [back, half],
            [0, 0],
            [back, -half],
          ]),
          fill: null,
        },
      ];
    case 'triangle':
      return [{ d: triangle(), fill: 'ink' }];
    case 'triangle-outline':
      return [{ d: triangle(1.25), fill: 'paper' }];
    case 'dot':
      return [{ d: circle(0, half), fill: 'ink' }];
    case 'circle':
      return [{ d: circle(0, half), fill: 'paper' }];
    case 'diamond':
      return [{ d: diamond, fill: 'ink' }];
    case 'diamond-outline':
      return [{ d: diamond, fill: 'paper' }];
    case 'bar':
      return [bar(back)];
    case 'one':
      return [bar(size * 0.6), bar(size * 1.1)];
    case 'many':
      return [crow];
    case 'one-or-many':
      return [crow, bar(foot + size * 0.25)];
    case 'zero-or-one':
      return [bar(size * 0.6), { d: circle(size * 0.95, size * 0.35), fill: 'paper' }];
    case 'zero-or-many':
      return [crow, { d: circle(foot, size * 0.35), fill: 'paper' }];
    default:
      return [];
  }
}

/** Where a drawn route's two ends are, and the way the line arrives at each. */
export function routeEnds(
  route: ReadonlyArray<readonly [number, number]>,
  /** How much it curves (`curvatureOf`), for a curved one. */
  curved: number | false = false,
): Record<'start' | 'end', { tip: [number, number]; angle: number }> | null {
  if (route.length < 2) return null;
  const first = route[0];
  const last = route[route.length - 1];
  let afterFirst: readonly [number, number] = route[1];
  let beforeLast: readonly [number, number] = route[route.length - 2];
  if (curved !== false) {
    // A curve arrives along its last control point
    const points: Point[] = route.map(([x, y]) => ({ x, y }));
    if (points.length === 2) {
      const [, cp1, cp2] = getCubicControlPoints(points[0], points[1], curved);
      afterFirst = [cp1.x, cp1.y];
      beforeLast = [cp2.x, cp2.y];
    } else {
      const segments = smoothCurveSegments(points);
      const { cp1 } = segments[0];
      const { cp2 } = segments[segments.length - 1];
      afterFirst = [cp1.x, cp1.y];
      beforeLast = [cp2.x, cp2.y];
    }
  }
  const angle = (from: readonly [number, number], to: readonly [number, number]) =>
    Math.atan2(to[1] - from[1], to[0] - from[0]);
  return {
    start: { tip: [first[0], first[1]], angle: angle(afterFirst, first) },
    end: { tip: [last[0], last[1]], angle: angle(beforeLast, last) },
  };
}
