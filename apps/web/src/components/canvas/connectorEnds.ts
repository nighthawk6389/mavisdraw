import type { ConnectorBinding, LinearElement, MavisElement, Point } from '@mavisdraw/types';
import {
  anchorHolds,
  anchoredPoint,
  attachEnd,
  reglueArrowEndpoints,
} from '../../stores/elementBindings';
import { isDotAnchor, outlineSpot } from '../../stores/shapeOutline';
import {
  ANCHOR_DOT_OFFSET_PX,
  findBindingTarget,
  findNearbyShapeForAnchors,
  getAnchorPoints,
  type AnchorPosition,
} from './HitTesting';

/**
 * Where a connector's end goes when it's dragged to a shape. On or near the
 * outline it's pinned to that very spot, pulled to the middle of a side when
 * it's close to one; dropped well inside, it's attached to the shape as a
 * whole and its end keeps to the side that faces (Miro, draw.io).
 */

/** The fixed attachment point (0–1 across a shape's box) of each connection dot. */
export const ANCHOR_AT: Record<AnchorPosition, [number, number]> = {
  top: [0.5, 0],
  right: [1, 0.5],
  bottom: [0.5, 1],
  left: [0, 0.5],
};

/**
 * How far outside a shape's outline a dragged end is caught and pulled onto
 * it (screen px): wide enough that it feels like a pull (Miro).
 */
const CATCH_PX = 36;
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
}

/** The shape a connector's end would attach to now, and where (`pin` null: as a whole). */
export interface SnapTarget {
  element: MavisElement;
  pin: Point | null;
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

/** The dot of `element` that `p` is near: the dot beside the shape, or the side's own middle. */
function dotNear(element: MavisElement, p: Point, zoom: number): AnchorPosition | null {
  const cx = element.x + element.width / 2;
  const cy = element.y + element.height / 2;
  let best: AnchorPosition | null = null;
  let bestDistance = Infinity;
  for (const a of getAnchorPoints(element)) {
    const out = Math.hypot(a.x - cx, a.y - cy) || 1;
    const beside = ANCHOR_DOT_OFFSET_PX / zoom;
    const dot = {
      x: a.x + ((a.x - cx) / out) * beside,
      y: a.y + ((a.y - cy) / out) * beside,
    };
    const toDot = Math.hypot(p.x - dot.x, p.y - dot.y);
    if (toDot * zoom <= DOT_REACH_PX && toDot < bestDistance) {
      best = a.position;
      bestDistance = toDot;
    }
  }
  return best;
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
  if (near && dot) return { element: near, gap: 0, anchor: ANCHOR_AT[dot], side: dot };

  const caught = findBindingTarget(p.x, p.y, elements, exclude, CATCH_PX / zoom);
  if (!caught) return null;
  const { element } = caught;
  const spot = outlineSpot(element, p);
  if (!spot) return { element, gap: 0 };
  const reach = Math.min(INSIDE_PX / zoom, Math.min(element.width, element.height) * INSIDE_SHARE);
  if (spot.inside && spot.distance > reach) return { element, gap: 0 };
  // Close to the middle of a side: that, exactly
  for (const a of getAnchorPoints(element)) {
    if (Math.hypot(a.x - spot.point.x, a.y - spot.point.y) * zoom <= DOT_PULL_PX) {
      return { element, gap: 0, anchor: ANCHOR_AT[a.position], side: a.position };
    }
  }
  return { element, gap: 0, anchor: spot.anchor };
}

/** The target as a connector stores it, `toward` where the connector goes from there. */
function bindingTo(
  target: EndTarget | ConnectorBinding,
  toward: Point,
  straight: boolean,
): ConnectorBinding {
  if ('elementId' in target) return target;
  const { element, gap, anchor } = target;
  if (!anchor) return { elementId: element.id, gap };
  const crossing =
    isDotAnchor(anchor) && !anchorHolds(element, anchor, toward, straight) ? { fixed: true } : {};
  return { elementId: element.id, gap, anchor, ...crossing };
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
      return { x: element.x + element.width / 2, y: element.y + element.height / 2 };
    }
    const [x, y] = linear.points[straight ? neighbour : far];
    return { x: linear.x + x, y: linear.y + y };
  };
  if (end) {
    attachEnd(next, linear.id, 'end', bindingTo(end, towards(start, last - 1, 0), straight));
  }
  if (start) {
    attachEnd(next, linear.id, 'start', bindingTo(start, towards(end, 1, last), straight));
  }
  reglueArrowEndpoints(next, linear.id);
  return next.get(linear.id) as LinearElement;
}
