import type { PortalElement } from '@mavisdraw/types';
import { useElementsStore } from '../stores/elementsStore';
import { useDiagramStore } from '../stores/diagramStore';
import { catchUp } from '../services/diagramSync';

/** Levels loaded at a time, and at most per diagram opened (a card past that says less). */
const AT_ONCE = 4;
const MOST = 100;

/**
 * Load the levels behind the nested systems on a diagram, a few at a time, so
 * their cards can say what's inside without anyone opening them (levels load
 * as they're opened), and what teammates did there since. One level down only,
 * and only levels the project has.
 */
export async function preloadNestedLevels(
  diagramId: string,
  load: (id: string) => Promise<void> = catchUp,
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

/** A level being edited is stored every few seconds: its card follows at most this often. */
const FOLLOW_MS = 1000;
let following: ReturnType<typeof setTimeout> | null = null;

/** A teammate changed a level: what the cards here say about it, too (soon). */
export function followNestedLevels(): void {
  following ??= setTimeout(() => {
    following = null;
    void preloadNestedLevels(useDiagramStore.getState().activeDiagramId);
  }, FOLLOW_MS);
}
