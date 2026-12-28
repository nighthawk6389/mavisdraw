import type { Arrowhead } from '@mavisdraw/types';
import type { CurveSegment } from './curves.js';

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

/** How far back along its line an arrowhead reaches from the tip. */
export function headReach(kind: Arrowhead | string | null | undefined, strokeWidth: number) {
  const size = Math.max(10, strokeWidth * 4);
  if (!kind || kind === 'none') return 0;
  return kind === 'arrow' || kind === 'triangle' ? size : size * 1.75;
}

/** Where a drawn route's two ends are, and the way the line arrives at each. */
export function routeEnds(
  route: ReadonlyArray<readonly [number, number]>,
  /** What it's drawn as, for a curved one. */
  curve: readonly CurveSegment[] = [],
): Record<'start' | 'end', { tip: [number, number]; angle: number }> | null {
  if (route.length < 2) return null;
  const first = route[0];
  const last = route[route.length - 1];
  // A curve sets off, and arrives, along its control points
  const cp1 = curve[0]?.cp1;
  const cp2 = curve[curve.length - 1]?.cp2;
  const afterFirst: readonly [number, number] = cp1 ? [cp1.x, cp1.y] : route[1];
  const beforeLast: readonly [number, number] = cp2 ? [cp2.x, cp2.y] : route[route.length - 2];
  const angle = (from: readonly [number, number], to: readonly [number, number]) =>
    Math.atan2(to[1] - from[1], to[0] - from[0]);
  return {
    start: { tip: [first[0], first[1]], angle: angle(afterFirst, first) },
    end: { tip: [last[0], last[1]], angle: angle(beforeLast, last) },
  };
}
