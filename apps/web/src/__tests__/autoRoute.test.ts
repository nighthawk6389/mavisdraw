import { describe, it, expect, beforeEach } from 'vitest';
import type { LinearElement, MavisElement } from '@mavisdraw/types';
import { useElementsStore } from '../stores/elementsStore';
import { connectElements } from '../editor/elementFactory';
import { computeElbowPoints } from '../components/canvas/HitTesting';
import { getBindingEdgePoint } from '../stores/elementBindings';

const D = 'd1';

beforeEach(() => {
  useElementsStore.setState({
    elements: new Map(),
    history: [],
    historyIndex: -1,
    clipboard: null,
  });
});

const store = () => useElementsStore.getState();
const get = <T extends MavisElement>(id: string) => store().elements.get(id) as T;
const box = (x: number, y: number) => store().createElement('rectangle', D, x, y, 100, 60);

/** A connector the app made (as an import or the map does) from A to B, with C to the side. */
function setUp() {
  const a = box(0, 0);
  const b = box(500, 0);
  const c = box(200, 280);
  const arrow = connectElements(D, a, b);
  for (const el of [a, b, c, arrow]) store().addElement(el);
  return { a: a.id, b: b.id, c: c.id, arrow: arrow.id };
}

/** The connector as drawn (an elbow one along its route), in canvas coordinates. */
const drawn = (id: string) => {
  const arrow = get<LinearElement>(id);
  const local =
    arrow.routingMode === 'elbow' ? computeElbowPoints(arrow, store().elements) : arrow.points;
  return local.map(([x, y]) => ({ x: arrow.x + x, y: arrow.y + y }));
};
/** Whether a polyline passes through a shape's inside. */
function crosses(pts: { x: number; y: number }[], shapeId: string): boolean {
  const s = get(shapeId);
  for (let i = 0; i < pts.length - 1; i++) {
    for (let t = 0; t <= 1; t += 0.02) {
      const x = pts[i].x + (pts[i + 1].x - pts[i].x) * t;
      const y = pts[i].y + (pts[i + 1].y - pts[i].y) * t;
      if (x > s.x && x < s.x + s.width && y > s.y && y < s.y + s.height) return true;
    }
  }
  return false;
}

describe('connectors the app placed find their way as shapes move', () => {
  it('are marked as routed by the app', () => {
    const { arrow } = setUp();
    expect(get<LinearElement>(arrow).autoRoute).toBe(true);
  });

  it('go around a shape that ends up in the way, and straight once it isn’t', () => {
    const { b, c, arrow } = setUp();
    // B moves down past C: the straight line from A would go through C
    store().updateElement(b, { x: 400, y: 600 });
    // An elbow connector now, leaving A's bottom for B's top, routed around C
    const elbow = get<LinearElement>(arrow);
    expect(elbow.routingMode).toBe('elbow');
    expect(elbow.autoRoute).toBe(true);
    expect(drawn(arrow).length).toBeGreaterThan(2);
    expect(crosses(drawn(arrow), c)).toBe(false);
    expect(drawn(arrow)[0]).toEqual({ x: 50, y: 64 });
    expect(drawn(arrow).at(-1)).toEqual({ x: 450, y: 596 });
    // B back beside A: straight between them again
    store().updateElement(b, { x: 500, y: 0 });
    expect(get<LinearElement>(arrow).points).toHaveLength(2);
    expect(get<LinearElement>(arrow).routingMode).toBe('straight');
  });

  it('go around a shape moved into their way, and straight once it’s deleted (ends where they were)', () => {
    const { c, arrow } = setUp();
    expect(get<LinearElement>(arrow).routingMode).toBe('straight');
    store().updateElement(c, { x: 200, y: 0 });
    expect(get<LinearElement>(arrow).routingMode).toBe('elbow');
    expect(crosses(drawn(arrow), c)).toBe(false);
    store().deleteElements([c]);
    expect(get<LinearElement>(arrow).routingMode).toBe('straight');
  });

  it('a layout’s bends stay until an end moves', () => {
    const { a, b, arrow } = setUp();
    // As an import bends one around the shapes in between, its ends aimed at the bends
    const bends = [
      { x: 150, y: 200 },
      { x: 450, y: 200 },
    ];
    const s = getBindingEdgePoint(get(a), bends[0].x, bends[0].y, 4);
    const e = getBindingEdgePoint(get(b), bends[1].x, bends[1].y, 4);
    const bent = [s, ...bends, e].map((p) => [p.x - s.x, p.y - s.y] as [number, number]);
    const start = { x: s.x, y: s.y };
    useElementsStore.setState((state) => {
      const next = new Map(state.elements);
      next.set(arrow, {
        ...get(arrow),
        ...start,
        points: bent,
        routingMode: 'curved',
      } as MavisElement);
      return { elements: next };
    });
    const glued = get<LinearElement>(arrow);
    store().updateElement(a, { strokeColor: '#e03131' });
    expect(get<LinearElement>(arrow).points).toEqual(glued.points);
    expect({ x: get(arrow).x, y: get(arrow).y }).toEqual(start);
    // B moved: worked out again
    store().updateElement(b, { x: 520 });
    expect(get<LinearElement>(arrow).points).toHaveLength(2);
  });

  it('reshaped by hand, keep that shape from then on', () => {
    const { b, arrow } = setUp();
    const own: [number, number][] = [
      [0, 0],
      [200, -150],
      [400, 0],
    ];
    store().updateElement(arrow, { points: own } as Partial<LinearElement>);
    expect(get<LinearElement>(arrow).autoRoute).toBe(false);
    store().updateElement(b, { x: 500, y: 40 });
    // The bend stays where it was put; only the end follows B
    expect(get<LinearElement>(arrow).points[1]).toEqual([200, -150]);
  });

  it('a connector someone drew isn’t re-routed', () => {
    const { b, arrow } = setUp();
    store().updateElement(arrow, { autoRoute: false } as Partial<LinearElement>);
    store().updateElement(b, { x: 400, y: 600 });
    expect(get<LinearElement>(arrow).points).toHaveLength(2);
  });

  it('one someone drew, switched to Auto, goes around a shape in the way; Straight takes it back', () => {
    const { b, c, arrow } = setUp();
    // Drawn by hand, bent, straight across C's spot
    store().updateElement(arrow, {
      autoRoute: false,
      points: [
        [0, 0],
        [200, 60],
        [400, 0],
      ],
    } as Partial<LinearElement>);
    store().updateElement(c, { x: 200, y: 0 });
    // Auto, as the style panel sets it: its bends go and it finds its way
    const pts = get<LinearElement>(arrow).points;
    store().updateElementsSilent([
      {
        id: arrow,
        changes: {
          autoRoute: true,
          points: [pts[0], pts[pts.length - 1]],
        } as Partial<MavisElement>,
      },
    ]);
    expect(get<LinearElement>(arrow).routingMode).toBe('elbow');
    expect(crosses(drawn(arrow), c)).toBe(false);
    // Out of the way again: straight
    store().updateElement(c, { x: 200, y: 280 });
    expect(get<LinearElement>(arrow).routingMode).toBe('straight');
    // Straight picked: the person's from then on, through C if it's in the way
    store().updateElementsSilent([
      {
        id: arrow,
        changes: { routingMode: 'straight', autoRoute: false } as Partial<MavisElement>,
      },
    ]);
    store().updateElement(c, { x: 200, y: 0 });
    store().updateElement(b, { x: 500, y: 10 });
    expect(get<LinearElement>(arrow).routingMode).toBe('straight');
    expect(crosses(drawn(arrow), c)).toBe(true);
  });
});
