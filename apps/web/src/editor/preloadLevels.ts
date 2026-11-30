import type { PortalElement } from '@mavisdraw/types';
import { useElementsStore } from '../stores/elementsStore';
import { useDiagramStore } from '../stores/diagramStore';
import { loadDiagramElements } from '../services/diagramSync';

/** Levels loaded at a time, and at most per diagram opened. */
const AT_ONCE = 4;
const MOST = 24;

/**
 * Load the levels behind the nested systems on a diagram, a few at a time, so
 * their cards can say what's inside without anyone opening them (levels load
 * as they're opened). One level down only, and only levels the project has.
 */
export async function preloadNestedLevels(
  diagramId: string,
  load: (id: string) => Promise<void> = loadDiagramElements,
): Promise<void> {
  const diagrams = useDiagramStore.getState().diagrams;
  const targets = new Set<string>();
  for (const el of useElementsStore.getState().elements.values()) {
    if (el.diagramId !== diagramId || el.isDeleted || el.type !== 'portal') continue;
    const target = (el as PortalElement).targetDiagramId;
    if (target && target !== diagramId && diagrams.has(target)) targets.add(target);
    if (targets.size >= MOST) break;
  }
  const queue = Array.from(targets);
  for (let i = 0; i < queue.length; i += AT_ONCE) {
    await Promise.all(queue.slice(i, i + AT_ONCE).map((id) => load(id).catch(() => undefined)));
  }
}
