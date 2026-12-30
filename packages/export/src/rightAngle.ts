import type { MavisElement, TrackBinding } from '@mavisdraw/types';
import {
  anchorPoint,
  getConnectionSide,
  isSideOf,
  openSides,
  routeElbow,
  sideMidpoint,
  sideOfBoth,
  trackAnchor,
  type ConnectionSide,
  type Grid,
} from '@mavisdraw/math';
import {
  lanesFor,
  passAlong,
  passFor,
  wayAcross,
  type Level,
  type Pass,
  type Run,
} from './channels.js';
import { anchorOnOutline, isBoxShaped } from './shapeOutline.js';

interface Point {
  x: number;
  y: number;
}

/** A shape's box, with its id (what right-angle routing needs to know of it). */
export interface LaidBox {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** A table's rows, columns and cells: connectors can be at one of them. */
  table?: Grid;
  /** What's drawn there (a diamond, a drum), wherever it is now: connectors end on that. */
  shape?: MavisElement;
}

/** Two shapes to join; at a table's row or column (`fromTrack`, `toTrack`), or as wholes. */
export interface LaidConnector {
  from: string;
  to: string;
  fromTrack?: TrackBinding;
  toTrack?: TrackBinding;
  /** How much room its label takes, when it has one: with a little line each side of it. */
  label?: { width: number; height: number };
}

/** Where a connector's end at a row or column of a table is: on the side of it that's nearer the other shape. */
function trackEnd(
  box: LaidBox,
  track: TrackBinding | undefined,
  facing: ConnectionSide,
  other: LaidBox,
): { side: ConnectionSide; anchor?: [number, number] } {
  if (!track || !box.table) return { side: facing };
  const before =
    track.axis === 'row'
      ? other.x + other.width / 2 < box.x + box.width / 2
      : other.y + other.height / 2 < box.y + box.height / 2;
  const [low, high]: ConnectionSide[] =
    track.axis === 'row' ? ['left', 'right'] : ['top', 'bottom'];
  const side = isSideOf(track, facing) ? facing : before ? low : high;
  const anchor = trackAnchor(box.table, track, side);
  return anchor ? { side, anchor } : { side: facing };
}

/** The way a layout goes: across (left to right, or back), or down (or up). */
export type Flow = 'LR' | 'RL' | 'TB' | 'BT';

/** Where a connector between laid-out shapes attaches, and where it turns. */
export interface RightAngle {
  fromSide: ConnectionSide;
  toSide: ConnectionSide;
  startAnchor?: [number, number];
  endAnchor?: [number, number];
  /** Where along it it turns, in its lanes beside the others (see the connector's `elbowTurns`). */
  turns?: number[];
  /** From a shape to itself: its ends stay right there, whatever's near (the binding's `fixed`). */
  loop?: true;
}

const OPPOSITE: Record<ConnectionSide, ConnectionSide> = {
  left: 'right',
  right: 'left',
  top: 'bottom',
  bottom: 'top',
};
/** This much between two shapes along the flow is room to turn in. */
const ROOM = 40;
/** What a lane keeps from the end of its gap (as `lanesFor` has it). */
const EDGE = 10;
/** The sides a connector from a shape to itself may be on: its label has most room below. */
const LOOP_SIDES: ConnectionSide[] = ['bottom', 'top', 'right', 'left'];
/** Between where one leaves and comes back, as far as the shape's side allows. */
const LOOP = 70;
/** Between the ends of several on one side, where it's long enough. */
const SPREAD = 30;
/** On a side shorter than this (a start or end sign's) they'd be a tangle: they meet instead. */
const SMALL = 40;
/** An end that's moved so its connector goes straight stays this far from a corner… */
const CORNER = 0.12;
/** …and from the next connector on its side. */
const BESIDE = 18;

/**
 * Where each connector between laid-out shapes attaches for right-angle
 * (elbow) routing. With a `flow` it leaves and arrives along it, wherever
 * there's room between the two (out of the right, into the left): columns of
 * shapes with the lines in the gaps between them. Otherwise by the sides of
 * its two shapes that face each other (or the next, when something stands
 * right against one of those). Where several connectors share a side, each
 * has a fixed point along it (spread over its middle, in the order of where
 * they go) so they don't share a stub or stack their labels; one that nearly
 * lines up with its other end is moved to go straight. One alone in the
 * middle of the side it would be glued to anyway has no fixed point. One at a
 * table's row or column is there. Those that turn in one gap each get a lane
 * (`turn`). One from a shape to itself leaves and comes back on the side
 * with fewest others. Used by the import layout and by the editor's Tidy up.
 */
export function rightAngleEnds(
  boxes: LaidBox[],
  connectors: LaidConnector[],
  flow?: Flow,
): RightAngle[] {
  const byId = new Map(boxes.map((b) => [b.id, b] as const));
  const centre = (b: LaidBox) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
  const across = flow !== 'TB' && flow !== 'BT';
  /** The side of a table that fewer of its connectors to others leave from. */
  const freeSide = (id: string, axis: 'row' | 'column'): ConnectionSide => {
    const table = centre(byId.get(id)!);
    let after = 0;
    for (const { from, to } of connectors) {
      if (from === to || (from !== id && to !== id)) continue;
      const other = centre(byId.get(from === id ? to : from)!);
      after += Math.sign(axis === 'row' ? other.x - table.x : other.y - table.y);
    }
    if (axis === 'row') return after > 0 ? 'left' : 'right';
    return after > 0 ? 'top' : 'bottom';
  };
  /** Along the flow, when there's room between the two to turn in. */
  const alongFlow = (a: LaidBox, b: LaidBox): [ConnectionSide, ConnectionSide] | null => {
    if (!flow) return null;
    const [after, before] = across
      ? [b.x - (a.x + a.width), a.x - (b.x + b.width)]
      : [b.y - (a.y + a.height), a.y - (b.y + b.height)];
    if (after >= ROOM) return across ? ['right', 'left'] : ['bottom', 'top'];
    if (before >= ROOM) return across ? ['left', 'right'] : ['top', 'bottom'];
    return null;
  };
  const sides = connectors.map((c): RightAngle => {
    const from = byId.get(c.from)!;
    const to = byId.get(c.to)!;
    const [leaving, arriving] = alongFlow(from, to) ?? openSides(from, to, boxes);
    let start = trackEnd(from, c.fromTrack, leaving, to);
    let end = trackEnd(to, c.toTrack, arriving, from);
    // Between rows of tables above each other (or of one), on the same side of both
    const axis = c.fromTrack?.axis;
    if (axis && c.toTrack?.axis === axis && start.anchor && end.anchor) {
      const side = from === to ? freeSide(c.from, axis) : sideOfBoth(from, to, axis);
      if (side) {
        start = trackEnd(from, c.fromTrack, side, to);
        end = trackEnd(to, c.toTrack, side, from);
      }
    }
    return {
      fromSide: start.side,
      toSide: end.side,
      ...(start.anchor && { startAnchor: start.anchor }),
      ...(end.anchor && { endAnchor: end.anchor }),
    };
  });

  const anchorAt = (side: ConnectionSide, f: number): [number, number] =>
    side === 'top' ? [f, 0] : side === 'bottom' ? [f, 1] : side === 'left' ? [0, f] : [1, f];
  /** What's drawn in a box, where it's laid out. */
  const drawnIn = ({ shape, x, y, width, height }: LaidBox) =>
    shape && ({ ...shape, x, y, width, height } as MavisElement);
  /** How near a corner connectors come on a side: where it slopes off (a diamond's), not past it. */
  const cornerOf = (box: LaidBox, side: ConnectionSide): number => {
    const shape = drawnIn(box);
    if (!shape || isBoxShaped(shape)) return CORNER;
    const isThere = (f: number) => {
      const { x, y } = anchorOnOutline(shape, anchorAt(side, f), 0);
      return getConnectionSide(x, y, box.x, box.y, box.width, box.height) === side;
    };
    return [CORNER, 0.16, 0.2, 0.24].find((f) => isThere(f) && isThere(1 - f)) ?? 0.28;
  };
  /** Where an end is, on its shape's side. */
  const pointOf = (index: number, end: 'start' | 'end', result: RightAngle): Point => {
    const box = byId.get(end === 'start' ? connectors[index].from : connectors[index].to)!;
    const anchor = end === 'start' ? result.startAnchor : result.endAnchor;
    const side = end === 'start' ? result.fromSide : result.toSide;
    const shape = drawnIn(box);
    if (shape) return anchorOnOutline(shape, anchor ?? anchorAt(side, 0.5), 0);
    const [x, y] = anchor ? anchorPoint(box, anchor, 0) : sideMidpoint(box, side);
    return { x, y };
  };
  const isStraightOver = (r: RightAngle) => OPPOSITE[r.fromSide] === r.toSide;
  const horizontal = (side: ConnectionSide) => side === 'left' || side === 'right';

  /** A connector between facing sides, left to right (one going down: turned over). */
  const runOf = (index: number, result: RightAngle): Run & { backwards: boolean } => {
    const turned = (p: Point): Point => (horizontal(result.fromSide) ? p : { x: p.y, y: p.x });
    const a = turned(pointOf(index, 'start', result));
    const b = turned(pointOf(index, 'end', result));
    return a.x <= b.x
      ? { left: a, right: b, backwards: false }
      : { left: b, right: a, backwards: true };
  };
  const turnedOver = (b: LaidBox): LaidBox => ({
    ...b,
    x: b.y,
    y: b.x,
    width: b.height,
    height: b.width,
  });
  /** The way the editor would find between its ends, as if it went across, left to right. */
  const wayRound = (index: number, run: Run, way: 'y' | 'x', others: LaidBox[]) => {
    const { from, to } = connectors[index];
    const [a, b] = [byId.get(from)!, byId.get(to)!].map((x) => (way === 'y' ? x : turnedOver(x)));
    const [left, right] = a.x <= b.x ? [a, b] : [b, a];
    return routeElbow([run.left.x, run.left.y], [run.right.x, run.right.y], left, right, others);
  };
  /**
   * The way past what's between them for those that can't go across with one
   * turn, each beside the others (the shortest first).
   */
  const passes = (of: RightAngle[], before?: Map<number, Pass>): Map<number, Pass> => {
    const result = new Map<number, Pass>();
    if (!flow) return result;
    for (const way of ['y', 'x'] as const) {
      const all = way === 'y' ? boxes : boxes.map(turnedOver);
      const levels: Level[] = [];
      const blocked: Array<{ index: number; run: Run; others: LaidBox[] }> = [];
      connectors.forEach(({ from, to }, index) => {
        if (from === to || !isStraightOver(of[index])) return;
        if (horizontal(of[index].fromSide) !== (way === 'y')) return;
        const run = runOf(index, of[index]);
        const others = all.filter((b) => b.id !== from && b.id !== to);
        const room = wayAcross(run, others);
        if (!room) blocked.push({ index, run, others });
        const { left, right } = run;
        levels.push({ y: left.y, from: left.x, to: room?.[1] ?? left.x + ROOM });
        levels.push({ y: right.y, from: room?.[0] ?? right.x - ROOM, to: right.x });
      });
      const length = ({ run: { left, right } }: { run: Run }) =>
        right.x - left.x + Math.abs(right.y - left.y);
      for (const { index, run, others } of blocked.sort((a, b) => length(a) - length(b))) {
        const pass =
          passFor(run, others, levels, before?.get(index)) ??
          passAlong(wayRound(index, run, way, others), others, levels);
        if (!pass) continue;
        result.set(index, pass);
        pass.heights.forEach((y, k) => {
          levels.push({ y, from: pass.rooms[k][0], to: pass.rooms[k + 1][1] });
        });
      }
    }
    return result;
  };
  const planned = passes(sides);

  const goesAcross = (index: number, others: LaidBox[]) =>
    wayAcross(
      runOf(index, sides[index]),
      horizontal(sides[index].fromSide) ? others : others.map(turnedOver),
    ) !== null;

  /** From a shape to itself, as a whole (not from one row of a table to another). */
  const isLoop = ({ from, to, fromTrack, toTrack }: LaidConnector) =>
    from === to && !(fromTrack && toTrack);

  type SideEnd = { index: number; end: 'start' | 'end'; toward: Point };
  const onSide = new Map<string, SideEnd[]>();
  /** The sides of each shape that connectors to others are on. */
  const taken = new Map<string, ConnectionSide[]>();
  const take = (id: string, side: ConnectionSide) =>
    taken.set(id, [...(taken.get(id) ?? []), side]);
  connectors.forEach((c, index) => {
    if (isLoop(c)) return;
    const from = byId.get(c.from)!;
    const to = byId.get(c.to)!;
    take(from.id, sides[index].fromSide);
    take(to.id, sides[index].toSide);
    const { fromSide, toSide, startAnchor, endAnchor } = sides[index];
    let starts = centre(to);
    let ends = centre(from);
    const others = boxes.filter((b) => b.id !== from.id && b.id !== to.id);
    const pass = planned.get(index);
    if (pass) {
      // (each end toward where it goes past what's in between)
      const { backwards } = runOf(index, sides[index]);
      const [first, final] = [pass.heights[0], pass.heights[pass.heights.length - 1]];
      const [off, back] = backwards ? [final, first] : [first, final];
      [starts, ends] = [
        { x: off, y: off },
        { x: back, y: back },
      ];
    } else if (
      !flow ||
      from === to ||
      !isStraightOver(sides[index]) ||
      !goesAcross(index, others)
    ) {
      // Where each end's route really comes from: past its first turn (a
      // route around something in the way can come from the other side)
      const route = routeElbow(
        startAnchor ? anchorPoint(from, startAnchor, 0) : sideMidpoint(from, fromSide),
        endAnchor ? anchorPoint(to, endAnchor, 0) : sideMidpoint(to, toSide),
        from,
        to,
        others,
      );
      const approach = (points: [number, number][], side: ConnectionSide, fallback: Point) => {
        const [x0, y0] = points[0];
        const turn = points.find(([x, y]) =>
          horizontal(side) ? Math.abs(y - y0) > 0.5 : Math.abs(x - x0) > 0.5,
        );
        return turn ? { x: turn[0], y: turn[1] } : fallback;
      };
      starts = approach(route, fromSide, starts);
      ends = approach([...route].reverse(), toSide, ends);
    }
    for (const [shape, side, end, toward, at] of [
      [from, fromSide, 'start', starts, startAnchor],
      [to, toSide, 'end', ends, endAnchor],
    ] as const) {
      if (at) continue;
      const key = `${shape.id}\u0000${side}`;
      onSide.set(key, [...(onSide.get(key) ?? []), { index, end, toward }]);
    }
  });
  const result = sides.map((s, index): RightAngle => {
    const { from, label } = connectors[index];
    if (!isLoop(connectors[index])) return { ...s };
    const others = (side: ConnectionSide) => (taken.get(from) ?? []).filter((t) => t === side);
    const side = LOOP_SIDES.reduce((best, x) =>
      others(x).length < others(best).length ? x : best,
    );
    take(from, side);
    const { width, height } = byId.get(from)!;
    const [size, words] = horizontal(side) ? [height, 0] : [width, label?.width ?? 0];
    const half = Math.min(0.4, Math.max(LOOP, words) / 2 / Math.max(1, size));
    return {
      fromSide: side,
      toSide: side,
      startAnchor: anchorAt(side, 0.5 - half),
      endAnchor: anchorAt(side, 0.5 + half),
      loop: true,
    };
  });
  /** Every end that shares a side with others, or that could: where it is along it. */
  const placed = new Map<string, { list: SideEnd[]; at: number[] }>();
  for (const [key, list] of onSide) {
    const side = key.slice(key.indexOf('\u0000') + 1) as ConnectionSide;
    list.sort((p, q) => (horizontal(side) ? p.toward.y - q.toward.y : p.toward.x - q.toward.x));
    // Kept off the corners: spread about the middle of the side, far enough
    // apart to tell them (and their labels) from each other where there's room
    const box = byId.get(key.slice(0, key.indexOf('\u0000')))!;
    const size = Math.max(1, horizontal(side) ? box.height : box.width);
    const meet = size < SMALL && list.every((e) => e.end === list[0].end);
    const apart = meet
      ? 0
      : Math.min(SPREAD / size, (1 - 2 * cornerOf(box, side)) / Math.max(1, list.length - 1));
    const at = list.map((_, k) => 0.5 + (k - (list.length - 1) / 2) * apart);
    placed.set(key, { list, at });
    if (list.length < 2) continue;
    list.forEach((entry, k) => {
      if (entry.end === 'start') result[entry.index].startAnchor = anchorAt(side, at[k]);
      else result[entry.index].endAnchor = anchorAt(side, at[k]);
    });
  }
  if (!flow) return result;

  // ── Along the flow: straight where they nearly are, and the rest in lanes
  const settled = new Set<string>();
  /** Moves an end along its side to `to` (an x or y), when nothing's there. */
  const slide = (index: number, end: 'start' | 'end', to: number, move: boolean): boolean => {
    const id = end === 'start' ? connectors[index].from : connectors[index].to;
    const side = end === 'start' ? result[index].fromSide : result[index].toSide;
    const entry = placed.get(`${id}\u0000${side}`);
    const k = entry?.list.findIndex((e) => e.index === index && e.end === end) ?? -1;
    if (!entry || k < 0 || settled.has(`${index} ${end}`)) return false;
    const box = byId.get(id)!;
    const [origin, size] = horizontal(side) ? [box.y, box.height] : [box.x, box.width];
    const f = (to - origin) / size;
    const room = BESIDE / size;
    const corner = cornerOf(box, side);
    const from = k > 0 ? entry.at[k - 1] + room : corner;
    const until = k < entry.at.length - 1 ? entry.at[k + 1] - room : 1 - corner;
    if (f < from || f > until) return false;
    if (!move) return true;
    entry.at[k] = f;
    if (end === 'start') result[index].startAnchor = anchorAt(side, f);
    else result[index].endAnchor = anchorAt(side, f);
    return true;
  };
  const isTracked = (index: number) => {
    const { fromTrack, toTrack } = connectors[index];
    return {
      start: !!(fromTrack && sides[index].startAnchor),
      end: !!(toTrack && sides[index].endAnchor),
    };
  };
  const axisOf = (index: number) => (horizontal(result[index].fromSide) ? 'y' : 'x');
  connectors.forEach((c, index) => {
    if (c.from === c.to || !isStraightOver(result[index])) return;
    const axis = axisOf(index);
    const [a, b] = [pointOf(index, 'start', result[index]), pointOf(index, 'end', result[index])];
    const clear = !boxes.some(
      (o) => o.id !== c.from && o.id !== c.to && crossesLine(o, a, b, axis),
    );
    if (!clear) return;
    if (Math.abs(a[axis] - b[axis]) >= 0.5) {
      const tracked = isTracked(index);
      const middle = (a[axis] + b[axis]) / 2;
      if (!tracked.end && slide(index, 'end', a[axis], false)) slide(index, 'end', a[axis], true);
      else if (!tracked.start && slide(index, 'start', b[axis], false))
        slide(index, 'start', b[axis], true);
      else if (
        !tracked.start &&
        !tracked.end &&
        slide(index, 'start', middle, false) &&
        slide(index, 'end', middle, false)
      ) {
        slide(index, 'start', middle, true);
        slide(index, 'end', middle, true);
      } else return;
    }
    settled.add(`${index} start`);
    settled.add(`${index} end`);
  });

  // One alone in the middle keeps a fixed point where the editor would glue it elsewhere
  connectors.forEach((c, index) => {
    const r = result[index];
    if (r.loop) return;
    const [leaving, arriving] = openSides(byId.get(c.from)!, byId.get(c.to)!, boxes);
    if (!r.startAnchor && r.fromSide !== leaving) r.startAnchor = anchorAt(r.fromSide, 0.5);
    if (!r.endAnchor && r.toSide !== arriving) r.endAnchor = anchorAt(r.toSide, 0.5);
  });

  const joinedTo = new Map<string, number>();
  for (const { from, to } of connectors) {
    for (const id of new Set([from, to])) joinedTo.set(id, (joinedTo.get(id) ?? 0) + 1);
  }
  const past = passes(result, planned);
  // (worked out as if everything went across: down is the same, turned over)
  for (const way of ['y', 'x'] as const) {
    const all = way === 'y' ? boxes : boxes.map(turnedOver);
    const mine = connectors
      .map((_, index) => index)
      .filter(
        (index) =>
          connectors[index].from !== connectors[index].to &&
          isStraightOver(result[index]) &&
          axisOf(index) === way,
      );
    // (one that goes past something turns twice or more: as that many, end to end)
    const parts = mine.flatMap((index): Array<{ index: number; run: Run }> => {
      const run = runOf(index, result[index]);
      const { from, to, label } = connectors[index];
      // (Its label is by whichever end has fewer connectors: see elbowLabelPoint)
      const byEnd = joinedTo.get(from)! - joinedTo.get(to)!;
      const on = byEnd > 0 === run.backwards ? 'left' : 'right';
      const needs = (way === 'y' ? label?.width : label?.height) ?? 0;
      const labelled = (side: 'left' | 'right') =>
        label && byEnd !== 0 && on === side ? { label: { on, needs } as const } : {};
      const { left, right } = run;
      const pass = past.get(index);
      if (!pass) return [{ index, run: { left, right, ...labelled(on) } }];
      const heights = [left.y, ...pass.heights, right.y];
      return pass.rooms.map(([start, end], k) => {
        const [isFirst, isLast] = [k === 0, k === pass.rooms.length - 1];
        return {
          index,
          run: {
            left: isFirst ? left : { x: start - EDGE, y: heights[k] },
            right: isLast ? right : { x: end + EDGE, y: heights[k + 1] },
            ...(isFirst ? labelled('left') : isLast ? labelled('right') : {}),
          },
        };
      });
    });
    const turns = lanesFor(
      parts.map((p) => p.run),
      (k) => {
        const { from, to } = connectors[parts[k].index];
        return all.filter((b) => b.id !== from && b.id !== to);
      },
    );
    for (const index of mine) {
      const at = parts.flatMap((p, k) => (p.index === index ? [turns[k]] : []));
      const { left, right, backwards } = runOf(index, result[index]);
      const along = (x: number) => {
        const f = (x - left.x) / (right.x - left.x);
        return Math.round((backwards ? 1 - f : f) * 1000) / 1000;
      };
      const pass = past.get(index);
      if (!pass) {
        if (at[0] !== null) result[index].turns = [along(at[0])];
        continue;
      }
      // (where two heights are the same, it turns nowhere in particular)
      const turnsAt = pass.rooms.map(([start], k) => along(at[k] ?? start));
      const asides = pass.heights.map((y) => Math.round(y - (left.y + right.y) / 2));
      const inTurn = turnsAt.flatMap((t, k) => (k < asides.length ? [t, asides[k]] : [t]));
      result[index].turns = backwards ? inTurn.reverse() : inTurn;
    }
  }
  return result;
}

/** Whether a box is in the way of a straight line between two points that are nearly level. */
function crossesLine(b: LaidBox, p: Point, q: Point, level: 'x' | 'y'): boolean {
  const [low, high] = [Math.min(p[level], q[level]) - 6, Math.max(p[level], q[level]) + 6];
  const along = level === 'y' ? 'x' : 'y';
  const [from, to] = [Math.min(p[along], q[along]), Math.max(p[along], q[along])];
  const size = { x: b.width, y: b.height };
  return (
    b[level] < high &&
    b[level] + size[level] > low &&
    b[along] < to &&
    b[along] + size[along] > from
  );
}
