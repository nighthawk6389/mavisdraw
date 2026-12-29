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
 * given (as they'd be read), making a whole about the shape of a screen.
 * Null when `asIs` (how big they are as laid out so far) is good enough, or
 * rows wouldn't be much better: one row or column of a few is easy to read.
 */
export function packRows(blocks: Block[], asIs: Block): Point[] | null {
  if (blocks.length < 2 || outOfShape(asIs) < 3) return null;
  const area = blocks.reduce((sum, b) => sum + (b.width + GAP) * (b.height + GAP), 0);
  const widest = Math.max(...blocks.map((b) => b.width));
  const rowWidth = Math.max(widest, Math.sqrt(area * SHAPE) - GAP);

  const at: Point[] = [];
  const whole: Block = { width: 0, height: 0 };
  let x = 0;
  let y = 0;
  for (const block of blocks) {
    if (x > 0 && x + block.width > rowWidth) {
      x = 0;
      y = whole.height + GAP;
    }
    at.push({ x, y });
    x += block.width + GAP;
    whole.width = Math.max(whole.width, x - GAP);
    whole.height = Math.max(whole.height, y + block.height);
  }
  return outOfShape(whole) < outOfShape(asIs) * MUCH ? at : null;
}
