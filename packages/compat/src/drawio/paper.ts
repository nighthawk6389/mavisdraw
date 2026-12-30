import type { Diagram, FrameElement, MavisElement } from '@mavisdraw/types';
import { blank } from './shapes';
import { PAPER } from './style';

/** Room left between what's on a coloured page and its edges. */
const MARGIN = 20;

/**
 * A page of a colour of its own, as a frame round what's on it: the canvas
 * is everyone's own colour, and white words on a dark page would be lost.
 */
export function paperBehind(
  id: string,
  diagram: Diagram,
  elements: MavisElement[],
): FrameElement | null {
  const colour = diagram.viewBackgroundColor.toLowerCase();
  if (colour === PAPER || elements.length === 0) return null;
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  const reach = (x: number, y: number) => {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  };
  for (const el of elements) {
    if ('points' in el) for (const [x, y] of el.points) reach(el.x + x, el.y + y);
    else {
      reach(el.x, el.y);
      reach(el.x + el.width, el.y + el.height);
    }
  }
  return {
    ...blank(id, diagram.id),
    type: 'frame',
    name: '',
    x: left - MARGIN,
    y: top - MARGIN,
    width: right - left + 2 * MARGIN,
    height: bottom - top + 2 * MARGIN,
    strokeWidth: 0,
    backgroundColor: colour,
    fillStyle: 'solid',
  };
}
