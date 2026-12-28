import { describe, it, expect } from 'vitest';
import {
  getConnectionSide,
  calculateElbowRoute,
  facingSides,
  openSides,
  routeElbow,
  sideMidpoint,
} from '../elbow';

describe('getConnectionSide', () => {
  // Rectangle at (100, 100) with width=200, height=100
  const x = 100, y = 100, w = 200, h = 100;

  it('returns top when point is near top edge', () => {
    expect(getConnectionSide(200, 100, x, y, w, h)).toBe('top');
  });

  it('returns bottom when point is near bottom edge', () => {
    expect(getConnectionSide(200, 200, x, y, w, h)).toBe('bottom');
  });

  it('returns left when point is near left edge', () => {
    expect(getConnectionSide(100, 150, x, y, w, h)).toBe('left');
  });

  it('returns right when point is near right edge', () => {
    expect(getConnectionSide(300, 150, x, y, w, h)).toBe('right');
  });

  it('handles corner — picks top over left when equidistant (top wins)', () => {
    // At top-left corner (100, 100), distTop=0, distLeft=0 — top wins (checked first)
    const side = getConnectionSide(100, 100, x, y, w, h);
    expect(side).toBe('top');
  });

  it('goes by the share of the side, so a wide box’s ends aren’t all top or bottom', () => {
    // 20 in from the left (a tenth of its width), 25 down (a quarter of its height)
    expect(getConnectionSide(120, 125, x, y, w, h)).toBe('left');
  });

  it('a point past one edge only is on that side, however near a corner it is', () => {
    expect(getConnectionSide(101, 90, x, y, w, h)).toBe('top');
    expect(getConnectionSide(310, 199, x, y, w, h)).toBe('right');
  });

  it('handles point at center of bottom edge', () => {
    expect(getConnectionSide(200, 200, x, y, w, h)).toBe('bottom');
  });
});

describe('calculateElbowRoute', () => {
  it('returns straight line for nearly aligned points (vertical)', () => {
    const start: [number, number] = [100, 100];
    const end: [number, number] = [102, 300];
    const result = calculateElbowRoute(start, end);
    expect(result).toEqual([start, end]);
  });

  it('returns straight line for nearly aligned points (horizontal)', () => {
    const start: [number, number] = [100, 100];
    const end: [number, number] = [400, 103];
    const result = calculateElbowRoute(start, end);
    expect(result).toEqual([start, end]);
  });

  it('uses horizontal-first heuristic when |dx| > |dy| and no directions', () => {
    const start: [number, number] = [0, 0];
    const end: [number, number] = [200, 100];
    const result = calculateElbowRoute(start, end);
    // Midpoint heuristic: midX = 100
    expect(result).toEqual([
      [0, 0],
      [100, 0],
      [100, 100],
      [200, 100],
    ]);
  });

  it('uses vertical-first heuristic when |dy| > |dx| and no directions', () => {
    const start: [number, number] = [0, 0];
    const end: [number, number] = [100, 200];
    const result = calculateElbowRoute(start, end);
    // Midpoint heuristic: midY = 100
    expect(result).toEqual([
      [0, 0],
      [0, 100],
      [100, 100],
      [100, 200],
    ]);
  });

  it('routes upward first when startDir is top', () => {
    const start: [number, number] = [0, 0];
    const end: [number, number] = [200, -50];
    const result = calculateElbowRoute(start, end, 'top');
    // Should depart upward (y - MARGIN), then horizontal to end
    expect(result[0]).toEqual([0, 0]);
    expect(result[1][0]).toBe(0); // same x
    expect(result[1][1]).toBeLessThan(0); // moved up
    // Last point is end
    expect(result[result.length - 1]).toEqual([200, -50]);
  });

  it('routes rightward first when startDir is right', () => {
    const start: [number, number] = [0, 0];
    const end: [number, number] = [200, 100];
    const result = calculateElbowRoute(start, end, 'right');
    expect(result[0]).toEqual([0, 0]);
    expect(result[1][0]).toBeGreaterThan(0); // moved right
    expect(result[1][1]).toBe(0); // same y
    expect(result[result.length - 1]).toEqual([200, 100]);
  });

  it('routes with both directions', () => {
    const start: [number, number] = [0, 0];
    const end: [number, number] = [200, 100];
    const result = calculateElbowRoute(start, end, 'top', 'right');
    expect(result[0]).toEqual([0, 0]);
    expect(result[result.length - 1]).toEqual([200, 100]);
    // All segments should be axis-aligned
    for (let i = 0; i < result.length - 1; i++) {
      const dx = Math.abs(result[i + 1][0] - result[i][0]);
      const dy = Math.abs(result[i + 1][1] - result[i][1]);
      expect(dx === 0 || dy === 0).toBe(true);
    }
  });

  it('routes with endDir only', () => {
    const start: [number, number] = [0, 0];
    const end: [number, number] = [200, 100];
    const result = calculateElbowRoute(start, end, null, 'bottom');
    expect(result[0]).toEqual([0, 0]);
    expect(result[result.length - 1]).toEqual([200, 100]);
    expect(result.length).toBeGreaterThanOrEqual(3);
  });

  it('all segments are right-angle (axis-aligned)', () => {
    const start: [number, number] = [50, 50];
    const end: [number, number] = [300, 200];
    const result = calculateElbowRoute(start, end, 'left', 'top');
    for (let i = 0; i < result.length - 1; i++) {
      const dx = Math.abs(result[i + 1][0] - result[i][0]);
      const dy = Math.abs(result[i + 1][1] - result[i][1]);
      expect(dx === 0 || dy === 0).toBe(true);
    }
  });
});

describe('facingSides', () => {
  const box = (x: number, y: number, w = 100, h = 60) => ({ x, y, width: w, height: h });

  it('side by side: right of the left one to left of the right one', () => {
    expect(facingSides(box(0, 0), box(300, 40))).toEqual(['right', 'left']);
    expect(facingSides(box(300, 40), box(0, 0))).toEqual(['left', 'right']);
  });

  it('stacked: bottom of the upper one to top of the lower one', () => {
    expect(facingSides(box(0, 0), box(40, 300))).toEqual(['bottom', 'top']);
    expect(facingSides(box(40, 300), box(0, 0))).toEqual(['top', 'bottom']);
  });

  it('picks the axis with the bigger gap', () => {
    // 250 apart sideways, 100 apart vertically: side by side
    expect(facingSides(box(0, 0), box(350, 160))).toEqual(['right', 'left']);
    // 50 apart sideways, 200 apart vertically: stacked
    expect(facingSides(box(0, 0), box(150, 260))).toEqual(['bottom', 'top']);
  });

  it('a loose end is a point', () => {
    expect(facingSides(box(0, 0), { x: 50, y: 400, width: 0, height: 0 })).toEqual([
      'bottom',
      'top',
    ]);
  });

  it('gives the middle of a side, a gap outside it', () => {
    expect(sideMidpoint(box(0, 0), 'right', 4)).toEqual([104, 30]);
    expect(sideMidpoint(box(0, 0), 'top')).toEqual([50, 0]);
  });
});

describe('openSides', () => {
  const box = (x: number, y: number, width = 100, height = 60) => ({ x, y, width, height });
  const a = box(0, 0);
  const below = box(0, 300);

  it('are the ones facing each other, with room to come out there', () => {
    expect(openSides(a, below, [a, below])).toEqual(['bottom', 'top']);
    // Clear of the middle, or far enough down
    expect(openSides(a, below, [box(60, 68), box(-90, 68, 100, 60)])).toEqual(['bottom', 'top']);
    expect(openSides(a, below, [box(0, 110)])).toEqual(['bottom', 'top']);
  });

  it('are the next ones when something’s right against them, toward the other end first', () => {
    const under = box(0, 68);
    expect(openSides(a, box(40, 300), [under])).toEqual(['right', 'top']);
    expect(openSides(a, box(-40, 300), [under])).toEqual(['left', 'top']);
    expect(openSides(a, box(40, 300), [under, box(108, 0)])).toEqual(['left', 'top']);
    expect(openSides(below, a, [box(0, 232)])).toEqual(['right', 'bottom']);
  });

  it('stay when there’s no way out, and for what the ends are in', () => {
    const shut = [box(0, 68), box(108, 0), box(-108, 0)];
    expect(openSides(a, below, shut)).toEqual(['bottom', 'top']);
    // (A table it's in a cell of, and what's in a table's own cells)
    expect(openSides(a, below, [box(-20, -20, 400, 100)])).toEqual(['bottom', 'top']);
    expect(openSides(a, below, [box(30, 38, 40, 21)])).toEqual(['bottom', 'top']);
    // An end that isn't at a shape has no sides to choose from
    expect(openSides(a, box(50, 300, 0, 0), [box(0, 270, 100, 20)])).toEqual(['bottom', 'top']);
  });
});

describe('a route back to the side it left', () => {
  const upper = { x: 0, y: 0, width: 200, height: 100 };
  const lower = { x: 40, y: 200, width: 160, height: 100 };
  const out = (route: [number, number][]) => Math.max(...route.map(([x]) => x)) - 200;

  it('goes out far enough for its label to be beside the shapes', () => {
    const between = (label?: number) =>
      routeElbow([200, 50], [200, 250], upper, lower, [], 0, label);
    expect(out(between())).toBe(20);
    // A short one fits as it is; for a long one it's half of it and an arrowhead
    expect(out(between(0))).toBe(20);
    expect(out(between(120))).toBe(80);
    expect(between(120)).toEqual([
      [200, 50],
      [280, 50],
      [280, 250],
      [200, 250],
    ]);
    const own = routeElbow([0, 30], [0, 70], upper, upper, [], 0, 120);
    expect(own[0]).toEqual([0, 30]);
    expect(own[1]).toEqual([-80, 30]);
    expect(own.at(-1)).toEqual([0, 70]);
  });

  it('stays close when there’s something there, and above and below', () => {
    const beside = { x: 230, y: 100, width: 100, height: 60 };
    const route = routeElbow([200, 50], [200, 250], upper, lower, [beside], 0, 120);
    expect(route).toEqual(routeElbow([200, 50], [200, 250], upper, lower, [beside]));
    const under = [[60, 100] as [number, number], [140, 100] as [number, number]] as const;
    expect(routeElbow(under[0], under[1], upper, upper, [], 0, 120)).toEqual(
      routeElbow(under[0], under[1], upper, upper),
    );
  });
});
