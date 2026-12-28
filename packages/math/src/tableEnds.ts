import type { TableElement, TrackBinding } from '@mavisdraw/types';
import { cellAt, cellBox, tableLayout, type Axis, type CellRef, type Grid } from './tableLayout.js';
import { tableWords } from './tableCells.js';

/**
 * Where connectors join a table: at one of its rows, on the table's left or
 * right side, or one of its columns, on its top or bottom. An end follows its
 * row or column as others come and go around it, and as it's moved or resized.
 */

export type TableSide = 'top' | 'right' | 'bottom' | 'left';

const acrossRows = (side: TableSide) => side === 'left' || side === 'right';

/** Whether a side is one that a row (or a column) comes to. */
export const isSideOf = (track: Pick<TrackBinding, 'axis'>, side: TableSide): boolean =>
  acrossRows(side) === (track.axis === 'row');

/** The cell a row or column ends with on a side: one merged with others reaches as far as they do. */
function endCell(table: Grid, track: Pick<TrackBinding, 'axis' | 'id'>, side: TableSide): CellRef {
  const { rows, columns } = tableLayout(table);
  const at = side === 'left' || side === 'top' ? 0 : -1;
  return track.axis === 'row'
    ? { row: track.id, column: columns.at(at)?.id ?? '' }
    : { row: rows.at(at)?.id ?? '', column: track.id };
}

/**
 * The spot on a table's side that is at a row or column, 0–1 across its box
 * (what a connector's `anchor` is); null once the row or column is gone.
 */
export function trackAnchor(
  table: Grid,
  track: TrackBinding,
  side: TableSide,
): [number, number] | null {
  const box = cellBox(table, endCell(table, track, side));
  if (!box) return null;
  const { width, height } = tableLayout(table);
  const along = Math.min(1, Math.max(0, track.along));
  return track.axis === 'row'
    ? [side === 'right' ? 1 : 0, (box.y + box.height * along) / height]
    : [(box.x + box.width * along) / width, side === 'bottom' ? 1 : 0];
}

/** The row or column that's at a point of a table's side, `at` along it from the table's corner. */
export function trackAtSide(table: Grid, side: TableSide, at: number): TrackBinding | null {
  const { width, height } = tableLayout(table);
  const cell = acrossRows(side)
    ? cellAt(table, side === 'left' ? 0 : width - 0.01, at)
    : cellAt(table, at, side === 'top' ? 0 : height - 0.01);
  if (!cell) return null;
  const track = acrossRows(side)
    ? { axis: 'row' as const, id: cell.row }
    : { axis: 'column' as const, id: cell.column };
  const box = cellBox(table, endCell(table, track, side));
  if (!box) return null;
  const share = acrossRows(side) ? (at - box.y) / box.height : (at - box.x) / box.width;
  return { ...track, along: Math.min(1, Math.max(0, Math.round(share * 1000) / 1000)) };
}

/**
 * What a connector that comes to a cell from `toward` (both from the table's
 * corner) joins: from beside the table, the cell's row; from above or below,
 * its column. Null for the table as a whole: that's what its title is of,
 * when the title is over all of it.
 */
export function trackTowards(
  table: TableElement,
  cell: CellRef,
  toward: { x: number; y: number } | null,
): TrackBinding | null {
  const { rows, columns, width, height } = tableLayout(table);
  const beside = !toward || toward.x < 0 || toward.x > width;
  const byColumn = !beside && (toward.y < 0 || toward.y > height);
  const box = cellBox(table, cell);
  if (!box || (rows.find((r) => r.id === cell.row)?.header && (!byColumn || box.width >= width))) {
    return null;
  }
  if (byColumn && columns.length === 1) return null;
  return byColumn
    ? { axis: 'column', id: cell.column, along: 0.5 }
    : { axis: 'row', id: cell.row, along: 0.5 };
}

/** Room a connector needs to run between two tables. */
const BETWEEN = 16;

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * The side both ends of a connector between rows (or columns) of two tables
 * are on when there's no way between those: from the right of one to the
 * left of another below it, it would go around both. Where their edges are
 * closest; null when there is a way between.
 */
export function sideOfBoth(a: Box, b: Box, axis: Axis): TableSide | null {
  const reach = (box: Box) =>
    axis === 'row' ? [box.x, box.x + box.width] : [box.y, box.y + box.height];
  const [[a0, a1], [b0, b1]] = [reach(a), reach(b)];
  if (b0 - a1 >= BETWEEN || a0 - b1 >= BETWEEN) return null;
  const low = Math.abs(a0 - b0) < Math.abs(a1 - b1);
  if (axis === 'row') return low ? 'left' : 'right';
  return low ? 'top' : 'bottom';
}

/** Where a row or column is in its table, all the way across it: to light it up. */
export function trackBand(
  table: Grid,
  track: Pick<TrackBinding, 'axis' | 'id'>,
): { x: number; y: number; width: number; height: number } | null {
  const { rows, columns, width, height } = tableLayout(table);
  const found = (track.axis === 'row' ? rows : columns).find((t) => t.id === track.id);
  if (!found) return null;
  return track.axis === 'row'
    ? { x: 0, y: found.start, width, height: found.size }
    : { x: found.start, y: 0, width: found.size, height };
}

/** What a cell says, as it's written in quotes: on one line. */
const quoted = (words: string) => words.replace(/\s+/g, ' ').replace(/"/g, "'").trim();

/**
 * The row of a table that someone means by a name: the one whose first cell
 * says that, or else any other of its cells; failing that, the column of that
 * title. In capitals or not, when nothing is written just so. In the middle
 * of its side. `axis`: one of those only.
 */
export function trackNamed(table: Grid, name: string, axis?: Axis): TrackBinding | null {
  const { rows, columns } = tableLayout(table);
  const said = tableWords(table).map((row) => row.map(quoted));
  const wanted = quoted(name);
  if (!wanted) return null;
  const body = rows.flatMap((row, r) => (row.header ? [] : [{ id: row.id, words: said[r] }]));
  const called = (is: (words: string) => boolean): TrackBinding | null => {
    const row =
      axis === 'column'
        ? undefined
        : (body.find(({ words }) => is(words[0] ?? '')) ??
          body.find(({ words }) => words.some(is)));
    if (row) return { axis: 'row', id: row.id, along: 0.5 };
    const at = axis === 'row' ? -1 : (said[0]?.findIndex(is) ?? -1);
    return at < 0 ? null : { axis: 'column', id: columns[at].id, along: 0.5 };
  };
  const lower = wanted.toLowerCase();
  return called((words) => words === wanted) ?? called((words) => words.toLowerCase() === lower);
}

/**
 * What to call a row or column so that `trackNamed` finds it again; null when
 * nothing in it does. `sure`: which of the two it is will be known.
 */
export function trackName(
  table: Grid,
  track: Pick<TrackBinding, 'axis' | 'id'>,
  sure = false,
): string | null {
  const { rows, columns } = tableLayout(table);
  const words = tableWords(table);
  const at = (track.axis === 'row' ? rows : columns).findIndex((t) => t.id === track.id);
  if (at < 0) return null;
  const names = track.axis === 'row' ? words[at] : words.slice(0, 1).map((row) => row[at]);
  const known = names.map(quoted).filter((name) => {
    const found = trackNamed(table, name, sure ? track.axis : undefined);
    return found?.axis === track.axis && found.id === track.id;
  });
  // (A field is known by its name, not by being a key)
  return known.find((name) => !KEY_MARK.test(name)) ?? known[0] ?? null;
}

/** What marks a row of a database table as a key, rather than naming it. */
export const KEY_MARK = /^(?:[PFU]K\d*[\s,/]*)+$/i;
