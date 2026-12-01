import { describe, it, expect } from 'vitest';
import type { LinearElement } from '@mavisdraw/types';
import { drawingFrom } from '../stores/collaborationStore';

describe('a shape a teammate is drawing, as it arrives', () => {
  it('keeps a shape we can draw, with only the fields drawing it needs', () => {
    const d = drawingFrom({
      id: 'abc',
      type: 'rectangle',
      x: 10,
      y: 20,
      width: 100,
      height: 60,
      strokeColor: '#e03131',
      onclick: 'alert(1)',
    })!;
    expect(d).toMatchObject({
      type: 'rectangle',
      x: 10,
      y: 20,
      width: 100,
      strokeColor: '#e03131',
    });
    expect('onclick' in d).toBe(false);
    expect(d.id).toBe('drawing:abc');
  });

  it('drops what isn’t a shape, or has no place', () => {
    expect(drawingFrom(null)).toBeNull();
    expect(drawingFrom('rectangle')).toBeNull();
    expect(drawingFrom({ type: 'portal', x: 0, y: 0, width: 1, height: 1 })).toBeNull();
    expect(drawingFrom({ type: 'rectangle', x: 'a', y: 0, width: 1, height: 1 })).toBeNull();
    expect(drawingFrom({ type: 'rectangle', x: Infinity, y: 0, width: 1, height: 1 })).toBeNull();
  });

  it('keeps a line’s points (well-formed ones, and not endlessly many)', () => {
    const points = [[0, 0], 'x', [1, NaN], ...Array.from({ length: 3000 }, (_, i) => [i, i])];
    const d = drawingFrom({
      type: 'freedraw',
      x: 0,
      y: 0,
      width: 1,
      height: 1,
      points,
    }) as LinearElement;
    expect(d.points[0]).toEqual([0, 0]);
    expect(d.points.length).toBeLessThanOrEqual(2000);
    expect(d.points.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]))).toBe(true);
  });
});
