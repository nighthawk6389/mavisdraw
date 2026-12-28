import type {
  ConnectorBinding,
  MavisElement,
  TableCell,
  TableElement,
  TableLines,
  TableTrack,
} from '@mavisdraw/types';
import {
  cellBox,
  cellFill,
  cellKey,
  cellText,
  firstCell,
  fromCorner,
  heldAt,
  isCovered,
  isTable,
  mergeAreas,
  mergedCells,
  placedOn,
  shapesInCells,
  TABLE,
  tableLayout,
  textRuns,
  type CellRef,
} from '@mavisdraw/math';
import { readLabelHtml } from '../html';
import type { DrawioCell } from './types';
import { parseDrawioStyle } from './mapping';

/**
 * draw.io's tables: a `shape=table` holding a `shape=tableRow` for each row,
 * which holds a cell for each column. A title along the top (an entity's
 * name) is on the table itself. Turned, each of its parts is turned as much,
 * and has moved about the middle of what it's in.
 */

/** What a page's tables are made of: their cells, row by row, and which cells those are. */
export interface DrawioTable {
  table: DrawioCell;
  rows: { row: DrawioCell; cells: DrawioCell[] }[];
  /** How far round it is, its rows with it (radians). */
  angle: number;
}

const shapeOf = (cell: DrawioCell) => parseDrawioStyle(cell.style).get('shape');
const turnOf = (cell: DrawioCell) =>
  ((parseFloat(parseDrawioStyle(cell.style).get('rotation') ?? '') || 0) * Math.PI) / 180;

/** Where the corner of a table's row or cell is from the table's own, as if neither were turned. */
function cornerIn({ table, angle }: Pick<DrawioTable, 'table' | 'angle'>, part: DrawioCell) {
  const [whole, own] = [table.geometry, part.geometry];
  if (!whole || !own) return { x: 0, y: 0 };
  const middle = { x: own.x + own.width / 2, y: own.y + own.height / 2 };
  const at = fromCorner({ ...whole, angle }, middle);
  return { x: at.x - own.width / 2, y: at.y - own.height / 2 };
}

/**
 * The tables on a page, by the id of the table's cell. Not one with names on
 * its rows (a flowchart across departments): that's a drawing in lanes.
 */
export function drawioTables(cells: readonly DrawioCell[]): Map<string, DrawioTable> {
  const inside = new Map<string, DrawioCell[]>();
  for (const cell of cells) {
    if (cell.vertex) inside.set(cell.parent, [...(inside.get(cell.parent) ?? []), cell]);
  }
  const found = new Map<string, DrawioTable>();
  for (const table of cells) {
    if (!table.vertex || shapeOf(table) !== 'table') continue;
    const parts = (inside.get(table.id) ?? []).filter((row) => shapeOf(row) === 'tableRow');
    // (One turned without its rows has only its edge turned)
    const angle = parts.length > 0 ? turnOf(parts[0]) : 0;
    const along = (side: 'x' | 'y', of: DrawioCell[]) => {
      const at = new Map(of.map((part) => [part, cornerIn({ table, angle }, part)[side]]));
      return [...of].sort((a, b) => at.get(a)! - at.get(b)!);
    };
    const rows = along('y', parts).map((row) => ({
      row,
      cells: along('x', inside.get(row.id) ?? []),
    }));
    const lanes = rows.some(({ row }) => readLabelHtml(row.value).text.trim() !== '');
    if (rows.length === 0 || rows[0].cells.length === 0 || lanes) continue;
    found.set(table.id, { table, rows, angle });
  }
  return found;
}

/** Which row, and column, of the table read from a page each of its cells is (a row is in no one column). */
export function partCells({
  table,
  rows,
}: DrawioTable): Map<string, { row: string; column?: string }> {
  const above = readLabelHtml(table.value).text.trim() !== '' ? 1 : 0;
  const found = new Map<string, { row: string; column?: string }>();
  rows.forEach(({ row, cells }, r) => {
    const id = rowId(r + above);
    found.set(row.id, { row: id });
    cells.forEach((cell, c) => found.set(cell.id, { row: id, column: columnId(c) }));
  });
  return found;
}

/**
 * The cell of a table's file that a connector at one of its rows or columns
 * is joined to, and the spot on it (0–1 across): the row's own, or for a
 * column (which has none) and a merged cell, the one at the table's side.
 */
export function partAt(
  table: TableElement,
  { track, anchor }: ConnectorBinding,
): { id: string; at: [number, number] } | null {
  if (!track || !anchor) return null;
  const { rows, columns } = tableLayout(table);
  const [x, y] = anchor;
  if (track.axis === 'column') {
    const row = rows.at(y < 0.5 ? 0 : -1);
    if (!row || !table.columns[track.id]) return null;
    const cell = firstCell(table, { row: row.id, column: track.id });
    return { id: cellId(table, cell), at: [track.along, y] };
  }
  const column = columns.at(x < 0.5 ? 0 : -1);
  if (!column || !table.rows[track.id]) return null;
  const cell = firstCell(table, { row: track.id, column: column.id });
  const merged = mergedCells(table).get(cellKey(track.id, column.id));
  return merged && merged.rows.length > 1
    ? { id: cellId(table, cell), at: [x, track.along] }
    : { id: `${table.id}-${track.id}`, at: [x, track.along] };
}

/** Where on a table's box a spot on one of its rows or cells is (each 0–1 across). */
export function spotOnTable(
  found: DrawioTable,
  part: DrawioCell,
  [x, y]: readonly [number, number],
): [number, number] {
  const whole = found.table.geometry;
  const own = part.geometry;
  if (!whole || !own) return [x, y];
  const within = (n: number) => Math.min(1, Math.max(0, Math.round(n * 10000) / 10000));
  const corner = cornerIn(found, part);
  return [
    within((corner.x + own.width * x) / (whole.width || 1)),
    within((corner.y + own.height * y) / (whole.height || 1)),
  ];
}

const columnId = (i: number) => `c${i}`;
export const rowId = (i: number) => `r${i}`;

type Look = Partial<Omit<TableCell, 'text' | 'runs'>>;

export interface ReadCell extends TableCell {
  /** Its own colour, or null for none. */
  fill: string | null;
}

/** A cell as it's put in our table: `over` how many rows and columns, when it's merged. */
export type LineCell = ReadCell & { over?: [number, number] };

/** A table's rows as they're read, and how wide its columns are. */
export interface ReadLines {
  widths: number[];
  /** As many cells as there are columns. `titles`: known to be some, however they look. */
  lines: { height: number; cells: LineCell[]; titles?: boolean }[];
  angle: number;
}

type TableBase = Omit<
  TableElement,
  'type' | 'rows' | 'columns' | 'cells' | 'fontSize' | 'fontFamily'
>;

const hex = (color: string | undefined) =>
  color && /^#[0-9a-f]{6}$/i.test(color) ? color : undefined;

/**
 * A table's lines and colours. One with a title along its top has its own
 * colour behind that, and another behind the rest.
 */
export function drawioTableLook({ table, rows }: Pick<DrawioTable, 'table' | 'rows'>) {
  const style = parseDrawioStyle(table.style);
  const titled = readLabelHtml(table.value).text.trim() !== '';
  const fill = style.get(titled ? 'swimlaneFillColor' : 'fillColor');
  const inner = parseDrawioStyle(rows[0].cells[0].style).get('strokeColor');
  const none = style.get('strokeColor') === 'none' && !hex(inner);
  const lines = none ? 'none' : linesDrawn(style, rows);
  return {
    strokeColor: hex(style.get('strokeColor')) ?? hex(inner) ?? (none ? TABLE.stroke : '#000000'),
    strokeWidth: parseFloat(style.get('strokeWidth') ?? '') || 1,
    ...(lines !== 'all' ? { lines } : {}),
    // (draw.io's own colour for one that doesn't say is white)
    backgroundColor: hex(fill) ?? (fill === 'none' && !titled ? 'transparent' : '#ffffff'),
    fillStyle: fill === 'none' && !titled ? ('none' as const) : ('solid' as const),
  };
}

/** Which lines between its cells a table has: its own, or those most of its cells draw. */
function linesDrawn(style: Map<string, string>, rows: DrawioTable['rows']): TableLines {
  const cells = rows.flatMap((row) => row.cells.map((cell) => parseDrawioStyle(cell.style)));
  const drawn = (own: string, side: string) =>
    style.get(own) !== '0' ||
    cells.filter((cell) => cell.get(side) === '1').length > cells.length / 3;
  const [across, down] = [drawn('rowLines', 'bottom'), drawn('columnLines', 'right')];
  if (across) return down ? 'all' : 'rows';
  return down ? 'columns' : 'outline';
}

/** A draw.io table as one of ours. `read` says what a cell says and how it looks. */
export function readDrawioTable(
  { table, rows, angle }: DrawioTable,
  base: TableBase,
  read: (cell: DrawioCell) => ReadCell,
): TableElement {
  // (A row can have more cells than the first: later rows of a table edited by hand)
  const columnCount = Math.max(...rows.map((r) => r.cells.length));
  const spans = (cell: DrawioCell): [number, number] => {
    const style = parseDrawioStyle(cell.style);
    const span = (key: string) => Math.max(1, parseInt(style.get(key) ?? '1', 10) || 1);
    return [span('rowspan'), span('colspan')];
  };
  // How wide each is on its own: a merged cell is as wide as all it's over
  const widths = Array.from({ length: columnCount }, (_, i) => {
    const own = rows.flatMap(({ cells }) => {
      const cell = cells[i];
      if (!cell) return [];
      return cell.geometry?.own?.width ?? (spans(cell)[1] === 1 ? cell.geometry?.width : 0) ?? 0;
    });
    return own.find((w) => w > 0) ?? TABLE.column;
  });
  const blank: ReadCell = { text: '', fill: null };
  const lines: ReadLines['lines'] = rows.map(({ row, cells }) => {
    // (A cell with no colour shows its row's)
    const behind = hex(parseDrawioStyle(row.style).get('fillColor')) ?? null;
    const own = cells.map((cell): LineCell => {
      const said = read(cell);
      const over = spans(cell);
      const merged = over[0] * over[1] > 1 ? { over } : {};
      return { ...said, fill: said.fill ?? behind, ...merged };
    });
    return {
      height: row.geometry?.height || TABLE.row,
      cells: [...own, ...widths.slice(own.length).map(() => blank)],
    };
  });
  // Its title, along the top: a row of its own, all of it one cell
  const title = read(table);
  if (title.text.trim() !== '') {
    const fill = hex(parseDrawioStyle(table.style).get('fillColor')) ?? null;
    const height = Number(parseDrawioStyle(table.style).get('startSize')) || TABLE.row;
    lines.unshift({
      height,
      titles: true,
      cells: widths.map((_, i): LineCell =>
        i === 0
          ? { ...title, fill, ...(columnCount > 1 ? { over: [1, columnCount] } : {}) }
          : blank,
      ),
    });
  }
  return tableOfLines({ widths, lines, angle }, base);
}

/**
 * A table of these rows. Which of them are titles is seen from how they look,
 * as is whether every other one is on a tint.
 */
export function tableOfLines({ widths, lines, angle }: ReadLines, base: TableBase): TableElement {
  const columnCount = widths.length;
  // What a merged cell is over is only it (draw.io keeps what those said before)
  lines.forEach((line, r) =>
    line.cells.forEach(({ over: [down, across] = [1, 1], fill }, c) => {
      for (let i = r; i < Math.min(lines.length, r + down); i++) {
        for (let j = c; j < Math.min(columnCount, c + across); j++) {
          if (i > r || j > c) lines[i].cells[j] = { text: '', fill };
        }
      }
    }),
  );

  const usual = commonest(lines.flatMap((l) => l.cells.filter((c) => c.text.trim())));
  const isBold = (c: ReadCell) => textRuns(c).every((run) => run.bold);
  /** Titles: all in bold, on one colour that's theirs. */
  const titles = (cells: (ReadCell | undefined)[], others: (ReadCell | undefined)[]) => {
    const said = cells.filter((c): c is ReadCell => !!c?.text.trim());
    const fill = cells[0]?.fill;
    return (
      said.length > 0 &&
      said.every(isBold) &&
      !!fill &&
      cells.every((c) => c?.fill === fill) &&
      others.some((c) => c?.fill !== fill)
    );
  };
  const column = (i: number) => lines.map((l) => l.cells[i]);
  const said = lines.findIndex((line) => !line.titles);
  let topTitles = said < 0 ? lines.length : said;
  const isTitles = (r: number) =>
    titles(
      lines[r].cells,
      lines.slice(r + 1).flatMap((l) => l.cells),
    );
  while (topTitles < lines.length - 1 && isTitles(topTitles)) topTitles += 1;
  const sideTitles =
    columnCount > 1 &&
    titles(
      column(0).slice(topTitles),
      lines.slice(topTitles).flatMap((l) => l.cells.slice(1)),
    );

  const made: TableElement = {
    ...base,
    type: 'table',
    angle,
    fontSize: usual.fontSize ?? TABLE.fontSize,
    fontFamily: usual.fontFamily ?? 'sans-serif',
    columns: Object.fromEntries(
      widths.map((size, i): [string, TableTrack] => [
        columnId(i),
        { at: i, size, ...(sideTitles && i === 0 ? { header: true } : {}) },
      ]),
    ),
    rows: Object.fromEntries(
      lines.map(({ height }, i): [string, TableTrack] => [
        rowId(i),
        { at: i, size: height, min: height, ...(i < topTitles ? { header: true } : {}) },
      ]),
    ),
    cells: {},
  };
  // Closer together than words in ours are: compact
  const tight = lines.some(({ height, cells }) =>
    cells.some(({ text, fontSize = made.fontSize }) => {
      return text.trim() && fontSize * TABLE.lineHeight + TABLE.padY * 2 > height + 1;
    }),
  );
  if (tight) made.compact = true;
  // Every other row on the tint ours have (but for cells in a colour of their own)
  const striped = { ...made, striped: true };
  const asStriped = lines.slice(topTitles).every((line, i) => {
    const at = { row: rowId(topTitles + i - (i % 2 ? 0 : 1)), column: columnId(columnCount - 1) };
    const tinted = line.cells.filter(({ fill }) => fill === cellFill(striped, at)).length;
    return i % 2 ? tinted > line.cells.length / 2 : i === 0 || tinted === 0;
  });
  if (asStriped && lines.length > topTitles + 1) made.striped = true;
  lines.forEach((line, r) =>
    line.cells.forEach(({ fill, over: _over, ...cell }, c) => {
      const at = { row: rowId(r), column: columnId(c) };
      const kept: TableCell = { text: cell.text };
      if (cell.runs) kept.runs = cell.runs;
      // Only what isn't as the rest of the table; an empty cell, only its colour
      const keep = <K extends keyof TableCell>(key: K, usually: TableCell[K]) => {
        if (cell.text && cell[key] !== undefined && cell[key] !== usually) kept[key] = cell[key];
      };
      keep('fontSize', made.fontSize);
      keep('fontFamily', made.fontFamily);
      keep('textAlign', 'left');
      keep('verticalAlign', 'middle');
      keep('strokeColor', '#1e1e1e');
      if (fill && fill !== cellFill(made, at)) kept.backgroundColor = fill;
      if (kept.text || kept.backgroundColor) made.cells[cellKey(at.row, at.column)] = kept;
    }),
  );
  Object.assign(
    made,
    mergeAreas(
      made,
      lines.map((l) => l.cells),
    ),
  );
  const { width, height } = tableLayout(made);
  return { ...made, width, height, ...heldAt(made, { width, height }) };
}

/** How most of its cells are written. */
function commonest(cells: ReadCell[]): Look {
  const seen = new Map<string, { look: Look; count: number }>();
  for (const { fontSize, fontFamily } of cells) {
    const key = `${fontSize}|${fontFamily}`;
    const known = seen.get(key) ?? { look: { fontSize, fontFamily }, count: 0 };
    seen.set(key, { ...known, count: known.count + 1 });
  }
  return [...seen.values()].sort((a, b) => b.count - a.count)[0]?.look ?? {};
}

/** The id of a table's cell in its file. */
const cellId = (table: TableElement, cell: CellRef) => `${table.id}-${cell.row}-${cell.column}`;

/**
 * What stands in the cells of a page's tables: the cell of the file each
 * shape is in, and where that cell's corner is on the page.
 */
export function heldInCells(
  elements: readonly MavisElement[],
): Map<string, { parent: string; x: number; y: number }> {
  const held = new Map<string, { parent: string; x: number; y: number }>();
  // (Of a table in a table's cell, the smaller one's: it's said last)
  const tables = elements
    .filter((el): el is TableElement => isTable(el) && !el.isDeleted)
    .sort((a, b) => b.width * b.height - a.width * a.height);
  for (const table of tables) {
    for (const { elements: shapes, cell } of shapesInCells(table, elements)) {
      const { x, y } = placedOn(table, cellBox(table, cell)!);
      for (const { id } of shapes) held.set(id, { parent: cellId(table, cell), x, y });
    }
  }
  return held;
}

/** A table's rows and cells, for the cells of its file: what's in each, how, and where. */
export function tableParts(table: TableElement) {
  const { rows, columns } = tableLayout(table);
  const merged = mergedCells(table);
  return rows.map((row) => ({
    id: `${table.id}-${row.id}`,
    y: row.start,
    height: row.size,
    cells: columns.map((column) => {
      const cell = { row: row.id, column: column.id };
      const area = merged.get(cellKey(row.id, column.id));
      const { width, height } = cellBox(table, cell)!;
      return {
        id: cellId(table, cell),
        x: column.start,
        /** As it would be on its own: what it goes back to when it's split there. */
        own: { width: column.size, height: row.size },
        /** With those it's merged with; null for one that's merged into another. */
        whole: isCovered(table, row.id, column.id)
          ? null
          : { width, height, rows: area?.rows.length ?? 1, columns: area?.columns.length ?? 1 },
        text: cellText(table, cell)!,
        fill: cellFill(table, cell),
      };
    }),
  }));
}
