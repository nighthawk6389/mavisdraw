import type { LinearElement, MavisElement, TextElement } from '@mavisdraw/types';
import { ELBOW_OBSTACLE_REACH, isElbowObstacle } from '@mavisdraw/math';
import { isCovering } from '@mavisdraw/export/library';

/**
 * Deciding how little of the static layer to redraw. During a drag (or any
 * edit that touches a few shapes) only those shapes change between frames:
 * everything below them and everything above them can be kept as two
 * bitmaps, and only the span in between is drawn again, in stacking order.
 */

/** Up to this many changing shapes, keep the rest as bitmaps. */
export const MAX_LIVE_CHANGES = 300;
/** Above this many shapes between the lowest and highest changing one, draw it all. */
export const MAX_LIVE_SPAN = 600;

/** A connector's label may be drawn that far from where it's kept. */
const LABEL_REACH = 40;

/**
 * Which elements look different from last frame, given the draw list of
 * both (in stacking order). Null when the list itself changed (an element
 * added, removed or restacked): then everything is drawn.
 *
 * An element counts as changed when its object did, or when what it's
 * drawn from did: a connector follows the shapes it's bound to (elbow
 * routes are computed while drawing), an elbow connector also steers
 * around shapes near it, and a connector's label follows the connector and
 * is written on the colour of the box it's in.
 */
export function changedSince(
  prev: readonly MavisElement[] | null,
  next: readonly MavisElement[],
): Set<string> | null {
  if (!prev || prev.length !== next.length) return null;
  const changed = new Set<string>();
  for (let i = 0; i < next.length; i++) {
    if (prev[i].id !== next[i].id) return null;
    if (prev[i] !== next[i]) changed.add(next[i].id);
  }
  if (changed.size === 0) return changed;
  // Connectors bound to something that changed
  for (const el of next) {
    if (el.type !== 'arrow' && el.type !== 'line') continue;
    const linear = el as LinearElement;
    const start = linear.startBinding?.elementId;
    const end = linear.endBinding?.elementId;
    if ((start && changed.has(start)) || (end && changed.has(end))) changed.add(el.id);
  }
  // Elbow connectors near a shape that moved, resized or went: they route
  // around it (where it was and where it is)
  const moved: Box[] = [];
  for (let i = 0; i < next.length; i++) {
    if (prev[i] === next[i]) continue;
    for (const el of [prev[i], next[i]]) if (isElbowObstacle(el)) moved.push(boundsOf(el));
  }
  if (moved.length > 0) {
    const reach = ELBOW_OBSTACLE_REACH + 40;
    for (const el of next) {
      if ((el.type !== 'arrow' && el.type !== 'line') || changed.has(el.id)) continue;
      const linear = el as LinearElement;
      if (linear.routingMode !== 'elbow') continue;
      if (linear.elbowManualRoute && linear.points.length > 2) continue;
      const around = boundsOf(linear, reach);
      if (moved.some((b) => overlaps(around, b))) changed.add(el.id);
    }
  }
  // Labels of connectors that changed, or in a coloured box that did
  const papers: Box[] = [];
  const linears = new Set<string>();
  for (let i = 0; i < next.length; i++) {
    if (next[i].type === 'arrow' || next[i].type === 'line') linears.add(next[i].id);
    if (prev[i] === next[i]) continue;
    for (const el of [prev[i], next[i]]) if (isCovering(el)) papers.push(boundsOf(el));
  }
  for (const el of next) {
    const container = el.type === 'text' ? (el as TextElement).containerId : null;
    if (!container) continue;
    const written = () => {
      const label = boundsOf(el, LABEL_REACH);
      return papers.some((paper) => overlaps(paper, label));
    };
    if (changed.has(container) || (papers.length > 0 && linears.has(container) && written())) {
      changed.add(el.id);
    }
  }
  return changed;
}

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
const overlaps = (a: Box, b: Box) => a.x0 <= b.x1 && b.x0 <= a.x1 && a.y0 <= b.y1 && b.y0 <= a.y1;

/** An element's extent, grown by `by`: a connector's points; a turned shape's whole circle. */
function boundsOf(el: MavisElement, by = 0): Box {
  const points = (el as LinearElement).points;
  if (Array.isArray(points) && points.length > 0) {
    const xs = points.map((p) => el.x + p[0]);
    const ys = points.map((p) => el.y + p[1]);
    return {
      x0: Math.min(...xs) - by,
      y0: Math.min(...ys) - by,
      x1: Math.max(...xs) + by,
      y1: Math.max(...ys) + by,
    };
  }
  const cx = el.x + el.width / 2;
  const cy = el.y + el.height / 2;
  const rx = el.angle ? Math.hypot(el.width, el.height) / 2 : el.width / 2;
  const ry = el.angle ? rx : el.height / 2;
  return { x0: cx - rx - by, y0: cy - ry - by, x1: cx + rx + by, y1: cy + ry + by };
}

export interface LivePlan {
  /** Index of the lowest element drawn live. */
  from: number;
  /** Index of the highest element drawn live. */
  to: number;
}

/**
 * The span of the draw list to draw live, given the elements that are
 * changing (null: draw everything this frame).
 */
export function liveSpan(list: readonly MavisElement[], hot: ReadonlySet<string>): LivePlan | null {
  if (hot.size === 0 || hot.size > MAX_LIVE_CHANGES) return null;
  let from = Infinity;
  let to = -Infinity;
  for (let i = 0; i < list.length; i++) {
    if (!hot.has(list[i].id)) continue;
    if (i < from) from = i;
    if (i > to) to = i;
  }
  if (from === Infinity) return null;
  if (to - from + 1 > MAX_LIVE_SPAN) return null;
  return { from, to };
}
