import type { Point } from '@mavisdraw/types';

interface Size {
  width: number;
  height: number;
}

/**
 * Where boxes go side by side, in their order, in rows that together are
 * somewhat wider than high, as a window is. From the top left corner.
 */
export function shelves(sizes: readonly Size[], gap: number): Point[] {
  const area = sizes.reduce((sum, s) => sum + (s.width + gap) * (s.height + gap), 0);
  const across = Math.max(Math.sqrt(area * 1.6), ...sizes.map((s) => s.width));
  let [x, y, high] = [0, 0, 0];
  return sizes.map(({ width, height }) => {
    if (x > 0 && x + width > across) {
      y += high + gap;
      [x, high] = [0, 0];
    }
    const at = { x, y };
    x += width + gap;
    high = Math.max(high, height);
    return at;
  });
}
