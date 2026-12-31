import type { Diagram, MavisElement, PortalElement } from '@mavisdraw/types';
import { removedLevels } from '../editor/removedLevels';
import { useDiagramStore } from '../stores/diagramStore';
import { usePermissionStore } from '../stores/permissionStore';
import { isApplyingUnrecorded, onceSettled, useElementsStore } from '../stores/elementsStore';
import { isDiagramLoaded, saveMoves, type Place } from './diagramSync';

/**
 * A nested diagram is in the diagram its card is on: cut from one level and
 * pasted on another, its path, its place in the list of diagrams and what
 * goes when a level is deleted for good all follow. So do undoing that, and
 * deleting the card it was made from while another still opens it.
 */

/** Whether `id` is `under` a diagram, or is it. */
function isWithin(diagrams: ReadonlyMap<string, Diagram>, id: string, under: string): boolean {
  const seen = new Set<string>();
  for (let at: string | null | undefined = id; at && !seen.has(at);) {
    if (at === under) return true;
    seen.add(at);
    at = diagrams.get(at)?.parentDiagramId;
  }
  return false;
}

/** Where some levels are now, for those no card on the diagram they're listed under opens. */
export function movedLevels(
  levels: Iterable<string>,
  diagrams: Map<string, Diagram>,
  elements: Map<string, MavisElement>,
  isLoaded: (diagramId: string) => boolean,
): Map<string, Place> {
  const wanted = new Set(levels);
  const cards = new Map<string, PortalElement[]>();
  for (const el of elements.values()) {
    if (el.type !== 'portal' || el.isDeleted) continue;
    const { targetDiagramId: target } = el as PortalElement;
    if (wanted.has(target)) cards.set(target, [...(cards.get(target) ?? []), el as PortalElement]);
  }
  const removed = removedLevels(diagrams, elements);
  const moved = new Map<string, Place>();
  for (const [id, opening] of cards) {
    const parent = diagrams.get(id)?.parentDiagramId;
    // (The project's own diagram is in no other; one that isn't loaded may have a card)
    if (!parent || (diagrams.has(parent) && !isLoaded(parent))) continue;
    if (opening.some((card) => card.diagramId === parent)) continue;
    const to = opening.find(
      ({ diagramId: on }) => diagrams.has(on) && !removed.has(on) && !isWithin(diagrams, on, id),
    );
    if (to) moved.set(id, { parentDiagramId: to.diagramId, parentPortalId: to.id });
  }
  return moved;
}

/** The levels whose cards came, went or changed what they open between two states. */
function cardsChanged(
  before: ReadonlyMap<string, MavisElement>,
  now: ReadonlyMap<string, MavisElement>,
): string[] {
  const levels: string[] = [];
  for (const [id, el] of now) {
    if (el.type !== 'portal') continue;
    const was = before.get(id) as PortalElement | undefined;
    if (was === el) continue;
    const { targetDiagramId: target, isDeleted } = el as PortalElement;
    if (target && (was?.isDeleted !== isDeleted || was.targetDiagramId !== target)) {
      levels.push(target);
    }
  }
  return levels;
}

/**
 * How long after something loads, a teammate changes it, or a card comes or
 * goes (others may be somewhere else for that) levels are all looked over.
 */
const LOOK_OVER = 4000;

/**
 * Keep levels where their cards are, as this tab moves them. (A teammate's
 * tab says where theirs went. One it never got to say, or moved before
 * levels followed, is put right as its diagrams load.)
 */
export function followMovedLevels(): () => void {
  let touched = new Set<string>();
  let looking: ReturnType<typeof setTimeout> | null = null;
  const follow = (levels: Iterable<string>) => {
    const { diagrams, moveLevels } = useDiagramStore.getState();
    const { elements } = useElementsStore.getState();
    const moved = movedLevels(levels, diagrams, elements, isDiagramLoaded);
    if (moved.size === 0) return;
    moveLevels(moved);
    void saveMoves(moved);
  };
  const settle = () => {
    const levels = touched;
    touched = new Set();
    follow(levels);
  };
  const lookOver = () => {
    looking = null;
    if (usePermissionStore.getState().canEdit) follow(useDiagramStore.getState().diagrams.keys());
  };
  const unsubscribe = useElementsStore.subscribe((state, prev) => {
    if (state.elements === prev.elements) return;
    if (isApplyingUnrecorded()) {
      looking ??= setTimeout(lookOver, LOOK_OVER);
      return;
    }
    const levels = cardsChanged(prev.elements, state.elements);
    if (levels.length === 0) return;
    looking ??= setTimeout(lookOver, LOOK_OVER);
    if (touched.size === 0) onceSettled(() => queueMicrotask(settle));
    for (const id of levels) touched.add(id);
  });
  const retry = () => void saveMoves();
  window.addEventListener('online', retry);
  return () => {
    unsubscribe();
    if (looking) clearTimeout(looking);
    window.removeEventListener('online', retry);
  };
}
