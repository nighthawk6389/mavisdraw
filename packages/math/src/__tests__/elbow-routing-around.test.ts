import { describe, it, expect } from 'vitest';
import { routeElbow, type ElbowBox } from '../elbow';

/** Whether any segment of the route passes through the box's inside. */
function goesThrough(route: [number, number][], b: ElbowBox): boolean {
  for (let i = 0; i < route.length - 1; i++) {
    const [x1, y1] = route[i];
    const [x2, y2] = route[i + 1];
    const steps = 50;
    for (let s = 1; s < steps; s++) {
      const x = x1 + ((x2 - x1) * s) / steps;
      const y = y1 + ((y2 - y1) * s) / steps;
      if (x > b.x + 0.5 && x < b.x + b.width - 0.5 && y > b.y + 0.5 && y < b.y + b.height - 0.5) {
        return true;
      }
    }
  }
  return false;
}
const orthogonal = (route: [number, number][]) =>
  route.slice(1).every((p, i) => p[0] === route[i][0] || p[1] === route[i][1]);
const bends = (route: [number, number][]) => route.length - 2;

describe('elbow connectors go around the shapes they join', () => {
  const a: ElbowBox = { x: 0, y: 0, width: 100, height: 60 };

  it('leaving A’s right side for B on its left: around A, not back through it', () => {
    const b: ElbowBox = { x: -300, y: 150, width: 100, height: 60 };
    const route = routeElbow([100, 30], [-200, 180], a, b); // A right middle → B right middle
    expect(orthogonal(route)).toBe(true);
    expect(goesThrough(route, a)).toBe(false);
    expect(goesThrough(route, b)).toBe(false);
    // Leaves rightwards, arrives leftwards into B's right side
    expect(route[1][0]).toBeGreaterThan(100);
    expect(route[route.length - 2][0]).toBeGreaterThan(-200);
  });

  it('facing sides: the usual three-segment route between them', () => {
    const b: ElbowBox = { x: 300, y: 200, width: 100, height: 60 };
    const route = routeElbow([100, 30], [300, 230], a, b);
    expect(orthogonal(route)).toBe(true);
    expect(goesThrough(route, a)).toBe(false);
    expect(goesThrough(route, b)).toBe(false);
    expect(bends(route)).toBe(2);
  });

  it('a fixed bottom side with the other shape level on the right: down, across, up into it', () => {
    const b: ElbowBox = { x: 400, y: 0, width: 100, height: 60 };
    const route = routeElbow([50, 60], [450, 60], a, b); // bottom middles
    expect(orthogonal(route)).toBe(true);
    expect(goesThrough(route, a)).toBe(false);
    expect(goesThrough(route, b)).toBe(false);
    expect(route[1][1]).toBeGreaterThan(60); // went down first
    expect(bends(route)).toBe(2);
  });

  it('a loose end: only the attached shape is in the way', () => {
    const route = routeElbow([100, 30], [-150, 30], a, null);
    expect(orthogonal(route)).toBe(true);
    expect(goesThrough(route, a)).toBe(false);
  });

  it('shapes too close to pass between: the plain route, not nothing', () => {
    const b: ElbowBox = { x: 105, y: 0, width: 100, height: 60 };
    const route = routeElbow([100, 30], [105, 30], a, b);
    expect(route.length).toBeGreaterThanOrEqual(2);
    expect(route[0]).toEqual([100, 30]);
    expect(route[route.length - 1]).toEqual([105, 30]);
  });
});
