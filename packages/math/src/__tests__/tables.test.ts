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
  rangeBox,
  cellText,
  changeCells,
  dividerAt,
  hasHeader,
  insertTracks,
  isCovered,
  mergeCells,
  mergedCells,
  moveTracks,
  newGrid,
  nextCell,
  parseCellTextId,
  removeTracks,
  resizeTracks,
  spacedTable,
  scaleTable,
  setHeader,
  settledTable,
  sideOfBoth,
  splitCells,
  TABLE,
  tableFills,
  tableLayout,
  tableLines,
  tableName,
  tableWords,
  writtenCells,
  trackNamed,
  trackOrder,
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
    const [from, to] = [cellBox(t, { row: 'r2', column: 'c1' })!, cellBox(t, { row: 'r3', column: 'c2' })!]; // prettier-ignore
    const picked = cellRange(t, { row: 'r3', column: 'c1' }, { row: 'r2', column: 'c2' });
    expect(rangeBox(t, picked)).toEqual({
      x: from.x,
      y: from.y,
      width: to.x + to.width - from.x,
      height: to.y + to.height - from.y,
    });
    expect(rangeBox(t, { rows: ['gone'], columns: ['c1'] })).toBeNull();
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

describe('a row by its name', () => {
  const words = [
    ['Name', 'Team'],
    ['id', 'Name'],
    ['ID', 'x'],
    ['Owner', 'y'],
  ];
  const t = table(newGrid(id, { rows: 4, columns: 2 }, { words, columnSize: 100, rowSize: 40 }));
  const { rows, columns } = tableLayout(t);

  it('is the one that says just that, else whatever its capitals', () => {
    expect(trackNamed(t, 'ID')).toMatchObject({ axis: 'row', id: rows[2].id });
    expect(trackNamed(t, 'Id')).toMatchObject({ axis: 'row', id: rows[1].id });
    expect(trackNamed(t, ' owner ')).toMatchObject({ axis: 'row', id: rows[3].id });
    // A row before a column, and a column when only that says so
    expect(trackNamed(t, 'name')).toMatchObject({ axis: 'row', id: rows[1].id });
    expect(trackNamed(t, 'name', 'column')).toMatchObject({ axis: 'column', id: columns[0].id });
    expect(trackNamed(t, 'TEAM')).toMatchObject({ axis: 'column', id: columns[1].id });
    expect(trackNamed(t, 'team', 'row')).toBeNull();
    expect(trackNamed(t, 'nobody')).toBeNull();
  });
});

describe('the side connectors between rows run down', () => {
  const at = (x: number, y = 0) => ({ x, y, width: 200, height: 100 });

  it('is where the tables’ edges are closest, when neither has a way between', () => {
    expect(sideOfBoth(at(0), at(20, 300), 'row')).toBe('right');
    expect(sideOfBoth(at(0), { ...at(10, 300), width: 400 }, 'row')).toBe('left');
    expect(sideOfBoth(at(0), at(300, 300), 'row')).toBeNull();
    expect(sideOfBoth(at(0), at(210, 300), 'row')).toBe('right');
    expect(sideOfBoth(at(0), { ...at(300, 10), height: 300 }, 'column')).toBe('top');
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
    // One that's higher than the others has something in it: a new one hasn't
    const [first, second] = trackOrder(t.rows).slice(1);
    const high = { ...t, ...resizeTracks(t, 'row', [first], 300) } as TableElement;
    const beside = insertTracks(high, 'row', 2, ['new']).rows!;
    expect(beside.new.min).toBe(high.rows[second].min);
    const both = { ...high, ...resizeTracks(high, 'row', [second], 300) } as TableElement;
    expect(insertTracks(both, 'row', 2, ['new']).rows!.new.min).toBe(300);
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

describe('a compact table', () => {
  it('has rows less high, all by as much, and words closer to its lines', () => {
    const t = { ...table(), ...resizeTracks(table(), 'row', ['r2'], 90) } as TableElement;
    const small = { ...t, ...spacedTable(t, true) } as TableElement;
    expect(tableLayout(small).rows.map((r) => r.size)).toEqual([20, 70, 20]);
    expect(small).toMatchObject({ compact: true, height: 110, width: 200 });
    const [was, now] = [t, small].map((of) => cellText(of, { row: 'r1', column: 'c1' })!);
    expect([was.x, was.y, was.width]).toEqual([20, 28, 80]);
    expect([now.x, now.y, now.width]).toEqual([16, 23, 88]);
    // Its rows can be made less high by hand, and a new one is
    expect(resizeTracks(small, 'row', ['r3'], 5).rows!.r3.size).toBe(18);
    expect(insertTracks(small, 'row', 3, ['new']).rows!.new.min).toBe(20);
    const back = { ...small, ...spacedTable(small, false) } as TableElement;
    expect([back.rows, back.compact]).toEqual([t.rows, undefined]);
    expect(spacedTable(t, false)).toEqual({});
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
    // A class goes by its name, not by what kind it is
    const titled = (text: string) => ({ ...table(), cells: { 'r1:c1': { text } } });
    expect(tableName(titled('«interface»\nRepository<T>'))).toBe('Repository<T>');
    expect(tableName(titled('«interface»'))).toBe('«interface»');
  });

  it('a pasted one can’t be larger than a diagram holds', () => {
    const grid = newGrid(id, { rows: 5000, columns: 20 });
    expect(tableLayout(grid).rows.length * 20).toBeLessThanOrEqual(TABLE.maxCells);
  });
});

describe('merged cells', () => {
  /** r1…r3 by c1…c3: "1a", "1b", "1c", "2a"… */
  function grid(over: Partial<TableElement> = {}): TableElement {
    let n = 0;
    const ids = ['c1', 'c2', 'c3', 'r1', 'r2', 'r3'];
    const words = [1, 2, 3].map((r) => ['a', 'b', 'c'].map((c) => `${r}${c}`));
    const size = { rows: 3, columns: 3 };
    const made = newGrid(() => ids[n++], size, { words, columnSize: 100, rowSize: 40 });
    return { ...table(), ...made, ...over } as TableElement;
  }
  const merged = (t: TableElement, rows: string[], columns: string[]) =>
    ({ ...t, ...mergeCells(t, { rows, columns }) }) as TableElement;
  const areas = (t: TableElement) =>
    Array.from(new Set(mergedCells(t).values())).map((m) => [m.rows.join(), m.columns.join()]);
  const ref = (row: string, column: string) => ({ row, column });

  it('are one cell, with everything that was in them, and come apart again', () => {
    const t = merged(grid(), ['r1', 'r2'], ['c1', 'c2']);
    expect(tableWords(t)).toEqual([
      ['1a\n1b\n2a\n2b', '', '1c'],
      ['', '', '2c'],
      ['3a', '3b', '3c'],
    ]);
    expect(cellBox(t, ref('r1', 'c1'))).toEqual({ x: 0, y: 0, width: 200, height: 80 });
    // (Any of them is all of it)
    expect(cellBox(t, ref('r2', 'c2'))).toEqual({ x: 0, y: 0, width: 200, height: 80 });
    expect(cellText(t, ref('r2', 'c2'))?.text).toBe('1a\n1b\n2a\n2b');
    expect(writtenCells(t).map((w) => w.text.text)).toHaveLength(6);
    expect([isCovered(t, 'r1', 'c1'), isCovered(t, 'r1', 'c2'), isCovered(t, 'r3', 'c1')]).toEqual([
      false,
      true,
      false,
    ]);

    const apart = { ...t, ...splitCells(t, { rows: ['r2'], columns: ['c2'] }) } as TableElement;
    expect(areas(apart)).toEqual([]);
    expect(tableWords(apart)[0]).toEqual(['1a\n1b\n2a\n2b', '', '1c']);
    expect(splitCells(apart, { rows: ['r1'], columns: ['c1'] })).toBeNull();
  });

  it('keep their formats, and the colour of the first; split, they’re all in it', () => {
    const t = grid();
    const { cells } = changeCells(t, {
      'r2:c1': { runs: [{ text: '2a', bold: true }], fontSize: 20 },
      'r1:c1': { text: '', runs: undefined, backgroundColor: '#ffec99' },
    });
    const one = merged({ ...t, cells }, ['r1', 'r2'], ['c1']);
    expect(one.cells['r1:c1']).toEqual({
      text: '2a',
      runs: [{ text: '2a', bold: true }],
      fontSize: 20,
      backgroundColor: '#ffec99',
      to: 'r2:c1',
    });
    const { cells: apart } = splitCells(one, { rows: ['r1'], columns: ['c1'] })!;
    expect(apart['r2:c1']).toEqual({ text: '', backgroundColor: '#ffec99' });
  });

  it('one cell isn’t merged with itself; part of a merged one takes all of it', () => {
    expect(mergeCells(grid(), { rows: ['r1'], columns: ['c1'] })).toBeNull();
    const t = merged(grid(), ['r1', 'r2'], ['c2']);
    const wider = merged(t, ['r2'], ['c2', 'c3']);
    expect(areas(wider)).toEqual([['r1,r2', 'c2,c3']]);
    expect(tableWords(wider)[0][1]).toBe('1b\n2b\n1c\n2c');
  });

  it('is one step for the arrows and Tab, and all or none of a range', () => {
    const t = merged(grid(), ['r1', 'r2'], ['c1', 'c2']);
    expect(cellAt(t, 150, 60)).toEqual(ref('r1', 'c1'));
    expect(cellBeside(t, ref('r1', 'c1'), 0, 1)).toEqual(ref('r1', 'c3'));
    expect(cellBeside(t, ref('r1', 'c1'), 1, 0)).toEqual(ref('r3', 'c1'));
    expect(cellBeside(t, ref('r3', 'c2'), -1, 0)).toEqual(ref('r1', 'c1'));
    expect(cellBeside(t, ref('r2', 'c3'), 0, -1)).toEqual(ref('r1', 'c1'));
    expect(nextCell(t, ref('r1', 'c1'))).toEqual(ref('r1', 'c3'));
    expect(nextCell(t, ref('r1', 'c3'))).toEqual(ref('r2', 'c3'));
    expect(nextCell(t, ref('r3', 'c1'), true)).toEqual(ref('r2', 'c3'));
    expect(cellRange(t, ref('r2', 'c3'), ref('r2', 'c2'))).toEqual({
      rows: ['r1', 'r2'],
      columns: ['c1', 'c2', 'c3'],
    });
  });

  it('have no line through them, to see or to pull', () => {
    const t = merged(grid(), ['r1', 'r2'], ['c1', 'c2']);
    expect(dividerAt(t, 100, 20, 4)).toBeNull();
    expect(dividerAt(t, 50, 40, 4)).toBeNull();
    expect(dividerAt(t, 100, 100, 4)).toEqual({ axis: 'column', id: 'c1' });
    expect(dividerAt(t, 250, 40, 4)).toEqual({ axis: 'row', id: 'r1' });
    expect(tableLines(t).map((l) => [l.nth, l.x1, l.y1, l.x2, l.y2])).toEqual([
      [0, 100, 80, 100, 120],
      [1, 200, 0, 200, 120],
      [2, 200, 40, 300, 40],
      [3, 0, 80, 300, 80],
    ]);
    // (One down the middle leaves a line on both sides of it)
    const middle = merged(grid(), ['r2'], ['c1', 'c2']);
    expect(tableLines(middle).filter((l) => l.nth === 0)).toHaveLength(2);
    expect(tableFills(t).map((f) => [f.x, f.y, f.width, f.height, f.fill])).toEqual([
      [200, 0, 100, 40, TABLE.header],
      [200, 40, 100, 40, '#ffffff'],
      [0, 80, 300, 40, '#ffffff'],
      [0, 0, 200, 80, TABLE.header],
    ]);
  });

  it('grow with a row put in the middle, and shrink with one taken away', () => {
    const t = merged(grid(), ['r2', 'r3'], ['c1', 'c2']);
    const more = { ...t, ...insertTracks(t, 'row', 2, ['r9']) } as TableElement;
    expect(areas(more)).toEqual([['r2,r9,r3', 'c1,c2']]);
    // Nothing's kept in it that can't be seen
    expect(Object.keys(more.cells).filter((k) => k.startsWith('r9'))).toEqual([]);
    const below = { ...t, ...insertTracks(t, 'row', 3, ['r9']) } as TableElement;
    expect(areas(below)).toEqual([['r2,r3', 'c1,c2']]);

    // Its first row gone: its words are in what's left
    const less = { ...t, ...removeTracks(t, 'row', ['r2']) } as TableElement;
    expect(areas(less)).toEqual([['r3', 'c1,c2']]);
    expect(tableWords(less)[1]).toEqual(['2a\n2b\n3a\n3b', '', '3c']);
    const one = { ...less, ...removeTracks(less, 'column', ['c2']) } as TableElement;
    expect(areas(one)).toEqual([]);
    expect(one.cells['r3:c1']).toEqual({ text: '2a\n2b\n3a\n3b' });
    // All of it gone: so is what was in it
    const none = removeTracks(t, 'row', ['r2', 'r3'])!;
    expect(Object.keys(none.cells!)).toEqual(['r1:c1', 'r1:c2', 'r1:c3']);
  });

  it('stay whole as rows and columns move in, out and within them', () => {
    const t = merged(grid(), ['r1'], ['c1', 'c2', 'c3']);
    // Columns under a title that's over all of them, in another order
    const within = { ...t, ...moveTracks(t, 'column', ['c3'], 0) } as TableElement;
    expect(areas(within)).toEqual([['r1', 'c3,c1,c2']]);
    expect(tableWords(within)[0]).toEqual(['1a\n1b\n1c', '', '']);

    const two = merged(grid(), ['r1'], ['c1', 'c2']);
    const out = { ...two, ...moveTracks(two, 'column', ['c1'], 3) } as TableElement;
    expect(areas(out)).toEqual([]);
    expect(tableWords(out)[0]).toEqual(['1a\n1b', '1c', '']);
    const into = { ...two, ...moveTracks(two, 'column', ['c3'], 1) } as TableElement;
    expect(areas(into)).toEqual([['r1', 'c1,c3,c2']]);
    const beside = moveTracks(two, 'column', ['c3'], 0)!;
    expect(areas({ ...two, ...beside } as TableElement)).toEqual([['r1', 'c1,c2']]);
    expect(beside.cells).toBeUndefined();
  });

  it('made at once by two people, over each other: the first has them', () => {
    const t = grid();
    const [a, b] = [merged(t, ['r1', 'r2'], ['c1', 'c2']), merged(t, ['r2'], ['c2', 'c3'])];
    const both = {
      ...t,
      cells: { ...t.cells, 'r1:c1': a.cells['r1:c1'], 'r2:c2': b.cells['r2:c2'] },
    } as TableElement;
    expect(areas(both)).toEqual([['r1,r2', 'c1,c2']]);
    // Reaching to a row someone took away: no further than itself
    const gone = { ...t, cells: { ...t.cells, 'r1:c1': { text: '1a', to: 'r7:c1' } } };
    expect(areas(gone)).toEqual([]);
  });

  it('titles go as far as one merged from the first row does', () => {
    const t = merged({ ...grid(), ...setHeader(grid(), 'row', false) }, ['r1', 'r2'], ['c1']);
    const titled = setHeader(t, 'row', true).rows!;
    expect(Object.keys(titled).filter((id) => titled[id].header)).toEqual(['r1', 'r2']);
    const three = setHeader(t, 'row', true, 3).rows!;
    expect(Object.values(three).every((r) => r.header)).toBe(true);
  });
});
