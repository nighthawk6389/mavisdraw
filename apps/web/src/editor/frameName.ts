import type { MavisElement } from '@mavisdraw/types';
import { isFrame } from '@mavisdraw/math';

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
