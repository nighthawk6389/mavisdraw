import type { TableCell, TableElement } from '@mavisdraw/types';
import {
  cellKey,
  formatRange,
  formatted,
  hasHeader,
  isCovered,
  markdownWords,
  mergeAreas,
  mergedCells,
  MERGED_LEFT,
  MERGED_UP,
  newGrid,
  setHeader,
  TABLE,
  tableLayout,
  textRuns,
  toMarkdown,
  toMarkdownTable,
  writtenAreas,
  type CellRef,
  type ColumnAlign,
  type Grid,
  type MarkdownTable,
} from '@mavisdraw/math';

/** A table as MavisDraw's Markdown has it: its rows as a Markdown table's, and back. */

const inBold = (cell: TableCell, bold: boolean): TableCell => ({
  ...cell,
  ...formatted(formatRange(textRuns(cell), { bold })),
});

/**
 * What a cell says, in Markdown. Titles are in bold without saying so, except
 * those of rows, which only that tells from the rest.
 */
export function cellMarkdown(table: Grid, { row, column }: CellRef): string {
  const cell = table.cells?.[cellKey(row, column)];
  if (typeof cell?.text !== 'string' || !cell.text.trim() || isCovered(table, row, column)) {
    return '';
  }
  const titles = table.rows[row]?.header && tableLayout(table).rows[0].id === row;
  const title = titles || table.columns[column]?.header;
  return toMarkdown(title ? inBold(cell, !titles) : cell).trim();
}

/**
 * Which side the words of a column are on, when all of them are on the same
 * (its title aside). `aside`: rows it's not about either.
 */
export function columnAlign(
  table: Grid,
  column: string,
  aside?: (row: string) => boolean,
): ColumnAlign {
  const { rows } = tableLayout(table);
  const said = rows.flatMap(({ id, header }) => {
    const cell = header || aside?.(id) ? undefined : table.cells?.[cellKey(id, column)];
    return cell?.text?.trim() && !isCovered(table, id, column) ? [cell.textAlign ?? 'left'] : [];
  });
  return said.length > 0 && said.every((side) => side === said[0]) && said[0] !== 'left'
    ? said[0]
    : undefined;
}

/**
 * A table's rows as a Markdown table's. Its first is its titles, as Markdown
 * has it: empty when the table has none. A first column of titles is in bold,
 * and a cell merged into another says which way that one is.
 */
export function tableMarkdown(table: TableElement): string {
  const { rows, columns } = tableLayout(table);
  const merged = mergedCells(table);
  const words = rows.map(({ id: row }) =>
    columns.map(({ id: column }) => {
      const area = merged.get(cellKey(row, column));
      if (!area || !isCovered(table, row, column)) return cellMarkdown(table, { row, column });
      return area.cell.column === column ? MERGED_UP : MERGED_LEFT;
    }),
  );
  return toMarkdownTable(
    hasHeader(table, 'row') ? words : [columns.map(() => ''), ...words],
    columns.map(({ id }) => columnAlign(table, id)),
  );
}

/** What of a Markdown table wouldn't be in the table that's made of it; null for nothing. */
export function leftOut({ rows, wide }: MarkdownTable): string | null {
  if (wide !== undefined) {
    const name = markdownWords(rows[wide].find((w) => w.trim()) ?? '').text.replace(/\s+/g, ' ');
    const width = rows[0].length;
    return `its row "${name}" has more cells than its ${width} title${width === 1 ? '' : 's'} (a | in a cell is written \\|)`;
  }
  const [height, width] = [rows.length, rows[0].length];
  if (height * width <= TABLE.maxCells && width <= TABLE.maxColumns) return null;
  return `it's too big (${height} rows, ${width} columns): a table has at most ${TABLE.maxCells} cells, in ${TABLE.maxColumns} columns`;
}

/** A table's rows, columns and words, from a Markdown table's. */
export function gridFrom(
  rows: readonly (readonly string[])[],
  aligned: readonly ColumnAlign[] | undefined,
  id: () => string,
) {
  const areas = writtenAreas(rows);
  const written = areas.map((row) =>
    row.map(({ words }, c): TableCell => {
      const side = aligned?.[c];
      return { ...markdownWords(words), ...(side && side !== 'left' ? { textAlign: side } : {}) };
    }),
  );
  const bold = (cell: TableCell) => textRuns(cell).every((run) => run.bold || !run.text.trim());
  // Markdown's first row is titles: an empty one says there are none
  const [titles, ...body] = written;
  const header = titles.some((cell) => cell.text.trim());
  const lines = header ? [titles.map((cell) => inBold(cell, true)), ...body] : body;
  const grid = newGrid(
    id,
    { rows: Math.max(1, lines.length), columns: titles.length },
    { header: false, words: lines },
  );
  const merged = header ? areas : areas.slice(1);
  Object.assign(grid, mergeAreas(grid, merged));
  if (header) Object.assign(grid, setHeader(grid, 'row', true));
  // …and a first column that's all in bold (and isn't all there is), its rows'
  const first = body.map((row) => row[0]).filter((c) => c.text.trim());
  const others = body.flatMap((row) => row.slice(1)).filter((c) => c.text.trim());
  const titled = first.length > 0 && first.every(bold) && others.length > 0 && !others.every(bold);
  return titled ? { ...grid, ...setHeader(grid, 'column', true) } : grid;
}
