import type { MavisElement, TableCell, TableElement, TextElement } from '@mavisdraw/types';
import {
  cellChange,
  cellKey,
  cellSpace,
  cellText,
  changeCells,
  heldAt,
  isTable,
  mergedCells,
  parseCellTextId,
  scaleTable,
  settledTable,
  TABLE,
  tableLayout,
  type CellRef,
} from '@mavisdraw/math';
import { wrappedTextHeight, wrappedTextSize } from './textLayout';

/**
 * Tables on this screen: rows as high as their words, and a cell's words
 * found, and changed, as if they were a text element of their own.
 */

/** A row's words measured once for each width and font (until a font loads). */
let heights = new WeakMap<TableCell, Map<string, number>>();

/** A font finished loading: what was measured without it is wrong. */
export function forgetMeasuredCells(): void {
  heights = new WeakMap();
}

/** How high a cell has to be for its words (canvas units). */
function heightNeeded(table: TableElement, cell: CellRef): number {
  const content = table.cells?.[cellKey(cell.row, cell.column)];
  const text = content?.text ? cellText(table, cell) : null;
  if (!content || !text) return 0;
  const key = `${text.width}|${text.fontSize}|${text.fontFamily}`;
  let known = heights.get(content);
  if (!known) heights.set(content, (known = new Map()));
  let height = known.get(key);
  if (height === undefined) {
    const { fontSize, fontFamily, lineHeight, runs } = text;
    height = wrappedTextHeight(text.text, text.width, fontSize, fontFamily, lineHeight, runs);
    known.set(key, height);
  }
  return height + 2 * cellSpace(table).padY;
}

/** The least some cells can be, by their keys: for the shapes in them (`roomNeeded`). */
export type CellRoom = ReadonlyMap<string, { width: number; height: number }>;

interface FitOptions {
  /**
   * Rows only grow (someone else's screen, or fonts, may have made them
   * higher than they'd be here).
   */
  growOnly?: boolean;
  room?: CellRoom;
}

/** Columns no narrower than what's in their cells; one a merged cell lacks, its last gets. */
function widened(table: TableElement, room: CellRoom): TableElement {
  let columns = table.columns;
  for (const [key, { width }] of room) {
    const over = mergedCells(table).get(key)?.columns ?? [key.slice(key.indexOf(':') + 1)];
    if (!over.every((id) => columns[id])) continue;
    const have = over.reduce((sum, id) => sum + columns[id].size, 0);
    const last = over[over.length - 1];
    if (width - have > 0.01) {
      columns = {
        ...columns,
        [last]: { ...columns[last], size: columns[last].size + width - have },
      };
    }
  }
  return columns === table.columns ? table : { ...table, columns };
}

/** The table with every row as high as what's in it needs, and no higher than it was set to. */
export function fitTable(
  given: TableElement,
  { growOnly = false, room }: FitOptions = {},
): TableElement {
  const table = room?.size ? widened(given, room) : given;
  const { rows, columns } = tableLayout(table);
  const needed = (cell: CellRef) =>
    Math.max(heightNeeded(table, cell), room?.get(cellKey(cell.row, cell.column))?.height ?? 0);
  const merged = mergedCells(table);
  const { minRow } = cellSpace(table);
  const sizes = new Map<string, number>();
  for (const { id, size } of rows) {
    const { min } = table.rows[id];
    let need = typeof min === 'number' ? min : minRow;
    for (const { id: column } of columns) {
      const over = merged.get(cellKey(id, column))?.rows.length ?? 1;
      if (over === 1) need = Math.max(need, needed({ row: id, column }));
    }
    sizes.set(id, growOnly && need <= size + 1 ? size : need);
  }
  // A cell over several rows has all of their height; what it still lacks, its last row gets
  const over = Array.from(new Set(merged.values())).filter((m) => m.rows.length > 1);
  const places = new Map(rows.map((row, i) => [row.id, i]));
  const last = (ids: string[]) => ids[ids.length - 1];
  over.sort((a, b) => places.get(last(a.rows))! - places.get(last(b.rows))!);
  for (const { cell, rows: ids } of over) {
    const have = ids.reduce((sum, id) => sum + sizes.get(id)!, 0);
    const lacks = needed(cell) - have;
    if (lacks > (growOnly ? 1 : 0)) sizes.set(last(ids), sizes.get(last(ids))! + lacks);
  }

  let fitted = table.rows;
  for (const { id, size } of rows) {
    const need = sizes.get(id)!;
    if (Math.abs(need - size) > 0.01) {
      fitted = { ...fitted, [id]: { ...table.rows[id], size: need } };
    }
  }
  return settledTable(fitted === table.rows ? table : { ...table, rows: fitted });
}

/** How wide a column has to be for its longest line, within reason (not one it shares with others). */
export function widthNeeded(table: TableElement, column: string): number {
  let width = 0;
  for (const { id: row } of tableLayout(table).rows) {
    if ((mergedCells(table).get(cellKey(row, column))?.columns.length ?? 1) > 1) continue;
    const text = cellText(table, { row, column });
    if (!text?.text) continue;
    const { fontSize, fontFamily, lineHeight, runs } = text;
    const { width: own } = wrappedTextSize(text.text, 480, fontSize, fontFamily, lineHeight, runs);
    width = Math.max(width, own);
  }
  // (A little more than measured, so rounding never wraps the last word)
  return width ? Math.ceil(width) + 2 * cellSpace(table).padX + 2 : TABLE.column;
}

/**
 * What a change to one element leaves it as; a table with its size and rows
 * in step, and `room` for the shapes in its cells. A turned one that's only
 * given a size, or other rows, keeps its top left corner where it is.
 */
export function fittingTable(
  before: MavisElement,
  after: MavisElement,
  room?: () => CellRoom,
): MavisElement {
  if (!isTable(before) || !isTable(after)) return after;
  let next = after;
  const redrawn = next.rows !== before.rows || next.columns !== before.columns;
  // Given a size: its rows and columns share it
  if (!redrawn && (next.width !== before.width || next.height !== before.height)) {
    next = { ...next, ...scaleTable(before, next.width, next.height) };
  }
  const same =
    next.rows === before.rows &&
    next.columns === before.columns &&
    next.cells === before.cells &&
    next.fontSize === before.fontSize &&
    next.fontFamily === before.fontFamily;
  const fitted = same ? next : fitTable(next, { room: room?.() });
  if (!fitted.angle || fitted.x !== before.x || fitted.y !== before.y) return fitted;
  if (fitted.width === before.width && fitted.height === before.height) return fitted;
  return { ...fitted, ...heldAt(before, fitted) };
}

interface Update {
  id: string;
  changes: Partial<MavisElement>;
}

/** Changes to cells' words as changes to their tables (all of one table's in one). */
export function intoTables(
  elements: ReadonlyMap<string, MavisElement>,
  updates: readonly Update[],
): Update[] {
  const cells = new Map<string, Record<string, Partial<TableCell>>>();
  const others: Update[] = [];
  for (const update of updates) {
    const at = parseCellTextId(update.id);
    if (!at) {
      others.push(update);
      continue;
    }
    const key = cellKey(at.cell.row, at.cell.column);
    const known = cells.get(at.tableId) ?? {};
    const change = cellChange(update.changes as Partial<TextElement>);
    cells.set(at.tableId, { ...known, [key]: { ...known[key], ...change } });
  }
  if (cells.size === 0) return others;
  for (const [id, changes] of cells) {
    const table = elements.get(id);
    if (!isTable(table)) continue;
    const at = others.findIndex((u) => u.id === id);
    const own = at < 0 ? {} : others[at].changes;
    const now = { ...table, ...own } as TableElement;
    const update = { id, changes: { ...own, ...changeCells(now, changes) } };
    if (at < 0) others.push(update);
    else others[at] = update;
  }
  return others;
}

/** The text with this id: an element, or a cell's words. */
export function textById(
  elements: ReadonlyMap<string, MavisElement>,
  id: string,
): TextElement | null {
  const el = elements.get(id);
  if (el) return el.type === 'text' ? el : null;
  const at = parseCellTextId(id);
  const table = at && elements.get(at.tableId);
  return at && isTable(table) ? cellText(table, at.cell) : null;
}
