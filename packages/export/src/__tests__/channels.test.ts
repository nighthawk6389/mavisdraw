import { describe, expect, it } from 'vitest';
import { routeElbow } from '@mavisdraw/math';
import { lanesFor, passAlong, passFor, passThrough, type Run } from '../channels';
import { apartFor, rightAngleEnds, roomSideBySide, type Flow, type LaidBox } from '../rightAngle';

const run = (y0: number, y1: number): Run => ({ left: { x: 0, y: y0 }, right: { x: 200, y: y1 } });

describe('lanes in the gap between two columns', () => {
  it('each that turns has its own, near the middle, and what’s level has none', () => {
    const turns = lanesFor([run(0, 100), run(20, 200), run(300, 300)], () => []);
    expect(turns[2]).toBeNull();
    expect(Math.abs(turns[0]! - turns[1]!)).toBeGreaterThanOrEqual(8);
    expect((turns[0]! + turns[1]!) / 2).toBeCloseTo(100);
  });

  it('far enough apart up and down, they can share one', () => {
    const [a, b] = lanesFor([run(0, 100), run(400, 500)], () => []);
    expect(a).toBe(b);
  });

  it('in the order that crosses least', () => {
    // Out of one shape, up to three others: the highest turns first
    const [a, b, c] = lanesFor([run(300, 0), run(310, 100), run(320, 200)], () => []);
    expect(a!).toBeLessThan(b!);
    expect(b!).toBeLessThan(c!);
    // …and down to three: the lowest does
    const [d, e, f] = lanesFor([run(0, 100), run(10, 200), run(20, 300)], () => []);
    expect(d!).toBeGreaterThan(e!);
    expect(e!).toBeGreaterThan(f!);
  });

  it('turns clear of shapes, or not at all', () => {
    const inTheWay = { x: 60, y: -50, width: 80, height: 400 };
    // Its first stretch would go through it: turned before it would be through it too
    expect(lanesFor([run(0, 100)], () => [inTheWay])[0]).toBeNull();
    const above = { x: 60, y: -50, width: 80, height: 80 };
    const [turn] = lanesFor([run(0, 100)], () => [above]);
    expect(turn!).toBeLessThan(50);
  });
});

describe('the order of lanes', () => {
  const crossed = (runs: Run[], turns: Array<number | null>) => {
    let count = 0;
    runs.forEach((a, i) =>
      runs.forEach((b, j) => {
        if (i === j) return;
        const [low, high] = [Math.min(b.left.y, b.right.y), Math.max(b.left.y, b.right.y)];
        // a's stretches past where b goes across
        if (turns[i]! > turns[j]! && a.left.y > low && a.left.y < high) count++;
        if (turns[i]! < turns[j]! && a.right.y > low && a.right.y < high) count++;
      }),
    );
    return count;
  };

  it('a hub with many each side of it: none cross, however they’re told', () => {
    // Out of 13 places on one shape, up and down to 13 others
    const runs = Array.from({ length: 13 }, (_, i) => run(570 + i * 18, i * 120));
    expect(
      crossed(
        runs,
        lanesFor(runs, () => []),
      ),
    ).toBe(0);
    const mixed = runs.map((_, i) => runs[(i * 5) % 13]);
    expect(
      crossed(
        mixed,
        lanesFor(mixed, () => []),
      ),
    ).toBe(0);
  });

  it('turns where the labels beside it have room', () => {
    const labelled = run(0, 100);
    const [plain] = lanesFor([labelled], () => []);
    const [right] = lanesFor([{ ...labelled, label: { on: 'right', needs: 120 } }], () => []);
    const [left] = lanesFor([{ ...labelled, label: { on: 'left', needs: 120 } }], () => []);
    expect(plain!).toBeCloseTo(100);
    expect(200 - right!).toBeGreaterThanOrEqual(120);
    expect(left!).toBeGreaterThanOrEqual(120);
    // More than there is: as much as can be, clear of the shape
    const [squeezed] = lanesFor([{ ...labelled, label: { on: 'right', needs: 900 } }], () => []);
    expect(squeezed!).toBeGreaterThan(0);
  });
});

describe('ways past a column', () => {
  const column = (x: number, ys: number[]) => ys.map((y) => ({ x, y, width: 100, height: 80 }));
  const between: Run = { left: { x: 0, y: 40 }, right: { x: 500, y: 60 } };

  it('through the nearest gap, beside what’s in it', () => {
    const boxes = column(200, [-120, 0, 130]);
    const pass = passFor(between, boxes, [])!;
    expect(pass.heights).toHaveLength(1);
    const [y] = pass.heights;
    expect(y).toBeGreaterThan(80);
    expect(y).toBeLessThan(130);
    // …and back in the gaps each side of the column
    expect(pass.rooms[0][1]).toBeLessThanOrEqual(200);
    expect(pass.rooms[1][0]).toBeGreaterThanOrEqual(300);
    const [beside] = passFor(between, boxes, [{ y, from: 0, to: 500 }])!.heights;
    expect(Math.abs(beside - y)).toBeGreaterThanOrEqual(7);
    expect(beside).toBeGreaterThan(80);
    expect(beside).toBeLessThan(130);
  });

  it('none when no one gap leads all the way', () => {
    // A gap from 90 to 130 in one column, from -50 to -10 in the next
    const wall = (x: number, from: number, to: number) => [
      { x, y: from - 500, width: 100, height: 500 },
      { x, y: to, width: 100, height: 500 },
    ];
    expect(passFor(between, [...wall(150, 90, 130), ...wall(300, -50, -10)], [])).toBeNull();
    expect(passFor(between, [...wall(150, 90, 130), ...wall(300, 90, 130)], [])).not.toBeNull();
  });

  it('through one gap in each of several columns, up or down between them', () => {
    const wall = (x: number, from: number, to: number) => [
      { x, y: from - 500, width: 100, height: 500 },
      { x, y: to, width: 100, height: 500 },
    ];
    const boxes = [...wall(150, 90, 130), ...wall(350, -50, -10), ...wall(550, -50, -10)];
    const over: Run = { left: { x: 0, y: 40 }, right: { x: 800, y: 60 } };
    const pass = passThrough(over, boxes, [])!;
    // (The last two in one go: they have the same gap)
    expect(pass.heights).toHaveLength(2);
    const [first, second] = pass.heights;
    expect(first).toBeGreaterThan(100);
    expect(first).toBeLessThan(120);
    expect(second).toBeGreaterThan(-40);
    expect(second).toBeLessThan(-20);
    expect(pass.rooms).toEqual([
      [10, 140],
      [260, 340],
      [660, 790],
    ]);
    // Beside whichever others go through there
    const beside = passThrough(over, boxes, [{ y: first, from: 0, to: 800 }])!;
    expect(Math.abs(beside.heights[0] - first)).toBeGreaterThanOrEqual(6);
    // Columns too near each other to turn between are as one: round them both
    const near = [...wall(150, 90, 130), ...wall(265, -50, -10)];
    const round = passThrough(over, near, [])!;
    expect(round.heights).toHaveLength(1);
    expect(round.heights[0]).toBeGreaterThan(630);
  });

  it('of ways as long, the one level with the end that fewer others share', () => {
    // From one up at the left to one down at the right: any gap between is as short
    const boxes = column(200, [0, 130, 260, 390, 520, 650]);
    const down: Run = { left: { x: 0, y: 40 }, right: { x: 500, y: 560 } };
    const [byRight] = passFor({ ...down, by: 'right' }, boxes, [])!.heights;
    const [byLeft] = passFor({ ...down, by: 'left' }, boxes, [])!.heights;
    expect(byRight).toBeGreaterThan(470);
    expect(byRight).toBeLessThan(520);
    expect(byLeft).toBeGreaterThan(80);
    expect(byLeft).toBeLessThan(130);
    const more = [...boxes, ...boxes.map((b) => ({ ...b, x: 350 }))];
    const through = passThrough({ ...down, by: 'right' }, more, [])!;
    expect(through.heights).toHaveLength(1);
    expect(through.heights[0]).toBeGreaterThan(470);
  });

  it('a way found with several turns is kept, clear of the others', () => {
    const route: Array<[number, number]> = [
      [0, 40],
      [100, 40],
      [100, 90],
      [280, 90],
      [280, -30],
      [420, -30],
      [420, 60],
      [500, 60],
    ];
    const boxes = [...column(150, [0]), ...column(300, [0])];
    const pass = passAlong(route, boxes, [])!;
    expect(pass.heights).toEqual([90, -30]);
    expect(pass.rooms).toHaveLength(3);
    const [first] = passAlong(route, boxes, [{ y: 90, from: 0, to: 500 }])!.heights;
    expect(first).toBeGreaterThanOrEqual(97);
    // One that comes back over itself is no way through
    const back = route.map(([x, y], i): [number, number] => [i === 5 || i === 6 ? 200 : x, y]);
    expect(passAlong(back, boxes, [])).toBeNull();
  });
});

describe('where connectors attach along a layout’s flow', () => {
  const at = (id: string, x: number, y: number, height = 100): LaidBox => ({
    id,
    x,
    y,
    width: 200,
    height,
  });
  const routes = (
    boxes: LaidBox[],
    links: Array<[string, string]>,
    flow: Flow = 'LR',
  ): Array<Array<[number, number]>> => {
    const byId = new Map(boxes.map((b) => [b.id, b]));
    const ends = rightAngleEnds(
      boxes,
      links.map(([from, to]) => ({ from, to })),
      flow,
    );
    return links.map(([from, to], i) => {
      const [a, b] = [byId.get(from)!, byId.get(to)!];
      const { fromSide, toSide, startAnchor, endAnchor, turns } = ends[i];
      const point = (box: LaidBox, side: string, anchor?: [number, number]): [number, number] => {
        const [fx, fy] =
          anchor ?? { left: [0, 0.5], right: [1, 0.5], top: [0.5, 0], bottom: [0.5, 1] }[side]!;
        return [box.x + box.width * fx, box.y + box.height * fy];
      };
      return routeElbow(
        point(a, fromSide, startAnchor),
        point(b, toSide, endAnchor),
        a,
        b,
        boxes.filter((o) => o !== a && o !== b),
        0,
        0,
        turns,
      );
    });
  };

  it('out of the right and into the left, however much higher the other is', () => {
    const boxes = [at('a', 0, 0), at('b', 260, 2000)];
    const [ends] = rightAngleEnds(boxes, [{ from: 'a', to: 'b' }], 'LR');
    expect(ends).toMatchObject({ fromSide: 'right', toSide: 'left' });
    // …and back again the other way round
    const [back] = rightAngleEnds(boxes, [{ from: 'b', to: 'a' }], 'LR');
    expect(back).toMatchObject({ fromSide: 'left', toSide: 'right' });
    const down = [at('a', 0, 0), at('b', 900, 160)];
    expect(rightAngleEnds(down, [{ from: 'a', to: 'b' }], 'TB')[0]).toMatchObject({
      fromSide: 'bottom',
      toSide: 'top',
    });
  });

  it('from a shape to itself, it’s on a side of its own: the others stay in the middle', () => {
    const boxes = [at('a', 0, 0), at('b', 300, 0), at('c', 600, 0)];
    const links = [
      { from: 'a', to: 'b' },
      { from: 'b', to: 'b' },
      { from: 'b', to: 'c' },
      { from: 'b', to: 'b' },
    ];
    const ends = rightAngleEnds(boxes, links, 'LR');
    expect(ends[1]).toMatchObject({ fromSide: 'bottom', toSide: 'bottom', loop: true });
    expect(ends[3]).toMatchObject({ fromSide: 'top', toSide: 'top', loop: true });
    // It leaves at one spot and comes back at another
    expect(ends[1].endAnchor![0]).toBeGreaterThan(ends[1].startAnchor![0]);
    expect(ends[0].endAnchor).toBeUndefined();
    expect(ends[2].startAnchor).toBeUndefined();
    // Down the page, it's beside the shape
    const down = boxes.map((b) => ({ ...b, x: b.y, y: b.x }));
    expect(rightAngleEnds(down, links, 'TB')[1]).toMatchObject({ fromSide: 'right', loop: true });
  });

  it('on a sign too small to tell them apart, they meet', () => {
    const sign = { id: 'end', x: 400, y: 100, width: 28, height: 28 };
    const from = [at('a', 0, 0), at('b', 0, 100), at('c', 0, 200)];
    const links = from.map((b) => ({ from: b.id, to: 'end' }));
    const ends = rightAngleEnds([...from, sign], links, 'LR');
    expect(new Set(ends.map((e) => String(e.endAnchor)))).toEqual(new Set(['0,0.5']));
    // …but on a larger one each has its place
    const wide = rightAngleEnds([...from, { ...sign, height: 80 }], links, 'LR');
    expect(new Set(wide.map((e) => String(e.endAnchor))).size).toBe(3);
  });

  it('nearly level, it’s straight', () => {
    const [route] = routes([at('a', 0, 0), at('b', 400, 25)], [['a', 'b']]);
    expect(route).toHaveLength(2);
    expect(route[0][1]).toBeCloseTo(route[1][1]);
  });

  it('a request and its reply are both straight, when others have room to move for them', () => {
    const boxes = [at('reader', 60, -200), at('scheduler', 0, 0), at('executor', -80, 260)];
    boxes.push(at('blocked', 140, 260));
    const drawn = routes(
      boxes,
      [
        ['reader', 'scheduler'],
        ['scheduler', 'executor'],
        ['executor', 'scheduler'],
        ['scheduler', 'blocked'],
      ],
      'TB',
    );
    expect(drawn.map((r) => r.length)).toEqual([2, 2, 2, 2]);
    const [there, back, other] = drawn.slice(1).map((r) => r[0][0]);
    expect(back - there).toBeGreaterThanOrEqual(18);
    expect(other - back).toBeGreaterThanOrEqual(18);
  });

  it('several side by side are as far apart as what each says needs, where there’s room', () => {
    const label = { width: 150, height: 60 };
    const links = [0, 1, 2].map(() => ({ from: 'a', to: 'b', label }));
    const levels = (height: number) =>
      rightAngleEnds([at('a', 0, 0, height), at('b', 600, 0, height)], links, 'LR').map(
        (e) => e.startAnchor![1] * height,
      );
    const roomy = levels(roomSideBySide(links, 'LR').get('a')!);
    expect(roomy[1] - roomy[0]).toBeGreaterThan(60);
    expect(roomy[2] - roomy[1]).toBeGreaterThan(60);
    // (as far as the side goes, otherwise)
    const tight = levels(100);
    expect(tight[1] - tight[0]).toBeCloseTo(38);
    expect(tight[2]).toBeLessThan(90);
  });

  it('those side by side stay as far apart when they’re moved to go straight', () => {
    // (One is lower than the other, and has another connector below them)
    const label = { width: 150, height: 40 };
    const links = [0, 1, 2, 3].map(() => ({ from: 'a', to: 'b', label }));
    const all = [...links, { from: 'a', to: 'c' }];
    const room = roomSideBySide(all, 'LR');
    // (with room for that one too)
    expect(room.get('a')).toBeGreaterThan(room.get('b')!);
    const [a, b] = [at('a', 0, -10, room.get('a')), at('b', 600, 0, room.get('b'))];
    const ends = rightAngleEnds([a, b, at('c', 600, 300)], all, 'LR').slice(0, 4);
    const from = ends.map((e) => a.y + e.startAnchor![1] * a.height);
    const to = ends.map((e) => b.y + e.endAnchor![1] * b.height);
    from.forEach((y, i) => expect(y).toBeCloseTo(to[i]));
    from.slice(1).forEach((y, i) => expect(y - from[i]).toBeGreaterThan(label.height));
  });

  it('down the page, where there’s room, each has its words on its own line', () => {
    const label = { width: 100, height: 20 };
    const links = [
      { from: 'a', to: 'b', label },
      { from: 'b', to: 'a', label },
    ];
    const ends = rightAngleEnds([at('a', 0, 0), at('b', 0, 300)], links, 'TB');
    const [there, back] = [ends[0].startAnchor![0] * 200, ends[1].endAnchor![0] * 200];
    // (Half of what the other says is all that's between them)
    expect(back - there).toBeGreaterThanOrEqual(50);
  });

  it('down the page, the first’s and the last’s words are beside them, out of the way', () => {
    const label = { width: 150, height: 20 };
    expect(apartFor([label, label], false)).toEqual([30]);
    const [before, after] = apartFor([label, label, label], false);
    expect(before).toBeGreaterThan(75);
    expect(after).toBe(before);
    // Nothing asks for more of those with nothing said on them, or on their own
    expect(roomSideBySide([{ from: 'a', to: 'b', label }], 'TB').size).toBe(0);
    const unsaid = [1, 2, 3].map(() => ({ from: 'a', to: 'b' }));
    expect(roomSideBySide(unsaid, 'LR').size).toBe(0);
  });

  it('a fan: no two run along each other, and none cross', () => {
    const targets = [0, 1, 2, 3, 4].map((i) => at(`t${i}`, 500, i * 150));
    const boxes = [at('hub', 0, 300, 160), ...targets];
    const drawn = routes(
      boxes,
      targets.map((t) => ['hub', t.id]),
    );
    const segments = drawn.map((r) => r.slice(1).map((q, i) => [r[i], q] as const));
    for (let i = 0; i < segments.length; i++) {
      for (let j = i + 1; j < segments.length; j++) {
        for (const [p, q] of segments[i]) {
          for (const [r, s] of segments[j]) {
            const touch =
              Math.max(Math.min(p[0], q[0]), Math.min(r[0], s[0])) <=
                Math.min(Math.max(p[0], q[0]), Math.max(r[0], s[0])) &&
              Math.max(Math.min(p[1], q[1]), Math.min(r[1], s[1])) <=
                Math.min(Math.max(p[1], q[1]), Math.max(r[1], s[1]));
            expect(touch).toBe(false);
          }
        }
      }
    }
  });

  it('never through a shape in between', () => {
    const boxes = [at('a', 0, 0), at('mid', 400, 0), at('b', 800, 0)];
    const [route] = routes(boxes, [['a', 'b']]);
    expect(route.length).toBeGreaterThan(2);
    for (let i = 1; i < route.length; i++) {
      const [[px, py], [qx, qy]] = [route[i - 1], route[i]];
      const inside =
        Math.max(px, qx) > 400 &&
        Math.min(px, qx) < 600 &&
        Math.max(py, qy) > 0 &&
        Math.min(py, qy) < 100;
      expect(inside).toBe(false);
    }
  });

  it('several past the same column have a track each, there and back', () => {
    const boxes = [
      ...[0, 1, 2].map((i) => at(`a${i}`, 0, i * 160)),
      ...[0, 1, 2, 3].map((i) => at(`m${i}`, 400, i * 160 - 80)),
      ...[0, 1, 2].map((i) => at(`b${i}`, 800, i * 160)),
    ];
    for (const flow of ['LR', 'TB'] as const) {
      const turned = flow === 'LR' ? boxes : boxes.map((b) => ({ ...b, x: b.y * 2, y: b.x }));
      const drawn = routes(
        turned,
        [
          ['a0', 'b0'],
          ['a1', 'b1'],
          ['b1', 'a2'],
          ['a2', 'b2'],
        ],
        flow,
      );
      const [along, across] = flow === 'LR' ? [0, 1] : [1, 0];
      const levels = drawn.flatMap((r, i) =>
        r.slice(1).flatMap((q, k) => {
          const p = r[k];
          const long = Math.abs(q[along] - p[along]);
          return long > 150 ? [{ i, y: p[across] }] : [];
        }),
      );
      for (const p of levels) {
        for (const q of levels) if (p.i !== q.i) expect(Math.abs(p.y - q.y)).toBeGreaterThan(5);
      }
    }
  });
});
