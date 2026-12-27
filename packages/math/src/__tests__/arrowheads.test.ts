import { describe, expect, it } from 'vitest';
import { arrowheadParts, routeEnds } from '../arrowheads';

const points = (d: string) =>
  [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)(?= [LAZ]|$| L)/g)].map(([, x, y]) => [+x, +y]);

describe('arrowheads', () => {
  it('a plain one is two strokes that meet at the tip, open at the back', () => {
    const [head, ...rest] = arrowheadParts('arrow', [100, 50], 0, 2);
    expect(rest).toEqual([]);
    expect(head.fill).toBeNull();
    expect(head.d).toBe('M 91.34 55 L 100 50 L 91.34 45');
  });

  it('turns with the line, and grows with its width', () => {
    // Arriving from above: the back is above the tip
    const [down] = arrowheadParts('triangle', [10, 10], Math.PI / 2, 1);
    expect(points(down.d)[0]).toEqual([10, 10]);
    expect(points(down.d).every(([, y]) => y <= 10)).toBe(true);
    const width = (sw: number) => {
      const ys = points(arrowheadParts('triangle', [0, 0], 0, sw)[0].d).map(([, y]) => y);
      return Math.max(...ys) - Math.min(...ys);
    };
    expect(width(6)).toBeGreaterThan(width(2));
  });

  it('outlined ones hide the line they end; crow’s feet spread at the shape', () => {
    for (const kind of ['triangle-outline', 'diamond-outline', 'circle'] as const) {
      expect(arrowheadParts(kind, [0, 0], 0, 2).map((p) => p.fill)).toEqual(['paper']);
    }
    for (const kind of ['triangle', 'diamond', 'dot'] as const) {
      expect(arrowheadParts(kind, [0, 0], 0, 2).map((p) => p.fill)).toEqual(['ink']);
    }
    const [foot] = arrowheadParts('many', [0, 0], 0, 2);
    expect(foot.d).toBe('M 0 5 L -11.5 0 L 0 -5');
    // One more part says how few there can be
    for (const kind of ['one', 'one-or-many', 'zero-or-one', 'zero-or-many'] as const) {
      expect(arrowheadParts(kind, [0, 0], 0, 2)).toHaveLength(2);
    }
    expect(arrowheadParts('none', [0, 0], 0, 2)).toEqual([]);
    expect(arrowheadParts(undefined, [0, 0], 0, 2)).toEqual([]);
    expect(arrowheadParts('something new', [0, 0], 0, 2)).toEqual([]);
  });

  it('a line’s ends point along it; a curve’s along where it arrives from', () => {
    const line = routeEnds([
      [0, 0],
      [50, 0],
      [50, 80],
    ])!;
    expect(line.start).toEqual({ tip: [0, 0], angle: Math.PI });
    expect(line.end.tip).toEqual([50, 80]);
    expect(line.end.angle).toBeCloseTo(Math.PI / 2);

    // Bowed: it doesn't arrive straight from its other end
    const bow = routeEnds(
      [
        [0, 0],
        [100, 0],
      ],
      true,
    )!;
    expect(Math.abs(bow.end.angle)).toBeGreaterThan(0.3);
    const through = routeEnds(
      [
        [0, 0],
        [50, 60],
        [100, 0],
      ],
      true,
    )!;
    expect(through.end.angle).toBeLessThan(0);
    expect(routeEnds([[0, 0]])).toBeNull();
  });
});
