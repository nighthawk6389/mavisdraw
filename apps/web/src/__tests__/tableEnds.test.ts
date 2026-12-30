import { beforeEach, describe, expect, it } from 'vitest';
import type { LinearElement, MavisElement, TableElement } from '@mavisdraw/types';
import {
  anchorSide,
  cellBox,
  curveSegments,
  insertTracks,
  moveTracks,
  removeTracks,
  resizeTracks,
  tableLayout,
} from '@mavisdraw/math';
import {
  asSettled,
  atOtherRow,
  endTargetAt,
  settledConnector,
  type EndTarget,
} from '../components/canvas/connectorEnds';
import {
  computeElbowPoints,
  getAnchorDots,
  getAnchorPoints,
} from '../components/canvas/HitTesting';
import { tableOf } from '../editor/cellPaste';
import { useElementsStore } from '../stores/elementsStore';
import { useStylePrefs } from '../stores/stylePrefsStore';
import { diffDiagrams } from '../versions/diff';

/** Connectors at a table's rows and columns, which they follow. */

const store = () => useElementsStore.getState();
const table = () => store().elements.get('t') as TableElement;
const row = (i: number) => tableLayout(table()).rows[i];
const column = (i: number) => tableLayout(table()).columns[i];
const live = () => Array.from(store().elements.values()).filter((el) => !el.isDeleted);
const change = (grid: Partial<TableElement>) => store().updateElement('t', grid);

/** Beside, above… the table: a box, by its middle. */
function box(x: number, y: number): MavisElement {
  const el = store().createElement('rectangle', 'root-diagram', x - 50, y - 30, 100, 60);
  store().addElement(el);
  return el;
}

/** A connector drawn from a box to a point of the table, and let go. */
function drawn(from: MavisElement, x: number, y: number): LinearElement {
  const cx = from.x + from.width / 2;
  const cy = from.y + from.height / 2;
  const made = store().createElement('arrow', 'root-diagram', cx, cy, 1, 1) as LinearElement;
  const draft = { ...made, points: [[0, 0], [x - cx, y - cy]] } as LinearElement; // prettier-ignore
  const start: EndTarget = { element: from, gap: 0 };
  const end = endTargetAt({ x, y }, live(), new Set([from.id]), 1);
  const settled = settledConnector(draft, start, end, live());
  store().addElement({ ...settled, startBinding: null, endBinding: null });
  store().bindArrow(made.id, 'start', from.id, 0);
  if (end) {
    const { anchor, fixed, track } = asSettled(end, settled.endBinding);
    store().bindArrow(made.id, 'end', end.element.id, 0, anchor, fixed, track);
  }
  return connector(made.id);
}
const connector = (id: string) => store().elements.get(id) as LinearElement;
const endOf = (id: string) => {
  const c = connector(id);
  const [x, y] = c.points[c.points.length - 1];
  return { x: Math.round(c.x + x), y: Math.round(c.y + y) };
};
const middleOf = (i: number) => Math.round(table().y + row(i).start + row(i).size / 2);

beforeEach(() => {
  useElementsStore.setState({ elements: new Map(), history: [], historyIndex: -1 });
  const words = [
    ['Orders', 'Type'],
    ['id', 'uuid'],
    ['customer_id', 'uuid'],
    ['total', 'money'],
  ];
  const made = tableOf(
    words.map((cells) => cells.map((text) => ({ text }))),
    { x: 0, y: 0 },
  );
  store().addElement({ ...made, id: 't', x: 0, y: 0, diagramId: 'root-diagram' });
});

describe('connection dots of a table', () => {
  it('are at the row and column the pointer is by', () => {
    const { width, height } = table();
    const near = { x: column(1).start + 5, y: row(2).start + 5 };
    const spots = getAnchorPoints(table(), near);
    expect(spots.map((s) => [s.position, s.track?.id, s.track?.along])).toEqual([
      ['top', column(1).id, 0.5],
      ['right', row(2).id, 0.5],
      ['bottom', column(1).id, 0.5],
      ['left', row(2).id, 0.5],
    ]);
    expect(spots[1]).toMatchObject({ x: width, y: row(2).start + row(2).size / 2 });
    // Straight out from it, not away from the table's middle
    expect(getAnchorDots(table(), 14, near)[1]).toMatchObject({ x: width + 14, y: spots[1].y });
    // Without one, the middles of its sides
    expect(getAnchorPoints(table())[1]).toMatchObject({ x: width, y: height / 2 });
  });
});

describe('a connector drawn to a row', () => {
  it('is at its middle, from beside the table, and follows it', () => {
    const from = box(-300, 40);
    const { id } = drawn(from, 30, middleOf(2) + 3);
    expect(connector(id).endBinding).toMatchObject({
      elementId: 't',
      track: { axis: 'row', id: row(2).id, along: 0.5 },
    });
    expect(endOf(id)).toEqual({ x: 0, y: middleOf(2) });

    // A row above it, twice as high; then moved to the end
    change(insertTracks(table(), 'row', 2, ['new']));
    expect(row(3).id).toBe(connector(id).endBinding!.track!.id);
    expect(endOf(id)).toEqual({ x: 0, y: middleOf(3) });
    change(moveTracks(table(), 'row', [row(3).id], 5)!);
    expect(connector(id).endBinding!.track!.id).toBe(row(4).id);
    expect(endOf(id)).toEqual({ x: 0, y: middleOf(4) });

    // The table moves; the box goes round to its other side
    change({ x: 100, y: 50 });
    expect(endOf(id)).toEqual({ x: 100, y: middleOf(4) });
    store().updateElement(from.id, { x: 900 });
    expect(endOf(id)).toEqual({ x: 100 + table().width, y: middleOf(4) });
    // Above it, no side of the row faces: the table's top does, until it's back
    store().updateElement(from.id, { x: 100, y: -400 });
    expect(endOf(id).y).toBe(50);
    store().updateElement(from.id, { x: -400, y: 200 });
    expect(endOf(id)).toEqual({ x: 100, y: middleOf(4) });
  });

  it('is on the table when the row’s gone, and back at it when that’s undone', () => {
    const { id } = drawn(box(-300, 40), 30, middleOf(2));
    change(removeTracks(table(), 'row', [row(2).id])!);
    expect(connector(id).endBinding).toEqual({ elementId: 't', gap: 0 });
    expect(endOf(id).x).toBe(0);
    store().undo();
    expect(connector(id).endBinding?.track?.id).toBe(row(2).id);
    expect(endOf(id)).toEqual({ x: 0, y: middleOf(2) });
  });

  it('stays where it’s put on the row’s edge, whatever moves', () => {
    const from = box(-300, 40);
    const at = row(2).start + 5;
    const { id } = drawn(from, 0, at);
    expect(connector(id).endBinding?.track).toMatchObject({ axis: 'row', id: row(2).id });
    expect(endOf(id)).toEqual({ x: 0, y: at });
    store().updateElement(from.id, { x: 900 });
    expect(endOf(id)).toEqual({ x: 0, y: at });
    // As far down it when it's made higher
    const { size } = row(2);
    change(resizeTracks(table(), 'row', [row(2).id], size * 2));
    expect(endOf(id).y).toBe(Math.round(row(2).start + 10));
  });

  it('is of the table as a whole at its titles', () => {
    const { id } = drawn(box(-300, 200), 30, middleOf(0));
    expect(connector(id).endBinding).toEqual({ elementId: 't', gap: 0 });
  });

  it('is at the middle of a merged cell', () => {
    const cells = { ...table().cells };
    const key = `${row(1).id}:${column(0).id}`;
    cells[key] = { ...cells[key], to: `${row(2).id}:${column(0).id}` };
    change({ cells });
    const { id } = drawn(box(-300, 40), 30, middleOf(2));
    const cell = cellBox(table(), { row: row(1).id, column: column(0).id })!;
    expect(endOf(id)).toEqual({ x: 0, y: Math.round(cell.y + cell.height / 2) });
  });
});

describe('a connector drawn to a column', () => {
  it('is at its top from above, and its bottom once that faces', () => {
    const from = box(60, -300);
    const { id } = drawn(from, column(1).start + 20, 100);
    expect(connector(id).endBinding?.track).toEqual({
      axis: 'column',
      id: column(1).id,
      along: 0.5,
    });
    const x = Math.round(column(1).start + column(1).size / 2);
    expect(endOf(id)).toEqual({ x, y: 0 });
    store().updateElement(from.id, { y: 800 });
    expect(endOf(id)).toEqual({ x, y: table().height });
    change(insertTracks(table(), 'column', 0, ['new']));
    expect(endOf(id).x).toBe(Math.round(column(2).start + column(2).size / 2));
  });
});

describe('a connector between rows of two tables', () => {
  /** Another table like it, with its corner here. */
  const other = (x: number, y: number) =>
    store().addElement({ ...table(), id: 'u', x, y, boundElements: [] });
  const sidesOf = (id: string) => {
    const { startBinding, endBinding } = connector(id);
    return [startBinding, endBinding].map((b) => anchorSide(b!.anchor!));
  };
  const at = (name: string, i: number, across: number) => {
    const el = store().elements.get(name) as TableElement;
    const { rows } = tableLayout(el);
    return { x: el.x + el.width * across, y: el.y + rows[i].start + rows[i].size / 2 };
  };
  /** Drawn from a spot of one to a spot of the other, `across` 0–1 (0 and 1: on its side). */
  const join = (
    from: [string, number, number],
    to: [string, number, number],
    routingMode: LinearElement['routingMode'] = 'elbow',
  ) => {
    const [p, q] = [at(...from), at(...to)];
    const made = store().createElement('arrow', 'root-diagram', p.x, p.y, 1, 1) as LinearElement;
    const draft = {
      ...made,
      routingMode,
      points: [[0, 0], [q.x - p.x, q.y - p.y]], // prettier-ignore
    } as LinearElement;
    const [start, end] = [p, q].map((spot) => endTargetAt(spot, live(), new Set(), 1));
    const settled = settledConnector(draft, start, end, live());
    store().addElement({ ...settled, startBinding: null, endBinding: null });
    for (const [side, binding] of [
      ['start', settled.startBinding!],
      ['end', settled.endBinding!],
    ] as const) {
      const { elementId, anchor, fixed, track } = binding;
      store().bindArrow(made.id, side, elementId, 0, anchor, fixed, track);
    }
    return made.id;
  };

  it('is on the same side of both when they’re above each other', () => {
    other(20, 500);
    const { width } = table();
    // Put on the right of one, and anywhere in the row of the other
    const id = join(['t', 2, 1], ['u', 1, 0.3]);
    expect(sidesOf(id)).toEqual(['right', 'right']);
    // (It goes around neither: all of it is on their right)
    const { x, points } = connector(id);
    expect(Math.min(...points.map((p) => x + p[0]))).toBeGreaterThanOrEqual(width);
    // Beside each other, it's the sides that face; and back again
    store().updateElement('u', { x: width + 200, y: 0 });
    expect(sidesOf(id)).toEqual(['right', 'left']);
    store().updateElement('u', { x: 20, y: 500 });
    expect(new Set(sidesOf(id)).size).toBe(1);
  });

  it('goes round corners, unless someone picked how connectors run', () => {
    other(20, 500);
    expect(connector(join(['t', 2, 0], ['u', 1, 0], 'straight')).routingMode).toBe('elbow');
    useStylePrefs.getState().remember({ routingMode: 'straight' });
    expect(connector(join(['t', 2, 0], ['u', 1, 0], 'straight')).routingMode).toBe('straight');
    useStylePrefs.getState().reset();
  });

  it('stays on the sides it’s put on', () => {
    other(20, 500);
    const id = join(['t', 2, 1], ['u', 1, 0]);
    expect(sidesOf(id)).toEqual(['right', 'left']);
    store().updateElement('u', { y: 600 });
    expect(sidesOf(id)).toEqual(['right', 'left']);
  });

  it('is on the side where their edges are closest when nobody picked one', () => {
    other(-150, 500);
    expect(sidesOf(join(['t', 2, 0.4], ['u', 1, 0.4]))).toEqual(['right', 'right']);
    store().updateElement('u', { width: table().width + 150 });
    expect(sidesOf(join(['t', 3, 0.4], ['u', 2, 0.4]))).toEqual(['right', 'right']);
  });
});

describe('a row that points to another row of its table', () => {
  /** Drawn from a row's side, or anywhere in it, to another. */
  const pointed = (from: [number, number], to: [number, number], look: Partial<LinearElement>) => {
    const [p, q] = [from, to].map(([i, across]) => ({
      x: table().x + table().width * across,
      y: middleOf(i),
    }));
    const [start, end] = [p, q].map((spot) => endTargetAt(spot, live(), new Set(), 1)!);
    expect(atOtherRow(start, end)).toBe(true);
    const made = store().createElement('arrow', 'root-diagram', p.x, p.y, 1, 1) as LinearElement;
    const draft = { ...made, ...look, points: [[0, 0], [q.x - p.x, q.y - p.y]] } as LinearElement; // prettier-ignore
    const settled = settledConnector(draft, start, end, live());
    store().addElement({ ...settled, startBinding: null, endBinding: null });
    for (const side of ['start', 'end'] as const) {
      const { elementId, anchor, fixed, track } = settled[`${side}Binding`]!;
      store().bindArrow(made.id, side, elementId, 0, anchor, fixed, track);
    }
    return made.id;
  };
  /** How far across it goes, as drawn. */
  const xs = (id: string) =>
    computeElbowPoints(connector(id), store().elements).map(([x]) =>
      Math.round(connector(id).x + x),
    );

  it('goes out beside it and comes back, however connectors are drawn', () => {
    const looks: Partial<LinearElement>[] = [
      { routingMode: 'elbow' },
      { routingMode: 'straight' },
      { routingMode: 'curved' },
      { routingMode: 'straight', autoRoute: true },
    ];
    for (const look of looks) {
      const id = pointed([3, 0], [1, 0.4], look);
      const { startBinding, endBinding, routingMode } = connector(id);
      expect([startBinding, endBinding].map((b) => anchorSide(b!.anchor!))).toEqual(['left', 'left']); // prettier-ignore
      expect([startBinding, endBinding].map((b) => b!.track!.id)).toEqual([row(3).id, row(1).id]);
      expect(endOf(id).y).toBe(Math.round(middleOf(1)));
      // (A curve bows out on that side by itself; a straight one would be on its edge)
      expect(routingMode).toBe(look.routingMode === 'curved' ? 'curved' : 'elbow');
      if (routingMode === 'elbow') expect(Math.min(...xs(id))).toBeLessThan(table().x - 10);
      else {
        const el = connector(id);
        const [{ cp1, cp2 }] = curveSegments(el);
        expect(el.x + Math.max(cp1.x, cp2.x)).toBeLessThan(table().x - 20);
      }
    }
  });

  it('follows both rows, and goes along with the table', () => {
    const id = pointed([3, 1], [1, 1], { routingMode: 'elbow' });
    const [from, to] = [row(3).id, row(1).id];
    change(insertTracks(table(), 'row', 2, ['new']));
    const { startBinding, endBinding } = connector(id);
    expect([startBinding, endBinding].map((b) => b!.track!.id)).toEqual([from, to]);
    expect(endOf(id).y).toBe(Math.round(middleOf(1)));
    const { y, points } = connector(id);
    expect(Math.round(y + points[0][1])).toBe(Math.round(middleOf(4)));
    const before = xs(id);
    store().updateElement('t', { x: table().x + 100 });
    expect(xs(id)).toEqual(before.map((x) => x + 100));
  });

  it('is of the table once one of its rows is gone', () => {
    const id = pointed([3, 1], [1, 1], { routingMode: 'elbow' });
    change(removeTracks(table(), 'row', [row(3).id])!);
    expect(connector(id).startBinding?.track).toBeUndefined();
    expect(connector(id).points.flat().every(Number.isFinite)).toBe(true);
  });

  it('isn’t to the row it’s from, a column, or nowhere in it', () => {
    const at = (x: number, y: number) => endTargetAt({ x, y }, live(), new Set(), 1)!;
    const start = at(table().x, middleOf(3));
    expect(atOtherRow(start, at(table().x + 20, middleOf(3)))).toBe(false);
    expect(atOtherRow(start, at(table().x + column(0).size / 2, table().y))).toBe(false);
  });
});

describe('what’s said to have changed', () => {
  it('isn’t the connectors that followed their rows', () => {
    const { id } = drawn(box(-300, 40), 30, middleOf(2));
    const before = live();
    change(insertTracks(table(), 'row', 2, ['new']));
    expect(diffDiagrams(before, live()).changes.map((c) => c.id)).toEqual(['t']);
    expect(connector(id).endBinding?.track?.id).toBe(row(3).id);
  });
});
