import type { TableCell, TableElement, TableTrack, TextRun } from '@mavisdraw/types';
import { formatted, textRuns } from './richText.js';
import {
  cellKey,
  cellRange,
  cellSpace,
  trackField,
  finiteOr,
  isCovered,
  mergedCells,
  trackOrder,
  TABLE,
  tableLayout,
  type Axis,
  type Grid,
  type MergedCell,
} from './tableLayout.js';

/**
 * The changes people make to a table. Each takes the table and gives back
 * what changes (`TableChange`), so the editor, imports and tests share them.
 * Nothing measures words: a row's height comes from whoever can (the
 * editor's `fitTable`).
 */

export type TableChange = Partial<
  Pick<TableElement, 'columns' | 'rows' | 'cells' | 'width' | 'height'>
>;

/** A new table's rows, columns and (when given) words. `id`: makes a new id. */
export function newGrid(
  id: () => string,
  size: { rows: number; columns: number },
  options: {
    columnSize?: number;
    rowSize?: number;
    header?: boolean;
    words?: readonly (readonly (string | TableCell)[])[];
  } = {},
): Grid & { width: number; height: number } {
  const count = (n: number, most: number) => Math.min(most, Math.max(1, Math.round(n)));
  const columnCount = count(size.columns, TABLE.maxColumns);
  const rowCount = count(size.rows, Math.floor(TABLE.maxCells / columnCount) || 1);
  const { columnSize = TABLE.column, rowSize = TABLE.row, header = true, words } = options;
  const columnIds = Array.from({ length: columnCount }, id);
  const rowIds = Array.from({ length: rowCount }, id);
  const grid: Grid = {
    columns: Object.fromEntries(columnIds.map((c, i) => [c, { at: i, size: columnSize }])),
    rows: Object.fromEntries(
      rowIds.map((r, i) => [
        r,
        { at: i, size: rowSize, min: rowSize, ...(header && i === 0 ? { header: true } : {}) },
      ]),
    ),
    cells: {},
  };
  words?.slice(0, rowCount).forEach((line, r) => {
    line.slice(0, columnCount).forEach((word, c) => {
      const cell = typeof word === 'string' ? { text: word } : word;
      if (!isPlainCell(cell)) grid.cells[cellKey(rowIds[r], columnIds[c])] = cell;
    });
  });
  const { width, height } = tableLayout(grid);
  return { ...grid, width, height };
}

/** A cell with nothing in it that looks like the rest of the table: not kept. */
function isPlainCell(cell: TableCell): boolean {
  return Object.entries(cell).every(([k, v]) => v === undefined || (k === 'text' && !v));
}

/** Change some cells (null: emptied, look and all). Cells of rows that are gone are dropped. */
export function changeCells(
  table: Grid,
  changes: Record<string, Partial<TableCell> | null>,
): Pick<TableElement, 'cells'> {
  const cells: Record<string, TableCell> = {};
  for (const [key, cell] of Object.entries(table.cells ?? {})) {
    const [row, column] = key.split(':');
    if (cell && table.rows[row] && table.columns[column]) cells[key] = cell;
  }
  for (const [key, change] of Object.entries(changes)) {
    const [row, column] = key.split(':');
    if (!table.rows[row] || !table.columns[column]) continue;
    const next: TableCell = { ...(change && { ...cells[key], ...change }), text: '' };
    if (change) next.text = change.text ?? cells[key]?.text ?? '';
    for (const k of Object.keys(next) as (keyof TableCell)[]) {
      if (next[k] === undefined) delete next[k];
    }
    if (isPlainCell(next)) delete cells[key];
    else cells[key] = next;
  }
  return { cells };
}

/**
 * How high a row beside another is: as the height set for that one, not as its
 * words made it. (One that's higher than all the others has room for what
 * stands in it: a new one has nothing in it yet.)
 */
function heightBeside(table: Grid, like: string | undefined): number {
  const set = (track: TableTrack | undefined) => track?.min ?? cellSpace(table).row;
  const others = Object.entries(table.rows).filter(([id]) => id !== like);
  const plain = others.filter(([, track]) => !track.header);
  const next = Math.max(0, ...(plain.length > 0 ? plain : others).map(([, track]) => set(track)));
  const height = set(like === undefined ? undefined : table.rows[like]);
  return next > 0 ? Math.min(height, next) : height;
}

/** As the change leaves the table, with the size it then has. */
function sized(table: Grid, change: Partial<Grid>): TableChange {
  const { width, height } = tableLayout({ ...table, ...change });
  return { ...change, width, height };
}

/** Places for `count` new tracks before the one at `index`, among `at`s in order. */
function placesAt(ats: number[], index: number, count: number): number[] | null {
  if (index <= 0) return Array.from({ length: count }, (_, i) => (ats[0] ?? 0) - count + i);
  if (index >= ats.length) {
    return Array.from({ length: count }, (_, i) => ats[ats.length - 1] + 1 + i);
  }
  const [low, high] = [ats[index - 1], ats[index]];
  const step = (high - low) / (count + 1);
  // Halved too often between the same two, or two at the same place: number them again
  if (!(step > 1e-6)) return null;
  return Array.from({ length: count }, (_, i) => low + step * (i + 1));
}

/** Tracks with places 0, 1, 2…, in the order they have. */
export function reordered(
  tracks: Record<string, TableTrack>,
  ids: string[],
): Record<string, TableTrack> {
  return Object.fromEntries(ids.map((id, i) => [id, { ...tracks[id], at: i }]));
}

/**
 * New rows or columns before the one at `index` (at the end: their number),
 * as large as the one they're put next to, with its cells' look but not
 * their words. Titles aren't continued.
 */
export function insertTracks(
  table: Grid,
  axis: Axis,
  index: number,
  ids: readonly string[],
): TableChange {
  const field = trackField(axis);
  let tracks = table[field];
  const order = trackOrder(tracks);
  const at = Math.min(order.length, Math.max(0, index));
  let places = placesAt(
    order.map((id) => finiteOr(tracks[id].at, 0)),
    at,
    ids.length,
  );
  if (!places) {
    tracks = reordered(tracks, order);
    places = placesAt(
      order.map((_, i) => i),
      at,
      ids.length,
    )!;
  }
  // Like the one before it (a row below), or the first one's neighbour…
  let like = order[Math.max(0, at - 1)];
  // …but not like the titles
  if (tracks[like]?.header && order[at]) like = order[at];
  const model = tracks[like];
  const plainSize = axis === 'row' ? cellSpace(table).row : TABLE.column;
  const size = axis === 'row' ? heightBeside(table, like) : (model?.size ?? plainSize);
  const added: Record<string, TableTrack> = {};
  ids.forEach((id, i) => {
    added[id] = { at: places[i], size, ...(axis === 'row' ? { min: size } : {}) };
  });
  const next: Grid = { ...table, [field]: { ...tracks, ...added } };
  const looks: Record<string, Partial<TableCell>> = {};
  if (model && !model.header) {
    for (const other of trackOrder(axis === 'row' ? table.columns : table.rows)) {
      const at = (id: string) => (axis === 'row' ? ([id, other] as const) : ([other, id] as const));
      const cell = table.cells?.[cellKey(...at(like))];
      if (!cell) continue;
      const { text: _text, runs: _runs, to: _to, ...look } = cell;
      // (One in the middle of a merged cell is part of it)
      for (const id of ids) if (!isCovered(next, ...at(id))) looks[cellKey(...at(id))] = look;
    }
  }
  return sized(table, { [field]: next[field], ...changeCells(next, looks) });
}

/** Without these rows or columns; null when none would be left. */
export function removeTracks(table: Grid, axis: Axis, ids: readonly string[]): TableChange | null {
  const field = trackField(axis);
  const gone = new Set(ids);
  const left = Object.fromEntries(Object.entries(table[field]).filter(([id]) => !gone.has(id)));
  if (Object.keys(left).length === 0) return null;
  // A merged cell is over what's left of it, with its words
  const cells = carryMerged(table, axis, (tracks) => tracks.filter((id) => !gone.has(id)));
  const next = { ...table, [field]: left, cells };
  return sized(table, { [field]: left, ...changeCells(next, {}) });
}

/** Put rows or columns before the one now at `index`, in the order they have. */
export function moveTracks(
  table: Grid,
  axis: Axis,
  ids: readonly string[],
  index: number,
): TableChange | null {
  const field = trackField(axis);
  const order = trackOrder(table[field]);
  const moving = order.filter((id) => ids.includes(id));
  const before = order.slice(0, index).filter((id) => !ids.includes(id));
  const after = order.slice(index).filter((id) => !ids.includes(id));
  const next = [...before, ...moving, ...after];
  if (moving.length === 0 || next.every((id, i) => id === order[i])) return null;
  // Only the moved ones change, so someone else's change to the others stays
  const staying = [...before, ...after];
  const cells = carryMerged(table, axis, (tracks) => leftOver(tracks, moving, next));
  const merged = cells === table.cells ? {} : { cells };
  const places = placesAt(
    staying.map((id) => finiteOr(table[field][id].at, 0)),
    before.length,
    moving.length,
  );
  if (!places) return { [field]: reordered(table[field], next), ...merged };
  const tracks = { ...table[field] };
  moving.forEach((id, i) => (tracks[id] = { ...tracks[id], at: places[i] }));
  return { [field]: tracks, ...merged };
}

/**
 * What a merged cell is over once some of its rows or columns are elsewhere:
 * still one stretch. Moved within it, or into it, they're in it; out of it,
 * they aren't. `order`: as they all are now.
 */
function leftOver(tracks: string[], moving: string[], order: string[]): string[] {
  const own = new Set(tracks);
  const stayed = tracks.filter((id) => !moving.includes(id)).map((id) => order.indexOf(id));
  if (stayed.length === 0) return order.filter((id) => own.has(id));
  let [from, to] = [Math.min(...stayed), Math.max(...stayed)];
  while (own.has(order[from - 1])) from -= 1;
  while (own.has(order[to + 1])) to += 1;
  return order.slice(from, to + 1);
}

/**
 * Cells with every merged one over the rows (or columns) `left` says are
 * left of it, in their new order: what's in it goes to the first of them.
 */
function carryMerged(
  table: Grid,
  axis: Axis,
  left: (tracks: string[]) => string[],
): Record<string, TableCell> {
  let { cells } = table;
  for (const merged of new Set(mergedCells(table).values())) {
    const now = left(axis === 'row' ? merged.rows : merged.columns);
    const area = { ...merged, [axis === 'row' ? 'rows' : 'columns']: now };
    const was = cellKey(merged.cell.row, merged.cell.column);
    const { [was]: cell, ...others } = cells;
    if (now.length === 0) {
      cells = others;
      continue;
    }
    const key = cellKey(area.rows[0], area.columns[0]);
    const to = reach(area);
    if (key === was && cell.to === to) continue;
    const { to: _to, ...content } = cell;
    cells = { ...others, [key]: to ? { ...content, to } : content };
  }
  return cells;
}

/** The last of the cells in an area, as the first says it; undefined when that's itself. */
function reach({ rows, columns }: Pick<MergedCell, 'rows' | 'columns'>): string | undefined {
  if (rows.length * columns.length < 2) return undefined;
  return cellKey(rows[rows.length - 1], columns[columns.length - 1]);
}

/**
 * One cell of all of these (and of all of any merged cell partly among
 * them), with everything written in them, a line for each.
 */
export function mergeCells(
  table: Grid,
  among: { rows: readonly string[]; columns: readonly string[] },
): Pick<TableElement, 'cells'> | null {
  if (among.rows.length === 0 || among.columns.length === 0) return null;
  const ends = (i: number) => ({ row: among.rows.at(i)!, column: among.columns.at(i)! });
  const area = cellRange(table, ends(0), ends(-1));
  const to = reach(area);
  if (!to) return null;
  const all = area.rows.flatMap((row) => area.columns.map((column) => ({ row, column })));
  const [first] = all.map((c) => cellKey(c.row, c.column));
  const written = all.flatMap(({ row, column }) => {
    const cell = table.cells[cellKey(row, column)];
    return cell?.text && !isCovered(table, row, column) ? [cell] : [];
  });
  const runs = written.flatMap((cell, i): TextRun[] => [
    ...(i > 0 ? [{ text: '\n' }] : []),
    ...textRuns(cell),
  ]);
  const { text: _text, runs: _runs, ...wrote } = written[0] ?? { text: '' };
  const cells = { ...table.cells };
  for (const { row, column } of all) delete cells[cellKey(row, column)];
  // Written as the first of them was, on the first one's colour
  const own = table.cells[first];
  const backgroundColor = own?.backgroundColor ?? wrote.backgroundColor;
  cells[first] = {
    ...wrote,
    ...(own?.text ? own : {}),
    runs: undefined,
    ...formatted(runs),
    ...(backgroundColor ? { backgroundColor } : {}),
    to,
  };
  if (!cells[first].runs) delete cells[first].runs;
  return { cells };
}

/** A new table's cells with those that say how far they reach (`over`: rows, columns) merged. */
export function mergeAreas(
  table: Grid,
  areas: readonly (readonly { over?: [number, number] }[])[],
): Pick<TableElement, 'cells'> {
  const { rows, columns } = tableLayout(table);
  let { cells } = table;
  areas.forEach((row, r) =>
    row.forEach(({ over }, c) => {
      if (!over || !rows[r] || !columns[c]) return;
      const among = {
        rows: rows.slice(r, r + over[0]).map((t) => t.id),
        columns: columns.slice(c, c + over[1]).map((t) => t.id),
      };
      cells = mergeCells({ ...table, cells }, among)?.cells ?? cells;
    }),
  );
  return { cells };
}

/** The merged cells among these, apart again: all in their colour, the words in the first. */
export function splitCells(
  table: Grid,
  among: { rows: readonly string[]; columns: readonly string[] },
): Pick<TableElement, 'cells'> | null {
  const found = mergedCells(table);
  const apart = new Set(
    among.rows.flatMap((r) => among.columns.flatMap((c) => found.get(cellKey(r, c)) ?? [])),
  );
  if (apart.size === 0) return null;
  const changes: Record<string, Partial<TableCell> | null> = {};
  for (const { cell, rows, columns } of apart) {
    const first = cellKey(cell.row, cell.column);
    const { backgroundColor } = table.cells[first];
    for (const row of rows) {
      for (const column of columns) {
        const key = cellKey(row, column);
        if (key === first) changes[key] = { to: undefined };
        else if (backgroundColor) changes[key] = { text: '', runs: undefined, backgroundColor };
        // (Written in by someone while it was being merged: not a surprise now)
        else if (table.cells[key]) changes[key] = null;
      }
    }
  }
  return changeCells(table, changes);
}

/** Make rows or columns a size (a row, at least it). */
export function resizeTracks(
  table: Grid,
  axis: Axis,
  ids: readonly string[],
  size: number,
): TableChange {
  const field = trackField(axis);
  const to = Math.max(axis === 'row' ? cellSpace(table).minRow : TABLE.minColumn, size);
  const tracks = { ...table[field] };
  for (const id of ids) {
    if (tracks[id]) {
      tracks[id] = { ...tracks[id], size: to, ...(axis === 'row' ? { min: to } : {}) };
    }
  }
  return sized(table, { [field]: tracks });
}

/** All of it to a size: every row and column in proportion, none too small to use. */
export function scaleTable(table: Grid, width: number, height: number): TableChange {
  const layout = tableLayout(table);
  const scaled = (axis: Axis, factor: number, least: number) => {
    const tracks = table[trackField(axis)];
    if (!Number.isFinite(factor) || Math.abs(factor - 1) < 1e-9) return tracks;
    return Object.fromEntries(
      Object.entries(tracks).map(([id, t]) => {
        const size = Math.max(least, finiteOr(t.size, least) * factor);
        return [id, { ...t, size, ...(axis === 'row' ? { min: size } : {}) }];
      }),
    );
  };
  return sized(table, {
    columns: scaled('column', width / layout.width, TABLE.minColumn),
    rows: scaled('row', height / layout.height, cellSpace(table).minRow),
  });
}

/** With less room around the words in its cells, or as much as usual again. */
export function spacedTable(
  table: Grid,
  compact: boolean,
): TableChange & Pick<TableElement, 'compact'> {
  if (!!table.compact === compact) return {};
  const [was, now] = [cellSpace(table), cellSpace({ compact })];
  const rows = Object.fromEntries(
    Object.entries(table.rows).map(([id, track]) => {
      const size = Math.max(now.minRow, (track.min ?? was.row) + now.row - was.row);
      return [id, { ...track, size, min: size }];
    }),
  );
  return { ...sized(table, { rows }), compact: compact || undefined };
}

/** How many of the first rows (or columns) have titles. */
export function titleCount(table: Pick<Grid, 'rows' | 'columns'>, axis: Axis): number {
  const tracks = tableLayout(table)[trackField(axis)];
  const body = tracks.findIndex((track) => !track.header);
  return body < 0 ? tracks.length : body;
}

/** Whether the first row (or column) has titles. */
export const hasHeader = (table: Pick<Grid, 'rows' | 'columns'>, axis: Axis): boolean =>
  titleCount(table, axis) > 0;

/**
 * Titles in the first rows (or columns), or none: as many as asked, and as
 * far as a cell merged from the first reaches ("Quarter 1" over its months).
 */
export function setHeader(table: Grid, axis: Axis, on: boolean, count = 1): TableChange {
  const field = trackField(axis);
  const order = trackOrder(table[field]);
  let titles = Math.min(order.length, Math.max(1, count));
  for (const merged of mergedCells(table).values()) {
    const over = axis === 'row' ? merged.rows : merged.columns;
    if (over[0] === order[0]) titles = Math.max(titles, over.length);
  }
  const isTitle = new Set(on ? order.slice(0, titles) : []);
  return {
    [field]: Object.fromEntries(
      Object.entries(table[field]).map(([id, track]) => {
        const { header: _header, ...plain } = track;
        return [id, isTitle.has(id) ? { ...plain, header: true } : plain];
      }),
    ),
  };
}
