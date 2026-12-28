import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TableElement } from '@mavisdraw/types';
import { cellBox, mergedCells, tableLayout, tableWords, type Axis } from '@mavisdraw/math';
import { pasteCells, tableOf } from '../editor/cellPaste';
import {
  openTable,
  pickAll,
  pickCell,
  pickedCells,
  pickTracks,
  stepCell,
  tableTexts,
} from '../editor/cells';
import {
  addBeside,
  addTrack,
  cellAfter,
  clearPicked,
  evenTracks,
  fitTracks,
  mergePicked,
  movePicked,
  removePicked,
  splitPicked,
  toggleHeader,
} from '../editor/tableEdits';
import { cellKeyDown } from '../editor/cellKeys';
import { copiedCells, readCells } from '../editor/cellClipboard';
import { describeCells, describeSelection } from '../components/canvas/keyboardSelection';
import { registerCanvasController } from '../components/canvas/canvasController';
import { dropIndex } from '../components/table/dropIndex';
import { applyFont, formatTexts, textsOf } from '../editor/textFormat';
import { diffDiagrams } from '../versions/diff';
import { useCellStore } from '../stores/cellStore';
import { useDiagramStore } from '../stores/diagramStore';
import { useElementsStore } from '../stores/elementsStore';
import { usePermissionStore } from '../stores/permissionStore';
import { useSelectionStore } from '../stores/selectionStore';
import { useToolStore } from '../stores/toolStore';

const store = () => useElementsStore.getState();
const table = () => {
  const el = Array.from(store().elements.values()).find((e) => e.type === 'table' && !e.isDeleted);
  return el as TableElement;
};
const words = () => tableWords(table());
const id = (axis: Axis, i: number) =>
  tableLayout(table())[axis === 'row' ? 'rows' : 'columns'][i].id;
const cell = (r: number, c: number) => ({ row: id('row', r), column: id('column', c) });
const sizes = (axis: Axis) =>
  tableLayout(table())[axis === 'row' ? 'rows' : 'columns'].map((t) => Math.round(t.size));

/** On the diagram and selected: a table saying this. */
function given(rows: string[][]) {
  const made = tableOf(
    rows.map((row) => row.map((text) => ({ text }))),
    { x: 300, y: 200 },
  );
  store().addElement(made);
  useSelectionStore.getState().select(made.id);
}

const press = (key: string, mods: Partial<KeyboardEvent> = {}) =>
  cellKeyDown({
    key,
    shiftKey: false,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    ...mods,
  } as KeyboardEvent);

const PEOPLE = [
  ['Name', 'Team'],
  ['Ada', 'Payments'],
  ['Lin', 'Search'],
];

beforeEach(() => {
  useElementsStore.setState({ elements: new Map(), history: [], historyIndex: -1 });
  useSelectionStore.getState().clearSelection();
  useCellStore.setState({ picked: null });
  useToolStore.getState().resetToSelect();
  usePermissionStore.setState({ canEdit: true });
  useDiagramStore.setState({ activeDiagramId: 'root-diagram' });
  registerCanvasController(null);
  given(PEOPLE);
});

describe('picking cells', () => {
  it('is over once something else is selected, or another tool is picked', () => {
    pickCell(table(), cell(1, 1));
    expect(pickedCells()?.from).toEqual(cell(1, 1));
    useSelectionStore.getState().clearSelection();
    expect(useCellStore.getState().picked).toBeNull();

    useSelectionStore.getState().select(table().id);
    pickCell(table(), cell(1, 1));
    useToolStore.getState().setTool('rectangle');
    expect(useCellStore.getState().picked).toBeNull();
  });

  it('is not for a locked table, or someone who can only look', () => {
    pickCell(table(), cell(1, 1));
    usePermissionStore.setState({ canEdit: false });
    expect(pickedCells()).toBeNull();
    usePermissionStore.setState({ canEdit: true });
    store().updateElement(table().id, { isLocked: true });
    expect(openTable()).toBeNull();
  });

  it('ends for cells whose row someone took away', () => {
    pickCell(table(), cell(1, 0));
    const gone = id('row', 1);
    const { [gone]: _gone, ...rows } = table().rows;
    store().updateElement(table().id, { rows } as Partial<TableElement>);
    expect(pickedCells()).toBeNull();
  });

  it('goes from cell to cell, picks more with Shift, and all the way with Ctrl', () => {
    pickCell(table(), cell(0, 0));
    press('ArrowDown');
    expect(pickedCells()?.from).toEqual(cell(1, 0));
    press('ArrowRight', { shiftKey: true });
    press('ArrowDown', { shiftKey: true });
    expect(pickedCells()).toMatchObject({ rows: [id('row', 1), id('row', 2)] });
    expect(pickedCells()?.columns).toHaveLength(2);
    press('ArrowUp', { ctrlKey: true });
    expect(pickedCells()?.from).toEqual(cell(0, 0));
    press('a', { ctrlKey: true });
    expect(pickedCells()?.rows).toHaveLength(3);
    press('Escape');
    expect(pickedCells()).toBeNull();
    // Enter goes into it again
    expect(press('Enter')).toBe(true);
    expect(pickedCells()?.from).toEqual(cell(0, 0));
  });

  it('picks the whole row or column with Shift or Ctrl and Space', () => {
    pickCell(table(), cell(1, 1));
    press(' ', { shiftKey: true });
    expect(pickedCells()).toMatchObject({ whole: 'row', rows: [id('row', 1)] });
    pickCell(table(), cell(1, 1));
    press(' ', { ctrlKey: true });
    expect(pickedCells()).toMatchObject({ whole: 'column', columns: [id('column', 1)] });
    // Whole rows stay whole however far sideways
    pickTracks(table(), 'row', id('row', 1));
    stepCell(pickedCells()!, 1, 0, { extend: true });
    expect(pickedCells()?.whole).toBe('row');
  });

  it('says where it is, for people who can’t see it', () => {
    expect(describeSelection(store().elements, new Set([table().id]))).toBe(
      'Table, 3 rows and 2 columns, selected',
    );
    pickCell(table(), cell(1, 0));
    expect(describeCells(pickedCells()!)).toBe('Row 2, column 1: Ada');
    pickCell(table(), cell(1, 0), cell(2, 1));
    expect(describeCells(pickedCells()!)).toBe('2 by 2 cells selected');
    pickTracks(table(), 'column', id('column', 1));
    expect(describeCells(pickedCells()!)).toBe('Column 2 selected');
  });
});

describe('writing', () => {
  it('opens on the picked cell: Enter keeps its words, a letter replaces them', () => {
    const editLabel = vi.fn();
    registerCanvasController({ editLabel } as never);
    pickCell(table(), cell(1, 1));
    press('Enter');
    press('r');
    const text = `${table().id}#${id('row', 1)}:${id('column', 1)}`;
    expect(editLabel.mock.calls).toEqual([
      [text, undefined],
      [text, 'r'],
    ]);
    // A space moves the map, as anywhere; tools' shortcuts with Ctrl are left alone
    expect(press(' ')).toBe(false);
    expect(press('d', { ctrlKey: true })).toBe(false);
  });

  it('goes on in a new row after the last cell, not before the first', () => {
    expect(cellAfter(table(), cell(0, 1))).toEqual(cell(1, 0));
    expect(cellAfter(table(), cell(0, 0), true)).toBeNull();
    const next = cellAfter(table(), cell(2, 1));
    expect(words()).toEqual([...PEOPLE, ['', '']]);
    expect(next).toEqual(cell(3, 0));
  });
});

describe('rows and columns', () => {
  it('come beside what’s picked, and are picked', () => {
    pickCell(table(), cell(1, 0));
    addBeside(pickedCells()!, 'row', 'after');
    expect(words()).toEqual([PEOPLE[0], PEOPLE[1], ['', ''], PEOPLE[2]]);
    expect(pickedCells()?.from).toEqual(cell(2, 0));
    addBeside(pickedCells()!, 'column', 'before');
    expect(words()[1]).toEqual(['', 'Ada', 'Payments']);
    store().undo();
    store().undo();
    expect(words()).toEqual(PEOPLE);
  });

  it('go with Delete, and the next one is picked; the last takes the table', () => {
    pickTracks(table(), 'row', id('row', 1));
    press('Delete');
    expect(words()).toEqual([PEOPLE[0], PEOPLE[2]]);
    expect(pickedCells()).toMatchObject({ whole: 'row', rows: [id('row', 1)] });
    press('Delete');
    press('Delete');
    expect(table()).toBeUndefined();
    expect(useSelectionStore.getState().selectedIds.size).toBe(0);
    store().undo();
    expect(words()).toEqual([PEOPLE[0]]);
  });

  it('empties cells with Delete, keeping their colours', () => {
    pickCell(table(), cell(1, 0), cell(2, 0));
    const key = `${id('row', 1)}:${id('column', 0)}`;
    store().updateElement(`${table().id}#${key}`, { backgroundColor: '#ffc9c9' });
    press('Backspace');
    expect(words()).toEqual([PEOPLE[0], ['', 'Payments'], ['', 'Search']]);
    expect(table().cells[key]).toMatchObject({ text: '', backgroundColor: '#ffc9c9' });
    // Nothing left to empty: no undo step for nothing
    const steps = store().history.length;
    clearPicked(pickedCells()!);
    expect(store().history).toHaveLength(steps);
  });

  it('move with Alt and an arrow, staying picked', () => {
    pickTracks(table(), 'row', id('row', 2));
    press('ArrowUp', { altKey: true });
    expect(words()).toEqual([PEOPLE[0], PEOPLE[2], PEOPLE[1]]);
    expect(pickedCells()?.rows).toEqual([id('row', 1)]);
    expect(movePicked(pickedCells()!, 'row', 1)).toBe(true);
    expect(movePicked(pickedCells()!, 'row', 1)).toBe(false);
    expect(words()).toEqual(PEOPLE);
  });

  it('drop in the gap nearest the pointer', () => {
    const { rows } = tableLayout(table());
    expect(dropIndex(rows, -20)).toBe(0);
    expect(dropIndex(rows, rows[1].start + 2)).toBe(1);
    expect(dropIndex(rows, rows[2].start + rows[2].size - 2)).toBe(3);
  });

  it('are as wide as their words, or all the same', () => {
    addTrack(table(), 'column', 2);
    fitTracks(table(), 'column', [id('column', 0), id('column', 1)]);
    const [a, b] = sizes('column');
    expect(b).toBeGreaterThan(a);
    evenTracks(table(), 'column', [id('column', 0), id('column', 1)]);
    const even = sizes('column');
    expect(even[0]).toBe(even[1]);
    expect(even[0] * 2).toBeGreaterThanOrEqual(a + b - 1);
  });

  it('stop at what a table holds', () => {
    store().deleteElements([table().id]);
    given(Array.from({ length: 20 }, () => Array.from({ length: 100 }, () => 'x')));
    const before = words().length;
    addTrack(table(), 'row', 0);
    expect(words()).toHaveLength(before);
  });

  it('hold titles, in bold, or not', () => {
    const bold = () => tableTexts(table()).map((t) => !!t.runs?.[0]?.bold);
    expect(bold()).toEqual([true, true, false, false, false, false]);
    toggleHeader(table(), 'column');
    expect(bold()).toEqual([true, true, true, false, true, false]);
    toggleHeader(table(), 'row');
    // (Where they met, it’s still a title)
    expect(bold()).toEqual([true, false, true, false, true, false]);
    store().undo();
    expect(bold()).toEqual([true, true, true, false, true, false]);
  });
});

describe('looks', () => {
  it('formats what’s in the picked cells, or everything', () => {
    pickCell(table(), cell(1, 0), cell(2, 0));
    expect(textsOf([table()]).map((t) => t.text)).toEqual(['Ada', 'Lin']);
    formatTexts('italic');
    useCellStore.getState().pick(null);
    const italic = textsOf([table()]).filter((t) => t.runs?.[0].italic);
    expect(textsOf([table()])).toHaveLength(6);
    expect(italic.map((t) => t.text)).toEqual(['Ada', 'Lin']);
  });

  it('gives the table the font put on all of it, for what’s written next', () => {
    applyFont(tableTexts(table()), { fontSize: 24 }, 'size');
    expect(table().fontSize).toBe(24);
    expect(tableTexts(table()).every((t) => t.fontSize === 24)).toBe(true);
    pickCell(table(), cell(1, 0));
    applyFont(tableTexts(table()), { fontSize: 12 }, 'size-2');
    expect(table().fontSize).toBe(24);
    expect(tableTexts(table()).map((t) => t.fontSize)).toEqual([12]);
  });
});

describe('the clipboard', () => {
  it('has the picked cells as a spreadsheet and a document take them', () => {
    pickCell(table(), cell(0, 0), cell(1, 1));
    const { text, html } = copiedCells(pickedCells()!);
    expect(text).toBe('Name\tTeam\nAda\tPayments');
    expect(html).toBe(
      '<table><tr><td><b>Name</b></td><td><b>Team</b></td></tr>' +
        '<tr><td>Ada</td><td>Payments</td></tr></table>',
    );
    expect(readCells(text, html)?.map((row) => row.map((c) => c.text))).toEqual(PEOPLE.slice(0, 2));
  });

  it('reads a spreadsheet’s table, with cells over several and their bold', () => {
    const html =
      '<html><head><style>td{color:red}</style></head><body><table>' +
      '<tr><td colspan="2" style="font-weight:700">Q1</td><th>Q2</th></tr>' +
      '<tr><td>1</td><td>2</td><td><a href="https://a.example">three</a></td></tr>' +
      '</table></body></html>';
    const cells = readCells('Q1\t\tQ2\n1\t2\tthree', html)!;
    expect(cells.map((row) => row.map((c) => c.text))).toEqual([
      ['Q1', '', 'Q2'],
      ['1', '2', 'three'],
    ]);
    expect(cells[0][0].runs?.[0].bold).toBe(true);
    expect(cells[0][2].runs?.[0].bold).toBe(true);
    expect(cells[1][2].runs?.[0].link).toBe('https://a.example/');
  });

  it('takes Markdown’s tables, and nothing that only has one among its words', () => {
    expect(readCells('| a | b |\n|---|---|\n| 1 | 2 |')?.[1].map((c) => c.text)).toEqual([
      '1',
      '2',
    ]);
    expect(readCells('Just words')).toBeNull();
    expect(
      readCells('Look: a', '<p>Look:</p><table><tr><td>a</td><td>b</td></tr></table>'),
    ).toBeNull();
    expect(readCells('one', '<table><tr><td>one</td></tr></table>')).toBeNull();
  });

  it('pastes from the picked cell on, making room for what doesn’t fit', () => {
    pickCell(table(), cell(2, 1));
    pasteCells(pickedCells()!, readCells('a\tb\nc\td')!);
    expect(words()).toEqual([
      ['Name', 'Team', ''],
      ['Ada', 'Payments', ''],
      ['Lin', 'a', 'b'],
      ['', 'c', 'd'],
    ]);
    expect(pickedCells()).toMatchObject({ rows: [id('row', 2), id('row', 3)] });
    store().undo();
    expect(words()).toEqual(PEOPLE);
  });

  it('puts one value in every picked cell', () => {
    pickAll(table());
    pasteCells(pickedCells()!, [[{ text: 'x' }]]);
    expect(words().flat()).toEqual(Array(6).fill('x'));
  });

  it('keeps only the rows a table holds', () => {
    const rows = Array.from({ length: 300 }, (_, i) => `${i}${'\tx'.repeat(9)}`).join('\n');
    expect(readCells(rows)).toHaveLength(200);
  });
});

describe('what changed between versions', () => {
  it('is said by row, column and cell', () => {
    const before = table();
    pickCell(table(), cell(1, 1));
    const text = `${table().id}#${id('row', 1)}:${id('column', 1)}`;
    store().updateElement(text, { text: 'Billing' } as never);
    addTrack(table(), 'row', 3);
    const [change] = diffDiagrams([before], [table()]).changes;
    expect(change.details).toEqual(['1 row added', 'Cell “Payments” → “Billing”']);
    const added = table();
    pickTracks(table(), 'row', id('row', 1));
    removePicked(pickedCells()!, 'row');
    movePicked({ ...pickedCells()! }, 'row', 1);
    expect(diffDiagrams([added], [table()]).changes[0].details).toEqual([
      '1 row removed',
      'Rows reordered',
    ]);
  });
});

describe('merged cells', () => {
  /** "Payments" and "Search" as one cell. */
  function merged() {
    pickCell(table(), cell(1, 1), cell(2, 1));
    mergePicked(pickedCells()!);
  }

  it('have the words of all of them, and are picked as one', () => {
    merged();
    expect(words()).toEqual([
      ['Name', 'Team'],
      ['Ada', 'Payments\nSearch'],
      ['Lin', ''],
    ]);
    const picked = pickedCells()!;
    expect(picked.cells).toEqual([cell(1, 1)]);
    expect(picked.rows).toHaveLength(2);
    expect(describeCells(picked)).toBe(
      'Row 2, column 2, merged over 2 by 1 cells: Payments\nSearch',
    );
    // One undo for all of it
    store().undo();
    expect(words()[2]).toEqual(['Lin', 'Search']);
  });

  it('come apart where they are, all of them picked', () => {
    merged();
    splitPicked(pickedCells()!);
    expect(words()[1]).toEqual(['Ada', 'Payments\nSearch']);
    expect(pickedCells()?.cells).toHaveLength(2);
  });

  it('are one step for the arrows, and picked whole with Shift', () => {
    merged();
    pickCell(table(), cell(2, 0));
    press('ArrowRight');
    expect(pickedCells()?.from).toEqual(cell(1, 1));
    press('ArrowUp');
    expect(pickedCells()?.from).toEqual(cell(0, 1));
    press('ArrowDown', { shiftKey: true });
    expect(pickedCells()?.rows).toHaveLength(3);
    press('ArrowUp', { shiftKey: true });
    expect(pickedCells()?.rows).toHaveLength(1);
  });

  it('don’t widen a whole row or column that’s picked', () => {
    pickCell(table(), cell(0, 0), cell(0, 1));
    mergePicked(pickedCells()!);
    pickTracks(table(), 'column', id('column', 1));
    expect(pickedCells()?.columns).toEqual([id('column', 1)]);
    // Its title is another column's too: not coloured or cleared with it
    expect(pickedCells()?.cells).toEqual([cell(1, 1), cell(2, 1)]);
    removePicked(pickedCells()!, 'column');
    expect(words()).toEqual([['Name\nTeam'], ['Ada'], ['Lin']]);
  });

  it('are as high as their rows together, or their last row grows', () => {
    store().deleteElements([table().id]);
    given([
      ['a', 'one'],
      ['b', 'two'],
      ['c', 'three'],
    ]);
    const before = sizes('row');
    pickCell(table(), cell(0, 1), cell(1, 1));
    mergePicked(pickedCells()!);
    // Two lines fit in two rows
    expect(sizes('row')).toEqual(before);
    const key = `${id('row', 0)}:${id('column', 1)}`;
    const long = Array.from({ length: 8 }, (_, i) => `line ${i}`).join('\n');
    const { cells } = table();
    store().updateElement(table().id, {
      cells: { ...cells, [key]: { ...cells[key], text: long } },
    });
    const after = sizes('row');
    expect(after[0]).toBe(before[0]);
    expect(after[1]).toBeGreaterThan(before[1]);
    expect(after[2]).toBe(before[2]);
    expect(after[0] + after[1]).toBe(8 * 20 + 16);
  });

  it('go to a spreadsheet and come back merged', () => {
    merged();
    pickAll(table());
    const { html, text } = copiedCells(pickedCells()!);
    expect(html).toContain('<td rowspan="2">Payments<br>Search</td>');
    expect(html.match(/<td/g)).toHaveLength(5);
    const back = readCells(text, html)!;
    expect(back[1][1]).toMatchObject({ text: 'Payments\nSearch', over: [2, 1] });
    expect(back[2][1]).toEqual({ text: '' });

    // Into another table, over a merged cell of its own, which comes apart
    given([
      ['a', 'b', 'c'],
      ['d', 'e', 'f'],
      ['g', 'h', 'i'],
    ]);
    const all = Array.from(store().elements.values()).filter((e) => e.type === 'table');
    const other = () => store().elements.get(all[1].id) as TableElement;
    const at = (r: number, c: number) => ({
      row: tableLayout(other()).rows[r].id,
      column: tableLayout(other()).columns[c].id,
    });
    pickCell(other(), at(2, 1), at(2, 2));
    mergePicked(pickedCells()!);
    pickCell(other(), at(0, 1));
    pasteCells(pickedCells()!, back);
    expect(tableWords(other())).toEqual([
      ['a', 'Name', 'Team'],
      ['d', 'Ada', 'Payments\nSearch'],
      ['g', 'Lin', ''],
    ]);
    expect(cellBox(other(), at(2, 2))).toEqual(cellBox(other(), at(1, 2)));
    expect(cellBox(other(), at(2, 1))?.width).toBe(tableLayout(other()).columns[1].size);
  });

  it('come with a spreadsheet’s table, and from Markdown', () => {
    const html = '<table><tr><td colspan="2">Q1</td></tr><tr><td>Jan</td><td>Feb</td></tr></table>';
    const made = tableOf(readCells('Q1\t\nJan\tFeb', html)!, { x: 0, y: 0 });
    expect(new Set(mergedCells(made).values()).size).toBe(1);
    const md = readCells('| Q1 | < |\n| --- | --- |\n| Jan | Feb |')!;
    expect(md[0][0]).toMatchObject({ text: 'Q1', over: [1, 2] });
    const two = readCells(
      '| Team | Q1 | < |\n| --- | --- | --- |\n| ^ | Jan | Feb |\n| a | 1 | 2 |',
    )!;
    const { rows } = tableOf(two, { x: 0, y: 0 });
    expect(Object.values(rows).filter((r) => r.header)).toHaveLength(2);
  });

  it('make titles of all the rows the first one reaches', () => {
    toggleHeader(table(), 'row');
    pickCell(table(), cell(0, 0), cell(1, 0));
    mergePicked(pickedCells()!);
    toggleHeader(table(), 'row');
    expect(Object.values(table().rows).filter((r) => r.header)).toHaveLength(2);
    const bold = Object.values(table().cells).filter((c) => c.runs?.every((r) => r.bold));
    expect(bold.map((c) => c.text).sort()).toEqual(['Name\nAda', 'Payments', 'Team']);
  });
});
