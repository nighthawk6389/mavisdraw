import type { TableElement, TextElement } from '@mavisdraw/types';
import {
  cellBeside,
  cellBox,
  cellFill,
  cellRange,
  cellText,
  firstCell,
  isCovered,
  isTable,
  mergedCells,
  TABLE,
  tableLayout,
  trackRange,
  writtenCells,
  type Axis,
  type CellRef,
} from '@mavisdraw/math';
import { getCanvasController } from '../components/canvas/canvasController';
import { useCellStore, type CellSelection } from '../stores/cellStore';
import { useElementsStore } from '../stores/elementsStore';
import { usePermissionStore } from '../stores/permissionStore';
import { useSelectionStore } from '../stores/selectionStore';

/** Which of a table's cells are picked, and picking others. Changing them is in tableEdits.ts. */

export interface PickedCells extends CellSelection {
  table: TableElement;
  /** Every row and column picked, in order. */
  rows: string[];
  columns: string[];
  /** The cells in them, row by row: a merged one once, where it starts. */
  cells: CellRef[];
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
  // (Whole rows are those rows, whatever's merged in them)
  const range = picked.whole ? trackRange : cellRange;
  const { rows, columns } = range(table, picked.from, picked.to);
  if (rows.length === 0 || columns.length === 0) return null;
  const cells = rows.flatMap((row) =>
    columns.flatMap((column) => (isCovered(table, row, column) ? [] : [{ row, column }])),
  );
  // One end gone: what's left of it
  const there = (cell: CellRef): CellRef => ({
    row: table.rows[cell.row] ? cell.row : rows[0],
    column: table.columns[cell.column] ? cell.column : columns[0],
  });
  const from = there(picked.from);
  return {
    ...picked,
    table,
    rows,
    columns,
    cells,
    from: picked.whole ? from : firstCell(table, from),
    to: there(picked.to),
  };
}

export function pickedCells(): PickedCells | null {
  const table = openTable();
  return table && pickedIn(table);
}

/** Every cell picked, as texts, the empty ones too: for their colours and alignment. */
export function pickedTexts(picked: PickedCells): TextElement[] {
  return picked.cells.flatMap((cell) => cellText(picked.table, cell) ?? []);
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
export function sharedFill({ table, cells }: PickedCells): string | null {
  const fills = new Set(cells.map((cell) => cellFill(table, cell)));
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

/** Where the picked cells are on the diagram, and the one typing goes into. */
export function pickedBoxes(picked: PickedCells) {
  const { table, rows, columns } = picked;
  const layout = tableLayout(table);
  const span = (tracks: { id: string; start: number; size: number }[], ids: string[]) => {
    const first = tracks.find((t) => t.id === ids[0])!;
    const last = tracks.find((t) => t.id === ids[ids.length - 1])!;
    return { start: first.start, size: last.start + last.size - first.start };
  };
  const down = span(layout.rows, rows);
  const across = span(layout.columns, columns);
  const active = cellBox(table, picked.from)!;
  return {
    range: {
      x: table.x + across.start,
      y: table.y + down.start,
      width: across.size,
      height: down.size,
    },
    active: { ...active, x: active.x + table.x, y: active.y + table.y },
  };
}

/** Whether a merged cell is among those picked. */
export const mergedAmong = ({ table, rows, columns }: PickedCells): boolean =>
  Array.from(mergedCells(table).values()).some(
    (m) => rows.includes(m.cell.row) && columns.includes(m.cell.column),
  );
