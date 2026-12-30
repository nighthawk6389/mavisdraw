import { describe, expect, it } from 'vitest';
import { routeElbow } from '../elbow';

const a = { x: 0, y: 0, width: 100, height: 100 };
const b = { x: 300, y: 200, width: 100, height: 100 };
const start: [number, number] = [100, 50];
const end: [number, number] = [300, 250];
const route = (turn?: number, others: (typeof a)[] = [], box = b, to = end) =>
  routeElbow(start, to, a, box, others, 0, 0, turn === undefined ? undefined : [turn]);

describe('where a layout had an elbow connector turn', () => {
  it('it turns there, that far between its ends', () => {
    expect(route(0.25)).toEqual([
      [100, 50],
      [150, 50],
      [150, 250],
      [300, 250],
    ]);
    // …when a shape moves too: as far along the way there is now
    const moved = { ...b, x: 500 };
    expect(route(0.25, [], moved, [500, 250])[1]).toEqual([200, 50]);
  });

  it('never right against a shape', () => {
    expect(route(0)[1][0]).toBeGreaterThan(100);
    expect(route(1)[1][0]).toBeLessThan(300);
  });

  it('goes around what’s come in the way, or when they no longer face each other', () => {
    const inTheWay = { x: 130, y: 100, width: 40, height: 60 };
    const around = route(0.25, [inTheWay]);
    for (let i = 1; i < around.length; i++) {
      const [[px, py], [qx, qy]] = [around[i - 1], around[i]];
      const through =
        Math.max(px, qx) > 130 &&
        Math.min(px, qx) < 170 &&
        Math.max(py, qy) > 100 &&
        Math.min(py, qy) < 160;
      expect(through).toBe(false);
    }
    const behind = { x: -400, y: 200, width: 100, height: 100 };
    expect(route(0.25, [], behind, [-400, 250])).toEqual(route(undefined, [], behind, [-400, 250]));
  });
});

describe('where a layout had one go past something', () => {
  const [from, to] = [
    { x: 0, y: 0, width: 100, height: 100 },
    { x: 600, y: 0, width: 100, height: 100 },
  ];
  const between = { x: 300, y: -40, width: 100, height: 180 };
  const past = (turns: number[], others = [between]) =>
    routeElbow([100, 50], [600, 50], from, to, others, 0, 0, turns);

  it('off to the side, past it, and back', () => {
    expect(past([0.2, 150, 0.8])).toEqual([
      [100, 50],
      [200, 50],
      [200, 200],
      [500, 200],
      [500, 50],
      [600, 50],
    ]);
    // Told from the other end, the same way
    const back = routeElbow([600, 50], [100, 50], to, from, [between], 0, 0, [0.2, 150, 0.8]);
    expect(back).toEqual(past([0.2, 150, 0.8]).reverse());
  });

  it('and further along, to another side', () => {
    const route = past([0.1, -120, 0.7, 60, 0.9]);
    expect(route.map((p) => p[1])).toEqual([50, 50, -70, -70, 110, 110, 50, 50]);
  });

  it('not when it would come back over itself, or something’s in that way', () => {
    const own = past([]);
    expect(past([0.8, 150, 0.2])).toEqual(own);
    expect(past([0.2, 150])).toEqual(own);
    const inTheWay = { x: 320, y: 180, width: 40, height: 40 };
    expect(past([0.2, 150, 0.8], [between, inTheWay])).not.toEqual(past([0.2, 150, 0.8]));
  });

  it('nor once what it went past is gone', () => {
    expect(past([0.2, 150, 0.8], [])).toEqual([
      [100, 50],
      [600, 50],
    ]);
  });
});

describe('ways past what’s between two shapes', () => {
  type Box = { x: number; y: number; width: number; height: number };
  const box = (x: number, y: number, width = 100, height = 60): Box => ({ x, y, width, height });
  const through = (route: [number, number][], b: Box) =>
    route
      .slice(1)
      .some(
        ([qx, qy], i) =>
          Math.max(route[i][0], qx) > b.x &&
          Math.min(route[i][0], qx) < b.x + b.width &&
          Math.max(route[i][1], qy) > b.y &&
          Math.min(route[i][1], qy) < b.y + b.height,
      );

  it('goes around when an end is on a slanted side, a little inside its shape’s box', () => {
    const from = box(0, 0);
    // A bucket: narrower at the bottom, so its side's middle is 9 in from its box
    const bucket = box(600, 0);
    const between = box(300, -20, 100, 100);
    const route = routeElbow([104, 30], [605, 30], from, bucket, [between]);
    expect(route[0]).toEqual([104, 30]);
    expect(route[route.length - 1]).toEqual([605, 30]);
    expect(through(route, between)).toBe(false);
  });

  it('squeezes between shapes that leave less room than it would like, not through one', () => {
    const from = box(0, 200);
    const to = box(600, 200);
    // A wall of shapes 24 apart: no way through that's 20 clear of both sides
    const wall = Array.from({ length: 9 }, (_, i) => box(300, -272 + i * 104, 100, 80));
    const route = routeElbow([104, 230], [596, 230], from, to, wall);
    for (const b of wall) expect(through(route, b)).toBe(false);
  });

  it('takes no notice of anything but a few numbers, whatever a file says', () => {
    const plain = routeElbow(start, end, a, b, []);
    const odd = [
      { length: 1e9 + 1 },
      'turn',
      [NaN],
      ['0.2'],
      [0.2, Infinity, 0.8],
      Array.from({ length: 1001 }, (_, i) => i / 1001),
    ];
    for (const turns of odd) {
      expect(routeElbow(start, end, a, b, [], 0, undefined, turns as number[])).toEqual(plain);
    }
  });
});
