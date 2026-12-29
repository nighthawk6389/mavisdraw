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
  /** The shapes a connector joins: it stays off them too when that isn't far. */
  ends: Box[] = [],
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
  let above = selection.y - gap - bar.height;
  let below = bottom + gap;
  for (const end of ends) {
    if (!meet({ x, y: 0, ...bar }, { ...end, y: 0, height: 1 })) continue;
    const over = end.y - GAP - bar.height;
    const under = end.y + end.height + GAP;
    if (above - over < MOST_ASIDE) above = Math.min(above, over);
    if (under - below < MOST_ASIDE) below = Math.max(below, under);
  }
  const spots = [
    ...(above >= EDGE ? [at(above, 'above')] : []),
    ...(below + bar.height <= canvas.height - EDGE ? [at(below, 'below')] : []),
    at(EDGE, 'below'),
  ];
  // Beside what's in the way there may be no room (a phone), but on another
  // side of the selection; if nowhere, where the least of it is covered
  const covered = spots.map((spot) =>
    taken.reduce((area, box) => area + shared({ ...spot, ...bar }, box), 0),
  );
  return spots[covered.indexOf(Math.min(...covered))];
}

/** How much two boxes overlap. */
const shared = (a: Box, b: Box): number =>
  Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));

const meet = (a: Box, b: Box): boolean =>
  a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

/** The nearest x that clears what's in the way: past it, towards the middle of the canvas. */
function beside(taken: Box[], bar: Box, canvas: Size): number {
  let { x } = bar;
  for (const box of taken) {
    const { y, width, height } = bar;
    if (!meet({ x: x - EDGE, y, width: width + 2 * EDGE, height }, box)) continue;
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

const floating = () => Array.from(document.querySelectorAll<HTMLElement>('[data-over-canvas]'));

/** What floats over the canvas (the tools, the inspector's panels), as boxes in it. */
function overCanvas(canvas: HTMLElement): Box[] {
  const page = canvas.getBoundingClientRect();
  return floating().flatMap((holder) => {
    const at = holder.getBoundingClientRect();
    return (Array.from(holder.children) as HTMLElement[]).flatMap((el) => {
      const { offsetWidth: width, offsetHeight: height } = el;
      if (width === 0 || height === 0) return [];
      // (Where it is once it has slid in, not on its way there)
      const x = at.left - page.left + el.offsetLeft;
      return [{ x, y: at.top - page.top + el.offsetTop, width, height }];
    });
  });
}

/** Calls back when something over the canvas comes, goes or changes size. Returns how to stop. */
export function watchOverCanvas(changed: () => void): () => void {
  const holders = floating();
  const sizes = new ResizeObserver(changed);
  const watch = () => {
    sizes.disconnect();
    holders.forEach((holder) => Array.from(holder.children).forEach((el) => sizes.observe(el)));
  };
  const comings = new MutationObserver(() => {
    watch();
    changed();
  });
  holders.forEach((holder) => comings.observe(holder, { childList: true }));
  watch();
  return () => {
    sizes.disconnect();
    comings.disconnect();
  };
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
  ends: Box[] = [],
): void {
  const size = { width: bar.offsetWidth, height: bar.offsetHeight };
  const room = { width: canvas.clientWidth, height: canvas.clientHeight };
  const at = placeToolbar(around, size, room, beyond, overCanvas(canvas), ends);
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
