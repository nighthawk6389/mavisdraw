import type { Viewport } from '@mavisdraw/types';

/** A view of a diagram, and how big the canvas was that it was saved from. */
export interface SavedView extends Viewport {
  width?: number;
  height?: number;
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Room kept around what a saved view shows (screen px). */
const MARGIN_PX = 16;

/**
 * What a saved view shows, for a canvas of another size (someone else's, a
 * phone's, the editor's own without its bars): the part of the content in it,
 * or all of the view when there's nothing there. Null for one saved without
 * its size.
 */
export function boxOfView(view: SavedView, content: Box | null): Box | null {
  const { zoom, scrollX, scrollY, width, height } = view;
  if (!width || !height) return null;
  const all = {
    x: -scrollX / zoom,
    y: -scrollY / zoom,
    width: width / zoom,
    height: height / zoom,
  };
  if (!content) return all;
  const margin = MARGIN_PX / zoom;
  const x = Math.max(all.x, content.x - margin);
  const y = Math.max(all.y, content.y - margin);
  const right = Math.min(all.x + all.width, content.x + content.width + margin);
  const bottom = Math.min(all.y + all.height, content.y + content.height + margin);
  // (Beside everything: an empty spot is what was saved)
  if (right - x <= margin || bottom - y <= margin) return all;
  return { x, y, width: right - x, height: bottom - y };
}

/** How close such a view may get: as close as it was, or closer on a bigger canvas. */
export function zoomOfView(view: SavedView, width: number, height: number): number {
  const { zoom, width: w = width, height: h = height } = view;
  return zoom * Math.max(1, Math.min(width / w, height / h));
}
