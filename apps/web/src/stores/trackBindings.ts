import type { ConnectorBinding, LinearElement, MavisElement, Point } from '@mavisdraw/types';
import {
  anchorSide,
  isSideOf,
  isTable,
  sideOfBoth,
  trackAnchor,
  type TableSide,
} from '@mavisdraw/math';
import { turnAbout } from './shapeOutline';

/**
 * Connector ends at a table's row or column: where on the table that is now.
 * The table may have changed since (rows came, went or moved), and an end in
 * the middle of a row is on whichever side what it's joined to is.
 */

/** Whether an end is somewhere its connector may move it from: in the middle of a row or column. */
export const inMiddle = (binding: ConnectorBinding) => binding.track?.along === 0.5;

/** The side of a table an end at a row (or column) is on, with its connector going `toward`. */
function sideFor(table: MavisElement, binding: ConnectorBinding, toward: Point): TableSide {
  const { track, anchor, fixed } = binding;
  const p = turnAbout(table, toward, true);
  const row = track!.axis === 'row';
  const [low, high]: TableSide[] = row ? ['left', 'right'] : ['top', 'bottom'];
  const [at, start, size] = row ? [p.x, table.x, table.width] : [p.y, table.y, table.height];
  const was = anchor && anchorSide(anchor);
  if (!was || !isSideOf(track!, was)) return at < start + size / 2 ? low : high;
  if (fixed || !inMiddle(binding)) return was;
  // Past the table's other side: it's on that one now
  if (was === high && at < start) return low;
  if (was === low && at > start + size) return high;
  return was;
}

/** An end's attachment, where its row or column is now; to the table as a whole once that's gone. */
export function followedBinding(
  shape: MavisElement | undefined,
  binding: ConnectorBinding,
  toward: Point,
): ConnectorBinding {
  const { track } = binding;
  if (!track || !shape || shape.isDeleted || !isTable(shape)) return binding;
  const anchor = trackAnchor(shape, track, sideFor(shape, binding, toward));
  if (!anchor) return { elementId: binding.elementId, gap: binding.gap };
  const { anchor: was } = binding;
  return was && was[0] === anchor[0] && was[1] === anchor[1] ? binding : { ...binding, anchor };
}

/**
 * The one side both ends of a connector between rows are on when their tables
 * are above each other: from the right of one to the left of the other, it
 * would go around both (`sideOfBoth`). Null when they're fine as they are.
 */
export function sharedSide(
  elements: ReadonlyMap<string, MavisElement>,
  start: ConnectorBinding | null,
  end: ConnectorBinding | null,
): TableSide | null {
  if (!start?.track || !end?.track || start.track.axis !== end.track.axis) return null;
  if (!start.anchor || !end.anchor || !inMiddle(start) || !inMiddle(end)) return null;
  const [a, b] = [elements.get(start.elementId), elements.get(end.elementId)];
  if (!a || !b || !isTable(a) || !isTable(b) || a.angle || b.angle) return null;
  if (start.fixed || end.fixed || anchorSide(start.anchor) === anchorSide(end.anchor)) return null;
  return sideOfBoth(a, b, start.track.axis);
}

/** Whether both ends are at rows (or columns), in the middle, on the same side of their tables. */
export function besideEachOther(
  start: ConnectorBinding | null,
  end: ConnectorBinding | null,
): boolean {
  if (!start?.track || !end?.track || start.track.axis !== end.track.axis) return false;
  if (!start.anchor || !end.anchor || !inMiddle(start) || !inMiddle(end)) return false;
  return anchorSide(start.anchor) === anchorSide(end.anchor);
}

/** An end at a row or column, on this side of its table. */
export function onSide(
  elements: ReadonlyMap<string, MavisElement>,
  binding: ConnectorBinding,
  side: TableSide,
): ConnectorBinding {
  const table = elements.get(binding.elementId);
  const anchor = isTable(table) && binding.track ? trackAnchor(table, binding.track, side) : null;
  return anchor ? { ...binding, anchor } : binding;
}

/** A connector with its ends at rows and columns where those are now (itself when nothing changed). */
export function followTracks(
  elements: ReadonlyMap<string, MavisElement>,
  connector: LinearElement,
): LinearElement {
  const { startBinding, endBinding, points } = connector;
  if (!startBinding?.track && !endBinding?.track) return connector;
  const last = points.length - 1;
  const at = (i: number) => ({ x: connector.x + points[i][0], y: connector.y + points[i][1] });
  // What an end goes towards: the bend beside it, else the shape at the other end, or that end
  const towards = (other: ConnectorBinding | null, neighbour: number, far: number): Point => {
    if (last > 1 && connector.routingMode !== 'elbow') return at(neighbour);
    const shape = other && elements.get(other.elementId);
    if (!shape || shape.isDeleted) return at(far);
    return { x: shape.x + shape.width / 2, y: shape.y + shape.height / 2 };
  };
  let start =
    startBinding &&
    followedBinding(
      elements.get(startBinding.elementId),
      startBinding,
      towards(endBinding, 1, last),
    );
  let end =
    endBinding &&
    followedBinding(
      elements.get(endBinding.elementId),
      endBinding,
      towards(startBinding, last - 1, 0),
    );
  const side = sharedSide(elements, start, end);
  if (side && start && end) {
    if (anchorSide(start.anchor!) !== side) start = onSide(elements, start, side);
    if (anchorSide(end.anchor!) !== side) end = onSide(elements, end, side);
  }
  if (start === startBinding && end === endBinding) return connector;
  return { ...connector, startBinding: start, endBinding: end };
}
