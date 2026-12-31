/**
 * When the canvas gets narrower (a column opens beside it), how
 * far to scroll so the selection, visible before, isn't left under the
 * column. Positive moves the view's content left. 0 when nothing needs to
 * change, or when the selection was already off-screen or can't fit anyway.
 *
 * Screen coordinates: the selection's left/right edges relative to the
 * canvas's left side.
 */
export function shiftToKeepInView(
  selection: { left: number; right: number },
  oldWidth: number,
  newWidth: number,
  margin = 24,
): number {
  if (newWidth >= oldWidth) return 0;
  // Not on screen before: the person wasn't looking at it
  if (selection.left >= oldWidth || selection.right <= 0) return 0;
  const overflow = selection.right - (newWidth - margin);
  if (overflow <= 0) return 0;
  // Move it left, but never push its left edge off the canvas
  const room = Math.max(0, selection.left - margin);
  return Math.min(overflow, room);
}

/**
 * Whether the whole diagram was on screen, across, and a narrower canvas
 * would now cut it off: then it's framed again beside the panel that opened.
 */
export function wasAllInView(
  content: { x: number; width: number },
  viewport: { zoom: number; scrollX: number },
  oldWidth: number,
  newWidth: number,
): boolean {
  const left = content.x * viewport.zoom + viewport.scrollX;
  const right = left + content.width * viewport.zoom;
  return left >= 0 && right <= oldWidth && right > newWidth - 24;
}

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * How far to move the view so a sheet that opened over part of the canvas
 * (`cover`: a phone's, along the bottom, or down the right with it on its
 * side) doesn't cover the selection: up or left, but never off the canvas.
 */
export function shiftOutFromUnder(
  selection: Box,
  cover: Box,
  canvas: Box,
  margin = 24,
): { x: number; y: number } {
  const still = { x: 0, y: 0 };
  const under =
    selection.right > cover.left &&
    selection.left < cover.right &&
    selection.bottom > cover.top &&
    selection.top < cover.bottom;
  if (!under) return still;
  if (cover.right - cover.left > (canvas.right - canvas.left) * 0.8) {
    const room = Math.max(0, selection.top - canvas.top - margin);
    return { x: 0, y: -Math.min(selection.bottom - cover.top + margin, room) };
  }
  const room = Math.max(0, selection.left - canvas.left - margin);
  return { x: -Math.min(selection.right - cover.left + margin, room), y: 0 };
}

/**
 * The view after the phone was turned: what was in the middle (or the
 * selection, if it was on screen) is as far across and down as it was.
 */
export function turnedView<V extends { scrollX: number; scrollY: number }>(
  view: V,
  before: { width: number; height: number },
  after: { width: number; height: number },
  selection: Box | null,
): V {
  let at = { x: before.width / 2, y: before.height / 2 };
  if (selection) {
    const x = (selection.left + selection.right) / 2;
    const y = (selection.top + selection.bottom) / 2;
    if (x > 0 && x < before.width && y > 0 && y < before.height) at = { x, y };
  }
  return {
    ...view,
    scrollX: view.scrollX + at.x * (after.width / before.width - 1),
    scrollY: view.scrollY + at.y * (after.height / before.height - 1),
  };
}
