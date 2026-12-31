import type { MavisElement } from '@mavisdraw/types';
import { isFrame, type Named } from '@mavisdraw/math';

/** A name for a new frame on a diagram: the first "Frame N" that isn't taken. */
export function nextFrameName(elements: Iterable<MavisElement>, diagramId: string): string {
  const taken = new Set<string>();
  for (const el of elements) {
    if (isFrame(el) && !el.isDeleted && el.diagramId === diagramId) taken.add(el.name);
  }
  let n = 1;
  while (taken.has(`Frame ${n}`)) n++;
  return `Frame ${n}`;
}

/** What a nested system is called until it's given a name. */
export const UNNAMED_PORTAL = 'Nested diagram';
/** …and what they used to be. */
const WAS_UNNAMED = 'Portal';

/** Whether it still has the name it was drawn with, not one that it's been given. */
export const isUnnamed = (el: Named): boolean =>
  isFrame(el)
    ? !el.name || /^Frame \d+$/.test(el.name)
    : !el.label || el.label === UNNAMED_PORTAL || el.label === WAS_UNNAMED;
