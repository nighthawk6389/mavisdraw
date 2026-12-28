import type { TableElement } from '@mavisdraw/types';
import { cellFill, cellKey, cellText, spacedTable, tableLayout } from '@mavisdraw/math';
import { describe, expect, it } from 'vitest';
import { checkMarkdown } from '../check';
import { deserializeScene } from '../deserialize';
import { readTable, type WrittenTable } from '../readTable';
import { serializeScene } from '../serialize';
import { tableEdit, withTableEdit } from '../tableEdit';
import { lookLines, looksOf, readLook } from '../tableLooks';
import { tableMarkdown } from '../tables';

/** How a table looks, said in its Markdown: read, written, and changed. */

const ROWS = [
  '| Service | Owner | Load |',
  '| --- | --- | ---: |',
  '| API | Payments | 12 |',
  '| Search | Discovery | 9 |',
  '| Mail | Growth | 3 |',
];
const read = (...looks: string[]): WrittenTable => {
  const table = readTable([...ROWS, ...looks].join('\n'));
  if ('error' in table) throw new Error(table.error);
  return table;
};
const error = (...looks: string[]) => {
  const table = readTable([...ROWS, ...looks].join('\n'));
  return 'error' in table ? table.error : null;
};
const at = (table: TableElement, row: number, column: number) => {
  const { rows, columns } = tableLayout(table);
  return { row: rows[row - 1].id, column: columns[column - 1].id };
};
const cell = (table: TableElement, row: number, column: number) => {
  const { row: r, column: c } = at(table, row, column);
  return table.cells[cellKey(r, c)];
};
/** What its Markdown says, read again. */
const readBack = (table: TableElement): WrittenTable =>
  readTable([tableMarkdown(table), ...written(table)].join('\n')) as WrittenTable;
const written = (table: TableElement) => lookLines(table, looksOf(table));

describe('how a table looks, in its Markdown', () => {
  it('says how all of it looks', () => {
    const { table } = read(
      '- style: striped, compact, lines: rows, fill: light yellow, border: grey, size: 20, font: serif',
    );
    expect(table).toMatchObject({
      striped: true,
      compact: true,
      lines: 'rows',
      backgroundColor: '#ffec99',
      strokeColor: '#868e96',
      fontSize: 20,
      fontFamily: 'serif',
    });
    expect(written(table)).toEqual([
      '- style: striped, compact, lines: rows, fill: light yellow, border: grey, size: 20, font: serif',
    ]);
  });

  it('says how a cell, a row and a column look, the more particular over the rest', () => {
    const { table } = read(
      '- style "API", "Owner": fill: light green, vertical: top',
      '- style row "API": fill: light red, text: #123456',
      '- style column "Owner": fill: light blue, font: monospace',
    );
    expect(cell(table, 2, 1)).toMatchObject({ backgroundColor: '#ffc9c9', strokeColor: '#123456' });
    expect(cell(table, 2, 2)).toMatchObject({
      text: 'Payments',
      backgroundColor: '#b2f2bb',
      strokeColor: '#123456',
      fontFamily: 'monospace',
      verticalAlign: 'top',
    });
    expect(cell(table, 1, 2).backgroundColor).toBe('#a5d8ff');
    expect(cell(table, 3, 2).backgroundColor).toBe('#a5d8ff');
    expect(cell(table, 3, 1).backgroundColor).toBeUndefined();
  });

  it('is written so that it reads back the same, in few lines', () => {
    const looks = [
      '- style row "API": fill: light red',
      '- style column "Owner": fill: light blue, size: 20',
      '- style 1, "Load": align: left',
      '- style "Mail", "Load": fill: #123456, text: white, align: center',
    ];
    const { table } = read(...looks);
    const lines = written(table);
    expect(lines).toEqual([
      '- style column "Owner": fill: light blue, size: 20',
      '- style row "API": fill: light red',
      '- style "Mail", "Load": fill: #123456, text: white, align: center',
      '- style "API", "Load": align: right',
      '- style "Search", "Load": align: right',
    ]);
    const again = readBack(table).table;
    for (let r = 1; r <= 4; r++) {
      for (let c = 1; c <= 3; c++) {
        expect(cell(again, r, c)).toEqual(cell(table, r, c));
      }
    }
  });

  it('says nothing of a table that looks like a new one, nor how large it is', () => {
    const { table } = read('- widths: "Owner" 300', '- heights: "API" 90');
    expect(tableLayout(table).columns[1].size).toBe(300);
    expect(tableLayout(table).rows[1].size).toBe(90);
    expect(written(table)).toEqual([]);
  });

  it('goes by the names people give colours, and takes them in other words', () => {
    const { table } = read('- style row "API": fill: red', '- style row "Mail": text: Gray');
    // (A fill called red is the light one people pick)
    expect(cell(table, 2, 1).backgroundColor).toBe('#ffc9c9');
    expect(cell(table, 4, 1).strokeColor).toBe('#868e96');
    expect(cell(read('- style row 2: fill: #ABC').table, 2, 1).backgroundColor).toBe('#aabbcc');
  });

  it('knows its row of titles by its number, or its first title', () => {
    for (const row of ['1', '"Service"']) {
      const { table } = read(`- style row ${row}: fill: light blue`);
      expect(cellFill(table, at(table, 1, 3))).toBe('#a5d8ff');
    }
    expect(error('- style row "Owner": fill: light blue')).toContain('no row called "Owner"');
  });

  it('says what can’t be read, and what isn’t there', () => {
    expect(error('- style row "API": fill: sparkly')).toContain('not "sparkly"');
    expect(error('- style row "API": glow: yes')).toContain("isn't one of fill, text, size");
    expect(error('- style row "Nope": fill: red')).toContain('no row called "Nope"');
    expect(error('- style "API", 9: fill: red')).toContain('no column 9');
    expect(error('- style striped')).toContain('write it as');
    expect(error('- widths: "Owner" huge')).toContain('write a column and its size');
    // …nor does it take long over what isn't
    const start = Date.now();
    expect(readLook(`- style ${' '.repeat(5000)}"a", 1x`)).toBeNull();
    expect(Date.now() - start).toBeLessThan(500);
  });

  it('is there in a whole map, which says where it’s wrong', () => {
    const map = [
      '# Architecture: Map',
      '### Elements',
      '- [table] "Service · Owner · Load"',
      ...ROWS.map((row) => `  ${row}`),
      '  - style: striped',
      '  - style row "API": fill: light red',
      '- [rectangle] "Box"',
    ];
    const scene = deserializeScene(map.join('\n'));
    expect(checkMarkdown(map.join('\n'))).toEqual([]);
    expect(serializeScene(scene)).toContain(
      '  - style: striped\n  - style row "API": fill: light red\n',
    );
    const wrong = [...map, '  - style: striped'];
    wrong.splice(9, 1, '  - style row "Nope": fill: light red', '  - style: shiny');
    expect(checkMarkdown(wrong.join('\n'))).toEqual([
      { line: 10, message: expect.stringContaining('no row called "Nope" (left out)') },
      { line: 11, message: expect.stringContaining('"shiny" isn\'t one of') },
      { line: 13, message: expect.stringContaining('goes under a [table]') },
    ]);
  });
});

describe('changing how a table looks', () => {
  const edit = (have: TableElement, ...looks: string[]) => {
    const want = read(...looks);
    let n = 0;
    return tableEdit(have, want.table, () => `new${++n}`, want.looks).edit;
  };

  it('changes only what’s said, and says so', () => {
    const have = read('- style column "Owner": fill: light blue', '- widths: "Load" 200').table;
    const change = edit(
      have,
      '- style: striped, border: #123456',
      '- style row "API": fill: light red',
      '- style "Mail", "Owner": fill: none, align: center',
      '- widths: "Load" 260, "Service" 140',
      '- heights: "API" 90',
    )!;
    expect(change.said).toEqual([
      'the table: every other row shaded',
      'the table: #123456 lines',
      'column "Load" 260 wide (now 200)',
      'row "API" at least 90 high',
      'row "API": light red fill',
      '"Mail", "Owner": no fill of its own, words in the middle',
    ]);
    const after = withTableEdit(have, change);
    expect(after).toMatchObject({ striped: true, strokeColor: '#123456' });
    expect(cell(after, 2, 2).backgroundColor).toBe('#ffc9c9');
    expect(cell(after, 3, 2).backgroundColor).toBe('#a5d8ff');
    expect(cell(after, 4, 2).backgroundColor).toBeUndefined();
    expect(cell(after, 4, 2).textAlign).toBe('center');
    expect(tableLayout(after).columns[2].size).toBe(260);
    expect(tableLayout(after).rows[1].size).toBe(90);
    // …and then it's so
    expect(
      edit(
        after,
        '- style: striped, border: #123456',
        '- style row "API": fill: light red',
        '- style "Mail", "Owner": fill: none, align: center',
        '- widths: "Load" 260',
        '- heights: "API" 90',
      ),
    ).toBeNull();
  });

  it('leaves the looks of one that’s written without them', () => {
    const have = read(
      '- style: striped, compact, size: 20',
      '- style row "API": fill: light red, align: center',
      '- heights: "API" 90',
    ).table;
    const words = readTable(tableMarkdown(have)) as WrittenTable;
    expect(tableEdit(have, words.table, () => 'new', words.looks).edit).toBeNull();
    // …as of one that’s written with them
    const all = readBack(have);
    expect(tableEdit(have, all.table, () => 'new', all.looks).edit).toBeNull();
  });

  it('takes a look away', () => {
    const have = read(
      '- style: striped, compact, lines: none, fill: light blue, font: serif',
      '- style row "API": fill: light red, size: 30, vertical: bottom',
      '- heights: "API" 90',
    ).table;
    const after = withTableEdit(
      have,
      edit(
        have,
        '- style: striped: no, compact: no, lines: all, fill: none, font: default',
        '- style row 2: fill: none, size: default, vertical: middle',
        '- heights: "API" default',
      )!,
    );
    expect(written(after)).toEqual([]);
    expect(after.backgroundColor).toBe('#ffffff');
    expect(after.rows[at(after, 2, 1).row].min).toBeUndefined();
    expect(cellText(after, at(after, 2, 1))).toMatchObject({
      fontSize: 16,
      fontFamily: 'sans-serif',
    });
  });

  it('gives new rows and columns their looks, and those that go take theirs along', () => {
    const have = read('- style row "Mail": fill: light blue').table;
    const want = readTable(
      [
        '| Service | Owner | Load | On call |',
        '| --- | --- | ---: | --- |',
        '| API | Payments | 12 | Ana |',
        '| Search | Discovery | 9 | Ben |',
        '| Billing | Payments | 1 | Cy |',
        '- style row "Billing": fill: light green',
        '- style column "On call": text: blue',
        '- widths: "On call" 220',
      ].join('\n'),
    ) as WrittenTable;
    let n = 0;
    const change = tableEdit(have, want.table, () => `new${++n}`, want.looks).edit!;
    const after = withTableEdit(have, change);
    expect(tableMarkdown(after)).toBe(tableMarkdown(want.table));
    expect(written(after)).toEqual([
      '- style column "On call": text: blue',
      '- style row "Billing": fill: light green',
    ]);
    expect(tableLayout(after).columns[3].size).toBe(220);
    expect(change.said).toContain('column "On call" 220 wide');
  });

  it('stands on the table as it is by then, and takes nothing malformed', () => {
    const have = read().table;
    const change = edit(have, '- style row "API": fill: light red', '- widths: "Owner" 200')!;
    const { row, column } = at(have, 2, 2);
    const { [row]: _row, ...rows } = have.rows;
    const without = withTableEdit({ ...have, rows }, change);
    expect(written(without)).toEqual([]);
    const odd = {
      ...change,
      look: {
        table: { striped: 'very', backgroundColor: 'url(x)', id: 'other' },
        widths: { [column]: 1e9, nope: 200 },
        cells: { [cellKey(row, column)]: { backgroundColor: 'red;', text: 'Hm', textAlign: 4 } },
      },
    } as unknown as typeof change;
    expect(withTableEdit(have, odd)).toEqual(withTableEdit(have, { ...change, look: undefined }));
    expect(() => withTableEdit(have, { ...change, look: 'big' } as never)).not.toThrow();
  });

  it('keeps a compact table’s sizes in step', () => {
    const have = read().table;
    const after = withTableEdit(have, edit(have, '- style: compact')!);
    expect(after.rows).toEqual({ ...have, ...spacedTable(have, true) }.rows);
  });
});
