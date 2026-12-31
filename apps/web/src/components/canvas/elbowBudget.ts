/**
 * Each elbow connector's last route, kept by id, and how many new ones a
 * frame has time for.
 *
 * Finding a way round a crowd of shapes takes a few milliseconds, and a
 * shape with dozens of connectors, dragged, needs one for each of them for
 * every frame. Past its time a frame draws the others the way they went
 * before, their ends stretched to where they are now: each gets its new
 * route in turn, and all of them have theirs moments after it stops.
 */

type Route = [number, number][];

interface KnownRoute {
  /** All the route was worked out from, as seen from the connector: its ends' places first. */
  from: readonly number[];
  /** Where the connector is. */
  origin: readonly [number, number];
  /** Seen from there. */
  points: Route;
  /** When, and in which turn. */
  at: number;
  turn: number;
}

const known = new Map<string, KnownRoute>();
const MOST_KNOWN = 5000;

/** How long a frame looks for routes while something's dragged… */
export const ROUTING_MS = 8;
/** …and after a change by itself (a drop, an undo, a new layout): most have theirs at once. */
export const ROUTING_ONCE_MS = 50;
/** A connector routed so recently is on the move (a teammate's drag, a key held down). */
const ON_THE_MOVE_MS = 400;

/** The frame being drawn, if there's one that has to be in time. */
let frame: {
  since: number;
  /** Something's being dragged. */
  moving: boolean;
  /** Connectors drawn as they went before. */
  behind: Set<string>;
  /** One of them hasn't had its turn. */
  waiting: boolean;
} | null = null;
let turn = 0;

/** Draw a frame in time: returns the connectors whose routes it had none for (draw another). */
export function routingInTime(moving: boolean, draw: () => void): ReadonlySet<string> {
  const mine = {
    since: performance.now(),
    moving,
    behind: new Set<string>(),
    waiting: false,
  };
  frame = mine;
  try {
    draw();
  } finally {
    frame = null;
  }
  if (!mine.waiting) turn++;
  return mine.behind;
}

/** Draw something that's kept, so every route as it is, however long that takes. */
export function routingAll(draw: () => void): void {
  const during = frame;
  frame = null;
  try {
    draw();
  } finally {
    frame = during;
  }
}

const same = (a: readonly number[], b: readonly number[]) =>
  a.length === b.length && a.every((n, i) => n === b[i] || Math.abs(n - b[i]) < 1e-6);

/**
 * A connector's route, from `origin`: its last one if all that's near it
 * moved along with it (`from`: a big selection dragged, nudged or undone),
 * a new one if there's time, or else its last one stretched (`behind`).
 */
export function routeFor(
  id: string,
  origin: readonly [number, number],
  from: readonly number[],
  route: () => Route,
): { points: Route; behind: boolean } {
  const last = known.get(id);
  if (last && same(last.from, from)) {
    last.origin = origin;
    return { points: last.points, behind: false };
  }
  if (last && frame) {
    const now = performance.now();
    const had = last.turn === turn;
    const moving = frame.moving || now - last.at < ON_THE_MOVE_MS;
    if (had || now > frame.since + (moving ? ROUTING_MS : ROUTING_ONCE_MS)) {
      frame.behind.add(id);
      if (!had) frame.waiting = true;
      return { points: stretched(last, origin, from), behind: true };
    }
  }
  if (known.size >= MOST_KNOWN) known.clear();
  const points = route();
  known.set(id, { from, origin, points, at: performance.now(), turn });
  return { points, behind: false };
}

/** The way a connector went, with its ends where they are now. */
function stretched(
  last: KnownRoute,
  [ox, oy]: readonly [number, number],
  to: readonly number[],
): Route {
  const [dx, dy] = [last.origin[0] - ox, last.origin[1] - oy];
  const way = last.points.map(([x, y]): [number, number] => [x + dx, y + dy]);
  const start: [number, number] = [to[0], to[1]];
  const end: [number, number] = [to[2], to[3]];
  const across = way.length < 2 || Math.abs(way[0][1] - way[1][1]) < 0.5;
  if (way.length < 3) {
    // (It was straight: a step halfway along)
    const [mx, my] = [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2];
    return across
      ? [start, [mx, start[1]], [mx, end[1]], end]
      : [start, [start[0], my], [end[0], my], end];
  }
  const n = way.length - 1;
  const inAcross = Math.abs(way[n][1] - way[n - 1][1]) < 0.5;
  // The first and last stretches go along with their ends; what's between stays
  way[1][across ? 1 : 0] = start[across ? 1 : 0];
  way[n - 1][inAcross ? 1 : 0] = end[inAcross ? 1 : 0];
  way[0] = start;
  way[n] = end;
  return way;
}
