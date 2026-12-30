import { beforeEach, describe, expect, it } from 'vitest';
import type { ConnectorBinding, LinearElement, MavisElement } from '@mavisdraw/types';
import { useElementsStore } from '../stores/elementsStore';

/**
 * Connectors with bends, as the shapes they join move: one shaped by hand
 * keeps its corners square, and one whose ends move together goes along whole.
 */

const D = 'd1';
type Route = [number, number][];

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

/** Two boxes (or one) and a connector between them that goes the given way. */
function joined(
  route: Route,
  {
    look = { routingMode: 'elbow', elbowManualRoute: true },
    start = {},
    end = {},
    same = false,
  }: {
    look?: Partial<LinearElement>;
    start?: Partial<ConnectorBinding>;
    end?: Partial<ConnectorBinding>;
    same?: boolean;
  } = {},
) {
  const a = box(0, 0);
  const b = same ? a : box(400, 200);
  const arrow = {
    ...store().createElement('arrow', D, 0, 0, 1, 1),
    points: route,
    startBinding: { elementId: a.id, gap: 0, ...start },
    endBinding: { elementId: b.id, gap: 0, ...end },
    ...look,
  } as LinearElement;
  for (const shape of new Set([a, b])) shape.boundElements = [{ id: arrow.id, type: 'arrow' }];
  for (const el of new Set<MavisElement>([a, b, arrow])) store().addElement(el);
  return { a: a.id, b: b.id, arrow: arrow.id };
}
const routeOf = (id: string): Route => {
  const { x, y, points } = get<LinearElement>(id);
  return points.map(([px, py]) => [Math.round(x + px), Math.round(y + py)]);
};

/** Out of A's right side, down, and into B's left. */
const step: Route = [
  [100, 30],
  [250, 30],
  [250, 230],
  [400, 230],
];

describe('a right-angled connector shaped by hand', () => {
  it('stays square, and at the same spot of a shape that moves', () => {
    const { a, b, arrow } = joined(step);
    store().updateElement(b, { x: 430, y: 280 });
    expect(routeOf(arrow)).toEqual([
      [100, 30],
      [250, 30],
      [250, 310],
      [430, 310],
    ]);
    store().updateElementsSilent([{ id: a, changes: { y: -50 } }]);
    expect(routeOf(arrow)).toEqual([
      [100, -20],
      [250, -20],
      [250, 310],
      [430, 310],
    ]);
  });

  it('keeps the leg where it was put until a shape comes past it', () => {
    const { a, arrow } = joined(step);
    store().updateElement(a, { x: 100 });
    expect(routeOf(arrow)[1]).toEqual([250, 30]);
    store().updateElement(a, { x: 170 });
    expect(routeOf(arrow)).toEqual([
      [270, 30],
      [286, 30],
      [286, 230],
      [400, 230],
    ]);
  });

  it('is on the other side of a shape that has gone past the leg', () => {
    const { a, arrow } = joined(step);
    store().updateElement(a, { x: 320 });
    expect(routeOf(arrow)).toEqual([
      [320, 30],
      [250, 30],
      [250, 230],
      [400, 230],
    ]);
  });

  it('stays at a dot it was pinned to, going out of that side', () => {
    const { b, arrow } = joined(step, { end: { anchor: [0.5, 0], fixed: true } });
    store().updateElement(b, { x: 420 });
    const route = routeOf(arrow);
    expect(route.at(-1)).toEqual([470, 200]);
    expect(route.at(-2)).toEqual([470, 184]);
    for (const [i, [x, y]] of route.slice(1).entries()) {
      expect(x === route[i][0] || y === route[i][1]).toBe(true);
    }
  });

  it('stays on the side of a shape that is made larger', () => {
    const { a, arrow } = joined(step);
    store().updateElement(a, { width: 140, height: 200 });
    expect(routeOf(arrow)[0]).toEqual([140, 30]);
    // (Its leg follows when its side no longer reaches that far)
    store().updateElement(a, { y: 100 });
    store().updateElement(a, { height: 60 });
    const [first, second] = routeOf(arrow);
    expect(first[1]).toBe(second[1]);
    expect(first[1]).toBeGreaterThanOrEqual(100);
    expect(first[1]).toBeLessThanOrEqual(160);
  });

  it('goes back to how it was with an undo', () => {
    const { b, arrow } = joined(step);
    store().updateElement(b, { x: 500, y: 500 });
    store().undo();
    expect(routeOf(arrow)).toEqual(step);
  });
});

describe('a connector whose ends move together', () => {
  /** Out of the right side of a box and back into it. */
  const round: Route = [
    [100, 10],
    [140, 10],
    [140, 50],
    [100, 50],
  ];
  const moved = (route: Route, dx: number, dy: number): Route =>
    route.map(([x, y]) => [x + dx, y + dy]);
  const held = {
    start: { anchor: [1, 10 / 60] as [number, number], fixed: true },
    end: { anchor: [1, 50 / 60] as [number, number], fixed: true },
  };

  it('goes along with the one shape it is on', () => {
    const { a, arrow } = joined(round, { ...held, same: true });
    store().updateElement(a, { x: 70, y: -20 });
    expect(routeOf(arrow)).toEqual(moved(round, 70, -20));
  });

  it('goes along with two shapes moved in one go, curved or straight ones with bends too', () => {
    for (const routingMode of ['elbow', 'curved', 'straight'] as const) {
      const look = { routingMode, elbowManualRoute: routingMode === 'elbow' };
      const { a, b, arrow } = joined(step, { look });
      store().updateElementsSilent([
        { id: a, changes: { x: 50, y: 40 } },
        { id: b, changes: { x: 450, y: 240 } },
      ]);
      expect(routeOf(arrow)).toEqual(moved(step, 50, 40));
    }
  });

  it('is not moved twice when it was picked along with them', () => {
    const { a, b, arrow } = joined(step);
    store().updateElementsSilent([
      { id: a, changes: { x: 50 } },
      { id: b, changes: { x: 450 } },
      { id: arrow, changes: { x: 50 } },
    ]);
    expect(routeOf(arrow)).toEqual(moved(step, 50, 0));
  });
});
