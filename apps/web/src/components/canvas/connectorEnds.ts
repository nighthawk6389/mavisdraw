import type {
  ConnectorBinding,
  LinearElement,
  MavisElement,
  Point,
  TrackBinding,
} from '@mavisdraw/types';
import {
  anchorSide,
  cellAt,
  cellBox,
  fromCorner,
  isFreeText,
  isTable,
  onCanvas,
  trackAtSide,
  trackTowards,
  type CellRef,
} from '@mavisdraw/math';
import {
  acrossOwnTables,
  anchorHolds,
  anchoredPoint,
  attachEnd,
  reglueArrowEndpoints,
} from '../../stores/elementBindings';
import { isDotAnchor, outlineSpot } from '../../stores/shapeOutline';
import { useStylePrefs } from '../../stores/stylePrefsStore';
import {
  besideEachOther,
  followedBinding,
  inMiddle,
  onSide,
  sharedSide,
} from '../../stores/trackBindings';
import {
  ANCHOR_DOT_OFFSET_PX,
  findBindingTarget,
  findFrameTarget,
  findNearbyShapeForAnchors,
  getAnchorDots,
  getAnchorPoints,
  type AnchorPosition,
  type AnchorSpot,
} from './HitTesting';

/**
 * Where a connector's end goes when it's dragged to a shape. On or near the
 * outline it's pinned to that very spot, pulled to the middle of a side when
 * it's close to one; dropped well inside, it's attached to the shape as a
 * whole and its end keeps to the side that faces (Miro, draw.io). On a table
 * it's a row or a column it joins, and follows. A frame is joined at its edge,
 * or by its name as a whole.
 */

/**
 * How far outside a shape's outline a dragged end is caught and pulled onto
 * it (screen px): wide enough that it feels like a pull (Miro).
 */
const CATCH_PX = 36;
/** A frame's edge is caught from nearer by: there's often something beside it to go to. */
const FRAME_CATCH_PX = 16;
/** How far inside the outline still means the outline, not the shape as a whole (screen px). */
const INSIDE_PX = 12;
/** …but never more than this share of the shape's smaller side, so a small one has a middle. */
const INSIDE_SHARE = 0.25;
/** How near the middle of a side the end is pulled to it (screen px, along the outline). */
const DOT_PULL_PX = 12;
/** …and how near a dot itself, where it's drawn beside the shape (screen px). */
const DOT_REACH_PX = 18;
/** How near a shape's edge its dots answer (screen px). */
const DOTS_NEAR_PX = 30;

/** What a connector's end attaches to. */
export interface EndTarget {
  element: MavisElement;
  /** Always on the outline: kept for bindings made elsewhere with room to spare. */
  gap: number;
  /** The fixed spot it's pinned to; absent, it follows the side that faces. */
  anchor?: [number, number];
  /** The connection dot that spot is, if it is one. */
  side?: AnchorPosition;
  /** Pinned at a dot although the connector crosses the shape: it stays there. */
  fixed?: boolean;
  /** The table's row or column that spot is at. */
  track?: TrackBinding;
  /** Well inside a table: the cell it's in, whose row or column it joins. */
  cell?: CellRef;
}

/** The shape a connector's end would attach to now, and where (`pin` null: as a whole). */
export interface SnapTarget {
  element: MavisElement;
  pin: Point | null;
  /** The row or column of a table it would join. */
  track?: TrackBinding;
}

/** Whether `outer` is drawn around `inner` (a box around a group of others). */
export function surrounds(outer: MavisElement, inner: MavisElement): boolean {
  return (
    outer.id !== inner.id &&
    outer.x <= inner.x &&
    outer.y <= inner.y &&
    outer.x + outer.width >= inner.x + inner.width &&
    outer.y + outer.height >= inner.y + inner.height
  );
}

/** The dot of `element` that `p` is near: where it's drawn, beside the shape. */
function dotNear(element: MavisElement, p: Point, zoom: number): AnchorSpot | null {
  let best: AnchorSpot | null = null;
  let bestDistance = Infinity;
  for (const dot of getAnchorDots(element, ANCHOR_DOT_OFFSET_PX / zoom, p)) {
    const toDot = Math.hypot(p.x - dot.x, p.y - dot.y);
    if (toDot * zoom <= DOT_REACH_PX && toDot < bestDistance) {
      best = dot;
      bestDistance = toDot;
    }
  }
  return best;
}

/** How far from the letters of a text a connector stops. */
const TEXT_GAP = 6;
const gapFor = (element: MavisElement) => (isFreeText(element) ? TEXT_GAP : 0);

/** An end at a connection dot. */
export const atDot = (
  element: MavisElement,
  { position, at, track }: Pick<AnchorSpot, 'position' | 'at' | 'track'>,
): EndTarget => ({
  element,
  gap: gapFor(element),
  anchor: at,
  side: position,
  ...(track && { track }),
});

/** The row or column that's at a spot on a table's side. */
function trackAtSpot(element: MavisElement, anchor: [number, number]): { track?: TrackBinding } {
  if (!isTable(element)) return {};
  const side = anchorSide(anchor);
  const across = side === 'left' || side === 'right';
  const along = across ? anchor[1] * element.height : anchor[0] * element.width;
  const track = trackAtSide(element, side, along);
  return track ? { track } : {};
}

/** What a connector's end at `p` attaches to (null: nothing near enough). */
export function endTargetAt(
  p: Point,
  elements: MavisElement[],
  exclude: Set<string>,
  zoom: number,
): EndTarget | null {
  const near = findNearbyShapeForAnchors(p.x, p.y, elements, exclude, DOTS_NEAR_PX / zoom);
  const dot = near && dotNear(near, p, zoom);
  if (near && dot) return atDot(near, dot);

  const caught = findBindingTarget(p.x, p.y, elements, exclude, CATCH_PX / zoom);
  const element =
    caught?.element ??
    findFrameTarget(p, elements, exclude, FRAME_CATCH_PX / zoom, INSIDE_PX / zoom);
  if (!element) return null;
  const gap = gapFor(element);
  const spot = outlineSpot(element, p);
  if (!spot) return { element, gap };
  const reach = Math.min(INSIDE_PX / zoom, Math.min(element.width, element.height) * INSIDE_SHARE);
  if (spot.inside && spot.distance > reach) {
    if (!isTable(element)) return { element, gap };
    const at = fromCorner(element, p);
    const cell = cellAt(element, at.x, at.y);
    return { element, gap: 0, ...(cell && { cell }) };
  }
  // Close to the middle of a side: that, exactly
  for (const a of getAnchorPoints(element, p)) {
    if (Math.hypot(a.x - spot.point.x, a.y - spot.point.y) * zoom <= DOT_PULL_PX) {
      return atDot(element, a);
    }
  }
  return { element, gap, anchor: spot.anchor, ...trackAtSpot(element, spot.anchor) };
}

/** The row or column an end well inside a table joins, coming from `toward` (null: not known yet). */
export function trackJoined(target: EndTarget, toward: Point | null): TrackBinding | null {
  const { element, cell, track } = target;
  if (track || !cell || !isTable(element)) return track ?? null;
  return trackTowards(element, cell, toward && fromCorner(element, toward));
}

/** Whether an end is at another row of the table that the connector's other end is at. */
export function atOtherRow(other: EndTarget | ConnectorBinding, end: EndTarget): boolean {
  const id = 'elementId' in other ? other.elementId : other.element.id;
  const track = trackJoined(end, null);
  return (
    id === end.element.id &&
    other.track?.axis === 'row' &&
    track?.axis === 'row' &&
    track.id !== other.track.id
  );
}

/** The target as a connector stores it, `toward` where the connector goes from there. */
function bindingTo(
  target: EndTarget | ConnectorBinding,
  toward: Point,
  straight: boolean,
  /** Joins the row it's in, wherever it comes from. */
  byRow = false,
): ConnectorBinding {
  if ('elementId' in target) return target;
  const { element, gap, anchor } = target;
  const track = trackJoined(target, byRow ? null : toward);
  const to = { elementId: element.id, gap, ...(track && { track }) };
  if (!anchor) return followedBinding(element, to, toward);
  const binding: ConnectorBinding = { ...to, anchor };
  const movable = track ? inMiddle(binding) : isDotAnchor(anchor);
  if (movable && !anchorHolds(element, anchor, toward, straight)) binding.fixed = true;
  return binding;
}

/** The middle of the cell of a table that an end is in, if it's well inside one. */
function cellMiddle(end: EndTarget | ConnectorBinding, element: MavisElement): Point | null {
  const cell = 'cell' in end && end.cell;
  const box = cell && isTable(element) ? cellBox(element, cell) : null;
  if (!box) return null;
  return onCanvas(element, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
}

/** What an end attaches to, just as `settledConnector` attached it. */
export function asSettled(target: EndTarget, binding: ConnectorBinding | null): EndTarget {
  if (!binding) return target;
  const { anchor, fixed, track } = binding;
  const { element, gap, side, cell } = target;
  return {
    element,
    gap,
    ...(anchor && { anchor }),
    ...(side && { side }),
    ...(fixed && { fixed }),
    ...(track && { track }),
    ...(cell && { cell }),
  };
}

/** Drawn as one straight line. */
const straightOnly = ({ routingMode, points }: LinearElement) =>
  routingMode === 'straight' && points.length === 2;

/**
 * From a row of one table to another table, by someone who never picked how
 * connectors run: it goes out of the row and into the other squarely, as in
 * any database diagram. (Straight, it would cut across rows or run along an
 * edge.)
 */
function joinsTables(
  from: ConnectorBinding,
  to: ConnectorBinding,
  elements: ReadonlyMap<string, MavisElement>,
): boolean {
  if (!from.track && !to.track) return false;
  if (useStylePrefs.getState().prefs.routingMode) return false;
  const [a, b] = [elements.get(from.elementId), elements.get(to.elementId)];
  return a !== b && isTable(a) && isTable(b);
}

/**
 * A connector as it will be once let go: attached to `start` and `end`, its
 * ends on their outlines. What's drawn while dragging is what's kept, so
 * nothing jumps on release. Its own points are where the pointer has them;
 * an end without a target stays there, one already attached is given as its
 * binding.
 */
export function settledConnector(
  linear: LinearElement,
  start: EndTarget | ConnectorBinding | null,
  end: EndTarget | ConnectorBinding | null,
  elements: MavisElement[],
): LinearElement {
  const loose = { ...linear, startBinding: null, endBinding: null };
  if (!start && !end) return loose;
  const next = new Map<string, MavisElement>(elements.map((el) => [el.id, el]));
  next.set(linear.id, loose);
  const straight = linear.routingMode !== 'elbow';
  const last = linear.points.length - 1;
  // What an end runs towards: a bend's neighbouring point; otherwise the
  // shape at the other end, or where that end is
  const towards = (
    other: EndTarget | ConnectorBinding | null,
    neighbour: number,
    far: number,
  ): Point => {
    const element = other && ('element' in other ? other.element : next.get(other.elementId));
    if (other && element && (last === 1 || !straight)) {
      const { anchor } = other;
      if (straight && anchor) return anchoredPoint(element, anchor, 0);
      const middle = cellMiddle(other, element);
      if (middle) return middle;
      return { x: element.x + element.width / 2, y: element.y + element.height / 2 };
    }
    const [x, y] = linear.points[straight ? neighbour : far];
    return { x: linear.x + x, y: linear.y + y };
  };
  let to = end && bindingTo(end, towards(start, last - 1, 0), straight);
  let from = start && bindingTo(start, towards(end, 1, last), straight);
  // From a row of one table into another: to the row it's dropped in there
  if (from?.track?.axis === 'row' && to?.track?.axis === 'column') {
    to = bindingTo(end!, towards(start, last - 1, 0), straight, true);
  } else if (to?.track?.axis === 'row' && from?.track?.axis === 'column') {
    from = bindingTo(start!, towards(end, 1, last), straight, true);
  }
  if (from && to && sharedSide(next, from, to)) {
    // Rows of tables above each other: an end put on a side stays there, and
    // the other one comes to that side as well unless it was put elsewhere
    const [put, putTo] = [start, end].map(
      (target) => target && 'element' in target && target.anchor,
    );
    if (put && putTo) to = { ...to, fixed: true };
    else if (put) to = onSide(next, to, anchorSide(from.anchor!));
    else if (putTo) from = onSide(next, from, anchorSide(to.anchor!));
  }
  if (from && to && besideEachOther(from, to)) {
    // (Neither has to be held there: they're both on the side that's open)
    [from, to] = [from, to].map(({ fixed: _, ...binding }) => binding);
    // A straight line beside a table goes into it, or is on its edge: around it instead
    const spots = [from, to].map((b) => anchoredPoint(next.get(b.elementId)!, b.anchor!, b.gap));
    if (straightOnly(linear) && acrossOwnTables(next, from, to, spots)) {
      next.set(linear.id, { ...loose, routingMode: 'elbow' });
    }
  }
  if (from && to && straightOnly(linear) && joinsTables(from, to, next)) {
    next.set(linear.id, { ...loose, routingMode: 'elbow' });
  }
  if (to) attachEnd(next, linear.id, 'end', to);
  if (from) attachEnd(next, linear.id, 'start', from);
  reglueArrowEndpoints(next, linear.id);
  return next.get(linear.id) as LinearElement;
}
