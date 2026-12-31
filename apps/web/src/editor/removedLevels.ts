import type { Diagram, MavisElement, PortalElement } from '@mavisdraw/types';

/**
 * Nested diagrams whose component was deleted: every portal into them is
 * deleted (and at least one was seen; a level made from the diagram list,
 * or one whose portal isn't loaded, stays). Their own nested levels go with
 * them, but for one that a level still here opens too. Nothing is removed:
 * undoing the delete brings them back, so lists (the diagram tree, ⌘K,
 * exports) just leave these out.
 */
export function removedLevels(
  diagrams: Map<string, Diagram>,
  elements: Map<string, MavisElement>,
): Set<string> {
  /** The diagrams each level is opened from. */
  const live = new Map<string, Set<string>>();
  const deleted = new Set<string>();
  for (const el of elements.values()) {
    if (el.type !== 'portal') continue;
    const target = (el as PortalElement).targetDiagramId;
    if (!target) continue;
    if (el.isDeleted) deleted.add(target);
    else live.set(target, (live.get(target) ?? new Set()).add(el.diagramId));
  }
  const removed = new Set<string>();
  for (const id of deleted) if (!live.has(id) && diagrams.has(id)) removed.add(id);
  if (removed.size === 0) return removed;
  // ...and everything under them
  let grew = true;
  while (grew) {
    grew = false;
    for (const d of diagrams.values()) {
      if (removed.has(d.id) || !d.parentDiagramId) continue;
      const from = Array.from(live.get(d.id) ?? []).filter((id) => id !== d.id);
      const gone =
        from.length > 0 ? from.every((id) => removed.has(id)) : removed.has(d.parentDiagramId);
      if (gone) {
        removed.add(d.id);
        grew = true;
      }
    }
  }
  return removed;
}

let keyedFrom: Map<string, MavisElement> | null = null;
let keyedDiagrams: Map<string, Diagram> | null = null;
let key = '';

/**
 * `removedLevels` as a string (stable while it doesn't change), so a list
 * can follow it without re-rendering on every move of a shape.
 */
export function removedLevelsKey(
  diagrams: Map<string, Diagram>,
  elements: Map<string, MavisElement>,
): string {
  if (elements === keyedFrom && diagrams === keyedDiagrams) return key;
  keyedFrom = elements;
  keyedDiagrams = diagrams;
  key = Array.from(removedLevels(diagrams, elements)).sort().join('|');
  return key;
}
