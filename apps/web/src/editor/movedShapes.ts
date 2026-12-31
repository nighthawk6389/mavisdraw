import type { MavisElement } from '@mavisdraw/types';

/**
 * A shape that goes to another diagram is a new one there, so that undoing
 * the move brings back the one that was here. It remembers the ids it had
 * (`was`): comments on it and links to it find it by them.
 */

/** Moved more often than this, it forgets the first. */
const REMEMBERED = 20;

/** What a shape was, for the one that takes its place. */
export const wasOnce = ({ id, was }: MavisElement): string[] =>
  [...(was ?? []), id].slice(-REMEMBERED);

type Elements = ReadonlyMap<string, MavisElement>;

/** Every former id, by the shape that has it now. Worked out once for each state of the canvas. */
const formerIds = new WeakMap<Elements, Map<string, MavisElement>>();

function byFormerId(elements: Elements): Map<string, MavisElement> {
  let index = formerIds.get(elements);
  if (!index) {
    index = new Map();
    for (const el of elements.values()) {
      if (el.isDeleted || !Array.isArray(el.was)) continue;
      for (const id of el.was) if (!index.has(id)) index.set(id, el);
    }
    formerIds.set(elements, index);
  }
  return index;
}

/** The shape with this id, or the one that has taken its place. Undefined if it's gone, or isn't loaded. */
export function shapeNow(id: string, elements: Elements): MavisElement | undefined {
  const el = elements.get(id);
  return el && !el.isDeleted ? el : byFormerId(elements).get(id);
}
