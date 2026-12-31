import { describe, it, expect } from 'vitest';
import type { MavisElement } from '@mavisdraw/types';
import {
  elbowLabelPoint,
  hiddenByLabel,
  isElbowObstacle,
  labelBackdrop,
  labelBesideShort,
  routeElbow,
  type ElbowBox,
} from '../elbow';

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

describe('through a crowd', () => {
  /** Columns of tables, as a large database is laid out. */
  const tables = Array.from({ length: 120 }, (_, i) => ({
    x: Math.floor(i / 12) * 400 + ((i * 7) % 30),
    y: (i % 12) * 330 + ((i * 13) % 40),
    width: 260,
    height: 180 + ((i * 29) % 80),
  }));
  const out = (b: ElbowBox): [number, number] => [b.x + b.width + 4, b.y + b.height / 3];
  const into = (b: ElbowBox): [number, number] => [b.x - 4, b.y + b.height / 2];

  it('goes between them, square, with no more bends than that takes', () => {
    for (const [i, j] of [
      [0, 40],
      [5, 63],
      [11, 97],
      [30, 119],
      [47, 60],
    ]) {
      const [a, b] = [tables[i], tables[j]];
      const others = tables.filter((t) => t !== a && t !== b);
      const route = routeElbow(out(a), into(b), a, b, others);
      expect(orthogonal(route)).toBe(true);
      expect(others.filter((t) => goesThrough(route, t))).toEqual([]);
      // (Two for each column it goes past, and the two of any connector)
      const past = Math.floor(j / 12) - Math.floor(i / 12) - 1;
      expect(bends(route)).toBeLessThanOrEqual(2 + 2 * Math.max(1, past));
    }
  });

  it('is the same way every time, whatever was looked for in between', () => {
    const [a, b, c] = [tables[2], tables[88], tables[31]];
    const others = tables.filter((t) => t !== a && t !== b);
    const first = routeElbow(out(a), into(b), a, b, others);
    routeElbow(out(c), into(b), c, b, tables.slice(40, 44));
    routeElbow([0, 0], [900, 700]);
    expect(routeElbow(out(a), into(b), a, b, others)).toEqual(first);
  });
});

describe('shapes close together that face each other', () => {
  const left = { x: 0, y: 0, width: 100, height: 60 };
  /** Never back over where it's been: each leg goes on, or turns. */
  const turnsBack = (route: [number, number][]) =>
    route.some(([x, y], i) => {
      const [a, b] = [route[i - 1], route[i + 1]];
      if (!a || !b) return false;
      return (x - a[0]) * (b[0] - x) + (y - a[1]) * (b[1] - y) < 0;
    });

  it.each([8, 20, 36, 39.5, 40, 60])('are joined with one turn halfway, %d apart', (gap) => {
    const right = { x: 100 + gap, y: 40, width: 100, height: 60 };
    const route = routeElbow([100, 20], [right.x, 80], left, right);
    expect(turnsBack(route)).toBe(false);
    expect(route.slice(1, -1)).toEqual([
      [100 + gap / 2, 20],
      [100 + gap / 2, 80],
    ]);
    // The same from above to below
    const flip = ([x, y]: [number, number]): [number, number] => [y, x];
    const turned = (b: typeof left) => ({ x: b.y, y: b.x, width: b.height, height: b.width });
    const down = routeElbow([80, right.x], [20, 100], turned(right), turned(left));
    expect(down).toEqual([...route].reverse().map(flip));
  });
});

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

  it('stacked apart and offset: bends halfway down the gap, not hard by either shape', () => {
    const b: ElbowBox = { x: 400, y: 500, width: 100, height: 60 };
    const route = routeElbow([50, 60], [450, 500], a, b); // A bottom middle → B top middle
    expect(route).toEqual([
      [50, 60],
      [50, 280],
      [450, 280],
      [450, 500],
    ]);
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

describe('elbow connectors go around other shapes in the way', () => {
  const a: ElbowBox = { x: 0, y: 0, width: 100, height: 60 };
  const b: ElbowBox = { x: 500, y: 0, width: 100, height: 60 };

  it('a shape between the two it joins: around it, not through it', () => {
    const middle: ElbowBox = { x: 220, y: -20, width: 120, height: 100 };
    const route = routeElbow([100, 30], [500, 30], a, b, [middle]);
    expect(orthogonal(route)).toBe(true);
    for (const box of [a, b, middle]) expect(goesThrough(route, box)).toBe(false);
    // Without it, the straight run between them
    expect(routeElbow([100, 30], [500, 30], a, b)).toEqual([
      [100, 30],
      [500, 30],
    ]);
  });

  it('a row of shapes in the way: one detour around them all', () => {
    const row = [0, 1, 2].map((i) => ({ x: 160 + i * 110, y: -30, width: 80, height: 120 }));
    const route = routeElbow([100, 30], [500, 30], a, b, row);
    expect(orthogonal(route)).toBe(true);
    for (const box of row) expect(goesThrough(route, box)).toBe(false);
    expect(bends(route)).toBeLessThanOrEqual(4);
  });

  it('through the gap between two shapes when that’s shorter than around them', () => {
    const upper: ElbowBox = { x: 250, y: -200, width: 100, height: 200 };
    const lower: ElbowBox = { x: 250, y: 100, width: 100, height: 200 };
    const route = routeElbow([100, 30], [500, 30], a, b, [upper, lower]);
    expect(goesThrough(route, upper)).toBe(false);
    expect(goesThrough(route, lower)).toBe(false);
    // Stays between them rather than going round the outside
    expect(Math.min(...route.map((p) => p[1]))).toBeGreaterThan(-20);
    expect(Math.max(...route.map((p) => p[1]))).toBeLessThan(120);
  });

  it('shapes far from the route don’t change it', () => {
    const far: ElbowBox = { x: 250, y: 600, width: 100, height: 100 };
    expect(routeElbow([100, 30], [500, 30], a, b, [far])).toEqual(
      routeElbow([100, 30], [500, 30], a, b),
    );
  });

  it('a box drawn around both ends (a group) doesn’t count', () => {
    const group: ElbowBox = { x: -50, y: -50, width: 700, height: 160 };
    expect(routeElbow([100, 30], [500, 30], a, b, [group])).toEqual([
      [100, 30],
      [500, 30],
    ]);
  });

  it('no way past the others: around the joined shapes only, never nothing', () => {
    // A wall that touches the ends' shapes on both sides
    const wall: ElbowBox = { x: 150, y: -2000, width: 50, height: 4000 };
    const route = routeElbow([100, 30], [500, 30], a, b, [wall]);
    expect(route[0]).toEqual([100, 30]);
    expect(route[route.length - 1]).toEqual([500, 30]);
    expect(goesThrough(route, a)).toBe(false);
  });

  it('many shapes on the diagram: still quick', () => {
    const grid: ElbowBox[] = [];
    for (let i = 0; i < 20; i++) {
      for (let j = 0; j < 20; j++) grid.push({ x: i * 150, y: j * 120, width: 90, height: 60 });
    }
    const t = performance.now();
    for (let n = 0; n < 20; n++) {
      const route = routeElbow([90, 30], [2790, 2310], grid[0], grid[grid.length - 1], grid);
      expect(orthogonal(route)).toBe(true);
    }
    // About 5 ms each on a laptop; the bound only catches a blow-up (a busy
    // CI machine running every package's tests at once is several times slower)
    expect((performance.now() - t) / 20).toBeLessThan(100);
  });
});

describe('elbow connectors take the plain way when it passes others by', () => {
  const box = (x: number, y: number, width: number, height: number): ElbowBox => ({
    x,
    y,
    width,
    height,
  });

  it('turns halfway between rows with little tags on them, rather than round each', () => {
    // 40 between the rows, a tag of 10 on each: 10 left on either side
    const [above, below] = [box(0, 0, 50, 30), box(140, 70, 50, 30)];
    const tags = [box(20, 30, 10, 10), box(90, 60, 10, 10), box(160, 60, 10, 10)];
    const others = [box(70, 70, 50, 30), box(70, 0, 50, 30), ...tags];
    const route = routeElbow([165, 70], [25, 30], below, above, others);
    expect(route).toEqual([
      [165, 70],
      [165, 50],
      [25, 50],
      [25, 30],
    ]);
  });

  it('goes straight to what it is level with, close by another', () => {
    const [a, b] = [box(0, 0, 100, 60), box(300, 0, 100, 60)];
    const near = box(150, 38, 60, 60);
    expect(routeElbow([100, 30], [300, 30], a, b, [near])).toEqual([
      [100, 30],
      [300, 30],
    ]);
    // …but not on it
    const across = routeElbow([100, 30], [300, 30], a, b, [box(150, 33, 60, 60)]);
    expect(across.length).toBeGreaterThan(2);
  });

  it('goes between two shapes rather than a long way round them both', () => {
    const [a, b] = [box(0, 0, 100, 60), box(600, 300, 100, 60)];
    // A gap of 34 between them: less than a full margin on both sides
    const walls = [box(300, -400, 60, 560), box(300, 194, 60, 700)];
    const route = routeElbow([100, 30], [600, 330], a, b, walls);
    expect(walls.some((w) => goesThrough(route, w))).toBe(false);
    const ys = route.map(([, y]) => y);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(30);
    expect(Math.max(...ys)).toBeLessThanOrEqual(330);
  });
});

describe('where an elbow connector’s label sits by default', () => {
  // Hub at the left, three targets stacked on the right: right, down, right
  const route: [number, number][] = [
    [100, 30],
    [250, 30],
    [250, 330],
    [400, 330],
  ];

  it('leaving a hub (a fan-out): on its last leg, its own', () => {
    expect(elbowLabelPoint(route, 3, 1)).toEqual([325, 330]);
  });

  it('arriving where many arrive (a fan-in): on its first leg', () => {
    expect(elbowLabelPoint(route, 1, 3)).toEqual([175, 30]);
  });

  it('a label wider than that leg goes halfway instead of onto the shape', () => {
    expect(elbowLabelPoint(route, 3, 1, { width: 30, height: 20 })).toEqual([325, 330]);
    expect(elbowLabelPoint(route, 3, 1, { width: 400, height: 20 })).toBeNull();
  });

  it('otherwise halfway along as any connector, or when that leg is too short', () => {
    expect(elbowLabelPoint(route, 2, 2)).toBeNull();
    expect(
      elbowLabelPoint(
        [
          [0, 0],
          [0, 100],
          [20, 100],
        ],
        3,
        1,
      ),
    ).toBeNull();
  });

  it('tables are shapes to go around, frames and arrows aren’t', () => {
    const is = (type: string) =>
      isElbowObstacle({ type, width: 10, height: 10, isDeleted: false } as MavisElement);
    expect([is('table'), is('portal'), is('frame'), is('arrow')]).toEqual([
      true,
      true,
      false,
      false,
    ]);
  });
});

describe('what a connector’s label hides of its line', () => {
  const box = { x: 0, y: 0, width: 100, height: 24 };

  it('takes in the line running along its top and bottom on a small step', () => {
    // In along the bottom edge, up in the middle, out along the top
    const step: [number, number][] = [
      [-60, 25],
      [50, 25],
      [50, -1],
      [160, -1],
    ];
    expect(labelBackdrop(box, step, 2)).toEqual({ x: 0, y: -3, width: 100, height: 30 });
  });

  it('takes in the line running along its sides', () => {
    const step: [number, number][] = [
      [-2, -60],
      [-2, 12],
      [102, 12],
      [102, 80],
    ];
    expect(labelBackdrop(box, step, 2)).toEqual({ x: -4, y: 0, width: 108, height: 24 });
  });

  it('is the label’s own box on a line through it, or one that stays clear of it', () => {
    expect(
      labelBackdrop(
        box,
        [
          [-60, 12],
          [160, 12],
        ],
        2,
      ),
    ).toEqual(box);
    expect(
      labelBackdrop(
        box,
        [
          [50, -80],
          [50, 80],
        ],
        2,
      ),
    ).toEqual(box);
    // (Past its end, or well above it)
    expect(
      labelBackdrop(
        box,
        [
          [-60, 25],
          [0, 25],
        ],
        2,
      ),
    ).toEqual(box);
    expect(
      labelBackdrop(
        box,
        [
          [-60, -14],
          [160, -14],
        ],
        2,
      ),
    ).toEqual(box);
    expect(labelBackdrop(box, [], 2)).toEqual(box);
  });
});

describe('what is hidden behind a label', () => {
  const across: [number, number][] = [
    [0, 0],
    [200, 0],
  ];
  const size = { width: 60, height: 20 };
  const behind = (at: [number, number]) =>
    hiddenByLabel({ route: across, bends: across, strokeWidth: 2 }, at, size);

  it('is a box round the words on their line, with room either side', () => {
    const box = { x: 64, y: -12, width: 72, height: 24 };
    expect(behind([100, 0])).toEqual(box);
    // (Up to where they touch it)
    expect(behind([100, -6])).toEqual({ ...box, y: -18 });
  });

  it('is only the words for those beside their line', () => {
    expect(behind([100, -40])).toEqual({ x: 70, y: -50, ...size });
    expect(behind([100, -10])).toEqual({ x: 70, y: -20, ...size });
    // (Any more would hide the short line it's next to)
    const down: [number, number][] = [
      [0, 0],
      [0, 40],
    ];
    const line = { route: down, bends: down, strokeWidth: 2 };
    expect(hiddenByLabel(line, [35, 20], size)).toEqual({ x: 5, y: 10, ...size });
  });
});

describe('labelBesideShort', () => {
  const label = { width: 60, height: 20 };
  const line = (...route: [number, number][]) => route;

  it('leaves a label on a line with room for both', () => {
    expect(labelBesideShort(line([0, 0], [200, 0]), [100, 0], label)).toEqual([100, 0]);
    // Down, it only takes its height of the line
    expect(labelBesideShort(line([0, 0], [0, 70]), [0, 35], label)).toEqual([0, 35]);
    expect(labelBesideShort(line([0, 0], [80, 0]), [40, 0], null)).toEqual([40, 0]);
  });

  it('goes above a short line across, and right of a short one down, whichever way it runs', () => {
    const above = [40, -(10 + 5)];
    expect(labelBesideShort(line([0, 0], [80, 0]), [40, 0], label)).toEqual(above);
    expect(labelBesideShort(line([80, 0], [0, 0]), [40, 0], label)).toEqual(above);
    const right = [30 + 5, 20];
    expect(labelBesideShort(line([0, 0], [0, 40]), [0, 20], label)).toEqual(right);
    expect(labelBesideShort(line([0, 40], [0, 0]), [0, 20], label)).toEqual(right);
  });

  it('follows the stretch it is on where the line turns', () => {
    const route = line([0, 0], [0, 30], [20, 30]);
    const [x, y] = labelBesideShort(route, [0, 15], label);
    expect([x, y]).toEqual([35, 15]);
  });

  it('hides none of the line it is beside', () => {
    const route = line([0, 0], [80, 0]);
    const [x, y] = labelBesideShort(route, [40, 0], label);
    const box = { x: x - 36, y: y - 12, width: 72, height: 24 };
    expect(labelBackdrop(box, route, 4)).toEqual(box);
  });
});
