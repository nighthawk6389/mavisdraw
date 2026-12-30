import type { Point } from '@mavisdraw/types';

interface Block {
  width: number;
  height: number;
}

/** Between two blocks: more than between the shapes in one. */
const GAP = 80;
/** About a screen's width to its height. */
const SHAPE = 1.6;
/** What's laid out moves only for something clearly nearer to that. */
const MUCH = 0.75;

/** How far from a screen's shape something is, tall or wide (1: the same). */
const outOfShape = ({ width, height }: Block): number => {
  const ratio = width / Math.max(1, height) / SHAPE;
  return Math.max(ratio, 1 / ratio);
};

/**
 * Where blocks that aren't joined to one another go: in rows, in the order
 * given (as they'd be read), making a whole about the shape of a screen, small
 * ones filling in beside a tall one. Null when `asIs` (how big they are as
 * laid out so far) is good enough, or rows wouldn't be much better: one row or
 * column of a few is easy to read.
 *
 * The last `loose` of them (single shapes) go on one grid, in the cells the
 * others leave free: in line with each other however uneven those are.
 */
export function packRows(blocks: Block[], asIs: Block, loose = 0): Point[] | null {
  const enough = blocks.length > 3 ? 1.8 : 3;
  // (single shapes under what's joined are never one long column)
  const always = loose >= 3 && blocks.length > loose;
  if (blocks.length < 2 || (outOfShape(asIs) < enough && !always)) return null;
  const area = blocks.reduce((sum, b) => sum + (b.width + GAP) * (b.height + GAP), 0);
  const widest = Math.max(...blocks.map((b) => b.width));
  const rowWidth = Math.max(widest, Math.sqrt(area * SHAPE) - GAP);

  const at: Point[] = [];
  const whole: Block = { width: 0, height: 0 };
  /** How far down it's taken, from each x to the next. */
  let taken: Array<{ x: number; y: number }> = [{ x: 0, y: 0 }];
  const singles = blocks.slice(blocks.length - loose);
  for (const block of blocks.slice(0, blocks.length - loose)) {
    // As high up as there's room for it, then as far left; not above the one
    // before it, so they're read in their order
    let best: Point | null = null;
    const row = at[at.length - 1]?.y ?? 0;
    taken.forEach(({ x }, i) => {
      if (x > 0 && x + block.width > rowWidth + 0.01) return;
      let y = Math.max(row, taken[i].y);
      for (let k = i + 1; k < taken.length && taken[k].x < x + block.width; k++)
        y = Math.max(y, taken[k].y);
      if (!best || y < best.y - 0.01) best = { x, y };
    });
    const { x, y } = best!;
    at.push({ x, y });
    whole.width = Math.max(whole.width, x + block.width);
    whole.height = Math.max(whole.height, y + block.height);
    const [end, down] = [x + block.width + GAP, y + block.height + GAP];
    const after = [...taken].reverse().find((t) => t.x <= end)!.y;
    taken = [
      ...taken.filter((t) => t.x < x),
      { x, y: down },
      { x: end, y: after },
      ...taken.filter((t) => t.x > end),
    ].filter((t, i, all) => i === 0 || Math.abs(t.y - all[i - 1].y) > 0.01);
  }
  if (singles.length > 0) {
    // (as wide as nearly all of them: the odd wide one takes two cells, or more)
    const widths = singles.map((b) => b.width).sort((a, b) => a - b);
    const cell = {
      width: widths[Math.floor((widths.length - 1) * 0.85)] + GAP,
      height: Math.max(...singles.map((b) => b.height)) + GAP,
    };
    const columns = Math.max(1, Math.floor((rowWidth + GAP + 0.01) / cell.width));
    const freeFrom = Array.from({ length: columns }, (_, c) => {
      const [x, end] = [c * cell.width, (c + 1) * cell.width - GAP];
      return Math.max(
        ...taken.filter((t, i) => t.x < end && (taken[i + 1]?.x ?? Infinity) > x).map((t) => t.y),
      );
    });
    let next = 0;
    for (let y = Math.min(...freeFrom); next < singles.length; y += cell.height) {
      for (let c = 0; c < columns && next < singles.length; c++) {
        const { width, height } = singles[next];
        const across = Math.min(columns, Math.ceil((width + GAP / 3) / cell.width));
        const free = freeFrom.slice(c, c + across);
        if (free.length < across || free.some((from) => from > y + 0.01)) continue;
        next += 1;
        at.push({ x: c * cell.width, y });
        whole.width = Math.max(whole.width, c * cell.width + width);
        whole.height = Math.max(whole.height, y + height);
        c += across - 1;
      }
    }
  }
  return always || outOfShape(whole) < outOfShape(asIs) * MUCH ? at : null;
}
