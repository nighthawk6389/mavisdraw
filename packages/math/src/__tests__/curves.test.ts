import { describe, expect, it } from 'vitest';
import type { LinearElement } from '@mavisdraw/types';
import { cubicPoint, curvePath, curveSegments } from '../index';

type At = [number, number];
const RIGHT: At = [1, 0.5];
const LEFT: At = [0, 0.5];
const TOP: At = [0.5, 0];

/** A curved connector from 0, 0, at these dots of the shapes it joins. */
const curve = (points: At[], from?: At, end?: At) =>
  ({
    x: 0,
    y: 0,
    points: [[0, 0], ...points],
    startBinding: { elementId: 'a', gap: 0, ...(from && { anchor: from }) },
    endBinding: { elementId: 'b', gap: 0, ...(end && { anchor: end }) },
  }) as unknown as LinearElement;
type Shape = { x: number; y: number; width: number; height: number; angle?: number };
const only = (el: LinearElement, shapes: Record<string, Shape> = {}) => {
  const [segment] = curveSegments(el, (id) => shapes[id]);
  const { cp1, cp2, end } = segment;
  const round = (p: { x: number; y: number }) => [Math.round(p.x) + 0, Math.round(p.y) + 0];
  const at = (t: number) => cubicPoint({ x: 0, y: 0 }, cp1, cp2, end, t);
  return { cp1: round(cp1), cp2: round(cp2), middle: round(at(0.5)) };
};

describe('a curved connector', () => {
  it('leaves and arrives straight out of the sides it’s at', () => {
    expect(only(curve([[300, 200]], RIGHT, LEFT))).toEqual({
      cp1: [150, 0],
      cp2: [150, 200],
      middle: [150, 100],
    });
    const { cp1, cp2 } = only(curve([[300, 200]], RIGHT, TOP));
    expect([cp1[1], cp2[0]]).toEqual([0, 300]);
    // Level with each other there's nothing to curve for
    expect(only(curve([[20, 0]], RIGHT, LEFT))).toMatchObject({ cp1: [10, 0], cp2: [10, 0] });
  });

  it('turns with its shapes', () => {
    // On their right and left, a quarter turned: below one and above the other
    const turned = { width: 100, height: 40, angle: Math.PI / 2 };
    const shapes = { a: { ...turned, x: -50, y: -70 }, b: { ...turned, x: 50, y: 330 } };
    const { cp1, cp2 } = only(curve([[100, 300]], RIGHT, LEFT), shapes);
    expect([cp1, cp2]).toEqual([
      [0, 150],
      [100, 150],
    ]);
  });

  it('doesn’t set off from a dot it isn’t at', () => {
    // Its dot is on the right, but it faces the shape above
    const shapes = { a: { x: -50, y: 0, width: 100, height: 40 } };
    const { cp1, cp2 } = only(curve([[0, -300]], RIGHT), shapes);
    expect([cp1, cp2]).toEqual([only(curve([[0, -300]])).cp1, only(curve([[0, -300]])).cp2]);
  });

  it('is seen beside its shapes when both ends are on the same side, however near', () => {
    for (const y of [300, -300]) {
      expect(only(curve([[0, y]], RIGHT, RIGHT)).middle).toEqual([60, y / 2]);
      expect(only(curve([[0, y]], LEFT, LEFT)).middle).toEqual([-60, y / 2]);
    }
    expect(only(curve([[0, 40]], RIGHT, RIGHT)).middle).toEqual([30, 20]);
  });

  it('goes around, not back through its shapes, when both ends face away', () => {
    const { cp1, cp2, middle } = only(curve([[-300, 0]], RIGHT, LEFT));
    expect(cp1[0]).toBeGreaterThan(0);
    expect(cp2[0]).toBeLessThan(-300);
    expect(Math.abs(middle[1])).toBe(90);
    // With room between them it needs no help
    expect(only(curve([[-300, 300]], RIGHT, LEFT)).cp1[1]).toBe(0);
  });

  it('comes to a loose end from where it set off to, and bows between shapes that only face', () => {
    expect(only(curve([[200, 100]], RIGHT))).toMatchObject({ cp1: [100, 0], cp2: [150, 50] });
    expect(only(curve([[200, 100]], undefined, LEFT))).toMatchObject({ cp2: [100, 100] });
    expect(only(curve([[300, 0]])).middle).toEqual([150, 45]);
  });

  it('goes through its bends, and still leaves square', () => {
    const el = curve(
      [
        [100, 100],
        [300, 100],
      ],
      RIGHT,
      TOP,
    );
    const [first, last] = curveSegments(el);
    expect(first.end).toEqual({ x: 100, y: 100 });
    expect(first.cp1).toEqual({ x: 50, y: 0 });
    expect(last.cp2.x).toBe(300);
    expect(last.cp2.y).toBeLessThan(100);
    expect(curvePath([0, 0], [first])).toMatch(/^M 0 0 C 50 0 [\d. ]+ 100 100$/);
    expect(curveSegments(curve([]))).toEqual([]);
  });
});
