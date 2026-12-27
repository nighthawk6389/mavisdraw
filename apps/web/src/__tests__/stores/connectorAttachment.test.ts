import { describe, it, expect, beforeEach } from 'vitest';
import type { LinearElement, MavisElement } from '@mavisdraw/types';
import { useElementsStore } from '../../stores/elementsStore';
import { computeElbowPoints, findBindingTarget } from '../../components/canvas/HitTesting';

const D = 'diagram-1';
const store = () => useElementsStore.getState();
const get = (id: string) => store().elements.get(id)!;

function addRect(x: number, y: number, w = 100, h = 60): MavisElement {
  const el = store().createElement('rectangle', D, x, y, w, h);
  store().addElement(el);
  return el;
}

/** An arrow through the given absolute points, added to the store. */
function addArrow(points: [number, number][]): LinearElement {
  const [x, y] = points[0];
  const arrow = store().createElement('arrow', D, x, y, 1, 1) as LinearElement;
  const placed = { ...arrow, points: points.map(([px, py]) => [px - x, py - y]) } as LinearElement;
  store().addElement(placed);
  return placed;
}

const ends = (id: string) => {
  const a = get(id) as LinearElement;
  const first = a.points[0];
  const last = a.points[a.points.length - 1];
  return { start: [a.x + first[0], a.y + first[1]], end: [a.x + last[0], a.y + last[1]] };
};

beforeEach(() => {
  useElementsStore.setState({
    elements: new Map(),
    history: [],
    historyIndex: -1,
    clipboard: null,
  });
});

describe('which shape a connector end attaches to', () => {
  const rect = (id: string, x: number, y: number, w = 100, h = 60) =>
    ({
      id,
      type: 'rectangle',
      x,
      y,
      width: w,
      height: h,
      angle: 0,
      isDeleted: false,
    }) as unknown as MavisElement;

  it('anywhere over a shape attaches to it, on the outline (gap 0)', () => {
    expect(findBindingTarget(150, 130, [rect('a', 100, 100)])).toEqual({
      element: expect.objectContaining({ id: 'a' }),
      gap: 0,
    });
  });

  it('the topmost shape under the end wins (a box drawn inside a bigger one)', () => {
    const outer = rect('outer', 0, 0, 400, 300);
    const inner = rect('inner', 100, 100);
    expect(findBindingTarget(150, 130, [outer, inner])?.element.id).toBe('inner');
    expect(findBindingTarget(20, 20, [outer, inner])?.element.id).toBe('outer');
  });

  it('just outside attaches within the threshold it’s given (callers pass a screen distance)', () => {
    const a = rect('a', 100, 100);
    expect(findBindingTarget(210, 130, [a], new Set(), 16)?.gap).toBeCloseTo(10);
    expect(findBindingTarget(210, 130, [a], new Set(), 4)).toBeNull();
  });
});

describe('connector ends stay on the outline', () => {
  it('binding puts the end on the outline at once, not on the next move', () => {
    const a = addRect(0, 0);
    const b = addRect(300, 0);
    // Drawn from the middle of A to the middle of B
    const arrow = addArrow([
      [50, 30],
      [350, 30],
    ]);
    store().bindArrow(arrow.id, 'end', b.id, 0);
    store().bindArrow(arrow.id, 'start', a.id, 0);
    const { start, end } = ends(arrow.id);
    expect(start[0]).toBeCloseTo(100);
    expect(end[0]).toBeCloseTo(300);
    expect(start[1]).toBeCloseTo(30);
  });

  it('a bent connector keeps the side it arrives from when its shape moves', () => {
    const a = addRect(0, 0);
    const b = addRect(300, 200);
    // Out of A's right side, along, then down into B's top
    const arrow = addArrow([
      [100, 30],
      [350, 30],
      [350, 200],
    ]);
    store().bindArrow(arrow.id, 'start', a.id, 0);
    store().bindArrow(arrow.id, 'end', b.id, 0);
    store().updateElement(b.id, { x: 310 });
    const { end } = ends(arrow.id);
    // Still B's top edge (it aims at the bend above it, not at A)
    expect(end[1]).toBeCloseTo(200);
  });

  it('an elbow connector attaches through the sides that face each other', () => {
    const a = addRect(0, 0);
    const b = addRect(0, 300);
    const arrow = addArrow([
      [100, 30],
      [100, 330],
    ]);
    store().bindArrow(arrow.id, 'start', a.id, 0);
    store().bindArrow(arrow.id, 'end', b.id, 0);
    store().updateElement(arrow.id, { routingMode: 'elbow' } as Partial<LinearElement>);
    // Stacked: A's bottom middle to B's top middle
    expect(ends(arrow.id)).toEqual({ start: [50, 60], end: [50, 300] });

    // Moved beside it: left/right instead, so the route never crosses a shape
    store().updateElement(a.id, { x: -400, y: 280 });
    expect(ends(arrow.id)).toEqual({ start: [-300, 310], end: [0, 330] });
  });
});

describe('a connector attached at a connection dot keeps that side', () => {
  it('a straight connector stays on the right side as the shape moves, while that side faces', () => {
    const a = addRect(0, 0);
    const b = addRect(400, 0);
    const arrow = addArrow([
      [100, 30],
      [400, 30],
    ]);
    store().bindArrow(arrow.id, 'start', a.id, 0, [1, 0.5]);
    store().bindArrow(arrow.id, 'end', b.id, 0);
    // A goes down: without the dot its end would slide round to face B; it
    // stays at A's right middle instead
    store().updateElement(a.id, { x: 0, y: 200 });
    expect(ends(arrow.id).start).toEqual([100, 230]);
    // ...and follows a resize
    store().updateElement(a.id, { width: 200, height: 100 });
    expect(ends(arrow.id).start).toEqual([200, 250]);
  });

  it('once the shapes move past each other, the end lets go of its dot until they move back', () => {
    const a = addRect(0, 0);
    const b = addRect(400, 0);
    const arrow = addArrow([
      [100, 30],
      [400, 30],
    ]);
    store().bindArrow(arrow.id, 'start', a.id, 0, [1, 0.5]);
    store().bindArrow(arrow.id, 'end', b.id, 0);
    // A far below and right of B: from its right side the line would cut
    // back across A, so it leaves from the side facing B
    store().updateElement(a.id, { x: 700, y: 500 });
    const [sx, sy] = ends(arrow.id).start;
    expect(sy).toBeCloseTo(500); // on A's top, towards B
    expect(sx).toBeGreaterThan(700);
    expect(sx).toBeLessThan(750);
    expect((get(arrow.id) as LinearElement).startBinding?.anchor).toEqual([1, 0.5]);
    // Back to the left of B: on its dot again
    store().updateElement(a.id, { x: 0, y: 0 });
    expect(ends(arrow.id).start).toEqual([100, 30]);
  });

  it('an auto-routed elbow connector leaves from its fixed side, the other end faces it', () => {
    const a = addRect(0, 0);
    const b = addRect(400, 300);
    const arrow = addArrow([
      [50, 60],
      [450, 300],
    ]);
    store().updateElement(arrow.id, { routingMode: 'elbow' } as Partial<MavisElement>);
    store().bindArrow(arrow.id, 'start', a.id, 0, [0.5, 1]); // bottom dot
    store().bindArrow(arrow.id, 'end', b.id, 0);
    store().updateElement(b.id, { x: 600, y: 0 }); // B now to the right, level with A
    expect(ends(arrow.id).start).toEqual([50, 60]); // still the bottom middle
    // B above A: behind its bottom side, so the end leaves from the top
    store().updateElement(b.id, { x: 0, y: -400 });
    expect(ends(arrow.id).start).toEqual([50, 0]);
  });

  it('the side goes with the binding: copied with it, dropped when unbound', () => {
    const a = addRect(0, 0);
    const arrow = addArrow([
      [100, 30],
      [300, 30],
    ]);
    store().bindArrow(arrow.id, 'start', a.id, 0, [1, 0.5]);
    expect((get(arrow.id) as LinearElement).startBinding).toEqual({
      elementId: a.id,
      gap: 0,
      anchor: [1, 0.5],
    });
    const copies = store().duplicateElements([a.id, arrow.id]);
    const copiedArrow = copies.find((c) => c.type === 'arrow') as LinearElement;
    const copiedBox = copies.find((c) => c.type === 'rectangle')!;
    expect(copiedArrow.startBinding).toEqual({ elementId: copiedBox.id, gap: 0, anchor: [1, 0.5] });
    store().unbindArrow(arrow.id, 'start');
    expect((get(arrow.id) as LinearElement).startBinding).toBeNull();
  });
});

describe('a connector pinned to a spot on the outline', () => {
  it('stays on that spot as either shape moves, and scales with its shape', () => {
    const a = addRect(0, 0);
    const b = addRect(300, 0, 100, 100);
    const arrow = addArrow([
      [50, 30],
      [300, 25],
    ]);
    store().bindArrow(arrow.id, 'start', a.id, 0);
    store().bindArrow(arrow.id, 'end', b.id, 0, [0, 0.25]);
    expect(ends(arrow.id).end).toEqual([300, 25]);
    // Right round to the other side of A: still that spot, unlike a dot's side
    store().moveElementWithBindings(b.id, -400, 200);
    expect(ends(arrow.id).end).toEqual([-400, 225]);
    store().moveElementWithBindings(a.id, 100, 500);
    expect(ends(arrow.id).end).toEqual([-400, 225]);
  });

  it('put on a dot that faces away on purpose, it stays there', () => {
    const a = addRect(0, 0);
    const b = addRect(300, 0);
    const arrow = addArrow([
      [50, 30],
      [400, 30],
    ]);
    store().bindArrow(arrow.id, 'start', a.id, 0);
    store().bindArrow(arrow.id, 'end', b.id, 0, [1, 0.5], true);
    expect(ends(arrow.id).end).toEqual([400, 30]);
    store().moveElementWithBindings(b.id, 300, 100);
    expect(ends(arrow.id).end).toEqual([400, 130]);
  });

  it('is on the drawn outline of a shape that isn’t a box', () => {
    const a = addRect(0, 0);
    const tri = store().createElement('triangle', D, 300, 0, 100, 100);
    store().addElement(tri);
    const arrow = addArrow([
      [50, 30],
      [325, 50],
    ]);
    store().bindArrow(arrow.id, 'start', a.id, 0);
    store().bindArrow(arrow.id, 'end', tri.id, 0, [0.25, 0.5]);
    const [x, y] = ends(arrow.id).end;
    expect(x).toBeCloseTo(325);
    expect(y).toBeCloseTo(50);
  });
});

describe('connectors joining the same two shapes', () => {
  it('a reply runs beside the request instead of on top of it, and both follow the shapes', () => {
    const a = addRect(0, 0);
    const b = addRect(400, 0);
    const request = addArrow([
      [100, 30],
      [400, 30],
    ]);
    store().bindArrow(request.id, 'start', a.id, 0);
    store().bindArrow(request.id, 'end', b.id, 0);
    // Alone: straight between the middles
    const alone = ends(request.id);
    expect(alone.start[0]).toBeCloseTo(100);
    expect(alone.start[1]).toBeCloseTo(30);
    expect(alone.end[0]).toBeCloseTo(400);
    expect(alone.end[1]).toBeCloseTo(30);

    const reply = addArrow([
      [400, 30],
      [100, 30],
    ]);
    store().bindArrow(reply.id, 'start', b.id, 0);
    store().bindArrow(reply.id, 'end', a.id, 0);
    const r = ends(request.id);
    const p = ends(reply.id);
    // Side by side, 16 apart, still on the boxes' facing sides
    expect(Math.abs(r.start[1] - p.end[1])).toBeCloseTo(16);
    expect(r.start[0]).toBeCloseTo(100);
    expect(p.start[0]).toBeCloseTo(400);
    expect(r.start[1]).toBeCloseTo(r.end[1]);

    // Moved: still apart
    store().updateElement(b.id, { y: 200 });
    const r2 = ends(request.id);
    const p2 = ends(reply.id);
    const gap = Math.hypot(r2.start[0] - p2.end[0], r2.start[1] - p2.end[1]);
    expect(gap).toBeGreaterThan(10);
  });
});

describe('elbow connectors joining the same two shapes', () => {
  const elbowBetween = (from: MavisElement, to: MavisElement, points: [number, number][]) => {
    const arrow = addArrow(points);
    store().updateElement(arrow.id, { routingMode: 'elbow' });
    store().bindArrow(arrow.id, 'start', from.id, 0);
    store().bindArrow(arrow.id, 'end', to.id, 0);
    return arrow;
  };
  /** The route as drawn, in canvas coordinates. */
  const drawn = (id: string) => {
    const el = get(id) as LinearElement;
    return computeElbowPoints(el, store().elements).map(
      ([x, y]) => [el.x + x, el.y + y] as [number, number],
    );
  };
  /** Whether any leg of one route lies along a leg of the other. */
  const shareALeg = (one: [number, number][], two: [number, number][]) =>
    one.slice(1).some((p, i) =>
      two.slice(1).some((q, j) => {
        const [a, b, c, d] = [one[i], p, two[j], q];
        const along = (k: 0 | 1) => {
          const o = 1 - k;
          if (!(a[o] === b[o] && c[o] === d[o] && a[o] === c[o])) return false;
          const lo = Math.max(Math.min(a[k], b[k]), Math.min(c[k], d[k]));
          const hi = Math.min(Math.max(a[k], b[k]), Math.max(c[k], d[k]));
          return hi - lo > 0.5;
        };
        return along(0) || along(1);
      }),
    );

  it('run in lanes of their own, drawn apart, and close up when one goes straight', () => {
    const a = addRect(0, 0);
    const b = addRect(300, 200);
    const request = elbowBetween(a, b, [
      [100, 30],
      [300, 230],
    ]);
    // Alone: the middles of the sides that face
    expect(ends(request.id)).toEqual({ start: [100, 30], end: [300, 230] });

    const reply = elbowBetween(b, a, [
      [300, 230],
      [100, 30],
    ]);
    const r = ends(request.id);
    const p = ends(reply.id);
    // 16 apart at both shapes, still on the sides that face
    expect(Math.abs(r.start[1] - p.end[1])).toBeCloseTo(16);
    expect(Math.abs(r.end[1] - p.start[1])).toBeCloseTo(16);
    expect(r.start[0]).toBeCloseTo(100);
    expect(p.start[0]).toBeCloseTo(300);
    expect(shareALeg(drawn(request.id), drawn(reply.id))).toBe(false);

    // Moved: still apart
    store().updateElement(b.id, { x: 320, y: 260 });
    expect(shareALeg(drawn(request.id), drawn(reply.id))).toBe(false);

    // The reply made straight: the request goes back to the middles
    store().updateElement(reply.id, { routingMode: 'straight' });
    expect(ends(request.id).start).toEqual([100, 30]);
  });

  it('one pinned at a connection dot keeps its dot; the others share out the lanes', () => {
    const a = addRect(0, 0);
    const b = addRect(300, 200);
    const one = elbowBetween(a, b, [
      [100, 30],
      [300, 230],
    ]);
    const two = elbowBetween(a, b, [
      [100, 30],
      [300, 230],
    ]);
    const pinned = addArrow([
      [100, 15],
      [300, 230],
    ]);
    store().updateElement(pinned.id, { routingMode: 'elbow' });
    store().bindArrow(pinned.id, 'start', a.id, 0, [1, 0.25]);
    store().bindArrow(pinned.id, 'end', b.id, 0);
    expect(ends(pinned.id).start).toEqual([100, 15]);
    const lanes = [ends(one.id).start[1], ends(two.id).start[1]].sort((x, y) => x - y);
    expect(lanes).toEqual([22, 38]);
  });
});

describe('connectors drawn from connection dots that would lie on top of each other', () => {
  const join = (
    points: [number, number][],
    from: string,
    to: string,
    dots: { start?: [number, number]; end?: [number, number] },
    elbow = false,
  ) => {
    const arrow = addArrow(points);
    if (elbow) store().updateElement(arrow.id, { routingMode: 'elbow' } as Partial<MavisElement>);
    store().bindArrow(arrow.id, 'start', from, 0, dots.start);
    store().bindArrow(arrow.id, 'end', to, 0, dots.end);
    return arrow.id;
  };

  it('a request from one shape’s dot and its reply from the other’s run side by side', () => {
    const a = addRect(0, 0);
    const b = addRect(400, 0);
    // A's right dot to B, then B's left dot to A: both would rest at (100, 30)-(400, 30)
    const request = join(
      [
        [100, 30],
        [400, 30],
      ],
      a.id,
      b.id,
      { start: [1, 0.5] },
    );
    const reply = join(
      [
        [400, 30],
        [100, 30],
      ],
      b.id,
      a.id,
      { start: [0, 0.5] },
    );
    const r = ends(request);
    const p = ends(reply);
    // 16 apart at both shapes, still on the sides that face
    expect(Math.abs(r.start[1] - p.end[1])).toBeCloseTo(16);
    expect(Math.abs(r.end[1] - p.start[1])).toBeCloseTo(16);
    expect(r.start[0]).toBeCloseTo(100);
    expect(p.start[0]).toBeCloseTo(400);
    // Each still pinned to its dot (kept in mind for when the shapes move)
    expect((get(request) as LinearElement).startBinding?.anchor).toEqual([1, 0.5]);
  });

  it('two from the same dot to the same dot spread too', () => {
    const a = addRect(0, 0);
    const b = addRect(400, 0);
    const one = join(
      [
        [100, 30],
        [400, 30],
      ],
      a.id,
      b.id,
      { start: [1, 0.5], end: [0, 0.5] },
    );
    const two = join(
      [
        [100, 30],
        [400, 30],
      ],
      a.id,
      b.id,
      { start: [1, 0.5], end: [0, 0.5] },
    );
    expect(Math.abs(ends(one).start[1] - ends(two).start[1])).toBeCloseTo(16);
  });

  it('one resting somewhere else is left on the dot it was pinned to', () => {
    const a = addRect(0, 0);
    const b = addRect(400, -300);
    // From A's top dot (it holds: B is up and to the right) and one floating
    const top = join(
      [
        [50, 0],
        [400, -270],
      ],
      a.id,
      b.id,
      { start: [0.5, 0] },
    );
    join(
      [
        [100, 0],
        [400, -270],
      ],
      a.id,
      b.id,
      {},
    );
    expect(ends(top).start).toEqual([50, 0]);
  });

  it('elbow ones too, drawn apart', () => {
    const a = addRect(0, 0);
    const b = addRect(300, 200);
    const request = join(
      [
        [100, 30],
        [300, 230],
      ],
      a.id,
      b.id,
      { start: [1, 0.5] },
      true,
    );
    const reply = join(
      [
        [300, 230],
        [100, 30],
      ],
      b.id,
      a.id,
      { start: [0, 0.5] },
      true,
    );
    const r = ends(request);
    const p = ends(reply);
    expect(Math.abs(r.start[1] - p.end[1])).toBeCloseTo(16);
    const drawn = (id: string) => {
      const el = get(id) as LinearElement;
      return computeElbowPoints(el, store().elements).map(([x, y]) => [el.x + x, el.y + y]);
    };
    // No leg of one on a leg of the other
    const legs = (pts: number[][]) => pts.slice(1).map((q, i) => [pts[i], q]);
    const overlapping = legs(drawn(request)).some(([p1, q1]) =>
      legs(drawn(reply)).some(
        ([p2, q2]) =>
          (p1[0] === q1[0] &&
            p2[0] === q2[0] &&
            p1[0] === p2[0] &&
            Math.min(Math.max(p1[1], q1[1]), Math.max(p2[1], q2[1])) -
              Math.max(Math.min(p1[1], q1[1]), Math.min(p2[1], q2[1])) >
              0.5) ||
          (p1[1] === q1[1] &&
            p2[1] === q2[1] &&
            p1[1] === p2[1] &&
            Math.min(Math.max(p1[0], q1[0]), Math.max(p2[0], q2[0])) -
              Math.max(Math.min(p1[0], q1[0]), Math.min(p2[0], q2[0])) >
              0.5),
      ),
    );
    expect(overlapping).toBe(false);
  });
});
