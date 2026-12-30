import type { MavisElement, RectangleElement } from '@mavisdraw/types';
import type { Box } from './library.js';

/**
 * What a connector's label is written on: the page, or the coloured box it's
 * in. The patch that keeps lines out of its words is of that colour, not to
 * show.
 */

/** A box filled with one colour, by its place from the bottom up. */
interface Covering extends Box {
  at: number;
  color: string;
}

/** What's written on in a diagram: how `labelPaper` knows what's under a label. */
export interface Papers {
  /** The topmost first. */
  coverings: Covering[];
  /** Each element's place from the bottom up. */
  order: Map<string, number>;
}

/** Whether a shape covers all of its box with one colour. */
export function isCovering(el: MavisElement): boolean {
  if (el.isDeleted || el.angle || (el.opacity ?? 100) < 100) return false;
  if (el.type !== 'rectangle' && el.type !== 'frame') return false;
  if (el.type === 'rectangle' && (el as RectangleElement).stencil) return false;
  return el.fillStyle === 'solid' && /^#[0-9a-f]{3,6}$/i.test(el.backgroundColor ?? '');
}

/** …of these, which are as they're drawn (their colours too), from the bottom up. */
export function papersOf(elements: Iterable<MavisElement>): Papers {
  const coverings: Covering[] = [];
  const order = new Map<string, number>();
  let at = 0;
  for (const el of elements) {
    order.set(el.id, at);
    if (isCovering(el)) {
      const { x, y, width, height, backgroundColor: color } = el;
      coverings.push({ at, x, y, width, height, color });
    }
    at++;
  }
  return { coverings: coverings.reverse(), order };
}

/**
 * The colour a connector's label is written on: that of the topmost box it's
 * in, or else null: the page. `torn`: it's over the edge of one, so partly on
 * something else. (Not for one it goes right across, like a bar on a line:
 * that's hidden like the line.)
 */
export function labelPaper(
  { coverings, order }: Papers,
  connectorId: string,
  words: Box,
): { color: string | null; torn: boolean } {
  const top = order.get(connectorId) ?? Infinity;
  let torn = false;
  for (const { at, x, y, width, height, color } of coverings) {
    if (at >= top) continue;
    const apart =
      words.x >= x + width ||
      x >= words.x + words.width ||
      words.y >= y + height ||
      y >= words.y + words.height;
    if (apart) continue;
    const inside =
      words.x >= x &&
      words.y >= y &&
      words.x + words.width <= x + width &&
      words.y + words.height <= y + height;
    if (inside) return { color, torn };
    const across =
      (words.x < x && words.x + words.width > x + width) ||
      (words.y < y && words.y + words.height > y + height);
    if (!across) torn = true;
  }
  return { color: null, torn };
}
