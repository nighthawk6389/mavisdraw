import type { LinearElement, MavisElement, TableElement } from '@mavisdraw/types';
import { boxAround, boxOf, contentsOf, turnedBack, withContents, type Box } from './contents.js';
import { rotate } from './point.js';
import {
  cellAt,
  cellBox,
  cellKey,
  firstCell,
  isTable,
  mergedCells,
  tableLayout,
  trackField,
  type Axis,
  type CellRef,
  type PlacedTrack,
} from './tableLayout.js';
import { resizeTracks } from './tableChanges.js';

/**
 * Shapes in a table's cells. Each stays where it is in its cell as rows and
 * columns come, go, move and change size around it; a cell is never made too
 * small for what's in it, and one a shape is dropped in grows to hold it.
 */

/** A shape (or a whole group) in a cell. */
export interface CellShape {
  elements: MavisElement[];
  cell: CellRef;
  /** From the cell's corner, on the table's own page (as if it weren't turned). */
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Room left round a shape in a cell that grew for it. */
export const CELL_ROOM = 8;
const ROOM = CELL_ROOM;

const isConnector = (el: MavisElement): el is LinearElement =>
  el.type === 'arrow' || el.type === 'line';

const boxOfAll = (elements: MavisElement[]): Box => elements.map(boxOf).reduce(boxAround);

/** Where a box is in the table: the cell its middle is in, and how far from that one's corner. */
function placeIn(table: TableElement, box: Box): Omit<CellShape, 'elements'> | null {
  const [width, height] = [box.x1 - box.x0, box.y1 - box.y0];
  const [cx, cy] = turnedBack(table, (box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2);
  const cell = cellAt(table, cx - table.x, cy - table.y);
  const at = cell && cellBox(table, cell);
  if (!at) return null;
  const x = cx - width / 2 - table.x - at.x;
  const y = cy - height / 2 - table.y - at.y;
  return { cell, x, y, width, height };
}

/** What's in a table's cells: shapes, whole groups, and lines that join nothing. */
export function shapesInCells(table: TableElement, elements: Iterable<MavisElement>): CellShape[] {
  const units = new Map<string, MavisElement[]>();
  for (const el of contentsOf(table, elements)) {
    const group = el.groupIds?.[0];
    const joined = isConnector(el) && (el.startBinding || el.endBinding);
    if (joined && !group) continue;
    const key = group && !table.groupIds?.includes(group) ? `group:${group}` : el.id;
    units.set(key, [...(units.get(key) ?? []), el]);
  }
  return Array.from(units.values()).flatMap((unit) => {
    const at = placeIn(table, boxOfAll(unit));
    return at ? [{ elements: unit, ...at }] : [];
  });
}

/** These elements, and what's in the cells of the tables among them: what goes when they're deleted. */
export const withCellShapes = (
  elements: Map<string, MavisElement>,
  ids: readonly string[],
): string[] => {
  const tables = ids.filter((id) => isTable(elements.get(id)));
  return Array.from(new Set([...ids, ...withContents(elements, tables)]));
};

/** What's in the cells of some rows (or columns), all of whose cells go with them. */
export function shapesInTracks(
  table: TableElement,
  elements: Iterable<MavisElement>,
  axis: Axis,
  ids: readonly string[],
): MavisElement[] {
  const gone = new Set(ids);
  return shapesInCells(table, elements).flatMap(({ elements: unit, cell }) => {
    const merged = mergedCells(table).get(cellKey(cell.row, cell.column));
    const over = (axis === 'row' ? merged?.rows : merged?.columns) ?? [cell[axis]];
    return over.every((id) => gone.has(id)) ? unit : [];
  });
}

/** The least each cell can be, from its corner, for what's in it (by the cell's key). */
export function roomNeeded(
  table: TableElement,
  shapes: readonly CellShape[],
): Map<string, { width: number; height: number }> {
  const needed = new Map<string, { width: number; height: number }>();
  for (const { cell, x, y, width, height } of shapes) {
    const at = cellBox(table, cell)!;
    // One that sticks out keeps its middle in the cell: it's in it by that
    const upTo = (from: number, size: number, room: number) =>
      from > -0.5 && from + size < room + 0.5 ? from + size : from + size / 2 + 1;
    const key = cellKey(cell.row, cell.column);
    const known = needed.get(key);
    needed.set(key, {
      width: Math.max(known?.width ?? 0, upTo(x, width, at.width)),
      height: Math.max(known?.height ?? 0, upTo(y, height, at.height)),
    });
  }
  return needed;
}

/**
 * How far what's in a table's cells goes when the table changes: each stays
 * as far from the corner of its cell as it was. What was in a row or column
 * that's gone stays put.
 */
export function movedWithCells(
  before: TableElement,
  after: TableElement,
  shapes: readonly CellShape[],
): Map<string, { dx: number; dy: number }> {
  const moves = new Map<string, { dx: number; dy: number }>();
  const tracks = tableLayout(after);
  const middle = (table: TableElement, x: number, y: number) => {
    const centre = { x: table.x + table.width / 2, y: table.y + table.height / 2 };
    return rotate({ x: table.x + x, y: table.y + y }, centre, table.angle ?? 0);
  };
  for (const { elements, cell, x, y, width, height } of shapes) {
    const from = cellBox(before, cell);
    // (Its own row and column, though the cell may be merged into another now;
    // a merged one whose first is gone goes on from the next)
    const merged = mergedCells(before).get(cellKey(cell.row, cell.column));
    const first = (of: PlacedTrack[], over: string[]) =>
      over.map((id) => of.find((t) => t.id === id)).find((t) => !!t);
    const row = first(tracks.rows, merged?.rows ?? [cell.row]);
    const column = first(tracks.columns, merged?.columns ?? [cell.column]);
    if (!from || !row || !column) continue;
    const was = middle(before, from.x + x + width / 2, from.y + y + height / 2);
    const now = middle(after, column.start + x + width / 2, row.start + y + height / 2);
    const [dx, dy] = [now.x - was.x, now.y - was.y];
    if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) continue;
    for (const el of elements) moves.set(el.id, { dx, dy });
  }
  return moves;
}

/**
 * Whether a shape goes in the cell it's put on. One that's drawn round
 * several (nothing in it, all of another cell inside it) is over them.
 */
export function sitsInCell(table: TableElement, elements: readonly MavisElement[]): boolean {
  const see = elements.every(
    (el) => el.type !== 'text' && (el.fillStyle === 'none' || el.backgroundColor === 'transparent'),
  );
  if (!see) return true;
  const box = boxOfAll([...elements]);
  const at = placeIn(table, box);
  if (!at) return false;
  const own = cellBox(table, at.cell)!;
  const [left, top] = [own.x + at.x, own.y + at.y];
  const { rows, columns } = tableLayout(table);
  const within = (start: number, size: number, from: number, length: number) =>
    start >= from && start + size <= from + length;
  const round = (n: { start: number; size: number }[], from: number, length: number) =>
    n.filter((t) => within(t.start, t.size, from, length)).length;
  return round(rows, top, at.height) * round(columns, left, at.width) < 2;
}

/** The table with a cell at least this large (a merged one's last row and column get what it lacks). */
export function withCellSize(
  table: TableElement,
  cell: CellRef,
  size: { width: number; height: number },
): TableElement {
  const at = cellBox(table, cell);
  if (!at) return table;
  const merged = mergedCells(table).get(cellKey(cell.row, cell.column));
  const layout = tableLayout(table);
  let grown = table;
  const grow = (axis: Axis, ids: string[], lacks: number) => {
    if (lacks <= 0) return;
    const last = ids[ids.length - 1];
    const track = layout[trackField(axis)].find((t) => t.id === last)!;
    const to = Math.ceil(track.size + lacks);
    grown = { ...grown, ...resizeTracks(grown, axis, [last], to) } as TableElement;
  };
  grow('column', merged?.columns ?? [cell.column], size.width - at.width);
  grow('row', merged?.rows ?? [cell.row], size.height - at.height);
  return grown;
}

/**
 * A shape put in the cell its middle is in: the table with that cell large
 * enough, and how far the shape goes to be inside it. Null when it's in it
 * already.
 */
export function settledIn(
  table: TableElement,
  elements: readonly MavisElement[],
): { table: TableElement; dx: number; dy: number } | null {
  const shape = placeIn(table, boxOfAll([...elements]));
  if (!shape) return null;
  const { cell, x, y, width, height } = shape;
  const at = cellBox(table, cell)!;
  const fits = (from: number, size: number, room: number) =>
    from >= -0.5 && from + size <= room + 0.5;
  if (fits(x, width, at.width) && fits(y, height, at.height)) return null;

  const grown = withCellSize(table, cell, { width: width + 2 * ROOM, height: height + 2 * ROOM });

  // As near where it was put as leaves room round it
  const inside = (from: number, size: number, was: number, room: number) =>
    fits(from, size, was)
      ? from
      : Math.min(Math.max(from, ROOM), Math.max(ROOM, room - size - ROOM));
  const now = cellBox(grown, cell)!;
  const [toX, toY] = [
    inside(x, width, at.width, now.width),
    inside(y, height, at.height, now.height),
  ];
  const turned = rotate({ x: toX - x, y: toY - y }, { x: 0, y: 0 }, table.angle ?? 0);
  return { table: grown, dx: turned.x, dy: turned.y };
}

/** The cell a shape is over, if it's over the table (not only near it). */
export function cellUnder(table: TableElement, x: number, y: number): CellRef | null {
  const [px, py] = turnedBack(table, x, y);
  const [left, top] = [px - table.x, py - table.y];
  if (left < 0 || top < 0 || left > table.width || top > table.height) return null;
  const cell = cellAt(table, left, top);
  return cell && firstCell(table, cell);
}
