import { describe, expect, it } from 'vitest';
import { endLeg, moveSquareEnd } from '../squareRoute';

type Route = [number, number][];
/** Out to the right, down, and right again. */
const step: Route = [
  [0, 0],
  [60, 0],
  [60, 100],
  [200, 100],
];

const isSquare = (route: Route) =>
  route.slice(1).every(([x, y], i) => x === route[i][0] || y === route[i][1]);

describe('endLeg', () => {
  it('says which way the leg at an end runs', () => {
    expect(endLeg(step, 'start')).toBe('across');
    expect(endLeg(step.slice(0, 3), 'end')).toBe('down');
  });

  it('goes by the leg after it when its end was moved off its line, or onto its corner', () => {
    expect(endLeg([[0, 30], ...step.slice(1)], 'start')).toBe('across');
    expect(endLeg([[60, 0], ...step.slice(1)], 'start')).toBe('across');
  });

  it('says nothing of a line with no corners, or a slanted one', () => {
    expect(endLeg([step[0], step[3]], 'start')).toBeNull();
    expect(
      endLeg(
        [
          [0, 0],
          [10, 20],
          [50, 90],
        ],
        'start',
      ),
    ).toBeNull();
  });
});

describe('moveSquareEnd', () => {
  it('takes the corner next to it along, and nothing else', () => {
    expect(moveSquareEnd(step, 'start', [-20, 30])).toEqual([
      [-20, 30],
      [60, 30],
      ...step.slice(2),
    ]);
    expect(moveSquareEnd(step, 'end', [240, 140])).toEqual([
      ...step.slice(0, 2),
      [60, 140],
      [240, 140],
    ]);
  });

  it('leaves the route it was given as it was', () => {
    const before = JSON.stringify(step);
    moveSquareEnd(step, 'start', [90, 30], 'right');
    expect(JSON.stringify(step)).toBe(before);
  });

  it('keeps both legs of a route with one corner square', () => {
    const corner = step.slice(0, 3);
    expect(moveSquareEnd(corner, 'start', [0, 20])).toEqual([
      [0, 20],
      [60, 20],
      [60, 100],
    ]);
    expect(moveSquareEnd(corner, 'end', [90, 120])).toEqual([
      [0, 0],
      [90, 0],
      [90, 120],
    ]);
  });

  it('straightens an end that had been left slanted', () => {
    const slanted: Route = [[-10, -40], ...step.slice(1)];
    expect(moveSquareEnd(slanted, 'start', [0, -40])).toEqual([
      [0, -40],
      [60, -40],
      ...step.slice(2),
    ]);
  });

  it('pushes the leg ahead of a side that comes past it', () => {
    const pushed = moveSquareEnd(step, 'start', [90, 0], 'right');
    expect(pushed).toEqual([
      [90, 0],
      [106, 0],
      [106, 100],
      [200, 100],
    ]);
    // (A leg that's still ahead of it stays where it was put)
    expect(moveSquareEnd(step, 'start', [30, 0], 'right')[1]).toEqual([60, 0]);
  });

  it('goes out of a side that faces another way first, then on as before', () => {
    const above = moveSquareEnd(step, 'start', [0, -10], 'top');
    expect(above).toEqual([[0, -10], [0, -26], [60, -26], ...step.slice(2)]);
    expect(isSquare(above)).toBe(true);
    // From then on it does so by itself
    expect(moveSquareEnd(above, 'start', [5, -20], 'top')).toEqual([
      [5, -20],
      [5, -36],
      [60, -36],
      ...step.slice(2),
    ]);
    expect(isSquare(moveSquareEnd(step, 'end', [200, 60], 'top'))).toBe(true);
  });

  it('only moves the end of a line with no corners, or of a slanted one', () => {
    const line: Route = [
      [0, 0],
      [50, 80],
    ];
    expect(moveSquareEnd(line, 'end', [60, 60], 'left')).toEqual([
      [0, 0],
      [60, 60],
    ]);
  });
});
