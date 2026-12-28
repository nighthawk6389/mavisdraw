import { describe, expect, it } from 'vitest';
import type { TableElement } from '@mavisdraw/types';
import {
  cellFill,
  cellKey,
  columnKind,
  duplicateTracks,
  fillCells,
  fromCsv,
  hasEdge,
  mergeCells,
  newGrid,
  setHeader,
  sortRows,
  TABLE,
  tableFills,
  tableLayout,
  tableLines,
  tableWords,
  titleCount,
  toCsv,
} from '../index';

/** A table with these words, ids r0… and c0…, its first row titles. */
function table(words: string[][], over: Partial<TableElement> = {}): TableElement {
  let n = 0;
  const wide = words[0].length;
  const id = () => (n < wide ? `c${n++}` : `r${n++ - wide}`);
  const grid = newGrid(id, { rows: words.length, columns: wide }, { words });
  return {
    type: 'table',
    backgroundColor: TABLE.background,
    ...grid,
    ...over,
  } as TableElement;
}
const rowsOf = (t: TableElement) => tableLayout(t).rows.map((r) => r.id);
const said = (t: TableElement, column = 0) => tableWords(t).map((row) => row[column]);
const sorted = (t: TableElement, column = 'c0', down = false) =>
  ({ ...t, ...sortRows(t, column, down) }) as TableElement;
const column = (...words: string[]) => table([['Title'], ...words.map((w) => [w])]);

describe('sorting rows', () => {
  it('keeps the titles on top, and puts words in order as people read them', () => {
    const t = column('item 10', 'Item 2', 'banana', 'Apple');
    expect(said(sorted(t))).toEqual(['Title', 'Apple', 'banana', 'Item 2', 'item 10']);
    expect(said(sorted(t, 'c0', true))).toEqual(['Title', 'item 10', 'Item 2', 'banana', 'Apple']);
  });

  it('puts numbers by size, however they’re written', () => {
    const t = column('$1,200', '-3', '45', '(12)', '7.5');
    expect(columnKind(t, 'c0')).toBe('numbers');
    expect(said(sorted(t)).slice(1)).toEqual(['(12)', '-3', '7.5', '45', '$1,200']);
    const euros = column('1.200,50 €', '900 €', '10.000,00 €');
    expect(said(sorted(euros)).slice(1)).toEqual(['900 €', '1.200,50 €', '10.000,00 €']);
  });

  it('puts dates by time', () => {
    const named = column('Mar 3, 2026', 'Jan 20, 2026', 'Feb 1, 2025');
    expect(columnKind(named, 'c0')).toBe('dates');
    expect(said(sorted(named)).slice(1)).toEqual(['Feb 1, 2025', 'Jan 20, 2026', 'Mar 3, 2026']);
    // 25 can only be a day, so the others are read day first too
    const slashed = column('25/01/2026', '02/03/2026', '03/02/2026');
    expect(said(sorted(slashed)).slice(1)).toEqual(['25/01/2026', '03/02/2026', '02/03/2026']);
  });

  it('puts empty cells last either way, and leaves equal ones as they were', () => {
    const t = table([
      ['Who', 'State'],
      ['a', 'done'],
      ['b', ''],
      ['c', 'busy'],
      ['d', 'done'],
    ]);
    expect(said(sorted(t, 'c1'))).toEqual(['Who', 'c', 'a', 'd', 'b']);
    expect(said(sorted(t, 'c1', true))).toEqual(['Who', 'a', 'd', 'c', 'b']);
  });

  it('is nothing to do when they’re in order already', () => {
    expect(sortRows(column('a', 'b'), 'c0')).toBeNull();
    expect(columnKind(column(), 'c0')).toBe('words');
  });

  it('keeps merged rows together, and sorts under each heading', () => {
    const t = table([
      ['Team', 'Task'],
      ['Later', ''],
      ['z', '1'],
      ['b', '2'],
      ['', '3'],
      ['a', '4'],
      ['Now', ''],
      ['y', '5'],
      ['x', '6'],
    ]);
    const heading = (row: string) => ({ rows: [row], columns: ['c0', 'c1'] });
    let merged = { ...t, ...mergeCells(t, heading('r1')) };
    merged = { ...merged, ...mergeCells(merged, heading('r6')) };
    merged = { ...merged, ...mergeCells(merged, { rows: ['r3', 'r4'], columns: ['c0'] }) };
    expect(rowsOf(sorted(merged as TableElement))).toEqual([
      'r0',
      ...['r1', 'r5', 'r3', 'r4', 'r2'],
      ...['r6', 'r8', 'r7'],
    ]);
  });
});

describe('rows and columns again', () => {
  const t = table([
    ['Who', 'State'],
    ['Ada', 'done'],
    ['Ben', 'busy'],
  ]);

  it('puts copies right after, with words, look and size', () => {
    const looks = {
      ...t,
      rows: { ...t.rows, r1: { ...t.rows.r1, size: 90, min: 90 } },
      cells: { ...t.cells, 'r1:c1': { text: 'done', backgroundColor: '#d3f9d8' } },
    } as TableElement;
    const change = duplicateTracks(looks, 'row', ['r1'], ['n'])!;
    const after = { ...looks, ...change } as TableElement;
    expect(rowsOf(after)).toEqual(['r0', 'r1', 'n', 'r2']);
    expect(after.cells['n:c1']).toEqual({ text: 'done', backgroundColor: '#d3f9d8' });
    expect(after.rows.n.size).toBe(90);
    expect(after.height).toBe(tableLayout(after).height);
  });

  it('copies several columns in their order', () => {
    const after = { ...t, ...duplicateTracks(t, 'column', ['c1', 'c0'], ['x', 'y']) };
    expect(tableWords(after as TableElement)[1]).toEqual(['Ada', 'done', 'Ada', 'done']);
    expect(after.width).toBe(tableLayout(after).width);
  });

  it('copies a merged cell whole, and stays in one it’s in the middle of', () => {
    const merged = { ...t, ...mergeCells(t, { rows: ['r1', 'r2'], columns: ['c0'] }) };
    const both = duplicateTracks(merged, 'row', ['r1', 'r2'], ['n1', 'n2'])!;
    expect(both.cells!['n1:c0'].to).toBe('n2:c0');
    const one = { ...merged, ...duplicateTracks(merged, 'row', ['r1'], ['n']) } as TableElement;
    expect(one.cells['n:c0']).toBeUndefined();
    expect(one.cells['n:c1'].text).toBe('done');
    expect(tableWords(one)[2]).toEqual(['', 'done']);
  });

  it('fills cells with the first of them, or one with the one before it', () => {
    const all = { rows: ['r0', 'r1', 'r2'], columns: ['c1'] };
    const filled = { ...t, ...fillCells(t, all, 'row') } as TableElement;
    expect(said(filled, 1)).toEqual(['State', 'State', 'State']);
    const one = { ...t, ...fillCells(t, { rows: ['r2'], columns: ['c0', 'c1'] }, 'row') };
    expect(tableWords(one as TableElement)[2]).toEqual(['Ada', 'done']);
    const across = { ...t, ...fillCells(t, { rows: ['r1'], columns: ['c0', 'c1'] }, 'column') };
    expect(tableWords(across as TableElement)[1]).toEqual(['Ada', 'Ada']);
    expect(fillCells(t, { rows: ['r0'], columns: ['c0'] }, 'row')).toBeNull();
  });
});

describe('lines, stripes and titles', () => {
  const t = table([
    ['a', 'b'],
    ['1', '2'],
    ['3', '4'],
    ['5', '6'],
    ['7', '8'],
  ]);
  const across = (of: TableElement) => tableLines(of).filter((l) => l.y1 === l.y2).length;

  it('draws the lines it’s asked for', () => {
    expect(tableLines(t)).toHaveLength(5);
    expect(across({ ...t, lines: 'rows' })).toBe(4);
    expect(tableLines({ ...t, lines: 'rows' })).toHaveLength(4);
    expect(tableLines({ ...t, lines: 'columns' })).toHaveLength(1);
    expect(tableLines({ ...t, lines: 'outline' })).toEqual([]);
    expect(hasEdge({ lines: 'outline' })).toBe(true);
    expect(hasEdge({ lines: 'none' })).toBe(false);
  });

  it('puts every other row on a tint, but not the titles or a coloured cell', () => {
    const cells = { ...t.cells, 'r4:c0': { text: '7', backgroundColor: '#ffe3e3' } };
    const striped = { ...t, striped: true, cells } as TableElement;
    const fills = ['r0', 'r1', 'r2', 'r3', 'r4'].map((row) =>
      cellFill(striped, { row, column: 'c0' }),
    );
    expect(fills).toEqual([TABLE.header, '#ffffff', TABLE.stripe, '#ffffff', '#ffe3e3']);
    expect(cellFill({ ...striped, backgroundColor: '#a5d8ff' }, { row: 'r2', column: 'c1' })).toBe(
      '#9dcdf2',
    );
    expect(tableFills(striped).some((f) => f.fill === TABLE.stripe)).toBe(true);
  });

  it('counts the rows of titles', () => {
    expect(titleCount(t, 'row')).toBe(1);
    expect(titleCount({ ...t, ...setHeader(t, 'row', true, 2) }, 'row')).toBe(2);
    expect(titleCount(t, 'column')).toBe(0);
  });
});

describe('CSV', () => {
  it('goes out and comes back the same', () => {
    const rows = [
      ['Name', 'Says'],
      ['Ada', 'one, "two"\nthree'],
      ['-5', ' - '],
      ['=1+1', '@home'],
    ];
    const file = toCsv(rows);
    expect(file).toContain('"one, ""two""\nthree"');
    // (Shown, not worked out, by the spreadsheet that opens it)
    expect(file).toContain("'=1+1,'@home");
    expect(fromCsv(file)).toEqual(rows);
  });

  it('is read whatever separates its cells', () => {
    expect(fromCsv('\uFEFFa;b\r\n1,5;2\r\n')).toEqual([
      ['a', 'b'],
      ['1,5', '2'],
    ]);
    expect(fromCsv('a\tb\n1, 2, 3\t4')).toEqual([
      ['a', 'b'],
      ['1, 2, 3', '4'],
    ]);
    expect(fromCsv('sep=|\na|b,c')).toEqual([['a', 'b,c']]);
    expect(fromCsv('a,b,c\n1,2\n3')).toEqual([
      ['a', 'b', 'c'],
      ['1', '2', ''],
      ['3', '', ''],
    ]);
    expect(fromCsv('just\nwords')).toEqual([['just'], ['words']]);
    expect(fromCsv(' \n')).toBeNull();
  });

  it('reads a large file quickly, and only as much as asked', () => {
    const large = Array.from({ length: 200_000 }, (_, i) => `"${i}","a ""b""",c"d`).join('\n');
    const from = performance.now();
    expect(fromCsv(large, 30)).toHaveLength(10);
    expect(fromCsv(large)).toHaveLength(200_000);
    expect(performance.now() - from).toBeLessThan(3000);
  });
});
