import type { TrackBinding } from '@mavisdraw/types';
import {
  anchorPoint,
  isSideOf,
  openSides,
  routeElbow,
  sideMidpoint,
  sideOfBoth,
  trackAnchor,
  type ConnectionSide,
  type Grid,
} from '@mavisdraw/math';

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
}

/** Two shapes to join; at a table's row or column (`fromTrack`, `toTrack`), or as wholes. */
export interface LaidConnector {
  from: string;
  to: string;
  fromTrack?: TrackBinding;
  toTrack?: TrackBinding;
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

/**
 * Where each connector between laid-out shapes attaches for right-angle
 * (elbow) routing: the sides of its two shapes that face each other (or the
 * next, when something stands right against one of those), and,
 * where several connectors share a side, a fixed point along it for each
 * (spread over its middle, in the order of where they go) so they don't
 * share a stub or stack their labels. One alone on a side has no fixed
 * point: it meets the middle, as the editor glues it. One at a table's row
 * or column is there. Used by the import layout and by the editor's Tidy up.
 */
export function rightAngleEnds(
  boxes: LaidBox[],
  connectors: LaidConnector[],
): Array<{
  fromSide: ConnectionSide;
  toSide: ConnectionSide;
  startAnchor?: [number, number];
  endAnchor?: [number, number];
}> {
  const byId = new Map(boxes.map((b) => [b.id, b] as const));
  const centre = (b: LaidBox) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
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
  const sides = connectors.map((c) => {
    const from = byId.get(c.from)!;
    const to = byId.get(c.to)!;
    const [leaving, arriving] = openSides(from, to, boxes);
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
  const onSide = new Map<string, Array<{ index: number; end: 'start' | 'end'; toward: Point }>>();
  connectors.forEach((c, index) => {
    const from = byId.get(c.from)!;
    const to = byId.get(c.to)!;
    // Where each end's route really comes from: past its first turn (a
    // route around something in the way can come from the other side)
    const { fromSide, toSide, startAnchor, endAnchor } = sides[index];
    const others = boxes.filter((b) => b.id !== from.id && b.id !== to.id);
    const route = routeElbow(
      startAnchor ? anchorPoint(from, startAnchor, 0) : sideMidpoint(from, fromSide),
      endAnchor ? anchorPoint(to, endAnchor, 0) : sideMidpoint(to, toSide),
      from,
      to,
      others,
    );
    const approach = (points: [number, number][], side: ConnectionSide, fallback: Point) => {
      const across = side === 'top' || side === 'bottom';
      const [x0, y0] = points[0];
      const turn = points.find(([x, y]) =>
        across ? Math.abs(x - x0) > 0.5 : Math.abs(y - y0) > 0.5,
      );
      return turn ? { x: turn[0], y: turn[1] } : fallback;
    };
    const starts = approach(route, fromSide, centre(to));
    const ends = approach([...route].reverse(), toSide, centre(from));
    for (const [shape, side, end, toward, at] of [
      [from, fromSide, 'start', starts, startAnchor],
      [to, toSide, 'end', ends, endAnchor],
    ] as const) {
      if (at) continue;
      const key = `${shape.id}\u0000${side}`;
      onSide.set(key, [...(onSide.get(key) ?? []), { index, end, toward }]);
    }
  });
  const result = sides.map((s) => ({ ...s }) as ReturnType<typeof rightAngleEnds>[number]);
  for (const [key, list] of onSide) {
    if (list.length < 2) continue;
    const side = key.slice(key.indexOf('\u0000') + 1) as ConnectionSide;
    const across = side === 'top' || side === 'bottom';
    list.sort((p, q) => (across ? p.toward.x - q.toward.x : p.toward.y - q.toward.y));
    list.forEach((entry, k) => {
      // Kept off the corners: spread over the middle of the side
      const f = 0.2 + (0.6 * (k + 1)) / (list.length + 1);
      const anchor: [number, number] =
        side === 'top' ? [f, 0] : side === 'bottom' ? [f, 1] : side === 'left' ? [0, f] : [1, f];
      if (entry.end === 'start') result[entry.index].startAnchor = anchor;
      else result[entry.index].endAnchor = anchor;
    });
  }
  return result;
}
