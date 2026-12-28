import { describe, expect, it } from 'vitest';
import type { TableElement } from '@mavisdraw/types';
import {
  cellAt,
  cellBeside,
  cellBox,
  cellChange,
  cellFill,
  cellKey,
  cellRange,
  cellText,
  changeCells,
  dividerAt,
  hasHeader,
  insertTracks,
  moveTracks,
  newGrid,
  nextCell,
  parseCellTextId,
  removeTracks,
  resizeTracks,
  scaleTable,
  setHeader,
  settledTable,
  TABLE,
  tableLayout,
  tableName,
  tableWords,
  writtenCells,
} from '../index';

let made = 0;
const id = () => `n${++made}`;

/** A 3 × 2 table with ids r1…, c1…, and words like "1a". */
function table(over: Partial<TableElement> = {}): TableElement {
  let n = 0;
  const ids = ['c1', 'c2', 'r1', 'r2', 'r3'];
  const grid = newGrid(
    () => ids[n++],
    { rows: 3, columns: 2 },
    {
      words: [
        ['1a', '1b'],
        ['2a', '2b'],
        ['3a', ''],
      ],
      columnSize: 100,
      rowSize: 40,
    },
  );
  return {
    id: 't',
    type: 'table',
    x: 10,
    y: 20,
    angle: 0,
    opacity: 100,
    strokeColor: TABLE.stroke,
    backgroundColor: '#ffffff',
    fontSize: 16,
    fontFamily: 'sans-serif',
    ...grid,
    ...over,
  } as TableElement;
}
const order = (t: Pick<TableElement, 'rows' | 'columns'>, axis: 'rows' | 'columns' = 'rows') =>
  tableLayout(t)[axis].map((r) => r.id);

describe('where things are in a table', () => {
  it('rows and columns come in order, one after another', () => {
    const layout = tableLayout(table());
    expect(layout.rows).toEqual([
      { id: 'r1', start: 0, size: 40, header: true },
      { id: 'r2', start: 40, size: 40, header: false },
      { id: 'r3', start: 80, size: 40, header: false },
    ]);
    expect(layout).toMatchObject({ width: 200, height: 120 });
  });

  it('two put at the same place at once come in the same order for everyone', () => {
    const { rows, columns } = table();
    const a = { ...rows, zz: { at: 1, size: 40 }, aa: { at: 1, size: 40 } };
    const b = { aa: { at: 1, size: 40 }, ...rows, zz: { at: 1, size: 40 } };
    expect(order({ rows: a, columns })).toEqual(['r1', 'aa', 'r2', 'zz', 'r3']);
    expect(order({ rows: b, columns })).toEqual(order({ rows: a, columns }));
  });

  it('a point is in a cell, or on the line between two', () => {
    const t = table();
    expect(cellAt(t, 120, 45)).toEqual({ row: 'r2', column: 'c2' });
    expect(cellAt(t, 999, -5)).toEqual({ row: 'r1', column: 'c2' });
    expect(cellBox(t, { row: 'r2', column: 'c2' })).toEqual({
      x: 100,
      y: 40,
      width: 100,
      height: 40,
    });
    expect(cellBox(t, { row: 'gone', column: 'c2' })).toBeNull();
    expect(dividerAt(t, 98, 20, 4)).toEqual({ axis: 'column', id: 'c1' });
    expect(dividerAt(t, 50, 81, 4)).toEqual({ axis: 'row', id: 'r2' });
    // The table's own edge is for making all of it larger
    expect(dividerAt(t, 199, 20, 4)).toBeNull();
    expect(dividerAt(t, 50, 60, 4)).toBeNull();
  });

  it('the arrows stay in it; writing goes on to the next row, and ends at its end', () => {
    const t = table();
    expect(cellBeside(t, { row: 'r1', column: 'c1' }, -1, 5)).toEqual({ row: 'r1', column: 'c2' });
    expect(nextCell(t, { row: 'r1', column: 'c2' })).toEqual({ row: 'r2', column: 'c1' });
    expect(nextCell(t, { row: 'r2', column: 'c1' }, true)).toEqual({ row: 'r1', column: 'c2' });
    expect(nextCell(t, { row: 'r3', column: 'c2' })).toBeNull();
    expect(nextCell(t, { row: 'r1', column: 'c1' }, true)).toBeNull();
    expect(cellRange(t, { row: 'r3', column: 'c1' }, { row: 'r2', column: 'c2' })).toEqual({
      rows: ['r2', 'r3'],
      columns: ['c1', 'c2'],
    });
  });

  it('a table put together from two people’s changes is as large as its rows', () => {
    const t = table();
    const merged = { ...t, rows: { ...t.rows, r4: { at: 3, size: 40 }, r5: { at: 3, size: 40 } } };
    expect(settledTable(merged)).toMatchObject({ height: 200, width: 200 });
    expect(settledTable(t)).toBe(t);
  });

  it('a damaged one from a file still has a place for everything', () => {
    const t = table({
      rows: { r1: { at: NaN, size: -5 }, r2: null as never },
      cells: null as never,
    });
    expect(tableLayout(t).rows).toEqual([{ id: 'r1', start: 0, size: 1, header: false }]);
    expect(tableWords(t)).toEqual([['', '']]);
    expect(writtenCells(t)).toEqual([]);
  });
});

describe('changing a table', () => {
  it('a new row is like the one above it, without its words', () => {
    const t = { ...table(), ...changeCells(table(), { 'r2:c1': { backgroundColor: '#ffec99' } }) };
    const grown = { ...t, ...insertTracks(t, 'row', 2, ['new']) };
    expect(order(grown)).toEqual(['r1', 'r2', 'new', 'r3']);
    expect(grown.height).toBe(160);
    expect(grown.cells['new:c1']).toEqual({ text: '', backgroundColor: '#ffec99' });
    // (Nobody else's rows are touched)
    expect(grown.rows.r3).toBe(t.rows.r3);
  });

  it('a row under the titles isn’t titles, and one above them is plain', () => {
    const t = table();
    const under = insertTracks(t, 'row', 1, ['new']);
    expect(under.rows!.new.header).toBeUndefined();
    const above = { ...t, ...insertTracks(t, 'row', 0, ['new']) };
    expect(order(above)[0]).toBe('new');
    expect(above.rows.new.header).toBeUndefined();
  });

  it('rows can go in at one place for as long as you like', () => {
    let t = table();
    const expected = ['r1', 'r2', 'r3'];
    for (let i = 0; i < 80; i++) {
      t = { ...t, ...insertTracks(t, 'row', 1, [`x${i}`]) } as TableElement;
      expected.splice(1, 0, `x${i}`);
    }
    expect(order(t)).toEqual(expected);
  });

  it('columns and rows go, their cells with them; the last one doesn’t', () => {
    const t = table();
    const less = { ...t, ...removeTracks(t, 'column', ['c1'])! };
    expect(less.width).toBe(100);
    expect(Object.keys(less.cells)).toEqual(['r1:c2', 'r2:c2']);
    expect(removeTracks(t, 'row', ['r1', 'r2', 'r3'])).toBeNull();
  });

  it('rows and columns move, several at once, changing only themselves', () => {
    const t = table();
    const moved = { ...t, ...moveTracks(t, 'row', ['r3'], 1)! };
    expect(order(moved)).toEqual(['r1', 'r3', 'r2']);
    expect(moved.rows.r2).toBe(t.rows.r2);
    expect(order({ ...t, ...moveTracks(t, 'row', ['r1', 'r2'], 3)! })).toEqual(['r3', 'r1', 'r2']);
    expect(order({ ...t, ...moveTracks(t, 'column', ['c2'], 0)! }, 'columns')).toEqual([
      'c2',
      'c1',
    ]);
    expect(moveTracks(t, 'row', ['r2'], 1)).toBeNull();
    expect(moveTracks(t, 'row', ['r2'], 2)).toBeNull();
  });

  it('a column is as wide as it’s pulled, but not too narrow to use', () => {
    const t = table();
    expect(resizeTracks(t, 'column', ['c1'], 150)).toMatchObject({ width: 250 });
    expect(resizeTracks(t, 'column', ['c1'], 3).columns!.c1.size).toBe(TABLE.minColumn);
    expect(resizeTracks(t, 'row', ['r1'], 90).rows!.r1).toMatchObject({ size: 90, min: 90 });
  });

  it('made larger, all of it grows in proportion', () => {
    const t = { ...table(), ...resizeTracks(table(), 'column', ['c1'], 300) } as TableElement;
    const wide = { ...t, ...scaleTable(t, 800, 120) };
    expect(tableLayout(wide).columns.map((c) => c.size)).toEqual([600, 200]);
    expect(wide.rows).toBe(t.rows);
    expect(wide.width).toBe(800);
  });

  it('has titles on a tint, or not', () => {
    const t = table();
    expect(hasHeader(t, 'row')).toBe(true);
    expect(cellFill(t, { row: 'r1', column: 'c1' })).toBe(TABLE.header);
    const plain = { ...t, ...setHeader(t, 'row', false) };
    expect(hasHeader(plain, 'row')).toBe(false);
    expect(cellFill(plain, { row: 'r1', column: 'c1' })).toBe('#ffffff');
    expect(hasHeader({ ...plain, ...setHeader(plain, 'column', true) }, 'column')).toBe(true);
  });

  it('keeps no cell that has nothing to say', () => {
    const t = table();
    expect(t.cells['r3:c2']).toBeUndefined();
    const cleared = changeCells(t, {
      'r1:c1': { text: '' },
      'r2:c1': null,
      'no:c1': { text: 'x' },
    });
    expect(Object.keys(cleared.cells)).toEqual(['r1:c2', 'r2:c2', 'r3:c1']);
  });
});

describe('a cell’s words as a text', () => {
  it('are where the cell is, written its way or the table’s', () => {
    const t = {
      ...table(),
      ...changeCells(table(), { 'r2:c2': { text: 'two', fontSize: 24, strokeColor: '#e03131' } }),
    };
    const text = cellText(t, { row: 'r2', column: 'c2' })!;
    expect(text).toMatchObject({
      text: 'two',
      x: 10 + 100 + TABLE.padX,
      y: 20 + 40 + TABLE.padY,
      width: 100 - 2 * TABLE.padX,
      fontSize: 24,
      fontFamily: 'sans-serif',
      strokeColor: '#e03131',
      containerId: 't',
    });
    // The same one each time, until the table changes
    expect(cellText(t, { row: 'r2', column: 'c2' })).toBe(text);
    expect(parseCellTextId(text.id)).toEqual({ tableId: 't', cell: { row: 'r2', column: 'c2' } });
    expect(parseCellTextId('plain')).toBeNull();
    expect(cellText(t, { row: 'r9', column: 'c2' })).toBeNull();
  });

  it('a change to the text is one to the cell, less where it is', () => {
    expect(cellChange({ text: 'x', runs: undefined, width: 5, height: 3, fontSize: 12 })).toEqual({
      text: 'x',
      runs: undefined,
      fontSize: 12,
    });
  });

  it('are read row by row', () => {
    const t = table();
    expect(tableWords(t)).toEqual([
      ['1a', '1b'],
      ['2a', '2b'],
      ['3a', ''],
    ]);
    expect(writtenCells(t).map((c) => c.text.text)).toEqual(['1a', '1b', '2a', '2b', '3a']);
    expect(cellKey('r1', 'c1')).toBe('r1:c1');
  });

  it('are called by their titles', () => {
    expect(tableName(table())).toBe('1a · 1b');
    const wordless = { ...table(), cells: { 'r2:c1': { text: 'x' } } };
    expect(tableName(wordless)).toBeNull();
  });

  it('a pasted one can’t be larger than a diagram holds', () => {
    const grid = newGrid(id, { rows: 5000, columns: 20 });
    expect(tableLayout(grid).rows.length * 20).toBeLessThanOrEqual(TABLE.maxCells);
  });
});
