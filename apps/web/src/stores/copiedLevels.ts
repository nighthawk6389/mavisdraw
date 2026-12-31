import type { Diagram, MavisElement, PortalElement } from '@mavisdraw/types';

/**
 * What's in the nested systems being copied: their levels, those nested in
 * them, and everything on them. A copy of a system has a copy of all of it.
 */
export interface CopiedLevels {
  diagrams: Diagram[];
  elements: MavisElement[];
}

const isDoor = (el: MavisElement): el is PortalElement =>
  el.type === 'portal' && !el.isDeleted && !!(el as PortalElement).targetDiagramId;

/** The levels these systems open into, all the way down. Not the ones `into` says no to. */
export function levelsUnder(
  systems: Iterable<MavisElement>,
  diagrams: ReadonlyMap<string, Diagram>,
  elements: ReadonlyMap<string, MavisElement>,
  into: (system: PortalElement) => boolean = () => true,
): CopiedLevels {
  const queue = Array.from(systems).filter(isDoor);
  if (queue.length === 0) return { diagrams: [], elements: [] };
  const byDiagram = new Map<string, MavisElement[]>();
  for (const el of elements.values()) {
    if (el.isDeleted) continue;
    const on = byDiagram.get(el.diagramId);
    if (on) on.push(el);
    else byDiagram.set(el.diagramId, [el]);
  }
  const found = new Map<string, MavisElement[]>();
  for (let system = queue.pop(); system; system = queue.pop()) {
    const { targetDiagramId: id } = system;
    if (found.has(id) || !diagrams.has(id) || !into(system)) continue;
    const on = byDiagram.get(id) ?? [];
    found.set(id, on);
    queue.push(...on.filter(isDoor));
  }
  return {
    diagrams: Array.from(found.keys(), (id) => diagrams.get(id)!),
    elements: Array.from(found.values()).flat(),
  };
}
