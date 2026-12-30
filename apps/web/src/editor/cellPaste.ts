import type { MavisElement, TableCell, TableElement } from '@mavisdraw/types';
import {
  cellKey,
  changeCells,
  formatRange,
  formatted,
  insertTracks,
  newGrid,
  resizeTracks,
  setHeader,
  spacedTable,
  splitCells,
  TABLE,
  tableLayout,
  textRuns,
  writtenCells,
  type Axis,
} from '@mavisdraw/math';
import { nanoid } from 'nanoid';
import { useDiagramStore } from '../stores/diagramStore';
import { useElementsStore } from '../stores/elementsStore';
import { fitTable, widthNeeded } from '../utils/tableFit';
import type { PastedCell } from './cellClipboard';
import { pickCell, type PickedCells } from './cells';
import { makingRoom } from './makeRoom';
import { canAddTrack, isTitle } from './tableEdits';

/** Cells from elsewhere (cellClipboard.ts reads them): into a table, or as a new one. */

const tracksOf = (table: TableElement, axis: Axis) =>
  tableLayout(table)[axis === 'row' ? 'rows' : 'columns'];

/** These cells where they go: by their row and column, with those that were merged merged. */
function placed(
  cells: readonly (readonly PastedCell[])[],
  rows: readonly { id: string }[],
  columns: readonly { id: string }[],
): Record<string, TableCell> {
  const out: Record<string, TableCell> = {};
  rows.forEach((row, r) =>
    columns.forEach((column, c) => {
      const { over, ...cell } = cells[r][c];
      const [down, across] = over ?? [1, 1];
      const last = [
        rows[Math.min(rows.length, r + down) - 1].id,
        columns[Math.min(columns.length, c + across) - 1].id,
      ] as const;
      const key = cellKey(row.id, column.id);
      const to = cellKey(...last);
      out[key] = to === key ? cell : { ...cell, to };
    }),
  );
  return out;
}

/** A new table with these words, about a point, as wide as they need. `compact`: with less room around them. */
export function tableOf(
  cells: readonly (readonly PastedCell[])[],
  at: { x: number; y: number },
  compact = false,
) {
  const store = useElementsStore.getState();
  const diagramId = useDiagramStore.getState().activeDiagramId;
  const base = store.createElement('table', diagramId, 0, 0, TABLE.column, TABLE.row);
  const size = { rows: cells.length, columns: cells[0]?.length ?? 1 };
  let table = {
    ...(base as TableElement),
    ...newGrid(() => nanoid(6), size),
  } as TableElement;
  table = { ...table, ...spacedTable(table, compact) };
  const { rows, columns } = tableLayout(table);
  table = { ...table, ...changeCells(table, placed(cells, rows, columns)) };
  // Titles as far as one merged from the first row reaches
  table = boldTitles({ ...table, ...setHeader(table, 'row', true) } as TableElement);
  table = fitTable(fitColumns(table));
  return { ...table, x: at.x - table.width / 2, y: at.y - table.height / 2 };
}

/** The narrowest a column is fitted to; in a compact table, room for `PK`. */
const NARROWEST = { usual: 80, compact: 36 };

/** Columns as wide as their words, but not so wide that nobody reads across. `only`: these. */
export function fitColumns(
  table: TableElement,
  only?: readonly string[],
  most = 320,
): TableElement {
  let fitted = table;
  const least = table.compact ? NARROWEST.compact : NARROWEST.usual;
  for (const id of only ?? tableLayout(table).columns.map((c) => c.id)) {
    const width = Math.min(most, Math.max(least, widthNeeded(table, id)));
    fitted = { ...fitted, ...resizeTracks(fitted, 'column', [id], width) } as TableElement;
  }
  return fitted;
}

/** The words of a table's titles in bold, as they'd be typed. */
function boldTitles(table: TableElement): TableElement {
  const cells: Record<string, Partial<TableCell>> = {};
  for (const { cell, text } of writtenCells(table)) {
    if (!isTitle(table, cell) || text.runs) continue;
    cells[cellKey(cell.row, cell.column)] = {
      runs: formatted(formatRange(textRuns(text), { bold: true })).runs,
    };
  }
  return { ...table, ...changeCells(table, cells) };
}

function change(table: TableElement, by: Partial<TableElement>): void {
  makingRoom(table.id, () =>
    useElementsStore.getState().updateElement(table.id, by as Partial<MavisElement>),
  );
}

/**
 * Put cells into a table from the first picked one on, with more rows and
 * columns when they don't fit. One cell goes into every picked one.
 */
export function pasteCells(picked: PickedCells, cells: readonly (readonly PastedCell[])[]): void {
  let { table } = picked;
  const [wide, high] = [cells[0]?.length ?? 0, cells.length];
  if (!wide || !high) return;
  const changes: Record<string, Partial<TableCell>> = {};
  if (wide === 1 && high === 1) {
    for (const { row, column } of picked.cells) {
      changes[cellKey(row, column)] = { runs: undefined, ...cells[0][0] };
    }
    change(table, changeCells(table, changes));
    return;
  }
  const from = {
    row: tracksOf(table, 'row').findIndex((t) => t.id === picked.rows[0]),
    column: tracksOf(table, 'column').findIndex((t) => t.id === picked.columns[0]),
  };
  for (const [axis, needed] of [
    ['column', from.column + wide],
    ['row', from.row + high],
  ] as const) {
    const have = tracksOf(table, axis).length;
    let more = Math.max(0, needed - have);
    while (more > 0 && !canAddTrack(table, axis, more)) more -= 1;
    if (more === 0) continue;
    const ids = Array.from({ length: more }, () => nanoid(6));
    table = { ...table, ...insertTracks(table, axis, have, ids) } as TableElement;
  }
  const rows = tracksOf(table, 'row').slice(from.row, from.row + high);
  const columns = tracksOf(table, 'column').slice(from.column, from.column + wide);
  for (const [key, cell] of Object.entries(placed(cells, rows, columns))) {
    changes[key] = { runs: undefined, to: undefined, ...cell };
  }
  // Merged cells they go over come apart: each has its own
  const ids = (tracks: { id: string }[]) => tracks.map((t) => t.id);
  const apart = splitCells(table, { rows: ids(rows), columns: ids(columns) });
  change(picked.table, {
    rows: table.rows,
    columns: table.columns,
    ...changeCells({ ...table, ...apart }, changes),
  });
  const last = { row: rows[rows.length - 1].id, column: columns[columns.length - 1].id };
  pickCell(table, { row: rows[0].id, column: columns[0].id }, last);
}
