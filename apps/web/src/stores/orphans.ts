import type { LinearElement, MavisElement } from '@mavisdraw/types';
import { cascadeDelete, isLinear } from './elementBindings';
import { diffElementMaps } from './history';

/**
 * Puts right what a change left behind, when it was made without knowing of
 * someone else's: a shape deleted (or undone) just as a teammate wrote in it
 * would leave their words in the air, and an arrow they joined to it on
 * nothing. `changed`: the elements it changed, already so in `next`. `gone`:
 * those of them that were taken away by us, which connectors go along with,
 * as they do with Delete; from others' they're only let go of, where they are.
 *
 * Everyone works out the same from the same map. Returns what it changed.
 */
export function withoutOrphans(
  next: Map<string, MavisElement>,
  changed: ReadonlySet<string>,
  gone: ReadonlySet<string> = new Set(),
): readonly string[] {
  const live = (id: string) => {
    const el = next.get(id);
    return !!el && !el.isDeleted;
  };
  const drop: string[] = [];
  const letGo: string[] = [];
  /** An end on something that isn't there any more (not one that hasn't arrived yet). */
  const isLoose = (el: LinearElement, end: LinearElement['startBinding']) =>
    !!end &&
    !!next.get(end.elementId)?.isDeleted &&
    (changed.has(end.elementId) || changed.has(el.id));

  for (const el of next.values()) {
    if (el.isDeleted) continue;
    if (el.type === 'text' && el.containerId) {
      if (!changed.has(el.id) && !changed.has(el.containerId)) continue;
      const holder = next.get(el.containerId);
      if (!holder) continue;
      const listed = holder.boundElements.filter((b) => b.type === 'text' && live(b.id));
      // (Two people wrote in an empty shape at once: the words it says it has are kept)
      const second = listed.length > 0 && !listed.some((b) => b.id === el.id);
      if (holder.isDeleted || second) drop.push(el.id);
    } else if (isLinear(el)) {
      const loose = [el.startBinding, el.endBinding].filter((end) => isLoose(el, end));
      if (loose.length === 0) continue;
      const goes = !el.isLocked && loose.some((end) => gone.has(end!.elementId));
      (goes ? drop : letGo).push(el.id);
    }
  }
  if (drop.length === 0 && letGo.length === 0) return [];

  const before = new Map(next);
  cascadeDelete(next, drop);
  for (const id of letGo) {
    const el = next.get(id) as LinearElement;
    if (el.isDeleted) continue;
    next.set(id, {
      ...el,
      startBinding: isLoose(el, el.startBinding) ? null : el.startBinding,
      endBinding: isLoose(el, el.endBinding) ? null : el.endBinding,
      version: el.version + 1,
      updatedAt: Date.now(),
    });
  }
  return diffElementMaps(before, next);
}
