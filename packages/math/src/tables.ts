import type {
  FontFamily,
  MavisElement,
  TableCell,
  TableElement,
  TableTrack,
  TextElement,
} from '@mavisdraw/types';

/**
 * Tables: where their rows, columns and cells are, and the changes people
 * make to them. Everything here takes a table and gives back what changes
 * (`TableChange`), so the editor, imports and tests share it. Nothing
 * measures words: a row's height comes from whoever can (the editor's
 * `fitTable`).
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
  /** Rounded corners. */
  corner: 6,
  /** More than this many cells is a spreadsheet, not a diagram. */
  maxCells: 2000,
} as const;

/** What's shared one by one (by key) in a live room, and undone one by one. */
export const KEYED_FIELDS: ReadonlySet<string> = new Set(['columns', 'rows', 'cells']);

export type Axis = 'row' | 'column';

export interface CellRef {
  row: string;
  column: string;
}

export type TableChange = Partial<
  Pick<TableElement, 'columns' | 'rows' | 'cells' | 'width' | 'height'>
>;

type Grid = Pick<TableElement, 'columns' | 'rows' | 'cells'>;

export const isTable = (el: Pick<MavisElement, 'type'> | null | undefined): el is TableElement =>
  el?.type === 'table';

export const cellKey = (row: string, column: string): string => `${row}:${column}`;

const fieldOf = (axis: Axis) => (axis === 'row' ? 'rows' : 'columns');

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

const finite = (n: unknown, fallback: number): number =>
  typeof n === 'number' && Number.isFinite(n) ? n : fallback;

/** Ids in order: by `at`, and by id between two put at the same place at once. */
function ordered(tracks: Record<string, TableTrack> | undefined): string[] {
  const entries = Object.entries(tracks ?? {}).filter(([, t]) => !!t && typeof t === 'object');
  entries.sort(([a, x], [b, y]) => finite(x.at, 0) - finite(y.at, 0) || (a < b ? -1 : 1));
  return entries.map(([id]) => id);
}

function place(tracks: Record<string, TableTrack>, fallback: number): [PlacedTrack[], number] {
  let start = 0;
  const placed = ordered(tracks).map((id): PlacedTrack => {
    const size = Math.max(1, finite(tracks[id].size, fallback));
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

/** Where a cell is, from the table's top left corner; null for one that's gone. */
export function cellBox(
  table: Pick<Grid, 'rows' | 'columns'>,
  { row, column }: CellRef,
): { x: number; y: number; width: number; height: number } | null {
  const layout = tableLayout(table);
  const r = layout.rows.find((t) => t.id === row);
  const c = layout.columns.find((t) => t.id === column);
  return r && c ? { x: c.start, y: r.start, width: c.size, height: r.size } : null;
}

const trackAt = (tracks: PlacedTrack[], at: number): PlacedTrack | undefined =>
  tracks.find((t) => at < t.start + t.size) ?? tracks[tracks.length - 1];

/** The cell at a point (from the table's corner); the nearest one from outside. */
export function cellAt(
  table: Pick<Grid, 'rows' | 'columns'>,
  x: number,
  y: number,
): CellRef | null {
  const layout = tableLayout(table);
  const row = trackAt(layout.rows, y);
  const column = trackAt(layout.columns, x);
  return row && column ? { row: row.id, column: column.id } : null;
}

/** The line after a row or column that a point is within `reach` of, if any (not the table's edge). */
export function dividerAt(
  table: Pick<Grid, 'rows' | 'columns'>,
  x: number,
  y: number,
  reach: number,
): { axis: Axis; id: string } | null {
  const layout = tableLayout(table);
  if (x < 0 || y < 0 || x > layout.width || y > layout.height) return null;
  const near = (tracks: PlacedTrack[], at: number) =>
    tracks.slice(0, -1).find((t) => Math.abs(t.start + t.size - at) <= reach);
  const column = near(layout.columns, x);
  if (column) return { axis: 'column', id: column.id };
  const row = near(layout.rows, y);
  return row ? { axis: 'row', id: row.id } : null;
}

/** The cell a number of rows and columns away, staying in the table. */
export function cellBeside(
  table: Pick<Grid, 'rows' | 'columns'>,
  from: CellRef,
  rows: number,
  columns: number,
): CellRef {
  const layout = tableLayout(table);
  const step = (tracks: PlacedTrack[], id: string, by: number) => {
    const i = Math.max(
      0,
      tracks.findIndex((t) => t.id === id),
    );
    return tracks[Math.min(tracks.length - 1, Math.max(0, i + by))]?.id ?? id;
  };
  return {
    row: step(layout.rows, from.row, rows),
    column: step(layout.columns, from.column, columns),
  };
}

/** The next cell as people write along a table (the one before, going back); null past its end. */
export function nextCell(
  table: Pick<Grid, 'rows' | 'columns'>,
  from: CellRef,
  back = false,
): CellRef | null {
  const { rows, columns } = tableLayout(table);
  const r = rows.findIndex((t) => t.id === from.row);
  const c = columns.findIndex((t) => t.id === from.column);
  if (r < 0 || c < 0) return null;
  const at = r * columns.length + c + (back ? -1 : 1);
  if (at < 0 || at >= rows.length * columns.length) return null;
  return { row: rows[Math.floor(at / columns.length)].id, column: columns[at % columns.length].id };
}

/** Every row and column from one cell to another, both included, in order. */
export function cellRange(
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

// ─── Making and changing one ─────────────────────────────────────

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
  const columnCount = count(size.columns, 200);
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
function renumbered(tracks: Record<string, TableTrack>, ids: string[]): Record<string, TableTrack> {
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
  const field = fieldOf(axis);
  let tracks = table[field];
  const order = ordered(tracks);
  const at = Math.min(order.length, Math.max(0, index));
  let places = placesAt(
    order.map((id) => finite(tracks[id].at, 0)),
    at,
    ids.length,
  );
  if (!places) {
    tracks = renumbered(tracks, order);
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
  const plainSize = axis === 'row' ? TABLE.row : TABLE.column;
  // A row is as high as the height set for it, not as that one's words made it
  const size = axis === 'row' ? (model?.min ?? plainSize) : (model?.size ?? plainSize);
  const added: Record<string, TableTrack> = {};
  ids.forEach((id, i) => {
    added[id] = { at: places[i], size, ...(axis === 'row' ? { min: size } : {}) };
  });
  const next: Grid = { ...table, [field]: { ...tracks, ...added } };
  const looks: Record<string, Partial<TableCell>> = {};
  if (model && !model.header) {
    for (const other of ordered(axis === 'row' ? table.columns : table.rows)) {
      const keyFor = (id: string) => (axis === 'row' ? cellKey(id, other) : cellKey(other, id));
      const cell = table.cells?.[keyFor(like)];
      if (!cell) continue;
      const { text: _text, runs: _runs, ...look } = cell;
      for (const id of ids) looks[keyFor(id)] = { ...look };
    }
  }
  return sized(table, { [field]: next[field], ...changeCells(next, looks) });
}

/** Without these rows or columns; null when none would be left. */
export function removeTracks(table: Grid, axis: Axis, ids: readonly string[]): TableChange | null {
  const field = fieldOf(axis);
  const gone = new Set(ids);
  const left = Object.fromEntries(Object.entries(table[field]).filter(([id]) => !gone.has(id)));
  if (Object.keys(left).length === 0) return null;
  const next = { ...table, [field]: left };
  return sized(table, { [field]: left, ...changeCells(next, {}) });
}

/** Put rows or columns before the one now at `index`, in the order they have. */
export function moveTracks(
  table: Grid,
  axis: Axis,
  ids: readonly string[],
  index: number,
): TableChange | null {
  const field = fieldOf(axis);
  const order = ordered(table[field]);
  const moving = order.filter((id) => ids.includes(id));
  const before = order.slice(0, index).filter((id) => !ids.includes(id));
  const after = order.slice(index).filter((id) => !ids.includes(id));
  const next = [...before, ...moving, ...after];
  if (moving.length === 0 || next.every((id, i) => id === order[i])) return null;
  // Only the moved ones change, so someone else's change to the others stays
  const staying = [...before, ...after];
  const places = placesAt(
    staying.map((id) => finite(table[field][id].at, 0)),
    before.length,
    moving.length,
  );
  if (!places) return { [field]: renumbered(table[field], next) };
  const tracks = { ...table[field] };
  moving.forEach((id, i) => (tracks[id] = { ...tracks[id], at: places[i] }));
  return { [field]: tracks };
}

/** Make rows or columns a size (a row, at least it). */
export function resizeTracks(
  table: Grid,
  axis: Axis,
  ids: readonly string[],
  size: number,
): TableChange {
  const field = fieldOf(axis);
  const to = Math.max(axis === 'row' ? TABLE.minRow : TABLE.minColumn, size);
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
    const tracks = table[fieldOf(axis)];
    if (!Number.isFinite(factor) || Math.abs(factor - 1) < 1e-9) return tracks;
    return Object.fromEntries(
      Object.entries(tracks).map(([id, t]) => {
        const size = Math.max(least, finite(t.size, least) * factor);
        return [id, { ...t, size, ...(axis === 'row' ? { min: size } : {}) }];
      }),
    );
  };
  return sized(table, {
    columns: scaled('column', width / layout.width, TABLE.minColumn),
    rows: scaled('row', height / layout.height, TABLE.minRow),
  });
}

/** Whether the first row (or column) has titles. */
export function hasHeader(table: Pick<Grid, 'rows' | 'columns'>, axis: Axis): boolean {
  const layout = tableLayout(table);
  return (axis === 'row' ? layout.rows : layout.columns)[0]?.header === true;
}

/** Titles in the first row (or column), or none. */
export function setHeader(table: Grid, axis: Axis, on: boolean): TableChange {
  const field = fieldOf(axis);
  const [first] = ordered(table[field]);
  return {
    [field]: Object.fromEntries(
      Object.entries(table[field]).map(([id, track]) => {
        const { header: _header, ...plain } = track;
        return [id, on && id === first ? { ...plain, header: true } : plain];
      }),
    ),
  };
}

// ─── Its words ───────────────────────────────────────────────────

/**
 * The id of a cell's text, for what works on texts (fonts, bold, the text
 * editor): the table's, then the cell. No element has a "#" in its id.
 */
export const cellTextId = (tableId: string, { row, column }: CellRef): string =>
  `${tableId}#${cellKey(row, column)}`;

export function parseCellTextId(id: string): { tableId: string; cell: CellRef } | null {
  const hash = id.indexOf('#');
  if (hash < 0) return null;
  const [row, column] = id.slice(hash + 1).split(':');
  return row && column ? { tableId: id.slice(0, hash), cell: { row, column } } : null;
}

const cellTexts = new WeakMap<TableElement, Map<string, TextElement>>();

/**
 * A cell's words as the text element they'd be: where they are on the
 * diagram, how they're written, and what's written. So everything that
 * measures, draws or formats a text does the same with a cell.
 */
export function cellText(table: TableElement, cell: CellRef): TextElement | null {
  const id = cellTextId(table.id, cell);
  let known = cellTexts.get(table);
  if (!known) cellTexts.set(table, (known = new Map()));
  const made = known.get(id);
  if (made) return made;
  const box = cellBox(table, cell);
  if (!box) return null;
  const content: Partial<TableCell> = table.cells?.[cellKey(cell.row, cell.column)] ?? {};
  const text: TextElement = {
    id,
    type: 'text',
    diagramId: table.diagramId,
    x: table.x + box.x + TABLE.padX,
    y: table.y + box.y + TABLE.padY,
    width: Math.max(1, box.width - 2 * TABLE.padX),
    height: Math.max(1, box.height - 2 * TABLE.padY),
    angle: 0,
    opacity: table.opacity,
    strokeColor: content.strokeColor ?? '#1e1e1e',
    backgroundColor: content.backgroundColor ?? 'transparent',
    fillStyle: 'none',
    strokeWidth: 0,
    strokeStyle: 'solid',
    roughness: 0,
    seed: table.seed,
    renderMode: table.renderMode,
    layerId: table.layerId,
    groupIds: [],
    isLocked: table.isLocked,
    isDeleted: table.isDeleted,
    boundElements: [],
    version: table.version,
    updatedAt: table.updatedAt,
    text: typeof content.text === 'string' ? content.text : '',
    ...(content.runs ? { runs: content.runs } : {}),
    fontSize: finite(content.fontSize ?? table.fontSize, TABLE.fontSize),
    fontFamily: (content.fontFamily ?? table.fontFamily ?? 'sans-serif') as FontFamily,
    textAlign: content.textAlign ?? 'left',
    verticalAlign: content.verticalAlign ?? 'middle',
    containerId: table.id,
    lineHeight: TABLE.lineHeight,
    autoResize: false,
  };
  known.set(id, text);
  return text;
}

/** What a change to a cell's text (see `cellText`) changes in the cell. */
export function cellChange(change: Partial<TextElement>): Partial<TableCell> {
  const out: Partial<TableCell> = {};
  const keep = [
    'text',
    'runs',
    'strokeColor',
    'backgroundColor',
    'fontSize',
    'fontFamily',
    'textAlign',
    'verticalAlign',
  ] as const;
  for (const key of keep) if (key in change) Object.assign(out, { [key]: change[key] });
  // No colour of its own: the table's shows
  if (out.backgroundColor === 'transparent') out.backgroundColor = undefined;
  return out;
}

/** The cells with words in them, row by row: what search, links and exports read. */
export function writtenCells(table: TableElement): { cell: CellRef; text: TextElement }[] {
  const { rows, columns } = tableLayout(table);
  return rows.flatMap(({ id: row }) =>
    columns.flatMap(({ id: column }) => {
      const text = table.cells?.[cellKey(row, column)]?.text
        ? cellText(table, { row, column })
        : null;
      return text?.text.trim() ? [{ cell: { row, column }, text }] : [];
    }),
  );
}

/** Its words, row by row: '' where a cell is empty. */
export function tableWords(table: Pick<TableElement, 'rows' | 'columns' | 'cells'>): string[][] {
  const { rows, columns } = tableLayout(table);
  return rows.map((r) =>
    columns.map((c) => {
      const text = table.cells?.[cellKey(r.id, c.id)]?.text;
      return typeof text === 'string' ? text : '';
    }),
  );
}

/** What people call a table: its titles (or its first row), on one line. Null when they say nothing. */
export function tableName(table: Pick<TableElement, 'rows' | 'columns' | 'cells'>): string | null {
  const titles = (tableWords(table)[0] ?? []).map((w) => w.replace(/\s+/g, ' ').trim());
  return titles.filter(Boolean).join(' · ') || null;
}

/** The colour behind a cell: its own, the tint of titles, or the table's. */
export function cellFill(table: TableElement, cell: CellRef): string {
  const own = table.cells?.[cellKey(cell.row, cell.column)]?.backgroundColor;
  if (own) return own;
  const titles = table.rows[cell.row]?.header || table.columns[cell.column]?.header;
  return titles ? titleFill(table.backgroundColor) : table.backgroundColor;
}

/** Titles stand out from the rest: grey on white, a deeper shade of a coloured table. */
function titleFill(background: string): string {
  if (!/^#[0-9a-f]{6}$/i.test(background) || /^#f{6}$/i.test(background)) return TABLE.header;
  const n = parseInt(background.slice(1), 16);
  const shade = [16, 8, 0].map((bits) => Math.round(((n >> bits) & 255) * 0.88));
  return `#${shade.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}
