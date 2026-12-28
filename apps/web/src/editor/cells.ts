import type { MavisElement, TableCell, TableElement, TextElement } from '@mavisdraw/types';
import {
  cellBeside,
  cellBox,
  cellFill,
  cellKey,
  cellRange,
  cellText,
  changeCells,
  formatRange,
  formatted,
  hasHeader,
  insertTracks,
  isTable,
  moveTracks,
  newGrid,
  nextCell,
  removeTracks,
  resizeTracks,
  setHeader,
  TABLE,
  tableLayout,
  textRuns,
  writtenCells,
  type Axis,
  type CellRef,
  type TableChange,
} from '@mavisdraw/math';
import { nanoid } from 'nanoid';
import { getCanvasController } from '../components/canvas/canvasController';
import { useCellStore, type CellSelection } from '../stores/cellStore';
import { useDiagramStore } from '../stores/diagramStore';
import { useElementsStore } from '../stores/elementsStore';
import { usePermissionStore } from '../stores/permissionStore';
import { useSelectionStore } from '../stores/selectionStore';
import { fitTable, widthNeeded } from '../utils/tableFit';

/**
 * What people do with a table's cells: pick them, write in them, and add,
 * remove, move and size rows and columns. Each change is one undo step.
 */

export interface PickedCells extends CellSelection {
  table: TableElement;
  /** Every row and column picked, in order. */
  rows: string[];
  columns: string[];
}

/** The one table selected, if it can be changed. */
export function openTable(): TableElement | null {
  const { selectedIds } = useSelectionStore.getState();
  if (selectedIds.size !== 1 || !usePermissionStore.getState().canEdit) return null;
  const table = useElementsStore.getState().elements.get(Array.from(selectedIds)[0]);
  return isTable(table) && !table.isDeleted && !table.isLocked ? table : null;
}

/** The cells picked in a table as it is now: none once someone took their rows away. */
export function pickedIn(
  table: TableElement,
  picked: CellSelection | null = useCellStore.getState().picked,
): PickedCells | null {
  if (picked?.tableId !== table.id) return null;
  const { rows, columns } = cellRange(table, picked.from, picked.to);
  if (rows.length === 0 || columns.length === 0) return null;
  // One end gone: what's left of it
  const there = (cell: CellRef): CellRef => ({
    row: table.rows[cell.row] ? cell.row : rows[0],
    column: table.columns[cell.column] ? cell.column : columns[0],
  });
  return { ...picked, table, rows, columns, from: there(picked.from), to: there(picked.to) };
}

export function pickedCells(): PickedCells | null {
  const table = openTable();
  return table && pickedIn(table);
}

/** Every cell picked, as texts, the empty ones too: for their colours and alignment. */
export function pickedTexts(picked: PickedCells): TextElement[] {
  return picked.rows.flatMap((row) =>
    picked.columns.flatMap((column) => cellText(picked.table, { row, column }) ?? []),
  );
}

/** What's written in a table, or in the cells picked in it. */
export function tableTexts(table: TableElement): TextElement[] {
  const picked = pickedIn(table);
  const written = writtenCells(table);
  if (!picked) return written.map((w) => w.text);
  const [rows, columns] = [new Set(picked.rows), new Set(picked.columns)];
  return written
    .filter(({ cell }) => rows.has(cell.row) && columns.has(cell.column))
    .map((w) => w.text);
}

/**
 * The texts a font, a size or an alignment goes on: every cell picked, those
 * with nothing in them yet too; else what's written (one cell of a blank table).
 */
export function cellTargets(table: TableElement): TextElement[] {
  const picked = pickedIn(table);
  if (picked) return pickedTexts(picked);
  const written = tableTexts(table);
  if (written.length > 0) return written;
  const { rows, columns } = tableLayout(table);
  const first = cellText(table, { row: rows[0].id, column: columns[0].id });
  return first ? [first] : [];
}

/** The colour behind all of these cells, as shown; null when they differ. */
export function sharedFill({ table, rows, columns }: PickedCells): string | null {
  const fills = new Set(
    rows.flatMap((row) => columns.map((column) => cellFill(table, { row, column }))),
  );
  return fills.size === 1 ? Array.from(fills)[0] : null;
}

// ─── Picking ─────────────────────────────────────────────────────

export function pickCell(table: TableElement, cell: CellRef, to: CellRef = cell): void {
  useCellStore.getState().pick({ tableId: table.id, from: cell, to, whole: null });
}

/** Whole rows or columns, from one to another. */
export function pickTracks(table: TableElement, axis: Axis, from: string, to = from): void {
  const { rows, columns } = tableLayout(table);
  const ends = (tracks: { id: string }[]) => [tracks[0].id, tracks[tracks.length - 1].id];
  const [first, last] = ends(axis === 'row' ? columns : rows);
  useCellStore.getState().pick({
    tableId: table.id,
    from: axis === 'row' ? { row: from, column: first } : { row: first, column: from },
    to: axis === 'row' ? { row: to, column: last } : { row: last, column: to },
    whole: axis,
  });
}

/** Every cell. */
export function pickAll(table: TableElement): void {
  const { rows, columns } = tableLayout(table);
  pickCell(
    table,
    { row: rows[0].id, column: columns[0].id },
    { row: rows[rows.length - 1].id, column: columns[columns.length - 1].id },
  );
}

export const unpickCells = (): void => useCellStore.getState().pick(null);

/** To the cell beside; `extend`: the picked cells reach there too; `far`: all the way. */
export function stepCell(
  picked: PickedCells,
  dx: number,
  dy: number,
  { extend = false, far = false } = {},
): void {
  const { table } = picked;
  const by = far ? TABLE.maxCells : 1;
  const to = cellBeside(table, extend ? picked.to : picked.from, dy * by, dx * by);
  // Extending whole rows sideways picks nothing more: they stay whole rows
  if (extend && picked.whole === (dx ? 'row' : 'column')) return;
  if (extend) useCellStore.getState().pick({ ...strip(picked), to });
  else pickCell(table, to);
  showCell(table, to);
}

/** Bring a cell into view, if it isn't. */
export function showCell(table: TableElement, cell: CellRef): void {
  const box = cellBox(table, cell);
  if (box) getCanvasController()?.panInto?.({ ...box, x: box.x + table.x, y: box.y + table.y });
}

const strip = ({ tableId, from, to, whole }: CellSelection): CellSelection => ({
  tableId,
  from,
  to,
  whole,
});

/** The next cell to write in; after the last one, in a new row. */
export function cellAfter(table: TableElement, cell: CellRef, backwards = false): CellRef | null {
  const next = nextCell(table, cell, backwards);
  if (next || backwards || !canAddTrack(table, 'row')) return next;
  const row = nanoid(6);
  const { rows, columns } = tableLayout(table);
  change(table, insertTracks(table, 'row', rows.length, [row]));
  return { row, column: columns[0].id };
}

// ─── Changing ────────────────────────────────────────────────────

function change(table: TableElement, by: TableChange | null): void {
  if (!by) return;
  useElementsStore.getState().updateElement(table.id, by as Partial<MavisElement>);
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
  if (!left) {
    useElementsStore.getState().deleteElements([table.id]);
    useSelectionStore.getState().clearSelection();
    return;
  }
  const before = tracksOf(table, axis);
  const at = before.findIndex((t) => t.id === ids[0]);
  const next = (before[at + ids.length] ?? before[at - 1]).id;
  change(table, left);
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
  for (const row of picked.rows) {
    for (const column of picked.columns) {
      const key = cellKey(row, column);
      if (picked.table.cells[key]?.text) cells[key] = { text: '', runs: undefined };
    }
  }
  if (Object.keys(cells).length === 0) return;
  change(picked.table, changeCells(picked.table, cells));
}

/** Titles in the first row or column (on a tint, in bold), or not. */
export function toggleHeader(table: TableElement, axis: Axis): void {
  const on = !hasHeader(table, axis);
  const [first] = tracksOf(table, axis);
  const cells: Record<string, Partial<TableCell>> = {};
  for (const { cell, text } of writtenCells(table)) {
    if ((axis === 'row' ? cell.row : cell.column) !== first.id) continue;
    // (Where a row and a column of titles meet, it stays one)
    if (!on && isTitle({ ...table, ...setHeader(table, axis, false) } as TableElement, cell))
      continue;
    const { runs } = formatted(formatRange(textRuns(text), { bold: on }));
    cells[cellKey(cell.row, cell.column)] = { runs };
  }
  change(table, { ...setHeader(table, axis, on), ...changeCells(table, cells) });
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

/** Where the picked cells are on the diagram, and the one typing goes into. */
export function pickedBoxes(picked: PickedCells) {
  const { table, rows, columns } = picked;
  const at = (cell: CellRef) => {
    const box = cellBox(table, cell);
    return box && { ...box, x: box.x + table.x, y: box.y + table.y };
  };
  const first = at({ row: rows[0], column: columns[0] });
  const last = at({ row: rows[rows.length - 1], column: columns[columns.length - 1] });
  const active = at(picked.from);
  if (!first || !last || !active) return null;
  return {
    range: {
      x: first.x,
      y: first.y,
      width: last.x + last.width - first.x,
      height: last.y + last.height - first.y,
    },
    active,
  };
}

// ─── From elsewhere ──────────────────────────────────────────────

/** A new table with these words, about a point, as wide as they need. */
export function tableOf(cells: readonly (readonly TableCell[])[], at: { x: number; y: number }) {
  const store = useElementsStore.getState();
  const diagramId = useDiagramStore.getState().activeDiagramId;
  const base = store.createElement('table', diagramId, 0, 0, TABLE.column, TABLE.row);
  const size = { rows: cells.length, columns: cells[0]?.length ?? 1 };
  let table = {
    ...(base as TableElement),
    ...newGrid(() => nanoid(6), size, { words: cells }),
  } as TableElement;
  // Columns as wide as their words, but not so wide that nobody reads across
  for (const { id } of tableLayout(table).columns) {
    const width = Math.min(320, Math.max(80, widthNeeded(table, id)));
    table = { ...table, ...resizeTracks(table, 'column', [id], width) } as TableElement;
  }
  table = fitTable(boldTitles(table));
  return { ...table, x: at.x - table.width / 2, y: at.y - table.height / 2 };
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

/**
 * Put cells into a table from the first picked one on, with more rows and
 * columns when they don't fit. One cell goes into every picked one.
 */
export function pasteCells(picked: PickedCells, cells: readonly (readonly TableCell[])[]): void {
  let { table } = picked;
  const [wide, high] = [cells[0]?.length ?? 0, cells.length];
  if (!wide || !high) return;
  const changes: Record<string, Partial<TableCell>> = {};
  const put = (row: string, column: string, cell: TableCell) => {
    changes[cellKey(row, column)] = { runs: undefined, ...cell };
  };
  if (wide === 1 && high === 1) {
    for (const row of picked.rows) for (const c of picked.columns) put(row, c, cells[0][0]);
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
  rows.forEach((row, r) => columns.forEach((column, c) => put(row.id, column.id, cells[r][c])));
  const { rows: tableRows, columns: tableColumns } = table;
  change(picked.table, {
    rows: tableRows,
    columns: tableColumns,
    ...changeCells(table, changes),
  });
  const last = { row: rows[rows.length - 1].id, column: columns[columns.length - 1].id };
  pickCell(table, { row: rows[0].id, column: columns[0].id }, last);
}
