import type { Bounds, FrameElement } from '@mavisdraw/types';
import { FRAME_TITLE, frameLinkRoom, nameText } from '@mavisdraw/math';
import { measureText } from '../../utils/fonts';

/** How heavy the words of a frame's name are that aren't in bold. */
export const FRAME_NAME_WEIGHT = 500;

/**
 * Where a frame's name is, on the canvas: above its top left corner, the
 * same size on screen at any zoom, and no wider than the frame. Null
 * without a name.
 */
export function frameTitleBox(frame: FrameElement, zoom: number): Bounds | null {
  const { text, runs } = nameText(frame);
  if (!text) return null;
  const k = 1 / Math.max(0.01, zoom);
  const { width } = measureText(text, FRAME_TITLE.fontSize, 'sans-serif', 1, runs);
  return {
    x: frame.x,
    y: frame.y - (FRAME_TITLE.gap + FRAME_TITLE.height) * k,
    // (Its weight is a little wider than what's measured)
    width: Math.max(0, Math.min(frame.width - frameLinkRoom(frame) * k, (width * 1.06 + 4) * k)),
    height: FRAME_TITLE.height * k,
  };
}
