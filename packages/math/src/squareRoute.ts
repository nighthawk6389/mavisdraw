import type { ConnectionSide } from './elbow.js';

/**
 * Right-angled routes someone shaped by hand: when an end moves, the legs
 * next to it follow so that every corner stays square.
 */

type Route = [number, number][];

/** How far a leg stays from the side of the shape it runs along. */
const CLEAR = 16;
/** Closer than this, two numbers are the same place. */
const SAME = 0.5;

/** Whether the leg between two corners runs across or down; null for a slanted (or no) leg. */
function legRuns([ax, ay]: Route[number], [bx, by]: Route[number]): 'across' | 'down' | null {
  const [dx, dy] = [Math.abs(ax - bx), Math.abs(ay - by)];
  if (dy < SAME && dx >= SAME) return 'across';
  return dx < SAME && dy >= SAME ? 'down' : null;
}

/** Whether a route's first leg runs across or down: square to the one after it. */
function firstLeg(route: Route): 'across' | 'down' | null {
  if (route.length < 3) return null;
  const next = legRuns(route[1], route[2]);
  if (next) return next === 'down' ? 'across' : 'down';
  return legRuns(route[0], route[1]);
}

/**
 * How the leg at one end of a route runs, for its end to go on the side of a
 * shape that faces it; null for a route that isn't square there.
 */
export function endLeg(route: Route, end: 'start' | 'end'): 'across' | 'down' | null {
  return firstLeg(end === 'start' ? route : [...route].reverse());
}

/**
 * The route with one end put at `to`, square as before: the corner next to it
 * goes along, across or down as its leg runs. `side`: that of the shape it
 * leaves, for it to go out from there rather than back through the shape;
 * null when that's anywhere.
 */
export function moveSquareEnd(
  route: Route,
  end: 'start' | 'end',
  to: [number, number],
  side: ConnectionSide | null = null,
): Route {
  const points = route.map((p) => [...p] as [number, number]);
  if (end === 'end') points.reverse();
  const runs = firstLeg(points);
  points[0] = [...to];
  const outward = { top: -1, left: -1, bottom: 1, right: 1 };
  if (runs) {
    const out = side && (side === 'left' || side === 'right' ? 'across' : 'down');
    // Which of x and y its first leg goes along
    const along = (out ?? runs) === 'across' ? 0 : 1;
    const ahead = side ? to[along] + outward[side] * CLEAR : to[along];
    if (out && out !== runs) {
      // Out of that side first, then the way it went
      const corner: [number, number] = [...to];
      corner[along] = ahead;
      points[1][along] = ahead;
      points.splice(1, 0, corner);
    } else {
      points[1][1 - along] = to[1 - along];
      const behind = side && (points[1][along] - ahead) * outward[side] < 0;
      // (The leg after it is pushed ahead of the shape, if that isn't its other end)
      if (behind && points.length > 3) points[1][along] = points[2][along] = ahead;
    }
  }
  return end === 'end' ? points.reverse() : points;
}
