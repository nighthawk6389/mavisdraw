import type { MavisElement, TableCell, TableElement } from '@mavisdraw/types';
import {
  cellKey,
  changeCells,
  firstCell,
  formatRange,
  formatted,
  hasHeader,
  insertTracks,
  mergeCells,
  moveTracks,
  nextCell,
  removeTracks,
  resizeTracks,
  setHeader,
  shapesInTracks,
  splitCells,
  TABLE,
  tableLayout,
  textRuns,
  withCellShapes,
  writtenCells,
  type Axis,
  type CellRef,
  type TableChange,
} from '@mavisdraw/math';
import { nanoid } from 'nanoid';
import { useElementsStore } from '../stores/elementsStore';
import { useSelectionStore } from '../stores/selectionStore';
import { widthNeeded } from '../utils/tableFit';
import { pickCell, pickedIn, pickTracks, type PickedCells } from './cells';

/**
 * What people change in a table: rows and columns added, taken away, moved
 * and sized, cells merged and emptied, titles. Each is one undo step.
 */

function change(table: TableElement, by: TableChange | null): void {
  if (!by) return;
  useElementsStore.getState().updateElement(table.id, by as Partial<MavisElement>);
}

/** The next cell to write in; after the last one, in a new row. */
export function cellAfter(table: TableElement, cell: CellRef, backwards = false): CellRef | null {
  const next = nextCell(table, cell, backwards);
  if (next || backwards || !canAddTrack(table, 'row')) return next;
  const row = nanoid(6);
  const { rows, columns } = tableLayout(table);
  change(table, insertTracks(table, 'row', rows.length, [row]));
  return { row, column: columns[0].id };
}

const tracksOf = (table: TableElement, axis: Axis) =>
  tableLayout(table)[axis === 'row' ? 'rows' : 'columns'];
const pickedTracks = (picked: PickedCells, axis: Axis) =>
  axis === 'row' ? picked.rows : picked.columns;

/** Room for one more row or column (a table is a diagram's, not a spreadsheet). */
export function canAddTrack(table: TableElement, axis: Axis, count = 1): boolean {
  const { rows, columns } = tableLayout(table);
  const [r, c] = [rows.length, columns.length];
  const cells = axis === 'row' ? (r + count) * c : r * (c + count);
  return cells <= TABLE.maxCells && c + (axis === 'column' ? count : 0) <= 200;
}

/** An empty row or column before the one at `index`, its first cell (or the one in line) picked. */
export function addTrack(table: TableElement, axis: Axis, index: number): void {
  if (!canAddTrack(table, axis)) return;
  const picked = pickedIn(table);
  const id = nanoid(6);
  change(table, insertTracks(table, axis, index, [id]));
  const { rows, columns } = tableLayout(table);
  pickCell(
    table,
    axis === 'row'
      ? { row: id, column: picked?.from.column ?? columns[0].id }
      : { row: picked?.from.row ?? rows[0].id, column: id },
  );
}

/** A row above or below what's picked, or a column to a side of it. */
export function addBeside(picked: PickedCells, axis: Axis, side: 'before' | 'after'): void {
  const tracks = tracksOf(picked.table, axis);
  const ids = pickedTracks(picked, axis);
  const at = tracks.findIndex((t) => t.id === (side === 'before' ? ids[0] : ids[ids.length - 1]));
  addTrack(picked.table, axis, side === 'before' ? at : at + 1);
}

/** Take rows or columns away; the last of them takes the table with it. */
export function removePicked(picked: PickedCells, axis: Axis): void {
  const { table } = picked;
  const ids = pickedTracks(picked, axis);
  const left = removeTracks(table, axis, ids);
  const store = useElementsStore.getState();
  if (!left) {
    store.deleteElements(withCellShapes(store.elements, [table.id]));
    useSelectionStore.getState().clearSelection();
    return;
  }
  const before = tracksOf(table, axis);
  const at = before.findIndex((t) => t.id === ids[0]);
  const next = (before[at + ids.length] ?? before[at - 1]).id;
  // What's in the cells that go, goes with them
  const gone = shapesInTracks(table, store.elements.values(), axis, ids).map((el) => el.id);
  store.beginHistoryBatch();
  if (gone.length > 0) store.deleteElements(gone);
  change(table, left);
  store.endHistoryBatch();
  // The one that took its place, whole as before, so pressing again goes on
  if (picked.whole === axis) pickTracks({ ...table, ...left } as TableElement, axis, next);
  else
    pickCell(
      table,
      axis === 'row' ? { ...picked.from, row: next } : { ...picked.from, column: next },
    );
}

/** Put rows or columns before the one now at `index`. They stay picked. */
export function placeTracks(
  table: TableElement,
  axis: Axis,
  ids: readonly string[],
  index: number,
): void {
  change(table, moveTracks(table, axis, ids, index));
}

/** One place up or left (-1), down or right (1). */
export function movePicked(picked: PickedCells, axis: Axis, by: -1 | 1): boolean {
  const tracks = tracksOf(picked.table, axis);
  const ids = pickedTracks(picked, axis);
  const at = tracks.findIndex((t) => t.id === ids[0]);
  const to = by < 0 ? at - 1 : at + ids.length + 1;
  if (to < 0 || to > tracks.length) return false;
  placeTracks(picked.table, axis, ids, to);
  return true;
}

/** The words gone from these cells; how they look stays. */
export function clearPicked(picked: PickedCells): void {
  const cells: Record<string, Partial<TableCell>> = {};
  for (const { row, column } of picked.cells) {
    const key = cellKey(row, column);
    if (picked.table.cells[key]?.text) cells[key] = { text: '', runs: undefined };
  }
  if (Object.keys(cells).length === 0) return;
  change(picked.table, changeCells(picked.table, cells));
}

/** One cell of all those picked, with the words of each, picked. */
export function mergePicked(picked: PickedCells): void {
  const merged = mergeCells(picked.table, picked);
  if (!merged) return;
  change(picked.table, merged);
  const [row, column] = [picked.rows[0], picked.columns[0]];
  const now = { ...picked.table, ...merged };
  pickCell(now, firstCell(now, { row, column }));
}

/** The merged cells among those picked, apart again. All of them stay picked. */
export function splitPicked(picked: PickedCells): void {
  const apart = splitCells(picked.table, picked);
  if (!apart) return;
  change(picked.table, apart);
  if (picked.whole) return;
  const ends = (i: number) => ({ row: picked.rows.at(i)!, column: picked.columns.at(i)! });
  pickCell(picked.table, ends(0), ends(-1));
}

/** Titles in the first row or column (on a tint, in bold), or not. */
export function toggleHeader(table: TableElement, axis: Axis): void {
  const on = !hasHeader(table, axis);
  const titled = setHeader(table, axis, on);
  const after = { ...table, ...titled } as TableElement;
  const cells: Record<string, Partial<TableCell>> = {};
  for (const { cell, text } of writtenCells(table)) {
    // (Where a row and a column of titles meet, it stays one)
    if (isTitle(after, cell) === isTitle(table, cell)) continue;
    const { runs } = formatted(formatRange(textRuns(text), { bold: on }));
    cells[cellKey(cell.row, cell.column)] = { runs };
  }
  change(table, { ...titled, ...changeCells(table, cells) });
}

/** Whether a cell is a title: what's written in it starts in bold. */
export const isTitle = (table: TableElement, cell: CellRef): boolean =>
  !!(table.rows[cell.row]?.header || table.columns[cell.column]?.header);

/** Columns as wide as their longest words, or rows no higher than theirs. */
export function fitTracks(table: TableElement, axis: Axis, ids: readonly string[]): void {
  let next: TableElement = table;
  for (const id of ids) {
    const size = axis === 'row' ? TABLE.minRow : widthNeeded(table, id);
    next = { ...next, ...resizeTracks(next, axis, [id], size) } as TableElement;
  }
  const { rows, columns } = next;
  change(table, { rows, columns });
}

/** All of these the same size, taking the room they have together. */
export function evenTracks(table: TableElement, axis: Axis, ids: readonly string[]): void {
  const sizes = tracksOf(table, axis).filter((t) => ids.includes(t.id));
  if (sizes.length < 2) return;
  const each = sizes.reduce((sum, t) => sum + t.size, 0) / sizes.length;
  change(table, resizeTracks(table, axis, ids, each));
}
