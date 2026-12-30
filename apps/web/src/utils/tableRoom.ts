import type { LinearElement, MavisElement } from '@mavisdraw/types';
import { onCanvas } from '@mavisdraw/math';

/**
 * A table that grew would come over what's below it and on its right, which
 * would then stand in its cells. Instead, that keeps its distance.
 */

export interface Edges {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const GAP = 20;

export function edgesOf(el: MavisElement): Edges {
  const corners = [0, 1].flatMap((x) =>
    [0, 1].map((y) => onCanvas(el, { x: el.width * x, y: el.height * y })),
  );
  const [xs, ys] = [corners.map((p) => p.x), corners.map((p) => p.y)];
  return {
    left: Math.min(...xs),
    top: Math.min(...ys),
    right: Math.max(...xs),
    bottom: Math.max(...ys),
  };
}

const overlap = (a: Edges, b: Edges) =>
  a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

/**
 * How far each shape a table (or a frame) grew over goes, and what's in line
 * with it. `inside`: what's in it, which goes with its cells.
 */
export function roomMoves(
  was: MavisElement,
  now: MavisElement,
  elements: ReadonlyMap<string, MavisElement>,
  inside: ReadonlySet<string>,
): Map<string, { dx: number; dy: number }> {
  const [before, after] = [edgesOf(was), edgesOf(now)];
  const moves = new Map<string, { dx: number; dy: number }>();
  for (const [far, near, low, high] of [
    ['bottom', 'top', 'left', 'right'],
    ['right', 'left', 'top', 'bottom'],
  ] as const) {
    const by = after[far] - before[far];
    if (by <= 0.5) continue;
    // What's past that side of it, other than what goes along with something else
    const past = movable(elements, now).filter(
      ({ id, edges }) => !inside.has(id) && !moves.has(id) && edges[near] >= before[far] - 1,
    );
    // (Coming close counts too: row by row, it would end up against it)
    const reached = { ...after, [far]: after[far] + GAP };
    if (!past.some(({ edges }) => overlap(edges, reached))) continue;
    // All that's in line with it: a row of notes stays a row
    const going = new Set<string>();
    let [from, to] = [after[low] - GAP, after[high] + GAP];
    for (let found = true; found;) {
      found = false;
      for (const { id, edges } of past) {
        if (going.has(id) || edges[low] >= to || edges[high] <= from) continue;
        going.add(id);
        [from, to] = [Math.min(from, edges[low]), Math.max(to, edges[high])];
        found = true;
      }
    }
    for (const id of going) moves.set(id, far === 'bottom' ? { dx: 0, dy: by } : { dx: by, dy: 0 });
  }
  return moves;
}

/** Shapes of its diagram that can move and don't follow others (labels, connectors). */
function movable(elements: ReadonlyMap<string, MavisElement>, grown: MavisElement) {
  return Array.from(elements.values()).flatMap((el) => {
    if (el.id === grown.id || el.diagramId !== grown.diagramId || el.isDeleted) return [];
    if (el.isLocked) return [];
    if (el.type === 'text' && el.containerId && elements.has(el.containerId)) return [];
    const { startBinding, endBinding } = el as LinearElement;
    if ((el.type === 'arrow' || el.type === 'line') && (startBinding || endBinding)) return [];
    return [{ id: el.id, edges: edgesOf(el) }];
  });
}
