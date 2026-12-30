/** A connector across a gap between columns of shapes: along, across once, and along again. */
export interface Run {
  /** Its end on the left, and on the right (whichever way it points). */
  left: { x: number; y: number };
  right: { x: number; y: number };
  /** What its label needs of its first stretch (`left`) or its last, when it's on one. */
  label?: { on: 'left' | 'right'; needs: number };
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Between a line and a shape it passes, at least. */
const CLEAR = 10;
/** Between two lines side by side: this much, where there's room for it. */
const LANE = 26;
/** Lines whose stretches come this near each other end to end are kept apart too. */
const NEAR = 12;

/** Where a run may turn: across from one height to the other, clear of every shape. */
function roomToTurn({ left, right }: Run, boxes: Box[]): Array<[number, number]> {
  let from = left.x + CLEAR;
  let to = right.x - CLEAR;
  const [top, bottom] = [Math.min(left.y, right.y), Math.max(left.y, right.y)];
  const across: Array<[number, number]> = [];
  for (const b of boxes) {
    const [x0, x1] = [b.x - CLEAR, b.x + b.width + CLEAR];
    if (x1 <= left.x || x0 >= right.x) continue;
    const beside = (y: number) => y > b.y - CLEAR && y < b.y + b.height + CLEAR;
    // In the way of the first stretch: turned before it; of the last: after it
    if (beside(left.y)) to = Math.min(to, x0);
    if (beside(right.y)) from = Math.max(from, x1);
    if (bottom > b.y - CLEAR && top < b.y + b.height + CLEAR) across.push([x0, x1]);
  }
  if (from >= to) return [];
  across.sort((a, b) => a[0] - b[0]);
  const room: Array<[number, number]> = [];
  let at = from;
  for (const [x0, x1] of across) {
    if (x0 > at) room.push([at, Math.min(x0, to)]);
    at = Math.max(at, x1);
    if (at >= to) break;
  }
  if (at < to) room.push([at, to]);
  return room.filter(([a, b]) => b - a >= 1);
}

/** Where it could turn on its way across, clear of every shape: null when nowhere. */
export function wayAcross(run: Run, boxes: Box[]): [number, number] | null {
  const level = Math.abs(run.left.y - run.right.y) < 1;
  const to = level ? { ...run.right, y: run.left.y + 1 } : run.right;
  return roomToTurn({ left: run.left, right: to }, boxes)[0] ?? null;
}

/**
 * A connector's way past what's between its ends: along at each of these
 * heights in turn, from its left end's to its right end's.
 */
export interface Pass {
  heights: number[];
  /** Where it may turn (an x) to each height, and from the last to its right end's. */
  rooms: Array<[number, number]>;
}

/** A stretch of a connector that's already somewhere: at this height, from here to there. */
export interface Level {
  y: number;
  from: number;
  to: number;
}

/** Between two connectors going past something side by side: this, or at least… */
const TRACK = 14;
const TIGHT = 7;
/** How far out of its way (up or down) one goes, at most. */
const FARTHEST = 150;
/** What not being on top of another is worth going out of the way for; or not so near one. */
const ON_ANOTHER = 600;
const CLOSE_TO = 40;

/** What going along at a height costs for the others already there. */
function crowding(y: number, from: number, to: number, levels: readonly Level[]): number {
  let cost = 0;
  for (const l of levels) {
    const off = Math.abs(l.y - y);
    if (off >= TRACK - 1 || Math.min(l.to, to) - Math.max(l.from, from) <= CLEAR) continue;
    cost += off < TIGHT - 1 ? ON_ANOTHER : CLOSE_TO;
  }
  return cost;
}

/**
 * The shortest way past the shapes in between, for a run that can't get
 * across with one turn: through a gap they leave (all of them the same one),
 * beside whichever other connectors are in it. Null when there's none.
 */
export function passFor(
  run: Run,
  boxes: Box[],
  levels: readonly Level[],
  /** Where it went before, kept to unless somewhere else is plainly better. */
  before?: Pass,
): Pass | null {
  const { left, right } = run;
  const [low, high] = [Math.min(left.y, right.y) - FARTHEST, Math.max(left.y, right.y) + FARTHEST];
  const near = boxes.filter(
    (b) =>
      b.x - CLEAR < right.x &&
      b.x + b.width + CLEAR > left.x &&
      b.y - CLEAR < high &&
      b.y + b.height + CLEAR > low,
  );
  const was = before?.heights.length === 1 ? before.heights[0] : undefined;
  const heights = new Set<number>(was === undefined ? [] : [was]);
  for (const b of near) {
    for (let k = 0; k < 10; k++) {
      heights.add(b.y - CLEAR - 1 - k * TIGHT);
      heights.add(b.y + b.height + CLEAR + 1 + k * TIGHT);
    }
  }
  const away = (y: number) => Math.abs(left.y - y) + Math.abs(right.y - y);
  let best: { pass: Pass; cost: number } | null = null;
  for (const y of [...heights].sort((a, b) => away(a) - away(b) || a - b)) {
    if (y < low || y > high) continue;
    const least = away(y) - (y === was ? TRACK : 0);
    if (best && least >= best.cost) continue;
    const [off] = roomToTurn({ left, right: { x: right.x, y } }, near);
    const back = roomToTurn({ left: { x: left.x, y }, right }, near).pop();
    if (!off || !back || back[0] <= off[1]) continue;
    const cost = least + crowding(y, off[0], back[1], levels);
    if (!best || cost < best.cost) best = { pass: { heights: [y], rooms: [off, back] }, cost };
  }
  return best?.pass ?? null;
}

/**
 * A way that's been found around the shapes (points, left to right) as one
 * past them, each stretch of it moved beside whichever others are there.
 * Null for one that doesn't go steadily across.
 */
export function passAlong(
  route: ReadonlyArray<readonly [number, number]>,
  boxes: Box[],
  levels: readonly Level[],
): Pass | null {
  // (along, across, along, …: a point at each corner)
  if (route.length < 6 || route.length % 2 !== 0) return null;
  for (let k = 0; k < route.length - 1; k += 2) {
    if (Math.abs(route[k][1] - route[k + 1][1]) > 0.5 || route[k + 1][0] <= route[k][0])
      return null;
  }
  const stretches = route.length / 2;
  const heights: number[] = [];
  const last = { x: route[route.length - 1][0], y: route[route.length - 1][1] };
  /** Where it may turn from one height to the next, near where it does. */
  const roomAt = (k: number, y: number, next: number): [number, number] | null => {
    const x = route[k * 2 + 1][0];
    const run = {
      left: { x: route[k * 2][0], y },
      right: { x: route[k * 2 + 3][0], y: next },
    };
    return roomToTurn(run, boxes).find(([a, b]) => x > a - 2 && x < b + 2) ?? null;
  };
  let y = route[0][1];
  const rooms: Array<[number, number]> = [];
  for (let k = 1; k < stretches; k++) {
    const wanted = k === stretches - 1 ? last.y : route[k * 2][1];
    let best: { height: number; room: [number, number]; cost: number } | null = null;
    for (const off of k === stretches - 1 ? [0] : [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5]) {
      const height = wanted + off * TIGHT;
      const room = roomAt(k - 1, y, height);
      if (!room || (k < stretches - 1 && !roomAt(k, height, route[(k + 1) * 2][1]))) continue;
      const [from, to] = [route[k * 2][0], route[k * 2 + 1][0]];
      const cost = Math.abs(off) + (k === stretches - 1 ? 0 : crowding(height, from, to, levels));
      if (!best || cost < best.cost) best = { height, room, cost };
    }
    if (!best) return null;
    rooms.push(best.room);
    y = best.height;
    if (k < stretches - 1) heights.push(best.height);
  }
  return { heights, rooms };
}

const spanOf = ({ left, right }: Run): [number, number] =>
  left.y < right.y ? [left.y, right.y] : [right.y, left.y];

const meet = (a: Run, b: Run) => {
  const [p, q] = [spanOf(a), spanOf(b)];
  return p[0] < q[1] + NEAR && q[0] < p[1] + NEAR;
};

/** How often two runs cross (or run into each other) when `a` turns left of where `b` does. */
function crossings(a: Run, b: Run): number {
  const within = (y: number, [low, high]: [number, number]) => y > low - 1 && y < high + 1;
  // a's last stretch goes past where b turns; b's first past where a does
  return (within(a.right.y, spanOf(b)) ? 1 : 0) + (within(b.left.y, spanOf(a)) ? 1 : 0);
}

/**
 * Where each run turns (its x), so those sharing a gap between columns run
 * side by side, each in a lane of its own, ordered so as few as possible
 * cross. Null for one that goes straight, or that has no way across with one
 * turn (shapes in between: it goes around them).
 */
export function lanesFor(runs: Run[], boxesOf: (index: number) => Box[]): Array<number | null> {
  const turns: Array<number | null> = runs.map(() => null);
  const taken: Array<{ index: number; room: [number, number] }> = [];
  runs.forEach((run, index) => {
    if (Math.abs(run.left.y - run.right.y) < 1) return;
    const rooms = roomToTurn(run, boxesOf(index));
    if (rooms.length === 0) return;
    // The gap with fewest lines in it already, then the widest
    const busy = (room: [number, number]) =>
      taken.filter((t) => overlap(t.room, room) > 0 && meet(runs[t.index], run)).length;
    const [room] = rooms
      .map((r) => ({ r, busy: busy(r) }))
      .sort((a, b) => a.busy - b.busy || b.r[1] - b.r[0] - (a.r[1] - a.r[0]))
      .map(({ r }) => r);
    taken.push({ index, room });
  });

  // Those in one gap, together
  const gaps: Array<{ room: [number, number]; members: number[] }> = [];
  for (const { index, room } of taken) {
    const gap = gaps.find((g) => overlap(g.room, room) >= Math.min(LANE * 2, width(room) * 0.6));
    if (gap) {
      gap.room = [Math.max(gap.room[0], room[0]), Math.min(gap.room[1], room[1])];
      gap.members.push(index);
    } else gaps.push({ room: [...room], members: [index] });
  }
  for (const { room, members } of gaps) {
    const order = inOrder(members, runs);
    // How many lanes come before each, and after it, among those it's beside
    const before = new Map<number, number>();
    const after = new Map<number, number>();
    order.forEach((m, k) => {
      const others = order.slice(0, k).filter((o) => meet(runs[o], runs[m]));
      before.set(m, Math.max(0, ...others.map((o) => before.get(o)! + 1)));
    });
    for (let k = order.length - 1; k >= 0; k--) {
      const others = order.slice(k + 1).filter((o) => meet(runs[o], runs[order[k]]));
      after.set(order[k], Math.max(0, ...others.map((o) => after.get(o)! + 1)));
    }
    const lanes = Math.max(...order.map((m) => before.get(m)! + after.get(m)! + 1));
    const apart = Math.min(LANE, width(room) / (lanes + 1));
    // In the middle of the gap, or of what labels beside where they turn leave of it
    const needed = (side: 'left' | 'right') =>
      Math.max(0, ...members.map((m) => (runs[m].label?.on === side ? runs[m].label.needs : 0)));
    const [from, to] = [room[0] + needed('left'), room[1] - needed('right')];
    const half = Math.min(width(room) / 2, ((lanes + 1) * apart) / 2);
    const middle = Math.min(room[1] - half, Math.max(room[0] + half, (from + to) / 2));
    for (const m of order) {
      turns[m] = middle + ((before.get(m)! - after.get(m)!) / 2) * apart;
    }
    separate(order, runs, turns, Math.min(8, apart), room);
  }
  return turns;
}

const width = ([a, b]: [number, number]) => b - a;
const overlap = (a: [number, number], b: [number, number]) =>
  Math.min(a[1], b[1]) - Math.max(a[0], b[0]);

/**
 * Left to right as they cross least. Most pairs either don't mind or want to
 * be one way round, so next is always one that nobody left wants before it
 * (or, where they go round in circles, the one with most to gain); then each
 * moves to wherever along the row it crosses fewest.
 */
function inOrder(members: number[], runs: Run[]): number[] {
  const start = [...members].sort(
    (a, b) => runs[a].left.y - runs[b].left.y || runs[a].right.y - runs[b].right.y,
  );
  const n = start.length;
  // worse[p][q]: how many more crossings with p left of q than the other way round
  const worse = start.map((a) =>
    start.map((b) => (a === b ? 0 : crossings(runs[a], runs[b]) - crossings(runs[b], runs[a]))),
  );
  const order: number[] = [];
  const left = new Set(start.keys());
  // What going before all that are left costs each, and what it saves
  const costs = worse.map((row) => row.reduce((sum, w) => sum + Math.max(0, w), 0));
  const saves = worse.map((row) => row.reduce((sum, w) => sum + Math.max(0, -w), 0));
  while (left.size > 0) {
    let next = -1;
    for (const p of left) {
      if (costs[p] === 0) {
        next = p;
        break;
      }
      if (next < 0 || saves[p] - costs[p] > saves[next] - costs[next]) next = p;
    }
    order.push(next);
    left.delete(next);
    for (const p of left) {
      costs[p] -= Math.max(0, worse[p][next]);
      saves[p] -= Math.max(0, -worse[p][next]);
    }
  }
  for (let pass = 0; pass < 4; pass++) {
    let changed = false;
    for (let p = 0; p < n; p++) {
      const at = order.indexOf(p);
      let [cost, best, to] = [0, 0, at];
      // Moved left past each before it, then right past each after it
      for (let k = at - 1; k >= 0; k--) {
        cost += worse[p][order[k]];
        if (cost < best) [best, to] = [cost, k];
      }
      cost = 0;
      for (let k = at + 1; k < n; k++) {
        cost -= worse[p][order[k]];
        if (cost < best) [best, to] = [cost, k];
      }
      if (to === at) continue;
      order.splice(at, 1);
      order.splice(to, 0, p);
      changed = true;
    }
    if (!changed) break;
  }
  return order.map((p) => start[p]);
}

/** Two beside each other that came to the same place after all: moved apart, in their order. */
function separate(
  order: number[],
  runs: Run[],
  turns: Array<number | null>,
  apart: number,
  [from, to]: [number, number],
): void {
  order.forEach((m, k) => {
    for (const o of order.slice(0, k)) {
      if (meet(runs[o], runs[m]) && turns[m]! < turns[o]! + apart) turns[m] = turns[o]! + apart;
    }
    turns[m] = Math.min(to, Math.max(from, turns[m]!));
  });
}
