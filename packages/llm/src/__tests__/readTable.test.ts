import { describe, expect, it } from 'vitest';
import { tableLayout, tableWords } from '@mavisdraw/math';
import { cellCalled, cellNumber, cellNumbered, heldLine, readTable } from '../readTable.js';

/** One table on its own, as an agent writes it. */

const read = (markdown: string) => {
  const result = readTable(markdown);
  if ('error' in result) throw new Error(result.error);
  return result;
};
const errorOf = (markdown: string) => (readTable(markdown) as { error?: string }).error;

const BOARD = `| Team | Doing |
| --- | --- |
| Core | 2 |
| Web |  |`;

describe('readTable', () => {
  it('reads its rows, on their own or as they are in a map', () => {
    const words = [
      ['Team', 'Doing'],
      ['Core', '2'],
      ['Web', ''],
    ];
    expect(tableWords(read(BOARD).table)).toEqual(words);
    const inMap = `- [table] "Team · Doing"\n${BOARD.replace(/^/gm, '  ')}`;
    expect(tableWords(read(inMap).table)).toEqual(words);
  });

  it('reads what’s in its cells, by names or by numbers', () => {
    const { table, holds } = read(
      `${BOARD}\n- in "Core", "Doing": "Refunds", "Taxes"\n- in 3, 1: "Site"`,
    );
    const at = holds.map(({ name, cell }) => [name, cellNumber(table, cell)]);
    expect(at).toEqual([
      ['Refunds', { row: '2', column: '2' }],
      ['Taxes', { row: '2', column: '2' }],
      ['Site', { row: '3', column: '1' }],
    ]);
    // (And as they're written again)
    expect(heldLine(table, holds[0].cell, ['Refunds'])).toBe('- in 2, 2: "Refunds"');
    expect(cellNumbered(table, { row: '3', column: '1' })).toEqual(holds[2].cell);
    expect(cellNumbered(table, { row: '9', column: '1' })).toBeNull();
  });

  it('calls a cell by the names of its row and column, or their numbers', () => {
    const { table } = read('| Team |  |\n| --- | --- |\n| Core |  |\n|  |  |');
    const { rows, columns } = tableLayout(table);
    expect(cellCalled(table, { row: rows[1].id, column: columns[0].id })).toBe('"Core", "Team"');
    expect(cellCalled(table, { row: rows[2].id, column: columns[1].id })).toBe('row 3, column 2');
  });

  it('says what’s wrong with one it can’t read', () => {
    expect(errorOf('Ada owns the API')).toContain('| Service | Owner |');
    expect(errorOf(`${BOARD}\n- in "Sales", "Doing": "Refunds"`)).toBe(
      'it has no cell at row Sales, column Doing',
    );
    const two = `- [table] "A"\n  | A |\n  | --- |\n- [table] "B"\n  | B |\n  | --- |`;
    expect(errorOf(two)).toContain('several tables');
    const wide = `|${' a |'.repeat(400)}\n|${' --- |'.repeat(400)}`;
    expect(errorOf(wide)).toContain("it's too big (1 rows, 400 columns)");
    expect(errorOf('| Team |\n| --- |\n| a | b |')).toBe(
      'its row "a" has more cells than its 1 title (a | in a cell is written \\|)',
    );
    expect(errorOf('| Team |\n| --- |\n| a \\| b |')).toBeUndefined();
  });
});
