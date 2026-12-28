import type { MavisElement, TableElement } from '@mavisdraw/types';
import {
  cellKey,
  firstCell,
  isTable,
  markdownTableAt,
  shapesInCells,
  tableLayout,
  type CellRef,
} from '@mavisdraw/math';
import { cellNamed, deserializeScene, readInCell } from './deserialize.js';
import { writtenName } from './labelMarkdown.js';
import {
  IS_LOOK,
  LOOK_HELP,
  looksOn,
  missingTrack,
  noLooks,
  readLook,
  type TableLooks,
} from './tableLooks.js';
import { leftOut } from './tables.js';

/** One table on its own, as an agent writes it, and what stands in a table's cells. */

export interface WrittenTable {
  table: TableElement;
  /** The names of what's in its cells, in the order written. */
  holds: { name: string; cell: CellRef }[];
  /** What's said of how it looks. */
  looks: TableLooks;
}

/**
 * The table in a piece of Markdown: its rows, with or without the `[table]`
 * line over them, and the `- in "row", "column": "shape"` and `- style …`
 * lines under them.
 * What's wrong with it when there isn't one, or a line names no cell of it.
 */
export function readTable(markdown: string): WrittenTable | { error: string } {
  const { elements, looks } = deserializeScene(markdown);
  const tables = elements.filter(isTable);
  if (tables.length === 0 || !/^\s*\|/m.test(markdown)) {
    return { error: 'write its rows as a Markdown table: | Service | Owner |, then | --- | --- |' };
  }
  if (tables.length > 1) return { error: 'there are several tables in it: give each on its own' };
  const [table] = tables;
  const lines = markdown.split('\n');
  const written = lines.map((_, i) => markdownTableAt(lines, i)).find((t) => t !== null);
  const missing = written && leftOut(written);
  if (missing) return { error: missing };
  const holds: WrittenTable['holds'] = [];
  for (const line of lines.map((l) => l.trim())) {
    const look = readLook(line);
    const wrong = look ? look.problems[0] : IS_LOOK.test(line) && LOOK_HELP;
    if (wrong) return { error: `${line}: ${wrong}` };
    const [gone] = look?.look ? looksOn(table, [look.look]).missing : [];
    if (gone) return { error: `it has no ${missingTrack(gone)} (${line})` };
    const written = readInCell(line);
    if (!written) continue;
    const cell = cellNamed(table, written);
    if (!cell) return { error: `it has no cell at row ${written.row}, column ${written.column}` };
    for (const name of written.names) holds.push({ name, cell: firstCell(table, cell) });
  }
  return { table, holds, looks: looks?.get(table.id) ?? noLooks() };
}

/** Which cell each shape in a table is in (not what's drawn in it, or connects things there). */
export function cellsHeld(
  table: TableElement,
  elements: Iterable<MavisElement>,
): Map<string, CellRef> {
  const held = new Map<string, CellRef>();
  for (const { cell, elements: unit } of shapesInCells(table, elements)) {
    for (const el of unit) held.set(el.id, firstCell(table, cell));
  }
  return held;
}

/** A cell by the numbers of its row and column, from 1 (titles too). */
export function cellNumber(table: TableElement, cell: CellRef): CellRef {
  const { rows, columns } = tableLayout(table);
  const at = (tracks: { id: string }[], id: string) =>
    String(tracks.findIndex((t) => t.id === id) + 1);
  return { row: at(rows, cell.row), column: at(columns, cell.column) };
}

/** The cell with these numbers; null when it hasn't got one. */
export function cellNumbered(table: TableElement, { row, column }: CellRef): CellRef | null {
  const { rows, columns } = tableLayout(table);
  const [r, c] = [rows[Number(row) - 1]?.id, columns[Number(column) - 1]?.id];
  return r && c ? { row: r, column: c } : null;
}

/** A line that says what's in a cell, by the numbers of its row and column. */
export function heldLine(table: TableElement, cell: CellRef, names: readonly string[]): string {
  const { row, column } = cellNumber(table, cell);
  const quoted = names.map((name) => `"${writtenName(name)}"`).join(', ');
  return `- in ${row}, ${column}: ${quoted}`;
}

export const sameCell = (a: CellRef, b: CellRef): boolean =>
  cellKey(a.row, a.column) === cellKey(b.row, b.column);

/** A cell by its row and column, as a person says them. */
export function cellCalled(table: TableElement, cell: CellRef): string {
  const { rows, columns } = tableLayout(table);
  const [r, c] = [
    rows.findIndex((t) => t.id === cell.row),
    columns.findIndex((t) => t.id === cell.column),
  ];
  const words = (row: string, column: string) =>
    table.cells?.[cellKey(row, column)]?.text.replace(/\s+/g, ' ').trim();
  const [row, column] = [
    words(cell.row, columns[0].id) || `row ${r + 1}`,
    words(rows[0].id, cell.column) || `column ${c + 1}`,
  ];
  const quoted = (name: string) => (/^(row|column) \d+$/.test(name) ? name : `"${name}"`);
  return `${quoted(row)}, ${quoted(column)}`;
}
