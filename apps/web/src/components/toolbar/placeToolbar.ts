interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
interface Size {
  width: number;
  height: number;
}

/** Past the rotation handle and the add-next arrows around a shape. */
const CLEAR_OF_HANDLES = 56;
/** A connector has nothing beyond its own line. */
const CLEAR_OF_LINE = 20;
const EDGE = 8;

/**
 * Where a selection's toolbar goes (screen coordinates, in the canvas):
 * centred above it, below when there's no room above, and at the top of the
 * canvas when the selection fills it. Null when none of it is on screen.
 */
export function placeToolbar(
  selection: Box,
  bar: Size,
  canvas: Size,
  around: 'handles' | 'near' = 'handles',
): { x: number; y: number; side: 'above' | 'below' } | null {
  const right = selection.x + selection.width;
  const bottom = selection.y + selection.height;
  if (right < 0 || bottom < 0 || selection.x > canvas.width || selection.y > canvas.height) {
    return null;
  }
  const gap = around === 'handles' ? CLEAR_OF_HANDLES : CLEAR_OF_LINE;
  const x = Math.max(
    EDGE,
    Math.min(selection.x + selection.width / 2 - bar.width / 2, canvas.width - bar.width - EDGE),
  );
  const above = selection.y - gap - bar.height;
  if (above >= EDGE) return { x, y: above, side: 'above' };
  const below = bottom + gap;
  if (below + bar.height <= canvas.height - EDGE) return { x, y: below, side: 'below' };
  return { x, y: EDGE, side: 'below' };
}
