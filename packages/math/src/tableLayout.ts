import type { Bounds, MavisElement, TableElement, TableTrack } from '@mavisdraw/types';

/**
 * Tables: where their rows, columns and cells are. Changes people make to
 * them are in tableChanges.ts, and what's in their cells in tableCells.ts.
 */

export const TABLE = {
  /** A new column and row. */
  column: 140,
  row: 44,
  /** The least a column or a row can be made by hand. */
  minColumn: 40,
  minRow: 28,
  /** Between a cell's edge and its words. */
  padX: 10,
  padY: 8,
  lineHeight: 1.25,
  fontSize: 16,
  /** Lines between cells, and the tint behind titles. */
  stroke: '#adb5bd',
  background: '#ffffff',
  header: '#e9ecef',
  /** Behind every other row, when it's striped. */
  stripe: '#f3f5f7',
  /** Rounded corners. */
  corner: 6,
  /** More than this many cells is a spreadsheet, not a diagram. */
  maxCells: 2000,
  maxColumns: 200,
} as const;

export interface CellSpace {
  /** Between a cell's edge and its words. */
  padX: number;
  padY: number;
  /** A new row, and the least one can be made by hand. */
  row: number;
  minRow: number;
}

const COMPACT: CellSpace = { padX: 6, padY: 3, row: 24, minRow: 18 };

/** How much room a table's cells have around their words. */
export const cellSpace = (table: Pick<TableElement, 'compact'>): CellSpace =>
  table.compact ? COMPACT : TABLE;

/** What's shared one by one (by key) in a live room, and undone one by one. */
export const KEYED_FIELDS: ReadonlySet<string> = new Set(['columns', 'rows', 'cells']);

export type Axis = 'row' | 'column';

export interface CellRef {
  row: string;
  column: string;
}

/** What a table is made of. */
export type Grid = Pick<TableElement, 'columns' | 'rows' | 'cells' | 'compact'>;
/** Its rows and columns; with its cells, those merged count as one. */
type Tracks = Pick<Grid, 'rows' | 'columns'> & Partial<Pick<Grid, 'cells'>>;

export const isTable = (el: Pick<MavisElement, 'type'> | null | undefined): el is TableElement =>
  el?.type === 'table';

export const cellKey = (row: string, column: string): string => `${row}:${column}`;

export const trackField = (axis: Axis) => (axis === 'row' ? 'rows' : 'columns');

export interface PlacedTrack {
  id: string;
  /** From the table's top (a row) or left (a column). */
  start: number;
  size: number;
  header: boolean;
}

export interface TableLayout {
  rows: PlacedTrack[];
  columns: PlacedTrack[];
  width: number;
  height: number;
}

export const finiteOr = (n: unknown, fallback: number): number =>
  typeof n === 'number' && Number.isFinite(n) ? n : fallback;

/** Ids in order: by `at`, and by id between two put at the same place at once. */
export function trackOrder(tracks: Record<string, TableTrack> | undefined): string[] {
  const entries = Object.entries(tracks ?? {}).filter(([, t]) => !!t && typeof t === 'object');
  entries.sort(([a, x], [b, y]) => finiteOr(x.at, 0) - finiteOr(y.at, 0) || (a < b ? -1 : 1));
  return entries.map(([id]) => id);
}

function place(tracks: Record<string, TableTrack>, fallback: number): [PlacedTrack[], number] {
  let start = 0;
  const placed = trackOrder(tracks).map((id): PlacedTrack => {
    const size = Math.max(1, finiteOr(tracks[id].size, fallback));
    const track = { id, start, size, header: tracks[id].header === true };
    start += size;
    return track;
  });
  return [placed, start];
}

const layouts = new WeakMap<object, { rows: unknown; columns: unknown; layout: TableLayout }>();

/** A table's rows and columns in order, with where each is. Worked out once per set of them. */
export function tableLayout(table: Pick<Grid, 'rows' | 'columns'>): TableLayout {
  const known = layouts.get(table.columns);
  if (known && known.rows === table.rows) return known.layout;
  const [columns, width] = place(table.columns, TABLE.column);
  const [rows, height] = place(table.rows, TABLE.row);
  const layout = { rows, columns, width, height };
  layouts.set(table.columns, { rows: table.rows, columns: table.columns, layout });
  return layout;
}

/** A table as large as its rows and columns are, however it was put together (a merge, a file). */
export function settledTable<T extends MavisElement>(el: T): T {
  if (!isTable(el)) return el;
  const { width, height } = tableLayout(el);
  if (Math.abs(width - el.width) < 0.01 && Math.abs(height - el.height) < 0.01) return el;
  return { ...el, width, height };
}

// ─── Merged cells ────────────────────────────────────────────────

/** Several cells that are one: the first (top left) has what's in it. */
export interface MergedCell {
  cell: CellRef;
  /** Every row and column it's over, in order. */
  rows: string[];
  columns: string[];
}

const NO_MERGES: ReadonlyMap<string, MergedCell> = new Map();
const merges = new WeakMap<
  object,
  { rows: unknown; columns: unknown; found: ReadonlyMap<string, MergedCell> }
>();

/**
 * A table's merged cells, by the key of every cell they're over. Two people
 * can merge cells that overlap at once: the first in reading order has them.
 */
export function mergedCells(table: Tracks): ReadonlyMap<string, MergedCell> {
  const { cells } = table;
  if (!cells) return NO_MERGES;
  const known = merges.get(cells);
  if (known && known.rows === table.rows && known.columns === table.columns) return known.found;
  const reaching = Object.entries(cells).filter(([, cell]) => typeof cell?.to === 'string');
  const found = reaching.length > 0 ? findMerges(table, reaching) : NO_MERGES;
  merges.set(cells, { rows: table.rows, columns: table.columns, found });
  return found;
}

function findMerges(
  table: Tracks,
  reaching: [string, { to?: string }][],
): ReadonlyMap<string, MergedCell> {
  const layout = tableLayout(table);
  const places = (tracks: PlacedTrack[]) => new Map(tracks.map((t, i) => [t.id, i]));
  const [rowAt, columnAt] = [places(layout.rows), places(layout.columns)];
  const areas = reaching.flatMap(([key, { to }]) => {
    const [row, column] = key.split(':');
    const [lastRow, lastColumn] = to!.split(':');
    const top = rowAt.get(row);
    const left = columnAt.get(column);
    if (top === undefined || left === undefined) return [];
    // (Where it reached to is gone, or before it now: no further than itself)
    const bottom = Math.max(top, rowAt.get(lastRow) ?? top);
    const right = Math.max(left, columnAt.get(lastColumn) ?? left);
    return bottom > top || right > left ? [{ top, left, bottom, right }] : [];
  });
  areas.sort((a, b) => a.top - b.top || a.left - b.left);
  const found = new Map<string, MergedCell>();
  for (const { top, left, bottom, right } of areas) {
    const rows = layout.rows.slice(top, bottom + 1).map((t) => t.id);
    const columns = layout.columns.slice(left, right + 1).map((t) => t.id);
    const keys = rows.flatMap((r) => columns.map((c) => cellKey(r, c)));
    if (keys.some((key) => found.has(key))) continue;
    const merged = { cell: { row: rows[0], column: columns[0] }, rows, columns };
    for (const key of keys) found.set(key, merged);
  }
  return found;
}

/** The cell that has what's in this one: itself, or the first of those it's merged with. */
export const firstCell = (table: Tracks, cell: CellRef): CellRef =>
  mergedCells(table).get(cellKey(cell.row, cell.column))?.cell ?? cell;

/** Whether a cell is another's: merged into one that starts before it. */
export function isCovered(table: Tracks, row: string, column: string): boolean {
  const merged = mergedCells(table).get(cellKey(row, column));
  return !!merged && (merged.cell.row !== row || merged.cell.column !== column);
}

// ─── Where cells are ─────────────────────────────────────────────

/** Where a cell is (with those it's merged with), from the table's corner; null for one that's gone. */
export function cellBox(
  table: Tracks,
  { row, column }: CellRef,
): { x: number; y: number; width: number; height: number } | null {
  const layout = tableLayout(table);
  const merged = mergedCells(table).get(cellKey(row, column));
  const { rows, columns } = merged ?? { rows: [row], columns: [column] };
  const span = (tracks: PlacedTrack[], ids: string[]) => {
    const first = tracks.find((t) => t.id === ids[0]);
    const last = ids.length > 1 ? tracks.find((t) => t.id === ids[ids.length - 1]) : first;
    return first && last && { start: first.start, size: last.start + last.size - first.start };
  };
  const r = span(layout.rows, rows);
  const c = span(layout.columns, columns);
  return r && c ? { x: c.start, y: r.start, width: c.size, height: r.size } : null;
}

const trackAt = (tracks: PlacedTrack[], at: number): PlacedTrack | undefined =>
  tracks.find((t) => at < t.start + t.size) ?? tracks[tracks.length - 1];

/** The cell at a point (from the table's corner); the nearest one from outside. */
export function cellAt(table: Tracks, x: number, y: number): CellRef | null {
  const layout = tableLayout(table);
  const row = trackAt(layout.rows, y);
  const column = trackAt(layout.columns, x);
  return row && column ? firstCell(table, { row: row.id, column: column.id }) : null;
}

/** The line after a row or column that a point is within `reach` of, if any (not the table's edge). */
export function dividerAt(
  table: Tracks,
  x: number,
  y: number,
  reach: number,
): { axis: Axis; id: string } | null {
  const layout = tableLayout(table);
  if (x < 0 || y < 0 || x > layout.width || y > layout.height) return null;
  const near = (tracks: PlacedTrack[], at: number) =>
    tracks.slice(0, -1).find((t) => Math.abs(t.start + t.size - at) <= reach);
  /** (No line runs through a merged cell) */
  const apart = (a: CellRef, b: CellRef) => {
    const merged = mergedCells(table).get(cellKey(a.row, a.column));
    return !merged || merged !== mergedCells(table).get(cellKey(b.row, b.column));
  };
  const next = (tracks: PlacedTrack[], id: string) =>
    tracks[tracks.findIndex((t) => t.id === id) + 1].id;
  const [row, column] = [trackAt(layout.rows, y)!.id, trackAt(layout.columns, x)!.id];
  const across = near(layout.columns, x)?.id;
  if (across && apart({ row, column: across }, { row, column: next(layout.columns, across) })) {
    return { axis: 'column', id: across };
  }
  const down = near(layout.rows, y)?.id;
  return down && apart({ row: down, column }, { row: next(layout.rows, down), column })
    ? { axis: 'row', id: down }
    : null;
}

/** The cell a number of rows and columns away, staying in the table. A merged one is one step. */
export function cellBeside(table: Tracks, from: CellRef, rows: number, columns: number): CellRef {
  const layout = tableLayout(table);
  const merged = mergedCells(table).get(cellKey(from.row, from.column));
  const step = (tracks: PlacedTrack[], id: string, over: string[] | undefined, by: number) => {
    // (On from its far edge)
    const leaving = over && by !== 0 ? over[by < 0 ? 0 : over.length - 1] : id;
    const i = Math.max(
      0,
      tracks.findIndex((t) => t.id === leaving),
    );
    return tracks[Math.min(tracks.length - 1, Math.max(0, i + by))]?.id ?? id;
  };
  return firstCell(table, {
    row: step(layout.rows, from.row, merged?.rows, rows),
    column: step(layout.columns, from.column, merged?.columns, columns),
  });
}

/** The next cell as people write along a table (the one before, going back); null past its end. */
export function nextCell(table: Tracks, from: CellRef, back = false): CellRef | null {
  const { rows, columns } = tableLayout(table);
  const r = rows.findIndex((t) => t.id === from.row);
  const c = columns.findIndex((t) => t.id === from.column);
  if (r < 0 || c < 0) return null;
  const step = back ? -1 : 1;
  const count = rows.length * columns.length;
  for (let at = r * columns.length + c + step; at >= 0 && at < count; at += step) {
    const row = rows[Math.floor(at / columns.length)].id;
    const column = columns[at % columns.length].id;
    if (!isCovered(table, row, column)) return { row, column };
  }
  return null;
}

/**
 * Every row and column from one cell to another, both included, in order,
 * with all of any merged cell that's partly between them.
 */
export function cellRange(
  table: Tracks,
  from: CellRef,
  to: CellRef,
): { rows: string[]; columns: string[] } {
  const range = trackRange(table, from, to);
  const found = mergedCells(table);
  if (found.size === 0) return range;
  let { rows, columns } = range;
  for (;;) {
    const ends = rows.flatMap((r) =>
      columns.flatMap((c) => {
        const merged = found.get(cellKey(r, c));
        return merged ? [merged] : [];
      }),
    );
    const { rows: order, columns: across } = tableLayout(table);
    const wider = (tracks: PlacedTrack[], now: string[], more: string[]) => {
      const all = new Set([...now, ...more]);
      return tracks.filter((t) => all.has(t.id)).map((t) => t.id);
    };
    const next = {
      rows: wider(
        order,
        rows,
        ends.flatMap((m) => m.rows),
      ),
      columns: wider(
        across,
        columns,
        ends.flatMap((m) => m.columns),
      ),
    };
    if (next.rows.length === rows.length && next.columns.length === columns.length) return next;
    ({ rows, columns } = next);
  }
}

/** Every row and column from one cell to another, and no more: whole rows, whatever's merged in them. */
export function trackRange(
  table: Pick<Grid, 'rows' | 'columns'>,
  from: CellRef,
  to: CellRef,
): { rows: string[]; columns: string[] } {
  const layout = tableLayout(table);
  const between = (tracks: PlacedTrack[], a: string, b: string) => {
    const i = tracks.findIndex((t) => t.id === a);
    const j = tracks.findIndex((t) => t.id === b);
    if (i < 0 || j < 0) return tracks.filter((t) => t.id === a || t.id === b).map((t) => t.id);
    return tracks.slice(Math.min(i, j), Math.max(i, j) + 1).map((t) => t.id);
  };
  return {
    rows: between(layout.rows, from.row, to.row),
    columns: between(layout.columns, from.column, to.column),
  };
}

/** What rows and columns (as `cellRange` gives them) take up of a table, from its corner. */
export function rangeBox(
  table: Grid,
  { rows, columns }: { rows: string[]; columns: string[] },
): Bounds | null {
  const layout = tableLayout(table);
  const span = (tracks: PlacedTrack[], ids: string[]) => {
    const first = tracks.find((t) => t.id === ids[0]);
    const last = tracks.find((t) => t.id === ids[ids.length - 1]);
    return first && last && { start: first.start, size: last.start + last.size - first.start };
  };
  const down = span(layout.rows, rows);
  const across = span(layout.columns, columns);
  if (!down || !across) return null;
  return { x: across.start, y: down.start, width: across.size, height: down.size };
}

// ─── What's drawn ────────────────────────────────────────────────

export interface TableLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** Which line it is (or is part of): the same one stays the same as others go. */
  nth: number;
}

/** Whether a table's edge is drawn round it. */
export const hasEdge = (table: Partial<Pick<TableElement, 'lines'>>): boolean =>
  table.lines !== 'none';

/**
 * Something worked out from a table, kept while what it's worked out from
 * (`from`) stays: a table's drawn for every frame that anything on its
 * diagram moves in, itself too.
 */
export function keptByTable<T>(): (table: Tracks, from: readonly unknown[], workOut: () => T) => T {
  const kept = new WeakMap<object, { from: readonly unknown[]; found: T }>();
  return (table, given, workOut) => {
    const from = [table.rows, table.columns, ...given];
    const by = table.cells ?? table.columns;
    const known = kept.get(by);
    if (known?.from.length === from.length && known.from.every((v, i) => v === from[i])) {
      return known.found;
    }
    const found = workOut();
    kept.set(by, { from, found });
    return found;
  };
}
const keptLines = keptByTable<readonly TableLine[]>();

/** The lines between cells that are drawn, not the edge round them: none through a merged cell. */
export function tableLines(
  table: Grid & Partial<Pick<TableElement, 'lines'>>,
): readonly TableLine[] {
  return keptLines(table, [table.lines], () => findLines(table));
}

function findLines(table: Grid & Partial<Pick<TableElement, 'lines'>>): TableLine[] {
  const { rows, columns, width, height } = tableLayout(table);
  const drawn = (axis: 'rows' | 'columns') => ['all', axis].includes(table.lines ?? 'all');
  const found = mergedCells(table);
  const lines: TableLine[] = [];
  /** One line, along `along`, in as many parts as merged cells leave of it. */
  const add = (
    nth: number,
    along: PlacedTrack[],
    length: number,
    crossed: (at: PlacedTrack) => [CellRef, CellRef],
    line: (from: number, to: number) => Omit<TableLine, 'nth'>,
  ) => {
    if (found.size === 0) {
      lines.push({ ...line(0, length), nth });
      return;
    }
    let from: number | null = null;
    for (const track of along) {
      const [before, after] = crossed(track).map((c) => found.get(cellKey(c.row, c.column)));
      if (before && before === after) {
        if (from !== null) lines.push({ ...line(from, track.start), nth });
        from = null;
      } else from ??= track.start;
    }
    if (from !== null) lines.push({ ...line(from, length), nth });
  };
  const [across, down] = [drawn('rows') ? rows : [], drawn('columns') ? columns : []];
  down.slice(1).forEach(({ id, start: x }, i) =>
    add(
      i,
      rows,
      height,
      (row) => [
        { row: row.id, column: columns[i].id },
        { row: row.id, column: id },
      ],
      (y1, y2) => ({ x1: x, y1, x2: x, y2 }),
    ),
  );
  across.slice(1).forEach(({ id, start: y }, i) =>
    add(
      columns.length - 1 + i,
      columns,
      width,
      (column) => [
        { row: rows[i].id, column: column.id },
        { row: id, column: column.id },
      ],
      (x1, x2) => ({ x1, y1: y, x2, y2: y }),
    ),
  );
  return lines;
}
