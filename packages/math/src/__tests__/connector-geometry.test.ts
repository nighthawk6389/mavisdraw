import { describe, it, expect } from 'vitest';
import { segmentCrossesRect, smoothCurveSegments } from '../index';

describe('segmentCrossesRect', () => {
  const box = { x: 100, y: 100, width: 100, height: 50 };

  it('a line through a box crosses it; one beside or short of it does not', () => {
    expect(segmentCrossesRect({ x: 0, y: 125 }, { x: 300, y: 125 }, box)).toBe(true);
    expect(segmentCrossesRect({ x: 0, y: 90 }, { x: 300, y: 90 }, box)).toBe(false);
    expect(segmentCrossesRect({ x: 0, y: 125 }, { x: 90, y: 125 }, box)).toBe(false);
  });

  it('padding keeps lines from grazing it; an end inside counts', () => {
    expect(segmentCrossesRect({ x: 0, y: 95 }, { x: 300, y: 95 }, box)).toBe(false);
    expect(segmentCrossesRect({ x: 0, y: 95 }, { x: 300, y: 95 }, box, 8)).toBe(true);
    expect(segmentCrossesRect({ x: 150, y: 125 }, { x: 400, y: 400 }, box)).toBe(true);
  });
});

describe('smoothCurveSegments', () => {
  it('passes through every point, one segment between each pair', () => {
    const points = [
      { x: 0, y: 0 },
      { x: 100, y: -60 },
      { x: 200, y: -60 },
      { x: 300, y: 0 },
    ];
    const segments = smoothCurveSegments(points);
    expect(segments.map((s) => s.end)).toEqual(points.slice(1));
    // Leaves along the first leg, arrives along the last
    expect(segments[0].cp1.x).toBeGreaterThan(0);
    expect(segments[0].cp1.y).toBeLessThan(0);
    expect(segments[2].cp2.y).toBeLessThan(0);
    expect(smoothCurveSegments([{ x: 0, y: 0 }])).toEqual([]);
  });
});
