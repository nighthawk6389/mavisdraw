import type { TableCell, TableElement, TableTrack } from '@mavisdraw/types';
import { cellFill, cellKey, cellText, TABLE, tableLayout, textRuns } from '@mavisdraw/math';
import { readLabelHtml } from '../html';
import type { DrawioCell } from './types';
import { parseDrawioStyle } from './mapping';

/**
 * draw.io's tables: a `shape=table` holding a `shape=tableRow` for each row,
 * which holds a cell for each column. A title along the top (an entity's
 * name) is on the table itself.
 */

/** What a page's tables are made of: their cells, row by row, and which cells those are. */
export interface DrawioTable {
  table: DrawioCell;
  rows: { row: DrawioCell; cells: DrawioCell[] }[];
}

const shapeOf = (cell: DrawioCell) => parseDrawioStyle(cell.style).get('shape');

/**
 * The tables on a page, by the id of the table's cell. Not one with shapes
 * in its cells or names on its rows (a flowchart across departments): that's
 * a drawing in lanes.
 */
export function drawioTables(cells: readonly DrawioCell[]): Map<string, DrawioTable> {
  const inside = new Map<string, DrawioCell[]>();
  for (const cell of cells) {
    if (cell.vertex) inside.set(cell.parent, [...(inside.get(cell.parent) ?? []), cell]);
  }
  const found = new Map<string, DrawioTable>();
  for (const table of cells) {
    if (!table.vertex || shapeOf(table) !== 'table') continue;
    const rows = (inside.get(table.id) ?? [])
      .filter((row) => shapeOf(row) === 'tableRow')
      .map((row) => ({ row, cells: across(inside.get(row.id) ?? []) }))
      .sort((a, b) => (a.row.geometry?.y ?? 0) - (b.row.geometry?.y ?? 0));
    const lanes = rows.some(
      ({ row, cells: own }) =>
        readLabelHtml(row.value).text.trim() !== '' || own.some((c) => inside.has(c.id)),
    );
    if (rows.length === 0 || rows[0].cells.length === 0 || lanes) continue;
    found.set(table.id, { table, rows });
  }
  return found;
}

/** Where on a table's box a spot on one of its rows or cells is (each 0–1 across). */
export function spotOnTable(
  table: DrawioCell,
  part: DrawioCell,
  [x, y]: readonly [number, number],
): [number, number] {
  const whole = table.geometry;
  const own = part.geometry;
  if (!whole || !own) return [x, y];
  const within = (n: number) => Math.min(1, Math.max(0, Math.round(n * 10000) / 10000));
  return [
    within((own.x + own.width * x - whole.x) / (whole.width || 1)),
    within((own.y + own.height * y - whole.y) / (whole.height || 1)),
  ];
}

const across = (cells: DrawioCell[]) =>
  [...cells].sort((a, b) => (a.geometry?.x ?? 0) - (b.geometry?.x ?? 0));

type Look = Partial<Omit<TableCell, 'text' | 'runs'>>;

export interface ReadCell extends TableCell {
  /** Its own colour, or null for none. */
  fill: string | null;
}

const hex = (color: string | undefined) =>
  color && /^#[0-9a-f]{6}$/i.test(color) ? color : undefined;

/**
 * A table's lines and colours. One with a title along its top has its own
 * colour behind that, and another behind the rest.
 */
export function drawioTableLook({ table, rows }: DrawioTable) {
  const style = parseDrawioStyle(table.style);
  const titled = readLabelHtml(table.value).text.trim() !== '';
  const fill = style.get(titled ? 'swimlaneFillColor' : 'fillColor');
  const inner = parseDrawioStyle(rows[0].cells[0].style).get('strokeColor');
  const none = style.get('strokeColor') === 'none' && !hex(inner);
  return {
    strokeColor: hex(style.get('strokeColor')) ?? hex(inner) ?? '#000000',
    strokeWidth: none ? 0 : parseFloat(style.get('strokeWidth') ?? '') || 1,
    // (draw.io's own colour for one that doesn't say is white)
    backgroundColor: hex(fill) ?? (fill === 'none' && !titled ? 'transparent' : '#ffffff'),
    fillStyle: fill === 'none' && !titled ? ('none' as const) : ('solid' as const),
  };
}

/** A draw.io table as one of ours. `read` says what a cell says and how it looks. */
export function readDrawioTable(
  { table, rows }: DrawioTable,
  base: Omit<TableElement, 'type' | 'rows' | 'columns' | 'cells' | 'fontSize' | 'fontFamily'>,
  read: (cell: DrawioCell) => ReadCell,
): TableElement {
  const widths = rows[0].cells.map((c) => c.geometry?.width || TABLE.column);
  // (A row can have more cells than the first: later rows of a table edited by hand)
  const columnCount = Math.max(...rows.map((r) => r.cells.length));
  while (widths.length < columnCount) widths.push(TABLE.column);
  const blank: ReadCell = { text: '', fill: null };
  const lines = rows.map(({ row, cells }) => {
    // (A cell with no colour shows its row's)
    const behind = hex(parseDrawioStyle(row.style).get('fillColor')) ?? null;
    const own = cells.map(read).map((cell) => ({ ...cell, fill: cell.fill ?? behind }));
    return {
      height: row.geometry?.height || TABLE.row,
      cells: [...own, ...widths.slice(own.length).map(() => blank)],
    };
  });
  // Its title, along the top: a row of its own, over the widest column
  const title = read(table);
  const titled = title.text.trim() !== '';
  if (titled) {
    const at = widths.indexOf(Math.max(...widths));
    const fill = hex(parseDrawioStyle(table.style).get('fillColor')) ?? null;
    const height = Number(parseDrawioStyle(table.style).get('startSize')) || TABLE.row;
    lines.unshift({
      height,
      cells: widths.map((_, i) => ({ ...(i === at ? title : blank), fill })),
    });
  }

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
  const topTitles =
    titled ||
    titles(
      lines[0].cells,
      lines.slice(1).flatMap((l) => l.cells),
    );
  const sideTitles =
    columnCount > 1 &&
    titles(
      column(0).slice(topTitles ? 1 : 0),
      lines.slice(topTitles ? 1 : 0).flatMap((l) => l.cells.slice(1)),
    );

  const columnId = (i: number) => `c${i}`;
  const rowId = (i: number) => `r${i}`;
  const made: TableElement = {
    ...base,
    type: 'table',
    angle: 0,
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
        { at: i, size: height, min: height, ...(topTitles && i === 0 ? { header: true } : {}) },
      ]),
    ),
    cells: {},
  };
  lines.forEach((line, r) =>
    line.cells.forEach(({ fill, ...cell }, c) => {
      const at = { row: rowId(r), column: columnId(c) };
      const kept: TableCell = { text: cell.text };
      if (cell.runs) kept.runs = cell.runs;
      // Only what isn't as the rest of the table
      if (cell.fontSize !== made.fontSize) kept.fontSize = cell.fontSize;
      if (cell.fontFamily !== made.fontFamily) kept.fontFamily = cell.fontFamily;
      if (cell.textAlign !== 'left') kept.textAlign = cell.textAlign;
      if (cell.verticalAlign !== 'middle') kept.verticalAlign = cell.verticalAlign;
      if (cell.strokeColor && cell.strokeColor !== '#1e1e1e') kept.strokeColor = cell.strokeColor;
      if (fill && fill !== cellFill(made, at)) kept.backgroundColor = fill;
      const plain = Object.entries(kept).every(([k, v]) => v === undefined || (k === 'text' && !v));
      if (!plain) made.cells[cellKey(at.row, at.column)] = kept;
    }),
  );
  const { width, height } = tableLayout(made);
  return { ...made, width, height };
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

/** A table's rows and cells, for the cells of its file: what's in each, how, and where. */
export function tableParts(table: TableElement) {
  const { rows, columns } = tableLayout(table);
  return rows.map((row) => ({
    id: `${table.id}-${row.id}`,
    y: row.start,
    height: row.size,
    cells: columns.map((column) => {
      const cell = { row: row.id, column: column.id };
      const text = cellText(table, cell)!;
      return {
        id: `${table.id}-${row.id}-${column.id}`,
        x: column.start,
        width: column.size,
        text,
        fill: cellFill(table, cell),
      };
    }),
  }));
}
