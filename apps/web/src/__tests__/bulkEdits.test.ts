import { describe, it, expect, beforeEach } from 'vitest';
import type { LinearElement, MavisElement } from '@mavisdraw/types';
import { useElementsStore } from '../stores/elementsStore';
import { useSelectionStore } from '../stores/selectionStore';
import { nudgeSelection } from '../hooks/useKeyboard';
import { computeElbowPoints } from '../components/canvas/HitTesting';

const D = 'diagram-1';
const store = () => useElementsStore.getState();
const get = (id: string) => store().elements.get(id)!;

function addRect(x: number, y: number): MavisElement {
  const el = store().createElement('rectangle', D, x, y, 100, 60);
  store().addElement(el);
  return el;
}

beforeEach(() => {
  useElementsStore.setState({
    elements: new Map(),
    history: [],
    historyIndex: -1,
    clipboard: null,
  });
  useSelectionStore.getState().clearSelection();
});

describe('nudging a selection', () => {
  it('moves everything selected in one store update; labels come along', () => {
    const shapes = Array.from({ length: 50 }, (_, i) => addRect(i * 150, 0));
    const label = store().createBoundText(shapes[0].id, 'API');
    useSelectionStore.getState().selectMultiple(shapes.map((s) => s.id));
    let updates = 0;
    const unsubscribe = useElementsStore.subscribe((s, prev) => {
      if (s.elements !== prev.elements) updates++;
    });
    nudgeSelection(10, 0);
    unsubscribe();
    expect(updates).toBe(1);
    expect(get(shapes[49].id).x).toBe(49 * 150 + 10);
    expect(get(label.id).x).toBeCloseTo(label.x + 10);
  });

  it('a selected connector stays attached to a shape that isn’t selected', () => {
    const a = addRect(0, 0);
    const b = addRect(300, 0);
    const arrow = store().createElement('arrow', D, 100, 30, 200, 0) as LinearElement;
    store().addElement(arrow);
    store().bindArrow(arrow.id, 'start', a.id, 0);
    store().bindArrow(arrow.id, 'end', b.id, 0);
    useSelectionStore.getState().selectMultiple([a.id, arrow.id]);
    nudgeSelection(0, 20);
    const after = get(arrow.id) as LinearElement;
    const end = after.points[after.points.length - 1];
    // The end is still on B's left edge, which didn't move
    expect(after.x + end[0]).toBeCloseTo(300);
  });

  it('is one undo step however many times it’s pressed', () => {
    const a = addRect(0, 0);
    useSelectionStore.getState().selectMultiple([a.id]);
    const steps = store().history.length;
    nudgeSelection(1, 0);
    nudgeSelection(1, 0);
    nudgeSelection(1, 0);
    expect(store().history.length).toBe(steps + 1);
    store().undo();
    expect(get(a.id).x).toBe(0);
  });
});

describe('elbow routes', () => {
  const shape = (id: string, x: number, y: number) =>
    ({ id, type: 'rectangle', x, y, width: 100, height: 60, angle: 0 }) as unknown as MavisElement;

  it('are worked out once per connector and shapes, and again when one of them changes', () => {
    const a = shape('a', 0, 0);
    const b = shape('b', 300, 200);
    const elbow = {
      id: 'e',
      type: 'arrow',
      x: 100,
      y: 30,
      points: [
        [0, 0],
        [200, 200],
      ],
      routingMode: 'elbow',
      startBinding: { elementId: 'a', gap: 0 },
      endBinding: { elementId: 'b', gap: 0 },
    } as unknown as LinearElement;
    const map = new Map<string, MavisElement>([
      ['a', a],
      ['b', b],
    ]);
    const first = computeElbowPoints(elbow, map);
    expect(computeElbowPoints(elbow, map)).toBe(first);
    map.set('b', { ...b, x: 310 } as MavisElement);
    expect(computeElbowPoints(elbow, map)).not.toBe(first);
  });

  const across = {
    id: 'e',
    type: 'arrow',
    diagramId: 'd',
    x: 100,
    y: 30,
    points: [
      [0, 0],
      [400, 0],
    ],
    routingMode: 'elbow',
    startBinding: { elementId: 'a', gap: 0 },
    endBinding: { elementId: 'b', gap: 0 },
  } as unknown as LinearElement;
  const on = (el: MavisElement) => ({ ...el, diagramId: 'd' }) as MavisElement;
  const crossesBox = (route: [number, number][], box: MavisElement) =>
    route.some((p, i) => {
      const q = route[i + 1];
      if (!q) return false;
      const [x1, y1] = [across.x + p[0], across.y + p[1]];
      const [x2, y2] = [across.x + q[0], across.y + q[1]];
      const inY = (y: number) => y > box.y && y < box.y + box.height;
      const inX = (x: number) => x > box.x && x < box.x + box.width;
      return y1 === y2
        ? inY(y1) && Math.max(x1, x2) > box.x && Math.min(x1, x2) < box.x + box.width
        : inX(x1) && Math.max(y1, y2) > box.y && Math.min(y1, y2) < box.y + box.height;
    });

  it('go around other shapes on the diagram, and straight again once they’re gone', () => {
    const a = on(shape('a', 0, 0));
    const b = on(shape('b', 500, 0));
    const middle = on(shape('m', 250, 0));
    const elsewhere = { ...shape('x', 250, 0), diagramId: 'other' } as MavisElement;
    const elements = (...els: MavisElement[]) => new Map(els.map((el) => [el.id, el]));
    expect(computeElbowPoints(across, elements(a, b))).toHaveLength(2);
    // A shape on another diagram isn't in the way
    expect(computeElbowPoints(across, elements(a, b, elsewhere))).toHaveLength(2);
    const around = computeElbowPoints(across, elements(a, b, middle));
    expect(around.length).toBeGreaterThan(2);
    expect(crossesBox(around, middle)).toBe(false);
    // Moved out of the way: straight across again
    const moved = { ...middle, y: 400 } as MavisElement;
    expect(computeElbowPoints(across, elements(a, b, moved))).toHaveLength(2);
  });

  it('a new map whose shapes near the connector are the same keeps the route', () => {
    const a = on(shape('a', 0, 0));
    const b = on(shape('b', 500, 0));
    const middle = on(shape('m', 250, 0));
    const far = on(shape('f', 3000, 3000));
    const first = computeElbowPoints(across, new Map([a, b, middle, far].map((e) => [e.id, e])));
    const farMoved = { ...far, x: 3100 } as MavisElement;
    const next = new Map([a, b, middle, farMoved].map((e) => [e.id, e]));
    expect(computeElbowPoints(across, next)).toBe(first);
  });
});

describe('an elbow connector to a stack of shapes', () => {
  it('comes in beside the one under it, and from below again once that’s gone', () => {
    const upper = addRect(400, 0);
    const lower = addRect(400, 68);
    const from = addRect(200, 300);
    const arrow = {
      ...store().createElement('arrow', D, 0, 0, 0, 0),
      points: [
        [0, 0],
        [1, 1],
      ],
      routingMode: 'elbow',
      autoRoute: false,
      startBinding: { elementId: from.id, gap: 0 },
      endBinding: { elementId: upper.id, gap: 0 },
    } as LinearElement;
    store().addElement(arrow);
    for (const { id } of [from, upper]) {
      store().updateElement(id, { boundElements: [{ id: arrow.id, type: 'arrow' }] });
    }
    const end = () => {
      const { x, y, points } = get(arrow.id) as LinearElement;
      const [dx, dy] = points[points.length - 1];
      return [x + dx, y + dy];
    };
    store().updateElement(from.id, { x: 210 });
    expect(end()).toEqual([400, 30]);
    store().updateElement(lower.id, { x: 900 });
    store().updateElement(from.id, { x: 200 });
    expect(end()).toEqual([450, 60]);
  });
});
