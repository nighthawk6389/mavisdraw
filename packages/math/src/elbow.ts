/**
 * Elbow (orthogonal) arrow routing utilities.
 *
 * Provides anchor-aware routing so that arrows departing from a known
 * side of a shape move in the correct direction first, instead of
 * relying solely on dx/dy heuristics.
 */

import type { LinearElement, MavisElement } from '@mavisdraw/types';

export type ConnectionSide = 'top' | 'right' | 'bottom' | 'left';

/** Rounding a point worked out to be on an edge can be off it by. */
const EDGE_SLACK = 1e-6;

/**
 * Determine which side of a bounding box a point is on by finding the
 * nearest edge, relative to the box's size: the middle of a triangle's
 * sloping side, well inside a wide box, is on its right, not its top.
 *
 * @param px - Point x (absolute)
 * @param py - Point y (absolute)
 * @param x  - Bounding box top-left x
 * @param y  - Bounding box top-left y
 * @param width  - Bounding box width
 * @param height - Bounding box height
 */
export function getConnectionSide(
  px: number,
  py: number,
  x: number,
  y: number,
  width: number,
  height: number,
): ConnectionSide {
  // Past one edge only (an end kept a little outside): that one, near a corner too
  const outX = px < x - EDGE_SLACK ? 'left' : px > x + width + EDGE_SLACK ? 'right' : null;
  const outY = py < y - EDGE_SLACK ? 'top' : py > y + height + EDGE_SLACK ? 'bottom' : null;
  if (outX && !outY) return outX;
  if (outY && !outX) return outY;
  const w = Math.max(width, EDGE_SLACK);
  const h = Math.max(height, EDGE_SLACK);
  const distTop = Math.abs(py - y) / h;
  const distBottom = Math.abs(py - (y + height)) / h;
  const distLeft = Math.abs(px - x) / w;
  const distRight = Math.abs(px - (x + width)) / w;

  const min = Math.min(distTop, distBottom, distLeft, distRight);

  if (min === distTop) return 'top';
  if (min === distBottom) return 'bottom';
  if (min === distLeft) return 'left';
  return 'right';
}

/** An axis-aligned box (a shape, or a loose end as a zero-size box). */
export interface ElbowBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * The sides of two boxes that face each other, for an elbow connector
 * between them: left/right when they sit mostly side by side, top/bottom
 * when they're mostly one above the other. Leaving and arriving through
 * those sides keeps the route in the space between the shapes instead of
 * through them (draw.io, Excalidraw).
 */
export function facingSides(a: ElbowBox, b: ElbowBox): [ConnectionSide, ConnectionSide] {
  const gapX = Math.max(b.x - (a.x + a.width), a.x - (b.x + b.width));
  const gapY = Math.max(b.y - (a.y + a.height), a.y - (b.y + b.height));
  const acx = a.x + a.width / 2;
  const acy = a.y + a.height / 2;
  const bcx = b.x + b.width / 2;
  const bcy = b.y + b.height / 2;
  if (gapX >= gapY) return bcx >= acx ? ['right', 'left'] : ['left', 'right'];
  return bcy >= acy ? ['bottom', 'top'] : ['top', 'bottom'];
}

/**
 * The sides an elbow connector between two boxes goes by: the ones that face
 * each other, but where another box stands right against the middle of one,
 * leaving no room to come out there (a note under a note), the side next to
 * it, toward the other end first. Boxes drawn round an end don't count.
 */
export function openSides(
  a: ElbowBox,
  b: ElbowBox,
  others: Iterable<ElbowBox>,
): [ConnectionSide, ConnectionSide] {
  const [leaving, arriving] = facingSides(a, b);
  const centre = (box: ElbowBox) => [box.x + box.width / 2, box.y + box.height / 2] as const;
  const within = (box: ElbowBox, [x, y]: readonly [number, number]) =>
    x > box.x && x < box.x + box.width && y > box.y && y < box.y + box.height;
  const boxes = Array.from(others);
  const isShut = (box: ElbowBox, side: ConnectionSide) => {
    // (The way out: as far as a route needs to turn, a few pixels wide)
    const [mx, my] = sideMidpoint(box, side);
    const [ox, oy] = sideMidpoint(box, side, 2 * MARGIN - 1);
    const [px, py] = isVertical(side) ? [4, 0] : [0, 4];
    const [x0, x1] = [Math.min(mx, ox) - px, Math.max(mx, ox) + px];
    const [y0, y1] = [Math.min(my, oy) - py, Math.max(my, oy) + py];
    return boxes.some(
      (o) =>
        o !== a &&
        o !== b &&
        o.x < x1 &&
        o.x + o.width > x0 &&
        o.y < y1 &&
        o.y + o.height > y0 &&
        !within(o, centre(box)) &&
        !within(box, centre(o)),
    );
  };
  const open = (box: ElbowBox, other: ElbowBox, facing: ConnectionSide): ConnectionSide => {
    if (box.width <= 0 || box.height <= 0 || !isShut(box, facing)) return facing;
    const [[bx, by], [ox, oy]] = [centre(box), centre(other)];
    const beside: ConnectionSide[] = isVertical(facing)
      ? ox < bx
        ? ['left', 'right']
        : ['right', 'left']
      : oy < by
        ? ['top', 'bottom']
        : ['bottom', 'top'];
    return beside.find((side) => !isShut(box, side)) ?? facing;
  };
  return [open(a, b, leaving), open(b, a, arriving)];
}

/** Straight out of each side. */
export const OUTWARD: Record<ConnectionSide, [number, number]> = {
  left: [-1, 0],
  right: [1, 0],
  top: [0, -1],
  bottom: [0, 1],
};

/** The side a fixed attachment point (0–1 across a box) is on: the nearest edge. */
export function anchorSide(anchor: [number, number]): ConnectionSide {
  return getConnectionSide(anchor[0], anchor[1], 0, 0, 1, 1);
}

/**
 * The side of its shape the end of a connector at a dot is on. Null when it
 * isn't on that dot's side: it faces the other shape instead, as one does
 * whose dot has come to be behind.
 */
export function pinnedSide(
  anchor: [number, number],
  shape: ElbowBox & { angle?: number },
  [px, py]: [number, number],
): ConnectionSide | null {
  const { x, y, width, height, angle = 0 } = shape;
  const [cx, cy] = [x + width / 2, y + height / 2];
  const [cos, sin] = [Math.cos(-angle), Math.sin(-angle)];
  const [dx, dy] = [px - cx, py - cy];
  const at: [number, number] = [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos];
  const side = anchorSide(anchor);
  return getConnectionSide(...at, x, y, width, height) === side ? side : null;
}

/** A fixed attachment point (0–1 across the box), `gap` outside the side it's on. */
export function anchorPoint(box: ElbowBox, anchor: [number, number], gap = 0): [number, number] {
  let x = box.x + anchor[0] * box.width;
  let y = box.y + anchor[1] * box.height;
  switch (anchorSide(anchor)) {
    case 'top':
      y -= gap;
      break;
    case 'bottom':
      y += gap;
      break;
    case 'left':
      x -= gap;
      break;
    default:
      x += gap;
  }
  return [x, y];
}

/** The middle of a box's side, `gap` outside it. */
export function sideMidpoint(box: ElbowBox, side: ConnectionSide, gap = 0): [number, number] {
  switch (side) {
    case 'top':
      return [box.x + box.width / 2, box.y - gap];
    case 'bottom':
      return [box.x + box.width / 2, box.y + box.height + gap];
    case 'left':
      return [box.x - gap, box.y + box.height / 2];
    default:
      return [box.x + box.width + gap, box.y + box.height / 2];
  }
}

/** Margin (in local coords) to depart/approach from a shape side. */
const MARGIN = 20;
/** …or this, where the shapes are too close together for that. */
const CLOSE = 9;
/** …and this rather than go a long way round: an arrowhead still fits. */
const NEARER = 14;
const ALIGN_THRESHOLD = 5;

/**
 * Calculate orthogonal (elbow) routing points between start and end.
 *
 * When direction hints are provided (from getConnectionSide), the route
 * departs `MARGIN` pixels in `startDir` and approaches `MARGIN` pixels
 * from `endDir`, then connects with an L-bend.
 *
 * Without direction hints, falls back to the legacy midpoint heuristic.
 *
 * @param start    - Start point [x, y] (local or absolute, must match end)
 * @param end      - End point [x, y]
 * @param startDir - Direction the arrow should depart from the start shape
 * @param endDir   - Direction the arrow should approach the end shape
 * @returns Array of [x, y] waypoints including start and end.
 */
export function calculateElbowRoute(
  start: [number, number],
  end: [number, number],
  startDir?: ConnectionSide | null,
  endDir?: ConnectionSide | null,
): [number, number][] {
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];

  // Nearly aligned — straight line
  if (Math.abs(dx) < ALIGN_THRESHOLD && Math.abs(dy) < ALIGN_THRESHOLD) {
    return [start, end];
  }
  if (Math.abs(dx) < ALIGN_THRESHOLD) {
    return [start, end];
  }
  if (Math.abs(dy) < ALIGN_THRESHOLD) {
    return [start, end];
  }

  // ── Direction-aware routing ──────────────────────────────────

  if (startDir && endDir) {
    return routeBothDirections(start, end, startDir, endDir);
  }
  if (startDir) {
    return routeStartDirection(start, end, startDir);
  }
  if (endDir) {
    return routeEndDirection(start, end, endDir);
  }

  // ── Fallback heuristic (no bindings) ─────────────────────────

  if (Math.abs(dx) > Math.abs(dy)) {
    const midX = start[0] + dx / 2;
    return [start, [midX, start[1]], [midX, end[1]], end];
  } else {
    const midY = start[1] + dy / 2;
    return [start, [start[0], midY], [end[0], midY], end];
  }
}

// ── Routing around shapes ─────────────────────────────────────────

/** Each bend costs as much as this much extra length: routes with fewer bends win. */
const BEND_COST = 60;
/**
 * Between routes as short with as few bends, the one whose legs run
 * nearer the middle between the ends: it bends halfway across the gap
 * rather than hard by one of the shapes. Per pixel of length, per pixel off
 * the middle: small enough never to outweigh a real difference in length.
 */
const OFF_CENTRE_COST = 1e-4;

const DIRS: [number, number][] = [
  [1, 0], // right
  [0, 1], // down
  [-1, 0], // left
  [0, -1], // up
];
const DIR_OF_SIDE: Record<ConnectionSide, number> = { right: 0, bottom: 1, left: 2, top: 3 };

/** How far around the straight line between the ends other shapes count as in the way. */
export const ELBOW_OBSTACLE_REACH = 160;
const OBSTACLE_REACH = ELBOW_OBSTACLE_REACH;

/** Kinds of element an elbow connector steers around: shapes, not text or other lines. */
const OBSTACLE_TYPES = new Set<MavisElement['type']>([
  'rectangle',
  'ellipse',
  'diamond',
  'triangle',
  'cylinder',
  'queue',
  'image',
  'portal',
  'table',
]);

/** Whether an elbow connector on the same diagram should route around this element. */
export function isElbowObstacle(el: MavisElement): boolean {
  return !el.isDeleted && OBSTACLE_TYPES.has(el.type) && el.width > 0 && el.height > 0;
}
const overlaps = (a: ElbowBox, b: ElbowBox) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** How wide the label on a connector is (0 without one): what `routeElbow` leaves room for. */
export function labelWidth(
  connector: LinearElement,
  elements: ReadonlyMap<string, MavisElement> | undefined,
): number {
  for (const { id, type } of connector.boundElements ?? []) {
    const label = type === 'text' ? elements?.get(id) : undefined;
    if (label && !label.isDeleted) return label.width;
  }
  return 0;
}

/** Between a connector's label and the shape its line runs beside: an arrowhead's length. */
const LABEL_GAP = 20;
const sideOf = ([x, y]: [number, number], box: ElbowBox) =>
  getConnectionSide(x, y, box.x, box.y, box.width, box.height);
/** At most this many other shapes are routed around to begin with (the nearest ones). */
const MAX_OBSTACLES = 24;
/** …and how many times those it runs into are added. */
const MOST_LOOKS = 12;

/**
 * An elbow route from `start` to `end` (absolute coordinates) that goes
 * around shapes instead of through them, as Excalidraw's and draw.io's do.
 * Each end leaves or arrives through the side it's on (`startBox`/`endBox`:
 * the shapes it's attached to, if any); `obstacles` are the other shapes
 * on the diagram, which it steers around when they're in the way (ones
 * holding an end, like a box drawn around a group, don't count). The route
 * runs on a sparse grid of lines along the shapes' padded edges and between
 * them, and takes the fewest bends, then the shortest length. When there's
 * no way through the others it goes around the ends' shapes only, and
 * without shapes, or when they overlap too closely to pass between, it's
 * the plain route (`calculateElbowRoute`). `lane` (see `elbowLane`): the
 * route is its neighbours', moved that far aside all along, so connectors
 * joining the same two shapes run side by side instead of on top of each
 * other, around other shapes too. `label`: how wide its label is; a route
 * that comes back to the side it left (between two rows of a table, or
 * tables above each other) goes out far enough for it to be beside them.
 * `turns`: where a layout had it turn (see the connector's `elbowTurns`):
 * kept while the way is clear, so connectors sharing a gap keep apart.
 */
export function routeElbow(
  start: [number, number],
  end: [number, number],
  startBox?: ElbowBox | null,
  endBox?: ElbowBox | null,
  obstacles: readonly ElbowBox[] = [],
  lane = 0,
  label = 0,
  turns?: readonly number[],
): [number, number][] {
  if (canTurn(turns) && !lane && startBox && endBox) {
    const laid = turnedAt(start, end, startBox, endBox, obstacles, turns);
    if (laid && turns.length === 1) return laid;
    // Out of the way of something: only while there's something in the way
    const own = laid && routeElbow(start, end, startBox, endBox, obstacles, lane, label);
    if (own) return own.length > 4 ? laid : own;
  }
  const aside = startBox && endBox && label / 2 + LABEL_GAP - MARGIN;
  if (aside && aside > 0) {
    const side = sideOf(start, startBox);
    // As if the shapes reached that much further, then back to where they do
    const by = side === 'left' ? -aside : aside;
    const reaching = ({ x, y, width, height }: ElbowBox): ElbowBox => ({
      x: x + Math.min(0, by),
      y,
      width: width + aside,
      height,
    });
    const boxes = [reaching(startBox), reaching(endBox)];
    const room = !obstacles.some(
      (o) => boxes.some((b) => overlaps(b, o)) && !overlaps(startBox, o) && !overlaps(endBox, o),
    );
    if (room && !isVertical(side) && side === sideOf(end, endBox)) {
      const [from, to] = [start, end].map(([x, y]): [number, number] => [x + by, y]);
      const route = routeElbow(from, to, boxes[0], boxes[1], obstacles, lane);
      // (Unless something further out has it go round that)
      const out = Math.max(...route.map(([x]) => Math.abs(x - from[0])));
      if (out <= Math.abs(to[0] - from[0]) + MARGIN + 1) return [start, ...route.slice(1, -1), end];
    }
  }
  if (lane && startBox && endBox) return laneRoute(start, end, startBox, endBox, obstacles, lane);
  const startDir = startBox ? sideOf(start, startBox) : null;
  const endDir = endBox ? sideOf(end, endBox) : null;
  const joined = [startBox, endBox].filter((b): b is ElbowBox => !!b);
  // Shapes that face each other closer than two margins: it turns halfway
  const atSide = startDir ? stepOut(start, startDir, startBox!, 0) : start;
  const toSide = endDir ? stepOut(end, endDir, endBox!, 0) : end;
  const room = startDir && endDir ? roomBetween(atSide, startDir, toSide, endDir) : null;
  const usual = room === null ? MARGIN : Math.min(MARGIN, room / 2);
  const around = (margin: number, most: number) => {
    const from = startDir ? stepOut(start, startDir, startBox!, margin) : start;
    const to = endDir ? stepOut(end, endDir, endBox!, margin) : end;
    const counts = inTheWayOf(from, to, joined, margin - 1);
    const others = nearestTo(from, to, obstacles.filter(counts), most);
    const route = (past: ElbowBox[]) =>
      routeAroundBoxes(start, from, startDir, end, to, endDir, [...joined, ...past], margin);
    let way = others.length > 0 ? route(others) : null;
    // Through a crowd, where not all of them were looked at: those it runs
    // into are, until there's none
    for (let look = 0; way && look < MOST_LOOKS; look++) {
      const seen = new Set(others);
      const hit = obstacles.filter(
        (b) => !seen.has(b) && counts(b) && runsThrough(way!, joined, [b]),
      );
      if (hit.length === 0) break;
      others.push(...hit);
      const next = route(others);
      if (!next) break;
      way = next;
    }
    return way ?? (margin === usual ? route([]) : null);
  };
  const route = around(usual, MAX_OBSTACLES) ?? calculateElbowRoute(start, end, startDir, endDir);
  const blocked = runsThrough(route, joined, obstacles);
  /** (One that an end is on, or all but, is nothing to keep away from.) */
  const isClear = (way: [number, number][], by: number) => {
    const near = obstacles.map((b) => padded(b, by));
    const others = near.filter((b) => !holds(b, start) && !holds(b, end));
    return !runsThrough(way, joined, others);
  };
  // Straight there's best, a shape near it or not
  if (route.length > 2 && isLevel(start, end, startDir, endDir)) {
    if (isClear([start, end], PASSING)) return [start, end];
  }
  // So is turning once halfway between two shapes: better near another than round it
  if (route.length > 4 && room !== null) {
    const halfway = halfwayAcross(start, end, startDir!);
    if (isClear(halfway, CLOSE)) return halfway;
  }
  if (!blocked && routeCost(route) <= routeCost([start, end]) + DETOUR) return route;
  // The shapes leave no way that wide: closer to them, rather than all the
  // way round the lot, or through one
  if (!blocked) {
    // (Between two shapes it turns halfway, with room for an arrowhead however near others are)
    const margin = room === null ? NEARER : CLOSE;
    const nearer = usual > margin ? around(margin, MAX_OBSTACLES) : null;
    const shorter = nearer && routeCost(nearer) + DETOUR < routeCost(route);
    return shorter && !runsThrough(nearer, joined, obstacles) ? nearer : route;
  }
  const close = around(Math.min(CLOSE, usual), MAX_OBSTACLES * 2);
  return close && !runsThrough(close, joined, obstacles) ? close : route;
}

/** Whether a line straight from one end to the other leaves and arrives the way it should. */
function isLevel(
  start: [number, number],
  end: [number, number],
  leaves: ConnectionSide | null,
  arrives: ConnectionSide | null,
): boolean {
  const [dx, dy] = [end[0] - start[0], end[1] - start[1]];
  if (Math.min(Math.abs(dx), Math.abs(dy)) > 0.5) return false;
  const along = ([x, y]: [number, number]) => x * dx + y * dy;
  return (!leaves || along(OUTWARD[leaves]) > 0) && (!arrives || along(OUTWARD[arrives]) < 0);
}

const holds = (b: ElbowBox, [x, y]: [number, number]) =>
  x > b.x && x < b.x + b.width && y > b.y && y < b.y + b.height;

/** A shape and `by` round it: too near, a line looks as if it's on it. */
const padded = ({ x, y, width, height }: ElbowBox, by: number): ElbowBox => ({
  x: x - by,
  y: y - by,
  width: width + 2 * by,
  height: height + 2 * by,
});

/** What keeping a full margin from other shapes is worth going out of the way. */
const DETOUR = 80;

/** How long a route is, by what's across and down, and its bends beyond the first two. */
function routeCost(route: readonly [number, number][]): number {
  let length = Math.max(0, route.length - 4) * BEND_COST;
  for (let i = 1; i < route.length; i++) {
    length += Math.abs(route[i][0] - route[i - 1][0]) + Math.abs(route[i][1] - route[i - 1][1]);
  }
  return length;
}

/** Past another shape as a layout leaves room for: nearer than a route finds for itself. */
const PASSING = 6;

/** Whether a route goes through a shape it doesn't join (nor is in or around one of those). */
function runsThrough(
  route: readonly [number, number][],
  joined: readonly ElbowBox[],
  obstacles: readonly ElbowBox[],
): boolean {
  return obstacles.some((b) => {
    if (b.width <= 0 || b.height <= 0 || joined.some((j) => j === b || overlaps(j, b)))
      return false;
    return route.slice(1).some(([qx, qy], i) => {
      const [px, py] = route[i];
      return (
        Math.max(px, qx) > b.x &&
        Math.min(px, qx) < b.x + b.width &&
        Math.max(py, qy) > b.y &&
        Math.min(py, qy) < b.y + b.height
      );
    });
  });
}

/** More than any layout has a connector do. */
const MOST_TURNS = 99;

/** Whether it says where to turn: numbers, a few (a file or a teammate's client may say anything). */
export const canTurn = (turns: unknown): turns is readonly number[] =>
  Array.isArray(turns) &&
  turns.length > 0 &&
  turns.length <= MOST_TURNS &&
  turns.every((t) => Number.isFinite(t));

/**
 * Straight out of one shape and into the other, turning where it's told to:
 * across once, so far along; or off to the side, past what's in between, and
 * back (see `elbowTurns`). Null when they don't face each other with room for
 * that, or when something's in the way.
 */
function turnedAt(
  start: [number, number],
  end: [number, number],
  startBox: ElbowBox,
  endBox: ElbowBox,
  obstacles: readonly ElbowBox[],
  turns: readonly number[],
): [number, number][] | null {
  const side = sideOf(start, startBox);
  const other = sideOf(end, endBox);
  const [nx, ny] = OUTWARD[side];
  const [mx, my] = OUTWARD[other];
  if (nx + mx !== 0 || ny + my !== 0) return null;
  const over = (end[0] - start[0]) * nx + (end[1] - start[1]) * ny;
  if (over < 2 * PASSING) return null;
  if (turns.length % 2 === 0) return null;
  const down = isVertical(side);
  /** So far along (0–1), and where across the way there. */
  const at = (along: number, across: number): [number, number] => {
    const by = Math.min(over - PASSING, Math.max(PASSING, over * along));
    return down ? [across, start[1] + by * ny] : [start[0] + by * nx, across];
  };
  const [from, to] = down ? [start[0], end[0]] : [start[1], end[1]];
  const route: [number, number][] = [start];
  let across = from;
  for (let k = 0; k < turns.length; k += 2) {
    // (always onward: a way back over itself is no way through)
    if (k > 0 && turns[k] <= turns[k - 2]) return null;
    route.push(at(turns[k], across));
    across = k + 1 < turns.length ? (from + to) / 2 + turns[k + 1] : to;
    route.push(at(turns[k], across));
  }
  route.push(end);
  const blocked = obstacles.some((b) => {
    if (b.width <= 0 || b.height <= 0 || overlaps(b, startBox) || overlaps(b, endBox)) return false;
    const [x0, y0] = [b.x - PASSING, b.y - PASSING];
    const [x1, y1] = [b.x + b.width + PASSING, b.y + b.height + PASSING];
    return route.slice(1).some(([qx, qy], i) => {
      const [px, py] = route[i];
      return (
        Math.max(px, qx) > x0 &&
        Math.min(px, qx) < x1 &&
        Math.max(py, qy) > y0 &&
        Math.min(py, qy) < y1
      );
    });
  });
  return blocked ? null : simplifyRoute(route);
}

/**
 * A connector in a lane: the route from the middles of the same sides
 * (worked out the same way round for every connector between these two,
 * a reply too), moved `lane` aside all along. Neighbours stay parallel
 * wherever the route goes, around other shapes included.
 */
function laneRoute(
  start: [number, number],
  end: [number, number],
  startBox: ElbowBox,
  endBox: ElbowBox,
  obstacles: readonly ElbowBox[],
  lane: number,
): [number, number][] {
  const side = sideOf(start, startBox);
  // Lanes are spread along the sides: across for top and bottom, down for left and right
  const along: [number, number] = isVertical(side) ? [1, 0] : [0, 1];
  const middle = (p: [number, number]): [number, number] => [
    p[0] - lane * along[0],
    p[1] - lane * along[1],
  ];
  const a = middle(start);
  const b = middle(end);
  const backwards = a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]);
  const route = backwards
    ? routeElbow(b, a, endBox, startBox, obstacles).reverse()
    : routeElbow(a, b, startBox, endBox, obstacles);
  return offsetRoute(route, lane, along, start, end);
}

/**
 * An orthogonal route moved aside all along, `lane` in the direction
 * `along` where it starts: each leg shifts square to itself, each corner
 * with both its legs. Its ends are `start` and `end` (where the lane meets
 * the shapes).
 */
function offsetRoute(
  route: [number, number][],
  lane: number,
  along: [number, number],
  start: [number, number],
  end: [number, number],
): [number, number][] {
  if (route.length <= 2) return [start, end];
  // Each leg's left: square to it, the same side all the way along
  const left = route.slice(1).map((q, i): [number, number] => {
    const p = route[i];
    return [Math.sign(q[1] - p[1]), -Math.sign(q[0] - p[0])];
  });
  const by = lane * (left[0][0] * along[0] + left[0][1] * along[1]);
  if (!by) return route;
  const moved = route.map((p, i): [number, number] => {
    const before = left[i - 1];
    const after = left[i];
    let [x, y] = p;
    if (after) [x, y] = [x + by * after[0], y + by * after[1]];
    // A corner moves with the leg before it too (square to the one after)
    if (before && after && before[0] * after[0] + before[1] * after[1] === 0) {
      [x, y] = [x + by * before[0], y + by * before[1]];
    } else if (before && !after) {
      [x, y] = [x + by * before[0], y + by * before[1]];
    }
    return [x, y];
  });
  moved[0] = start;
  moved[moved.length - 1] = end;
  return simplifyRoute(moved);
}

/**
 * The lane an elbow connector runs in beside others attached to the same
 * two shapes the same way: how far both its ends sit beside where they'd
 * otherwise be (the middles of their sides, or the connection dots they're
 * pinned to), when that's the same at both (the editor puts them there).
 * 0 for one placed by the app (`autoRoute`), on a turned shape, or not
 * joined at both ends.
 */
export function elbowLane(
  el: Pick<LinearElement, 'startBinding' | 'endBinding' | 'autoRoute'>,
  start: [number, number],
  end: [number, number],
  startShape: (ElbowBox & { angle?: number }) | null | undefined,
  endShape: (ElbowBox & { angle?: number }) | null | undefined,
): number {
  if (!startShape || !endShape || startShape.angle || endShape.angle || el.autoRoute) return 0;
  if (!el.startBinding || !el.endBinding) return 0;
  const sideOf = (p: [number, number], b: ElbowBox) =>
    getConnectionSide(p[0], p[1], b.x, b.y, b.width, b.height);
  const s = sideOf(start, startShape);
  const e = sideOf(end, endShape);
  if (isVertical(s) !== isVertical(e)) return 0;
  // How far beside its side's middle, or the dot it's pinned to
  const beside = (
    p: [number, number],
    b: ElbowBox,
    side: ConnectionSide,
    dot: [number, number] | undefined,
  ) =>
    isVertical(side)
      ? p[0] - (b.x + (dot ? dot[0] : 0.5) * b.width)
      : p[1] - (b.y + (dot ? dot[1] : 0.5) * b.height);
  const a = beside(start, startShape, s, el.startBinding.anchor);
  const b = beside(end, endShape, e, el.endBinding.anchor);
  return Math.abs(a - b) < 0.5 && Math.abs(a) >= 1 ? a : 0;
}

/** Which shapes a route goes around: not those it joins, nor any that one of its ends is in. */
function inTheWayOf(
  from: [number, number],
  to: [number, number],
  joined: ElbowBox[],
  pad: number,
): (b: ElbowBox) => boolean {
  const byEnd = (b: ElbowBox, x: number, y: number) =>
    x > b.x - pad && x < b.x + b.width + pad && y > b.y - pad && y < b.y + b.height + pad;
  return (b) =>
    b.width > 0 &&
    b.height > 0 &&
    !joined.some((j) => j === b || overlaps(j, b)) &&
    !byEnd(b, from[0], from[1]) &&
    !byEnd(b, to[0], to[1]);
}

/** Those near the straight line between two points, the nearest to its middle first. */
function nearestTo(
  from: [number, number],
  to: [number, number],
  obstacles: readonly ElbowBox[],
  most: number,
): ElbowBox[] {
  const x0 = Math.min(from[0], to[0]) - OBSTACLE_REACH;
  const x1 = Math.max(from[0], to[0]) + OBSTACLE_REACH;
  const y0 = Math.min(from[1], to[1]) - OBSTACLE_REACH;
  const y1 = Math.max(from[1], to[1]) + OBSTACLE_REACH;
  const cx = (from[0] + to[0]) / 2;
  const cy = (from[1] + to[1]) / 2;
  const near: Array<{ box: ElbowBox; d: number }> = [];
  for (const b of obstacles) {
    if (b.x > x1 || b.x + b.width < x0 || b.y > y1 || b.y + b.height < y0) continue;
    const d =
      Math.max(0, Math.abs(b.x + b.width / 2 - cx) - b.width / 2) +
      Math.max(0, Math.abs(b.y + b.height / 2 - cy) - b.height / 2);
    near.push({ box: b, d });
  }
  near.sort((p, q) => p.d - q.d);
  return near.slice(0, most).map((n) => n.box);
}

/** What an A* search has yet to look at, the least cost first (a binary heap, in flat arrays). */
class Frontier {
  size = 0;
  private costs = new Float64Array(1024);
  private items = new Int32Array(1024);
  clear(): void {
    this.size = 0;
  }
  /** The least cost there is. */
  get least(): number {
    return this.costs[0];
  }
  push(item: number, cost: number): void {
    if (this.size === this.items.length) {
      const [costs, items] = [this.costs, this.items];
      this.costs = new Float64Array(this.size * 2);
      this.items = new Int32Array(this.size * 2);
      this.costs.set(costs);
      this.items.set(items);
    }
    const { costs, items } = this;
    let i = this.size++;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (costs[parent] <= cost) break;
      costs[i] = costs[parent];
      items[i] = items[parent];
      i = parent;
    }
    costs[i] = cost;
    items[i] = item;
  }
  /** Takes the one with the least cost. */
  pop(): number {
    const { costs, items } = this;
    const top = items[0];
    const size = --this.size;
    const cost = costs[size];
    const item = items[size];
    let i = 0;
    for (;;) {
      let child = 2 * i + 1;
      if (child >= size) break;
      if (child + 1 < size && costs[child + 1] < costs[child]) child++;
      if (costs[child] >= cost) break;
      costs[i] = costs[child];
      items[i] = items[child];
      i = child;
    }
    costs[i] = cost;
    items[i] = item;
    return top;
  }
}
const frontier = new Frontier();

const leastBendsAt = (d: number, last: number, x: number, y: number) =>
  ((d * 5 + last + 1) * 3 + x + 1) * 3 + y + 1;
/**
 * The fewest bends from heading one way (0–3) to heading another at the end
 * (-1: any), with somewhere to get to across and down on the way (-1, 0, 1).
 */
const LEAST_BENDS = (() => {
  const table = new Uint8Array(4 * 5 * 9);
  const fewest = (d: number, last: number, x: number, y: number): number => {
    let ways = [{ d, x, y }];
    for (let bends = 0; ; bends++) {
      // (Going a way gets it there, that way)
      ways = ways.map((w) => ({
        d: w.d,
        x: DIRS[w.d][0] === w.x ? 0 : w.x,
        y: DIRS[w.d][1] === w.y ? 0 : w.y,
      }));
      const there = ways.filter((w) => w.x === 0 && w.y === 0);
      if (there.some((w) => last < 0 || w.d === last)) return bends;
      // (Not the way it should at the end is one more, whichever way that is)
      if (there.length > 0) return bends + 1;
      ways = ways.flatMap((w) => [1, 3].map((turn) => ({ ...w, d: (w.d + turn) % 4 })));
    }
  };
  for (let d = 0; d < 4; d++) {
    for (let last = -1; last < 4; last++) {
      for (const x of [-1, 0, 1]) {
        for (const y of [-1, 0, 1]) table[leastBendsAt(d, last, x, y)] = fewest(d, last, x, y);
      }
    }
  }
  return table;
})();

const SHUT_RIGHT = 1;
const SHUT_DOWN = 2;

/**
 * What a search keeps for each point of its grid (five ways of getting to
 * each): the same arrays every time, larger when one needs that. A big map
 * has thousands of searches when it's laid out or a group in it is dragged.
 */
let scratch = {
  shut: new Uint8Array(0),
  best: new Float64Array(0),
  cameFrom: new Int32Array(0),
  done: new Uint8Array(0),
};
function scratchFor(points: number): typeof scratch {
  if (scratch.shut.length < points) {
    scratch = {
      shut: new Uint8Array(points),
      best: new Float64Array(points * 5),
      cameFrom: new Int32Array(points * 5),
      done: new Uint8Array(points * 5),
    };
  }
  scratch.shut.fill(0, 0, points);
  scratch.best.fill(Infinity, 0, points * 5);
  scratch.cameFrom.fill(-1, 0, points * 5);
  scratch.done.fill(0, 0, points * 5);
  return scratch;
}

/** The first of some numbers in order that's over one, or not under it (or how many there are). */
const firstOver = (sorted: number[], x: number) => {
  let [low, high] = [0, sorted.length];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (sorted[middle] > x) high = middle;
    else low = middle + 1;
  }
  return low;
};
const firstNotUnder = (sorted: number[], x: number) => {
  let [low, high] = [0, sorted.length];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (sorted[middle] >= x) high = middle;
    else low = middle + 1;
  }
  return low;
};

function routeAroundBoxes(
  start: [number, number],
  /** Where it's clear of the shape it leaves, straight out from `start`; `to`, likewise. */
  from: [number, number],
  startDir: ConnectionSide | null,
  end: [number, number],
  to: [number, number],
  endDir: ConnectionSide | null,
  boxes: ElbowBox[],
  /** How far it stays from the shapes. */
  margin: number,
): [number, number][] | null {
  if (boxes.length === 0) return null;
  // The shapes, padded by a little less than the ends step out, are what the
  // route can't cross
  const pad = margin - 1;
  const walls = boxes.map((b) => ({
    x0: b.x - pad,
    y0: b.y - pad,
    x1: b.x + b.width + pad,
    y1: b.y + b.height + pad,
  }));
  const inside = (x: number, y: number) =>
    walls.some((w) => x > w.x0 && x < w.x1 && y > w.y0 && y < w.y1);
  if (inside(from[0], from[1]) || inside(to[0], to[1])) return null;

  // Lines the route may run along: through the end points, along each
  // shape's padded edges, and halfway between neighbouring shapes
  const xs = new Set<number>([from[0], to[0], (from[0] + to[0]) / 2]);
  const ys = new Set<number>([from[1], to[1], (from[1] + to[1]) / 2]);
  for (const b of boxes) {
    xs.add(b.x - margin);
    xs.add(b.x + b.width + margin);
    ys.add(b.y - margin);
    ys.add(b.y + b.height + margin);
  }
  for (const a of boxes) {
    // The gap to the nearest shape on its right, and below it
    let right: ElbowBox | null = null;
    let below: ElbowBox | null = null;
    for (const b of boxes) {
      if (b.x > a.x + a.width && (!right || b.x < right.x)) right = b;
      if (b.y > a.y + a.height && (!below || b.y < below.y)) below = b;
    }
    if (right) xs.add((a.x + a.width + right.x) / 2);
    if (below) ys.add((a.y + a.height + below.y) / 2);
  }
  const X = Array.from(xs).sort((p, q) => p - q);
  const Y = Array.from(ys).sort((p, q) => p - q);
  const fi = X.indexOf(from[0]);
  const fj = Y.indexOf(from[1]);
  const ti = X.indexOf(to[0]);
  const tj = Y.indexOf(to[1]);
  const [columns, rows] = [X.length, Y.length];
  const { shut, best, cameFrom, done } = scratchFor(columns * rows);
  // Which stretches between grid points something's in the way of: marked
  // once, rather than every shape looked at for every step
  for (const { x0, y0, x1, y1 } of walls) {
    const [left, right] = [firstOver(X, x0), firstNotUnder(X, x1)];
    const [top, bottom] = [firstOver(Y, y0), firstNotUnder(Y, y1)];
    // (Across, from the last point before the shape; down, likewise)
    for (let i = Math.max(0, left - 1); i < right; i++) {
      for (let j = top; j < bottom; j++) shut[i * rows + j] |= SHUT_RIGHT;
    }
    for (let i = left; i < right; i++) {
      for (let j = Math.max(0, top - 1); j < bottom; j++) shut[i * rows + j] |= SHUT_DOWN;
    }
  }
  const isShut = (i: number, j: number, d: number): boolean =>
    d === 0
      ? (shut[i * rows + j] & SHUT_RIGHT) !== 0
      : d === 1
        ? (shut[i * rows + j] & SHUT_DOWN) !== 0
        : d === 2
          ? (shut[(i - 1) * rows + j] & SHUT_RIGHT) !== 0
          : (shut[i * rows + j - 1] & SHUT_DOWN) !== 0;

  // A* over (grid point, direction of travel); cost = length + bends (and
  // a little for running away from the middle)
  const midX = (from[0] + to[0]) / 2;
  const midY = (from[1] + to[1]) / 2;
  const firstDir = startDir ? DIR_OF_SIDE[startDir] : -1;
  const lastDir = endDir ? (DIR_OF_SIDE[endDir] + 2) % 4 : -1;
  const key = (i: number, j: number, d: number) => (i * rows + j) * 5 + (d + 1);
  // (At least: what's left across and down, and the bends that takes)
  const heuristic = (i: number, j: number, d: number) => {
    const [dx, dy] = [to[0] - X[i], to[1] - Y[j]];
    const bends = d < 0 ? 0 : LEAST_BENDS[leastBendsAt(d, lastDir, Math.sign(dx), Math.sign(dy))];
    return Math.abs(dx) + Math.abs(dy) + bends * BEND_COST;
  };
  frontier.clear();
  frontier.push(key(fi, fj, firstDir), heuristic(fi, fj, firstDir));
  best[key(fi, fj, firstDir)] = 0;
  let goal = -1;
  let total = Infinity;
  while (frontier.size > 0 && frontier.least < total) {
    const at = frontier.pop();
    // (Looked at already: the first time was the least it takes to get there)
    if (done[at]) continue;
    done[at] = 1;
    const here = (at % 5) - 1;
    const cell = (at - here - 1) / 5;
    const nj = cell % rows;
    const ni = (cell - nj) / rows;
    const cost = best[at];
    if (ni === ti && nj === tj) {
      // Arriving: one more bend unless already heading into the end's side
      const all = cost + (lastDir >= 0 && here !== lastDir ? BEND_COST : 0);
      if (all < total) [goal, total] = [at, all];
      continue;
    }
    for (let d = 0; d < 4; d++) {
      // Never straight back the way it came
      if (here >= 0 && d === (here + 2) % 4) continue;
      const i = ni + (d === 0 ? 1 : d === 2 ? -1 : 0);
      const j = nj + (d === 1 ? 1 : d === 3 ? -1 : 0);
      if (i < 0 || j < 0 || i >= columns || j >= rows || isShut(ni, nj, d)) continue;
      const k = key(i, j, d);
      if (done[k]) continue;
      const length = Math.abs(X[i] - X[ni]) + Math.abs(Y[j] - Y[nj]);
      const offCentre = d % 2 === 0 ? Math.abs(Y[j] - midY) : Math.abs(X[i] - midX);
      const g =
        cost +
        length * (1 + offCentre * OFF_CENTRE_COST) +
        (here >= 0 && d !== here ? BEND_COST : 0);
      if (g >= best[k]) continue;
      best[k] = g;
      cameFrom[k] = at;
      frontier.push(k, g + heuristic(i, j, d));
    }
  }
  if (goal < 0) return null;

  // Walk back, then drop the points a straight run passes through
  const path: [number, number][] = [];
  for (let k = goal; k >= 0; k = cameFrom[k]) {
    const cell = Math.floor(k / 5);
    path.push([X[Math.floor(cell / rows)], Y[cell % rows]]);
  }
  path.reverse();
  return simplifyRoute([start, ...path, end]);
}

/** Without repeated points or points in the middle of a straight run. */
function simplifyRoute(points: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (last && last[0] === p[0] && last[1] === p[1]) continue;
    const before = out[out.length - 2];
    if (
      before &&
      last &&
      ((before[0] === last[0] && last[0] === p[0]) || (before[1] === last[1] && last[1] === p[1]))
    ) {
      out[out.length - 1] = p;
      continue;
    }
    out.push(p);
  }
  return out;
}

// ── Internal helpers ──────────────────────────────────────────────

function departPoint(pt: [number, number], dir: ConnectionSide): [number, number] {
  switch (dir) {
    case 'top':
      return [pt[0], pt[1] - MARGIN];
    case 'bottom':
      return [pt[0], pt[1] + MARGIN];
    case 'left':
      return [pt[0] - MARGIN, pt[1]];
    case 'right':
      return [pt[0] + MARGIN, pt[1]];
  }
}

/**
 * `by` out from a shape's side, straight from where an end is on it: on a
 * slanted or rounded side that's a little way in from the shape's box.
 */
function stepOut(
  [x, y]: [number, number],
  dir: ConnectionSide,
  box: ElbowBox,
  by: number,
): [number, number] {
  switch (dir) {
    case 'top':
      return [x, Math.min(y, box.y) - by];
    case 'bottom':
      return [x, Math.max(y, box.y + box.height) + by];
    case 'left':
      return [Math.min(x, box.x) - by, y];
    case 'right':
      return [Math.max(x, box.x + box.width) + by, y];
  }
}

const OPPOSITE: Record<ConnectionSide, ConnectionSide> = {
  top: 'bottom',
  bottom: 'top',
  left: 'right',
  right: 'left',
};

/** How far apart two ends are that face each other: out of one side, straight on into the other's. */
function roomBetween(
  start: [number, number],
  startDir: ConnectionSide,
  end: [number, number],
  endDir: ConnectionSide,
): number | null {
  if (endDir !== OPPOSITE[startDir]) return null;
  const along = isVertical(startDir) ? 1 : 0;
  const ahead = startDir === 'right' || startDir === 'bottom' ? 1 : -1;
  const room = (end[along] - start[along]) * ahead;
  return room > 0 ? room : null;
}

function isVertical(dir: ConnectionSide): boolean {
  return dir === 'top' || dir === 'bottom';
}

/** Out, across halfway between the two ends, and in. */
function halfwayAcross(
  start: [number, number],
  end: [number, number],
  leaves: ConnectionSide,
): [number, number][] {
  const turn = ([x, y]: [number, number]): [number, number] =>
    isVertical(leaves) ? [x, (start[1] + end[1]) / 2] : [(start[0] + end[0]) / 2, y];
  return [start, turn(start), turn(end), end];
}

function routeBothDirections(
  start: [number, number],
  end: [number, number],
  startDir: ConnectionSide,
  endDir: ConnectionSide,
): [number, number][] {
  // Facing each other with less room than two margins: it turns halfway
  // across (going out as far as usual, it would come back on itself)
  const room = roomBetween(start, startDir, end, endDir);
  if (room !== null && room < 2 * MARGIN) return halfwayAcross(start, end, startDir);
  const depart = departPoint(start, startDir);
  const approach = departPoint(end, endDir);

  if (isVertical(startDir) && isVertical(endDir)) {
    // Both vertical: depart vertically, go horizontal, approach vertically
    const midY = (depart[1] + approach[1]) / 2;
    return [start, depart, [depart[0], midY], [approach[0], midY], approach, end];
  }

  if (!isVertical(startDir) && !isVertical(endDir)) {
    // Both horizontal: depart horizontally, go vertical, approach horizontally
    const midX = (depart[0] + approach[0]) / 2;
    return [start, depart, [midX, depart[1]], [midX, approach[1]], approach, end];
  }

  // Mixed: one vertical, one horizontal — L-bend through corner
  if (isVertical(startDir)) {
    // Start goes vertical, end goes horizontal
    const corner: [number, number] = [depart[0], approach[1]];
    return [start, depart, corner, approach, end];
  } else {
    // Start goes horizontal, end goes vertical
    const corner: [number, number] = [approach[0], depart[1]];
    return [start, depart, corner, approach, end];
  }
}

function routeStartDirection(
  start: [number, number],
  end: [number, number],
  startDir: ConnectionSide,
): [number, number][] {
  const depart = departPoint(start, startDir);

  if (isVertical(startDir)) {
    // Depart vertically, then go horizontal to end
    return [start, depart, [end[0], depart[1]], end];
  } else {
    // Depart horizontally, then go vertical to end
    return [start, depart, [depart[0], end[1]], end];
  }
}

/**
 * Where an elbow connector's label sits when nobody has moved it: on a leg
 * of its own. Connectors leaving a shape that many leave (a fan-out) run
 * together at first, so it goes on the last leg; arriving where many
 * arrive, on the first. Null otherwise (halfway along, as any connector),
 * or when that leg is too short to hold it (a label wider than the leg would
 * lie on the shape at its end). `fanOut` and `fanIn`: how many connectors the
 * shapes at its start and end have; `label`: its size, when known.
 */
export function elbowLabelPoint(
  route: readonly [number, number][],
  fanOut: number,
  fanIn: number,
  label?: { width: number; height: number } | null,
): [number, number] | null {
  if (route.length < 3 || fanOut === fanIn) return null;
  const [a, b] =
    fanOut > fanIn ? [route[route.length - 2], route[route.length - 1]] : [route[0], route[1]];
  const along = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]) ? label?.width : label?.height;
  // Room for the label, and a little line showing at the arrow's end
  const room = Math.max(40, along === undefined ? 0 : along + 20);
  if (Math.hypot(b[0] - a[0], b[1] - a[1]) < room) return null;
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}

/** A line this near a label's edge reads as underlining it. */
const GRAZE = 5;

/**
 * What a connector's label hides of its line, so the line doesn't cross the
 * words: `box` (the label and its padding), grown over the stretches of its
 * own route that run along an edge of it. On a small step of an elbow the
 * line before and after would otherwise show as slivers above and below the
 * words. A label beside its line (see `labelBesideShort`) hides none of it.
 * `route` is where the line is drawn, in the box's coordinates.
 */
export function labelBackdrop(
  box: ElbowBox,
  route: readonly [number, number][],
  strokeWidth: number,
): ElbowBox {
  const middle = [box.x + box.width / 2, box.y + box.height / 2] as const;
  if (nearestOn(route, middle).away > 2) return box;
  const half = strokeWidth / 2;
  let [left, top] = [box.x, box.y];
  let [right, bottom] = [box.x + box.width, box.y + box.height];
  for (let i = 1; i < route.length; i++) {
    const [ax, ay] = route[i - 1];
    const [bx, by] = route[i];
    if (Math.abs(ay - by) < 0.5) {
      if (Math.max(ax, bx) <= box.x || Math.min(ax, bx) >= box.x + box.width) continue;
      if (Math.abs(ay - box.y) < half + GRAZE) top = Math.min(top, ay - half - 1);
      if (Math.abs(ay - box.y - box.height) < half + GRAZE) {
        bottom = Math.max(bottom, ay + half + 1);
      }
    } else if (Math.abs(ax - bx) < 0.5) {
      if (Math.max(ay, by) <= box.y || Math.min(ay, by) >= box.y + box.height) continue;
      if (Math.abs(ax - box.x) < half + GRAZE) left = Math.min(left, ax - half - 1);
      if (Math.abs(ax - box.x - box.width) < half + GRAZE) right = Math.max(right, ax + half + 1);
    }
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** How much of its line has to show around a label for it to read as an arrow still. */
const LINE_SHOWS = 34;
/** Between a label and the line it's beside. */
export const LABEL_BESIDE = 5;

/** How far a line is from a point, which way it goes there, and how long it is. */
function nearestOn(route: readonly [number, number][], [x, y]: readonly [number, number]) {
  let length = 0;
  let away = Infinity;
  let way: [number, number] = [1, 0];
  for (let i = 1; i < route.length; i++) {
    const [ax, ay] = route[i - 1];
    const [ex, ey] = [route[i][0] - ax, route[i][1] - ay];
    const long = Math.hypot(ex, ey);
    if (long === 0) continue;
    length += long;
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / (long * long)));
    const d = Math.hypot(ax + ex * t - x, ay + ey * t - y);
    if (d < away - 0.01) [away, way] = [d, [ex / long, ey / long]];
  }
  return { length, away, way };
}

/** How much of a line is inside a box. */
export function lengthInside(route: readonly [number, number][], box: ElbowBox): number {
  let inside = 0;
  for (let i = 1; i < route.length; i++) {
    const [ax, ay] = route[i - 1];
    const [dx, dy] = [route[i][0] - ax, route[i][1] - ay];
    let [from, to] = [0, 1];
    for (const [d, low, high] of [
      [dx, box.x - ax, box.x + box.width - ax],
      [dy, box.y - ay, box.y + box.height - ay],
    ]) {
      if (d === 0) {
        if (low > 0 || high < 0) to = 0;
        continue;
      }
      from = Math.max(from, Math.min(low / d, high / d));
      to = Math.min(to, Math.max(low / d, high / d));
    }
    if (to > from) inside += (to - from) * Math.hypot(dx, dy);
  }
  return inside;
}

/** Round a connector's label, between its words and where its line starts again. */
const AROUND_LABEL = { x: 6, y: 2 };

/**
 * What's hidden behind a connector's label: a box round its words, or for one
 * that's beside its line only the words' own, or the line would go too. `at`:
 * its middle; `route`: its line as drawn, `bends`: that too, where it's in
 * straight stretches.
 */
export function hiddenByLabel(
  { route, bends, strokeWidth }: { route: Route; bends: Route; strokeWidth: number },
  [x, y]: readonly [number, number],
  { width, height }: { width: number; height: number },
): ElbowBox {
  const words = { x: x - width / 2, y: y - height / 2, width, height };
  if (clearOfLine(route, [x, y], { width, height })) return words;
  const box = {
    x: words.x - AROUND_LABEL.x,
    y: words.y - AROUND_LABEL.y,
    width: width + 2 * AROUND_LABEL.x,
    height: height + 2 * AROUND_LABEL.y,
  };
  return labelBackdrop(box, bends, strokeWidth);
}

type Route = readonly [number, number][];

/** Whether a label with its middle at `at` leaves its line to be seen: at most they touch. */
function clearOfLine(
  route: readonly [number, number][],
  [x, y]: readonly [number, number],
  { width, height }: { width: number; height: number },
): boolean {
  // (Its words don't fill its box to the edges)
  const words = {
    x: x - width / 2 + 3,
    y: y - height / 2 + 2,
    width: width - 6,
    height: height - 4,
  };
  return lengthInside(route, words) === 0;
}

/**
 * A connector's label sits on its line, which stops for it. On a short one
 * that would leave next to nothing of the arrow, so there the label goes
 * beside it instead: above a line that goes across, to the right of one that
 * goes down. `at`: where the label's middle would be, on `route` (the line as
 * drawn, in the same coordinates). Returns where it goes.
 */
export function labelBesideShort(
  route: readonly [number, number][],
  at: readonly [number, number],
  label: { width: number; height: number } | null | undefined,
): [number, number] {
  const [x, y] = at;
  if (!label || !(label.width > 0) || !(label.height > 0) || route.length < 2) return [x, y];
  const box = {
    x: x - label.width / 2 - 6,
    y: y - label.height / 2 - 2,
    width: label.width + 12,
    height: label.height + 4,
  };
  const { length, way } = nearestOn(route, at);
  if (length === 0 || length - lengthInside(route, box) >= LINE_SHOWS) return [x, y];
  const [dx, dy] = way;
  // Square to the line: up, or right of one that's nearer to upright
  let [nx, ny] = [dy, -dx];
  if (Math.abs(dx) >= Math.abs(dy) ? ny > 0 : nx < 0) [nx, ny] = [-nx, -ny];
  const off = (Math.abs(nx) * label.width) / 2 + (Math.abs(ny) * label.height) / 2 + LABEL_BESIDE;
  return [x + nx * off, y + ny * off];
}

// ── Segment manipulation helpers ─────────────────────────────────

export type SegmentOrientation = 'horizontal' | 'vertical' | 'diagonal';

/**
 * Determine the orientation of a segment between two points.
 */
export function getSegmentOrientation(
  a: [number, number],
  b: [number, number],
  threshold: number = 1,
): SegmentOrientation {
  if (Math.abs(a[1] - b[1]) < threshold) return 'horizontal';
  if (Math.abs(a[0] - b[0]) < threshold) return 'vertical';
  return 'diagonal';
}

/**
 * Apply a constrained drag to an elbow route segment.
 * Moving a horizontal segment shifts both endpoints' Y by delta.
 * Moving a vertical segment shifts both endpoints' X by delta.
 * Adjacent segments auto-adjust because they share endpoints.
 *
 * @param points - Current elbow route points
 * @param segmentIndex - Which segment (0-based) is being dragged
 * @param delta - Perpendicular displacement (deltaY for horizontal, deltaX for vertical)
 * @returns New points array with segment moved
 */
export function applyElbowSegmentDrag(
  points: [number, number][],
  segmentIndex: number,
  delta: number,
): [number, number][] {
  const result = points.map((p) => [...p] as [number, number]);
  const orientation = getSegmentOrientation(points[segmentIndex], points[segmentIndex + 1]);

  if (orientation === 'horizontal') {
    // Shift Y of both endpoints
    result[segmentIndex][1] += delta;
    result[segmentIndex + 1][1] += delta;
  } else if (orientation === 'vertical') {
    // Shift X of both endpoints
    result[segmentIndex][0] += delta;
    result[segmentIndex + 1][0] += delta;
  }

  return result;
}

function routeEndDirection(
  start: [number, number],
  end: [number, number],
  endDir: ConnectionSide,
): [number, number][] {
  const approach = departPoint(end, endDir);

  if (isVertical(endDir)) {
    // Approach vertically — come from horizontal
    return [start, [start[0], approach[1]], approach, end];
  } else {
    // Approach horizontally — come from vertical
    return [start, [approach[0], start[1]], approach, end];
  }
}
