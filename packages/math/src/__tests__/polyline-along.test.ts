import { describe, it, expect } from 'vitest';
import { fractionAlongPolyline, pointAlongPolyline } from '../point';

const L: [number, number][] = [
  [0, 0],
  [100, 0],
  [100, 100],
];

describe('points along a polyline', () => {
  it('finds the point a fraction of the way along, by length', () => {
    expect(pointAlongPolyline(L, 0)).toEqual([0, 0]);
    expect(pointAlongPolyline(L, 0.5)).toEqual([100, 0]);
    expect(pointAlongPolyline(L, 0.75)).toEqual([100, 50]);
    expect(pointAlongPolyline(L, 1)).toEqual([100, 100]);
    // Out of range is clamped
    expect(pointAlongPolyline(L, 2)).toEqual([100, 100]);
  });

  it('and the fraction of the way along of the nearest point to one off it', () => {
    expect(fractionAlongPolyline(L, { x: 50, y: -20 })).toBeCloseTo(0.25);
    expect(fractionAlongPolyline(L, { x: 130, y: 50 })).toBeCloseTo(0.75);
    expect(fractionAlongPolyline(L, { x: -50, y: 0 })).toBe(0);
    // Round trip
    const [x, y] = pointAlongPolyline(L, 0.4);
    expect(fractionAlongPolyline(L, { x, y })).toBeCloseTo(0.4);
  });
});
