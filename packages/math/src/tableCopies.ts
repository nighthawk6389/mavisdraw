import type { TableCell, TableElement } from '@mavisdraw/types';
import {
  cellKey,
  firstCell,
  isCovered,
  mergedCells,
  trackField,
  trackOrder,
  type Axis,
  type Grid,
} from './tableLayout.js';
import { changeCells, insertTracks, type TableChange } from './tableChanges.js';

/** Rows, columns and cells of a table again, elsewhere in it. */

/** These rows (or columns) again right after them, words, looks and sizes too. `copies`: their ids. */
export function duplicateTracks(
  table: Grid,
  axis: Axis,
  ids: readonly string[],
  copies: readonly string[],
): TableChange | null {
  const field = trackField(axis);
  const order = trackOrder(table[field]);
  const copied = order.filter((id) => ids.includes(id));
  if (copied.length === 0 || copies.length !== copied.length) return null;
  const after = order.indexOf(copied[copied.length - 1]) + 1;
  const added = insertTracks(table, axis, after, copies);
  const copyOf = new Map(copied.map((id, i) => [id, copies[i]]));
  const tracks = { ...added[field]! };
  for (const [id, copy] of copyOf) tracks[copy] = { ...tracks[id], at: tracks[copy].at };
  const next: Grid = { ...table, ...added, [field]: tracks };

  const at = (id: string, other: string) =>
    axis === 'row' ? { row: id, column: other } : { row: other, column: id };
  const merged = mergedCells(table);
  const cells: Record<string, TableCell | null> = {};
  for (const [id, copy] of copyOf) {
    for (const other of trackOrder(axis === 'row' ? table.columns : table.rows)) {
      const [from, to] = [at(id, other), at(copy, other)];
      const key = cellKey(to.row, to.column);
      // (In the middle of a merged cell, it's part of that)
      if (isCovered(next, to.row, to.column)) continue;
      const cell = table.cells[cellKey(from.row, from.column)];
      cells[key] = null;
      if (!cell || isCovered(table, from.row, from.column)) continue;
      const { to: _to, ...content } = cell;
      cells[key] = content;
      // Merged with others that are copied too: so are the copies
      const area = merged.get(cellKey(from.row, from.column));
      const over = area && (axis === 'row' ? area.rows : area.columns);
      if (!area || !over!.every((t) => copyOf.has(t))) continue;
      const last = at(
        copyOf.get(over![over!.length - 1])!,
        (axis === 'row' ? area.columns : area.rows).at(-1)!,
      );
      cells[key] = { ...content, to: cellKey(last.row, last.column) };
    }
  }
  const emptied = Object.fromEntries(Object.keys(cells).map((key) => [key, null]));
  const plain = { ...next, ...changeCells(next, emptied) };
  const { width, height } = sizeWith(table, tracks, axis, copies);
  return { [field]: tracks, ...changeCells(plain, cells), width, height };
}

/** How large the table is with these rows (or columns) more. */
function sizeWith(
  table: Grid & Partial<Pick<TableElement, 'width' | 'height'>>,
  tracks: Grid['rows'],
  axis: Axis,
  copies: readonly string[],
) {
  const total = (of: Grid['rows']) => Object.values(of).reduce((sum, t) => sum + t.size, 0);
  const more = copies.reduce((sum, id) => sum + tracks[id].size, 0);
  return {
    width: total(table.columns) + (axis === 'column' ? more : 0),
    height: total(table.rows) + (axis === 'row' ? more : 0),
  };
}

/**
 * What's in the first of these rows (or columns) in all the others too, look
 * and all. Only one: what's in the one before it (Ctrl+D in a spreadsheet).
 */
export function fillCells(
  table: Grid,
  among: { rows: readonly string[]; columns: readonly string[] },
  axis: Axis,
): Pick<TableElement, 'cells'> | null {
  const ids = axis === 'row' ? among.rows : among.columns;
  const others = axis === 'row' ? among.columns : among.rows;
  const order = trackOrder(table[trackField(axis)]);
  const source = ids.length > 1 ? ids[0] : order[order.indexOf(ids[0]) - 1];
  if (source === undefined) return null;
  const at = (id: string, other: string) =>
    axis === 'row' ? { row: id, column: other } : { row: other, column: id };
  const changes: Record<string, Partial<TableCell> | null> = {};
  for (const other of others) {
    const from = firstCell(table, at(source, other));
    const fromKey = cellKey(from.row, from.column);
    const { to: _to, ...content } = table.cells[fromKey] ?? { text: '' };
    for (const id of ids) {
      const { row, column } = at(id, other);
      const key = cellKey(row, column);
      if (key === fromKey || isCovered(table, row, column)) continue;
      // As it, and nothing of what it was but how far it reaches
      const { to } = table.cells[key] ?? {};
      changes[key] = to ? { ...content, to } : content;
    }
  }
  const keys = Object.keys(changes);
  if (keys.length === 0) return null;
  const emptied = changeCells(table, Object.fromEntries(keys.map((key) => [key, null])));
  return changeCells({ ...table, ...emptied }, changes);
}
