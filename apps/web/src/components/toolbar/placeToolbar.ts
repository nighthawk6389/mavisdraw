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

/** Past the add-next arrows around a shape. */
const CLEAR_OF_HANDLES = 46;
/** A connector has nothing beyond its own line. */
const CLEAR_OF_LINE = 24;
const EDGE = 8;
/** Between a toolbar and what opens from it. */
const GAP = 6;
/** How far from its button something may open to leave the selection in sight. */
const MOST_ASIDE = 180;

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
  /** What floats over the canvas already (the tools, the style panel): it keeps clear of them. */
  taken: Box[] = [],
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
  const at = (y: number, side: 'above' | 'below') => ({
    x: beside(taken, { x, y, ...bar }, canvas),
    y,
    side,
  });
  const above = selection.y - gap - bar.height;
  if (above >= EDGE) return at(above, 'above');
  const below = bottom + gap;
  if (below + bar.height <= canvas.height - EDGE) return at(below, 'below');
  return at(EDGE, 'below');
}

/** The nearest x that clears what's in the way: past it, towards the middle of the canvas. */
function beside(taken: Box[], bar: Box, canvas: Size): number {
  let { x } = bar;
  for (const box of taken) {
    const covers =
      x < box.x + box.width + EDGE &&
      x + bar.width + EDGE > box.x &&
      bar.y < box.y + box.height &&
      bar.y + bar.height > box.y;
    if (!covers) continue;
    const onLeft = box.x + box.width / 2 < canvas.width / 2;
    const clear = onLeft ? box.x + box.width + EDGE : box.x - EDGE - bar.width;
    // (A phone hasn't room for both)
    if (clear >= EDGE && clear + bar.width <= canvas.width - EDGE) x = clear;
  }
  return x;
}

/**
 * Where what opens from a toolbar goes, relative to the toolbar: from its
 * button, inside the canvas; away from the selection when there's room,
 * else on the other side, else on the roomier one, to scroll.
 */
export function placePopover(
  bar: Box,
  button: { x: number; width: number },
  popover: Size,
  canvas: Size,
  side: 'above' | 'below',
  selection?: Box,
): { x: number; y: number; maxHeight: number } {
  const above = bar.y - GAP - EDGE;
  const below = canvas.height - EDGE - (bar.y + bar.height + GAP);
  const first = side === 'above' ? above : below;
  const second = side === 'above' ? below : above;
  const up =
    popover.height <= first
      ? side === 'above'
      : popover.height <= second
        ? side === 'below'
        : above > below;
  const maxHeight = Math.max(120, up ? above : below);
  const height = Math.min(popover.height, maxHeight);
  const furthest = canvas.width - EDGE - popover.width;
  let x = Math.max(EDGE, Math.min(bar.x + button.x + button.width / 2 - 28, furthest));
  // Opening towards the selection: beside it, to see what changes, if that's near enough
  if (selection && up !== (side === 'above')) {
    const right = Math.max(x, selection.x + selection.width + GAP * 2);
    const left = Math.min(x, selection.x - GAP * 2 - popover.width);
    if (right <= furthest && right - x <= MOST_ASIDE) x = right;
    else if (left >= EDGE && x - left <= MOST_ASIDE) x = left;
  }
  return { x: x - bar.x, y: up ? -GAP - height : bar.height + GAP, maxHeight };
}

/** What floats over the canvas (the tools, the inspector's panels), as boxes in it. */
function overCanvas(canvas: HTMLElement): Box[] {
  const page = canvas.getBoundingClientRect();
  return Array.from(document.querySelectorAll('[data-over-canvas] > *')).flatMap((el) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return [];
    return [{ x: r.left - page.left, y: r.top - page.top, width: r.width, height: r.height }];
  });
}

/**
 * Put a toolbar by what it's for (`around`, in canvas pixels), and what's
 * open from it (its `[data-popover]`) by the button that opened it.
 */
export function placeBar(
  bar: HTMLElement,
  canvas: HTMLElement,
  around: Box,
  beyond: 'handles' | 'near',
): void {
  const size = { width: bar.offsetWidth, height: bar.offsetHeight };
  const room = { width: canvas.clientWidth, height: canvas.clientHeight };
  const at = placeToolbar(around, size, room, beyond, overCanvas(canvas));
  bar.style.visibility = at ? 'visible' : 'hidden';
  if (!at) return;
  const x = Math.round(at.x);
  const y = Math.round(at.y);
  bar.style.transform = `translate(${x}px, ${y}px)`;
  const popover = bar.querySelector<HTMLElement>('[data-popover]');
  if (!popover) return;
  const button = bar.querySelector<HTMLElement>('button[aria-expanded="true"]');
  popover.style.maxHeight = '';
  const to = placePopover(
    { x, y, ...size },
    { x: button?.offsetLeft ?? 0, width: button?.offsetWidth ?? size.width },
    { width: popover.offsetWidth, height: popover.offsetHeight },
    room,
    at.side,
    around,
  );
  popover.style.left = `${Math.round(to.x)}px`;
  popover.style.top = `${Math.round(to.y)}px`;
  popover.style.maxHeight = `${Math.round(to.maxHeight)}px`;
}
