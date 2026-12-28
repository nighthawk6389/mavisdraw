import type { LinearElement, MavisElement, TableElement } from '@mavisdraw/types';
import { onCanvas } from '@mavisdraw/math';

/**
 * A table that grew would come over what's below it and on its right, which
 * would then stand in its cells. Instead, that keeps its distance.
 */

interface Edges {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const GAP = 20;

function edgesOf(el: MavisElement): Edges {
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

const overlap = (a: Edges, b: Edges, gap = 0) =>
  a.left < b.right + gap &&
  a.right > b.left - gap &&
  a.top < b.bottom + gap &&
  a.bottom > b.top - gap;

/**
 * How far each shape a table grew over goes, and what's in line with it.
 * `inside`: what's in its cells, which goes with them.
 */
export function roomMoves(
  was: TableElement,
  now: TableElement,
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
    if (!past.some(({ edges }) => overlap(edges, after))) continue;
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

/** Shapes of a table's diagram that don't follow others (labels, connectors). */
function movable(elements: ReadonlyMap<string, MavisElement>, table: TableElement) {
  return Array.from(elements.values()).flatMap((el) => {
    if (el.id === table.id || el.diagramId !== table.diagramId || el.isDeleted) return [];
    if (el.type === 'text' && el.containerId && elements.has(el.containerId)) return [];
    const { startBinding, endBinding } = el as LinearElement;
    if ((el.type === 'arrow' || el.type === 'line') && (startBinding || endBinding)) return [];
    return [{ id: el.id, edges: edgesOf(el) }];
  });
}
