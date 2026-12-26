import type { Bounds, FrameElement } from '@mavisdraw/types';
import { FRAME_TITLE, frameLinkRoom } from '@mavisdraw/math';
import { fontStack } from '../../utils/fonts';
import { wrappedTextSize } from '../../utils/textLayout';

/** The font a frame's name is drawn in, at 100%. */
export const frameTitleFont = (size: number): string => `500 ${size}px ${fontStack('sans-serif')}`;

/**
 * Where a frame's name is, on the canvas: above its top left corner, the
 * same size on screen at any zoom, and no wider than the frame. Null
 * without a name.
 */
export function frameTitleBox(frame: FrameElement, zoom: number): Bounds | null {
  const name = frame.name?.trim();
  if (!name) return null;
  const k = 1 / Math.max(0.01, zoom);
  const text = wrappedTextSize(name, Infinity, FRAME_TITLE.fontSize, 'sans-serif', 1);
  return {
    x: frame.x,
    y: frame.y - (FRAME_TITLE.gap + FRAME_TITLE.height) * k,
    // (Its weight is a little wider than what's measured)
    width: Math.max(
      0,
      Math.min(frame.width - frameLinkRoom(frame) * k, (text.width * 1.06 + 4) * k),
    ),
    height: FRAME_TITLE.height * k,
  };
}

/** A name cut to fit, with an ellipsis. */
export function fitName(name: string, width: number, measure: (s: string) => number): string {
  if (measure(name) <= width) return name;
  let low = 0;
  let high = name.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (measure(`${name.slice(0, mid).trimEnd()}…`) <= width) low = mid;
    else high = mid - 1;
  }
  return low > 0 ? `${name.slice(0, low).trimEnd()}…` : '';
}
