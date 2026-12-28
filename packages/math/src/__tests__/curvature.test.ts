import { describe, expect, it } from 'vitest';
import type { LinearElement } from '@mavisdraw/types';
import { curvatureOf, getCubicControlPoints } from '../index';

/** Which way a curved connector bows. */
const curve = (to: [number, number], from?: [number, number], end?: [number, number]) =>
  ({
    points: [[0, 0], to],
    startBinding: { elementId: 'a', gap: 0, ...(from && { anchor: from }) },
    endBinding: { elementId: 'b', gap: 0, ...(end && { anchor: end }) },
  }) as unknown as LinearElement;
/** How far its control points are from the line between its ends, to the right and down. */
const bow = (el: LinearElement) => {
  const [, [x, y]] = el.points;
  const [, c] = getCubicControlPoints({ x: 0, y: 0 }, { x, y }, curvatureOf(el));
  return { x: Math.round(c.x - x / 3), y: Math.round(c.y - y / 3) };
};

describe('a curved connector', () => {
  it('bows out on the side both its ends are on, either way round', () => {
    for (const y of [300, -300]) {
      expect(bow(curve([0, y], [1, 0.5], [1, 0.2]))).toEqual({ x: 60, y: 0 });
      expect(bow(curve([0, y], [0, 0.5], [0, 0.2]))).toEqual({ x: -60, y: 0 });
    }
    expect(bow(curve([300, 0], [0.5, 0], [0.5, 0])).y).toBe(-60);
    expect(bow(curve([300, 0], [0.5, 1], [0.5, 1])).y).toBe(60);
  });

  it('is seen beside its shapes however near its ends are', () => {
    expect(bow(curve([0, 40], [1, 0.5], [1, 0.2])).x).toBe(40);
  });

  it('is as it was between sides that face, or with an end that isn’t at a spot', () => {
    expect(curvatureOf(curve([300, 40], [1, 0.5], [0, 0.5]))).toBe(0.5);
    expect(curvatureOf(curve([300, 40], [1, 0.5]))).toBe(0.5);
  });
});
