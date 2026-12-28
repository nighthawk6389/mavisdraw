import { beforeEach, describe, expect, it } from 'vitest';
import type { LinearElement, MavisElement, TableElement } from '@mavisdraw/types';
import {
  cellBox,
  placedOn,
  resizeTracks,
  shapesInCells,
  tableLayout,
  type Axis,
} from '@mavisdraw/math';
import * as actions from '../editor/actions';
import { tableOf } from '../editor/cellPaste';
import { pickCell, pickedCells, pickTracks } from '../editor/cells';
import { dropFromLibrary, libraryDragData } from '../editor/insertFromLibrary';
import { addNoteBeside, newNote } from '../editor/notes';
import {
  addBeside,
  duplicatePicked,
  mergePicked,
  movePicked,
  removePicked,
  sortBy,
} from '../editor/tableEdits';
import { settle } from '../editor/settle';
import { tidyUpDiagram } from '../layout/autoLayout';
import { raisedAbove } from '../utils/cellDrops';
import { turnedAbout } from '../components/canvas/gestures/transform';
import { useDiagramStore } from '../stores/diagramStore';
import { useElementsStore } from '../stores/elementsStore';
import { usePermissionStore } from '../stores/permissionStore';
import { useSelectionStore } from '../stores/selectionStore';

/** Shapes in a table's cells, which go where their cells go. */

const store = () => useElementsStore.getState();
const table = () => store().elements.get('t') as TableElement;
const get = (id: string) => store().elements.get(id)!;
const id = (axis: Axis, i: number) =>
  tableLayout(table())[axis === 'row' ? 'rows' : 'columns'][i].id;
const cell = (r: number, c: number) => ({ row: id('row', r), column: id('column', c) });
const live = () => Array.from(store().elements.values()).filter((el) => !el.isDeleted);
const pick = (...ids: string[]) => useSelectionStore.getState().selectMultiple(ids);

/** A shape in a cell, this far from its corner. */
function put(name: string, [r, c]: [number, number], [dx, dy, width, height] = [10, 8, 60, 28]) {
  const at = cellBox(table(), cell(r, c))!;
  const [x, y] = [table().x + at.x + dx, table().y + at.y + dy];
  const el = { ...newNote('root-diagram', x, y, width, height), id: name };
  store().addElement(el as MavisElement);
  return el;
}
/** Which cell it's in, and how far from that one's corner. */
function where(name: string) {
  const found = shapesInCells(table(), live()).find((s) => s.elements.some((e) => e.id === name));
  if (!found) return null;
  const { rows, columns } = tableLayout(table());
  return [
    rows.findIndex((t) => t.id === found.cell.row),
    columns.findIndex((t) => t.id === found.cell.column),
    Math.round(found.x),
    Math.round(found.y),
  ];
}
function join(name: string, from: string, to: string): LinearElement {
  const el = store().createElement('arrow', 'root-diagram', 0, 0, 1, 1) as LinearElement;
  store().addElement({ ...el, id: name, points: [[0, 0], [1, 1]] } as LinearElement); // prettier-ignore
  store().bindArrow(name, 'start', from, 0);
  store().bindArrow(name, 'end', to, 0);
  return get(name) as LinearElement;
}

beforeEach(() => {
  useElementsStore.setState({ elements: new Map(), history: [], historyIndex: -1 });
  useDiagramStore.setState({ activeDiagramId: 'root-diagram' });
  usePermissionStore.setState({ canEdit: true });
  useSelectionStore.getState().clearSelection();
  const words = [
    ['To do', 'Doing', 'Done'],
    ['', '', ''],
    ['', '', ''],
  ];
  const made = tableOf(
    words.map((row) => row.map((text) => ({ text }))),
    { x: 400, y: 300 },
  );
  store().addElement({ ...made, id: 't' });
  for (const { id: column } of tableLayout(table()).columns) {
    store().updateElement('t', resizeTracks(table(), 'column', [column], 140));
  }
  pick('t');
});

describe('a shape in a cell', () => {
  it('is copied with its row, and goes with it when the rows are sorted', () => {
    const say = (r: number, text: string) =>
      store().updateElement(`t#${id('row', r)}:${id('column', 0)}`, { text } as never);
    say(1, 'b');
    say(2, 'a');
    put('n', [1, 1]);
    pickTracks(table(), 'row', id('row', 1));
    duplicatePicked(pickedCells()!, 'row');
    const copy = live().find((el) => el.type === 'rectangle' && el.id !== 'n')!;
    expect([where('n'), where(copy.id)]).toEqual([
      [1, 1, 10, 8],
      [2, 1, 10, 8],
    ]);
    sortBy(table(), id('column', 0), false);
    expect([where('n'), where(copy.id)]).toEqual([
      [2, 1, 10, 8],
      [3, 1, 10, 8],
    ]);
    store().undo();
    store().undo();
    expect(live().filter((el) => el.type === 'rectangle')).toHaveLength(1);
    expect(where('n')).toEqual([1, 1, 10, 8]);
  });

  it('is copied to the right place of a turned table', () => {
    const angle = Math.PI / 3;
    store().updateElement('t', { angle });
    const at = cellBox(table(), cell(1, 1))!;
    const box = placedOn(table(), { x: at.x + 10, y: at.y + 8, width: 60, height: 28 });
    const note = newNote('root-diagram', box.x, box.y, 60, 28);
    store().addElement({ ...note, id: 'n', angle } as MavisElement);
    pickTracks(table(), 'column', id('column', 1));
    duplicatePicked(pickedCells()!, 'column');
    const copy = live().find((el) => el.type === 'rectangle' && el.id !== 'n')!;
    expect([where('n'), where(copy.id)]).toEqual([
      [1, 1, 10, 8],
      [1, 2, 10, 8],
    ]);
  });

  it('goes where its row and column go, as one undo step', () => {
    put('a', [1, 1]);
    put('b', [2, 0]);
    const from = { a: get('a').y, b: get('b').y };
    pickCell(table(), cell(1, 1));
    addBeside(pickedCells()!, 'row', 'before');
    expect(where('a')).toEqual([2, 1, 10, 8]);
    expect(where('b')).toEqual([3, 0, 10, 8]);
    store().undo();
    expect([get('a').y, get('b').y]).toEqual([from.a, from.b]);
    store().redo();
    expect(where('a')).toEqual([2, 1, 10, 8]);

    // Its column to the end, and wider ones before it
    pickTracks(table(), 'column', id('column', 1));
    movePicked(pickedCells()!, 'column', 1);
    expect(where('a')).toEqual([2, 2, 10, 8]);
    store().updateElement('t', resizeTracks(table(), 'column', [id('column', 0)], 260));
    expect(where('a')).toEqual([2, 2, 10, 8]);
    // …and a row made taller by what's typed in it
    const { row, column } = cell(1, 0);
    store().updateElement(`t:cell:${row}:${column}`, { text: 'one\ntwo\nthree\nfour' });
    expect(where('b')?.slice(0, 2)).toEqual([3, 0]);
  });

  it('is never cut off: its row and column keep room for it', () => {
    put('a', [1, 1], [10, 6, 100, 30]);
    store().updateElement('t', resizeTracks(table(), 'column', [id('column', 1)], 40));
    store().updateElement('t', resizeTracks(table(), 'row', [id('row', 1)], 28));
    expect(cellBox(table(), cell(1, 1))).toMatchObject({ width: 110, height: 36 });
    // The whole table made small, too
    store().updateElement('t', { width: 100, height: 60 });
    expect(cellBox(table(), cell(1, 1))).toMatchObject({ width: 110, height: 36 });
    expect(where('a')).toEqual([1, 1, 10, 6]);
  });

  it('takes its connectors along, bends and all', () => {
    put('a', [1, 0]);
    put('b', [1, 2]);
    join('ab', 'a', 'b');
    const bent = get('ab') as LinearElement;
    const [first, last] = [bent.points[0], bent.points.at(-1)!];
    const middle: [number, number] = [last[0] / 2, first[1] + 15];
    store().updateElement('ab', { points: [first, middle, last] } as Partial<MavisElement>);
    const before = get('ab') as LinearElement;
    pickCell(table(), cell(1, 0));
    addBeside(pickedCells()!, 'row', 'before');
    const after = get('ab') as LinearElement;
    const height = tableLayout(table()).rows[1].size;
    expect(after.y + after.points[1][1]).toBeCloseTo(before.y + before.points[1][1] + height, 1);
  });

  it('goes with its row when that is deleted; the others close up', () => {
    put('a', [1, 1]);
    put('b', [2, 1]);
    pickTracks(table(), 'row', id('row', 1));
    removePicked(pickedCells()!, 'row');
    expect(get('a').isDeleted).toBe(true);
    expect(where('b')).toEqual([1, 1, 10, 8]);
    store().undo();
    expect(where('a')).toEqual([1, 1, 10, 8]);
    expect(where('b')).toEqual([2, 1, 10, 8]);
  });

  it('stays in a merged cell when its first row goes', () => {
    pickCell(table(), cell(1, 0), cell(2, 0));
    mergePicked(pickedCells()!);
    put('a', [1, 0], [10, 30, 60, 28]);
    pickTracks(table(), 'row', id('row', 1));
    removePicked(pickedCells()!, 'row');
    expect(get('a').isDeleted).toBe(false);
    expect(where('a')?.slice(0, 2)).toEqual([1, 0]);
  });

  it('is copied, moved, flipped and deleted with the table', () => {
    put('a', [1, 1]);
    pick('t');
    actions.duplicate();
    expect(live()).toHaveLength(4);
    expect(useSelectionStore.getState().selectedIds.size).toBe(1);
    store().undo();

    pick('t', 'a');
    actions.flip('horizontal');
    expect(where('a')).toEqual([1, 1, 10, 8]);

    pick('t');
    actions.deleteSelection();
    expect(live()).toHaveLength(0);
    store().undo();
    expect(live()).toHaveLength(2);
  });

  it('leans the other way with a turned table that’s flipped', () => {
    put('a', [1, 1]);
    const by = Math.PI / 6;
    const middle = { x: table().x + table().width / 2, y: table().y + table().height / 2 };
    store().updateElementsSilent([
      { id: 't', changes: { angle: by } },
      { id: 'a', changes: turnedAbout(get('a'), middle, by) },
    ]);
    expect(where('a')).toEqual([1, 1, 10, 8]);
    for (const axis of ['horizontal', 'vertical'] as const) {
      pick('t');
      actions.flip(axis);
      expect(where('a')).toEqual([1, 1, 10, 8]);
      expect(get('a').angle).toBeCloseTo(table().angle);
      expect(table().angle).toBeCloseTo(axis === 'horizontal' ? Math.PI * 2 - by : by);
    }
  });

  it('is what is on top of the table, not a panel behind it', () => {
    put('a', [1, 1]);
    store().reorderElements(['a'], 'back');
    expect(where('a')).toBeNull();
    // Dropped on a cell it comes out from behind, and its connectors with it
    put('b', [2, 1]);
    join('ab', 'a', 'b');
    store().reorderElements(['ab'], 'back');
    const raised = raisedAbove(table(), [get('a')], live());
    expect(Array.from(raised.keys())).toEqual(['ab', 'a']);
    expect(Math.min(...raised.values())).toBeGreaterThan(table().zIndex!);
    expect(raisedAbove(table(), [get('b')], live()).size).toBe(0);
  });
});

describe('a shape put in a cell', () => {
  it('has the cell make room, and is inside it with room round it', () => {
    put('a', [1, 1], [-20, -30, 200, 120]);
    put('b', [2, 1]);
    const b = where('b');
    settle(['a']);
    expect(cellBox(table(), cell(1, 1))).toMatchObject({ width: 216, height: 136 });
    expect(where('a')).toEqual([1, 1, 8, 8]);
    expect(where('b')).toEqual(b);
  });

  it('that fits stays where it was put', () => {
    const was = put('a', [1, 1], [1, 1, 60, 28]);
    const { width, height } = table();
    settle(['a']);
    expect(get('a')).toMatchObject({ x: was.x, y: was.y });
    expect(table()).toMatchObject({ width, height });
  });

  it('that is drawn round several of them is over them, not in one', () => {
    const at = cellBox(table(), cell(1, 1))!;
    const { x, y } = table();
    const ring = { ...store().createElement('ellipse', 'root-diagram', x + at.x - at.width - 9, y + at.y - 9, at.width * 2 + 18, at.height + 18), id: 'ring' }; // prettier-ignore
    store().addElement(ring);
    const { width, height } = table();
    settle(['ring']);
    expect(table()).toMatchObject({ width, height });
  });

  it('from the library, or pasted, goes in too', () => {
    const at = cellBox(table(), cell(1, 1))!;
    const middle = { x: table().x + at.x + at.width / 2, y: table().y + at.y + at.height / 2 };
    dropFromLibrary(libraryDragData({ kind: 'pattern', id: 'topic' }), middle);
    const topic = live().find((el) => el.type === 'rectangle')!;
    expect(where(topic.id)?.slice(0, 2)).toEqual([1, 1]);
    const box = cellBox(table(), cell(1, 1))!;
    expect(box.height).toBeGreaterThanOrEqual(topic.height + 16);

    pick(topic.id);
    actions.copySelection();
    const done = cellBox(table(), cell(2, 2))!;
    const [copy] = actions.pasteInternal({ x: table().x + done.x + 5, y: table().y + done.y + 5 });
    expect(where(copy.id)?.slice(0, 2)).toEqual([2, 2]);
    expect(cellBox(table(), cell(2, 2))!.height).toBeGreaterThanOrEqual(topic.height + 16);
    store().undo();
    expect(tableLayout(table()).rows[2].size).toBeLessThan(topic.height);
  });

  it('a note beside one in a cell lands beside it, not off the table', () => {
    put('a', [1, 0], [8, 8, 40, 40]);
    const next = addNoteBeside('a')!;
    expect(get(next).x).toBeLessThan(table().x + table().width);
  });
});

it('Tidy up leaves a table nobody joined to anything where it is, with what is in it', async () => {
  put('a', [1, 1]);
  const before = { x: table().x, y: table().y };
  for (const [i, name] of ['x', 'y'].entries()) {
    const box = store().createElement('rectangle', 'root-diagram', 900, 900 + i * 90, 160, 80);
    store().addElement({ ...box, id: name });
  }
  join('xy', 'x', 'y');
  expect(await tidyUpDiagram('root-diagram')).toBe(true);
  expect(table()).toMatchObject(before);
  expect(where('a')).toEqual([1, 1, 10, 8]);
});

it('Tidy up keeps shapes in their cells, and lays the table out by what they join', async () => {
  put('a', [1, 1]);
  const api = {
    ...store().createElement('rectangle', 'root-diagram', -300, 260, 160, 80),
    id: 'api',
  };
  store().addElement(api);
  join('call', 'api', 'a');
  expect(await tidyUpDiagram('root-diagram')).toBe(true);
  expect(where('a')).toEqual([1, 1, 10, 8]);
  expect(get('api').x + 160).toBeLessThanOrEqual(table().x);
});
