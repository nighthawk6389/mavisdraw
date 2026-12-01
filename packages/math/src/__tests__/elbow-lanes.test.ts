import { describe, it, expect } from 'vitest';
import { elbowLane, routeElbow, type ElbowBox } from '../elbow';

type Pt = [number, number];

const box = (x: number, y: number, width = 100, height = 60): ElbowBox => ({ x, y, width, height });

function legs(route: Pt[]): Array<[Pt, Pt]> {
  return route.slice(1).map((p, i) => [route[i], p] as [Pt, Pt]);
}

/** Two legs lying on the same line for more than a point. */
function overlap([a, b]: [Pt, Pt], [c, d]: [Pt, Pt]): boolean {
  if (a[1] === b[1] && c[1] === d[1] && a[1] === c[1]) {
    const lo = Math.max(Math.min(a[0], b[0]), Math.min(c[0], d[0]));
    const hi = Math.min(Math.max(a[0], b[0]), Math.max(c[0], d[0]));
    return hi - lo > 0.5;
  }
  if (a[0] === b[0] && c[0] === d[0] && a[0] === c[0]) {
    const lo = Math.max(Math.min(a[1], b[1]), Math.min(c[1], d[1]));
    const hi = Math.min(Math.max(a[1], b[1]), Math.max(c[1], d[1]));
    return hi - lo > 0.5;
  }
  return false;
}

/** A horizontal leg and a vertical one crossing inside both. */
function cross([a, b]: [Pt, Pt], [c, d]: [Pt, Pt]): boolean {
  const h = a[1] === b[1] ? [a, b] : c[1] === d[1] ? [c, d] : null;
  const v = a[0] === b[0] ? [a, b] : c[0] === d[0] ? [c, d] : null;
  if (!h || !v || h[0] === v[0]) return false;
  const y = h[0][1];
  const x = v[0][0];
  const inside = (t: number, p: number, q: number) => t > Math.min(p, q) && t < Math.max(p, q);
  return inside(x, h[0][0], h[1][0]) && inside(y, v[0][1], v[1][1]);
}

function apart(one: Pt[], two: Pt[]): void {
  for (const p of legs(one)) {
    for (const q of legs(two)) {
      expect(overlap(p, q), `${JSON.stringify(p)} lies on ${JSON.stringify(q)}`).toBe(false);
      expect(cross(p, q) || cross(q, p), `${JSON.stringify(p)} crosses ${JSON.stringify(q)}`).toBe(
        false,
      );
    }
  }
}

describe('elbow connectors between the same two shapes run in lanes', () => {
  const a = box(0, 0);
  const b = box(300, 200);

  it('side by side: neither shares a leg with the other nor crosses it, going down', () => {
    const upper = routeElbow([100, 22], [300, 222], a, b, [], -8);
    const lower = routeElbow([100, 38], [300, 238], a, b, [], 8);
    apart(upper, lower);
    // Each still leaves and arrives through the sides
    expect(upper[1][1]).toBe(22);
    expect(lower[lower.length - 2][1]).toBe(238);
  });

  it('a reply going back the other way nests with its request', () => {
    const request = routeElbow([100, 22], [300, 222], a, b, [], -8);
    const reply = routeElbow([300, 238], [100, 38], b, a, [], 8);
    apart(request, reply);
  });

  it('going up, and three at once', () => {
    const c = box(300, -250);
    const routes = [-16, 0, 16].map((lane) =>
      routeElbow([100, 30 + lane], [300, -220 + lane], a, c, [], lane),
    );
    apart(routes[0], routes[1]);
    apart(routes[1], routes[2]);
    apart(routes[0], routes[2]);
  });

  it('one above the other: lanes side by side', () => {
    const below = box(150, 250);
    const left = routeElbow([42, 60], [192, 250], a, below, [], -8);
    const right = routeElbow([58, 60], [208, 250], a, below, [], 8);
    apart(left, right);
    expect(left[1][0]).toBe(42);
  });

  it('around a shape in the way, both go round the same side, side by side', () => {
    const left = box(0, 0);
    const right = box(500, 0);
    const between = [box(180, -60, 140, 180)];
    const request = routeElbow([100, 22], [500, 22], left, right, between, -8);
    const reply = routeElbow([500, 38], [100, 38], right, left, between, 8);
    // Both go round it (more than the two ends), never through it, apart all the way
    expect(request.length).toBeGreaterThan(2);
    expect(reply.length).toBeGreaterThan(2);
    apart(request, reply);
    const through = (route: Pt[]) =>
      legs(route).some(([p, q]) =>
        p[1] === q[1]
          ? p[1] > -60 && p[1] < 120 && Math.max(p[0], q[0]) > 180 && Math.min(p[0], q[0]) < 320
          : p[0] > 180 && p[0] < 320 && Math.max(p[1], q[1]) > -60 && Math.min(p[1], q[1]) < 120,
      );
    expect(through(request)).toBe(false);
    expect(through(reply)).toBe(false);
    // The same side of it: both above, or both below
    const below = (route: Pt[]) => Math.max(...route.map((p) => p[1])) > 120;
    expect(below(request)).toBe(below(reply));
  });

  it('lane 0 is the route it always was', () => {
    expect(routeElbow([100, 30], [300, 230], a, b, [], 0)).toEqual(
      routeElbow([100, 30], [300, 230], a, b),
    );
  });
});

describe('which lane a connector is in', () => {
  const joined = {
    startBinding: { elementId: 'a', gap: 0 },
    endBinding: { elementId: 'b', gap: 0 },
  };
  const a = box(0, 0);
  const b = box(300, 200);

  it('how far both ends sit beside the middles of their sides', () => {
    expect(elbowLane(joined, [100, 22], [300, 222], a, b)).toBe(-8);
    expect(elbowLane(joined, [42, 60], [300, 222], a, b)).toBe(0);
  });

  it('none when the ends sit differently, placed by the app or turned; from the dot when pinned', () => {
    expect(elbowLane(joined, [100, 22], [300, 230], a, b)).toBe(0);
    expect(elbowLane(joined, [100, 30], [300, 230], a, b)).toBe(0);
    const pinned = { ...joined, endBinding: { elementId: 'b', gap: 0, anchor: [0, 0.3] as Pt } };
    expect(elbowLane(pinned, [100, 22], [300, 222], a, b)).toBe(0);
    // At its dot (y 218): no lane; beside it as far as beside A's middle: that lane
    expect(elbowLane(pinned, [100, 30], [300, 218], a, b)).toBe(0);
    expect(elbowLane(pinned, [100, 22], [300, 210], a, b)).toBe(-8);
    expect(elbowLane({ ...joined, autoRoute: true }, [100, 22], [300, 222], a, b)).toBe(0);
    expect(elbowLane(joined, [100, 22], [300, 222], { ...a, angle: 0.3 }, b)).toBe(0);
    expect(elbowLane(joined, [100, 22], [300, 222], a, null)).toBe(0);
  });
});
