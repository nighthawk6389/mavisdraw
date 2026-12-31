import type { FontFamily, TableCell, TableElement, TextElement } from '@mavisdraw/types';
import {
  cellBox,
  cellKey,
  cellSpace,
  finiteOr,
  firstCell,
  isCovered,
  keptByTable,
  mergedCells,
  TABLE,
  tableLayout,
  type CellRef,
} from './tableLayout.js';
import { placedOn } from './turned.js';

/** What's in a table's cells: their words, as texts, and their colours. */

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
 * measures, draws or formats a text does the same with a cell. A cell that's
 * merged into another: that one's.
 */
export function cellText(table: TableElement, at: CellRef): TextElement | null {
  const cell = firstCell(table, at);
  const id = cellTextId(table.id, cell);
  let known = cellTexts.get(table);
  if (!known) cellTexts.set(table, (known = new Map()));
  const made = known.get(id);
  if (made) return made;
  const box = cellBox(table, cell);
  if (!box) return null;
  const content: Partial<TableCell> = table.cells?.[cellKey(cell.row, cell.column)] ?? {};
  const { padX, padY } = cellSpace(table);
  const place = placedOn(table, {
    x: box.x + padX,
    y: box.y + padY,
    width: Math.max(1, box.width - 2 * padX),
    height: Math.max(1, box.height - 2 * padY),
  });
  const text: TextElement = {
    id,
    type: 'text',
    diagramId: table.diagramId,
    ...place,
    angle: table.angle ?? 0,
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
    fontSize: finiteOr(content.fontSize ?? table.fontSize, TABLE.fontSize),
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

type WrittenCell = { cell: CellRef; text: TextElement };
const written = new WeakMap<TableElement, readonly WrittenCell[]>();

/** The cells with words in them, row by row: what search, links and exports read. */
export function writtenCells(table: TableElement): readonly WrittenCell[] {
  const known = written.get(table);
  if (known) return known;
  const { rows, columns } = tableLayout(table);
  const found = rows.flatMap(({ id: row }) =>
    columns.flatMap(({ id: column }) => {
      const said = table.cells?.[cellKey(row, column)]?.text && !isCovered(table, row, column);
      const text = said ? cellText(table, { row, column }) : null;
      return text?.text.trim() ? [{ cell: { row, column }, text }] : [];
    }),
  );
  written.set(table, found);
  return found;
}

/** Its words, row by row: '' where a cell is empty, or merged into another. */
export function tableWords(table: Pick<TableElement, 'rows' | 'columns' | 'cells'>): string[][] {
  const { rows, columns } = tableLayout(table);
  return rows.map((r) =>
    columns.map((c) => {
      const text = table.cells?.[cellKey(r.id, c.id)]?.text;
      return typeof text === 'string' && !isCovered(table, r.id, c.id) ? text : '';
    }),
  );
}

/**
 * What people call a table: its titles (or its first row), on one line. A
 * class's, without the line that says what kind it is («interface»). Null
 * when they say nothing.
 */
export function tableName(table: Pick<TableElement, 'rows' | 'columns' | 'cells'>): string | null {
  const titles = (tableWords(table)[0] ?? []).map((w) =>
    (w.replace(/^\s*«[^»\n]*»\s*$/gm, '').trim() || w).replace(/\s+/g, ' ').trim(),
  );
  return titles.filter(Boolean).join(' · ') || null;
}

/** The colour behind a cell: its own, the tint of titles, or the table's. */
export function cellFill(table: TableElement, at: CellRef): string {
  const cell = firstCell(table, at);
  const own = table.cells?.[cellKey(cell.row, cell.column)]?.backgroundColor;
  if (own) return own;
  const titles = table.rows[cell.row]?.header || table.columns[cell.column]?.header;
  // Titles stand out from the rest, and every other row a little
  if (titles) return deeper(table.backgroundColor, 0.88, TABLE.header);
  return table.striped && stripedRows(table).has(cell.row)
    ? deeper(table.backgroundColor, 0.95, TABLE.stripe)
    : table.backgroundColor;
}

/** A deeper shade of a coloured table's background; on white (or none), a grey. */
function deeper(background: string, by: number, onWhite: string): string {
  if (!/^#[0-9a-f]{6}$/i.test(background) || /^#f{6}$/i.test(background)) return onWhite;
  const n = parseInt(background.slice(1), 16);
  const shade = [16, 8, 0].map((bits) => Math.round(((n >> bits) & 255) * by));
  return `#${shade.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

const stripes = new WeakMap<object, ReadonlySet<string>>();

/** Every other row, from the second under the titles on. */
function stripedRows(table: TableElement): ReadonlySet<string> {
  const layout = tableLayout(table);
  let found = stripes.get(layout);
  if (!found) {
    const body = layout.rows.filter((row) => !row.header);
    found = new Set(body.filter((_, i) => i % 2 === 1).map((row) => row.id));
    stripes.set(layout, found);
  }
  return found;
}

export interface CellPaint {
  x: number;
  y: number;
  width: number;
  height: number;
  fill: string;
}

const keptFills = keptByTable<readonly CellPaint[]>();

/** What's behind the cells: those next to each other in one colour as one, so no seams show. */
export function tableFills(table: TableElement): readonly CellPaint[] {
  return keptFills(table, [table.backgroundColor, table.striped], () => findFills(table));
}

function findFills(table: TableElement): CellPaint[] {
  const { rows, columns } = tableLayout(table);
  const merged = mergedCells(table);
  const paints: CellPaint[] = [];
  for (const row of rows) {
    let last: CellPaint | undefined;
    for (const { id, start, size } of columns) {
      if (merged.has(cellKey(row.id, id))) {
        last = undefined;
        continue;
      }
      const fill = cellFill(table, { row: row.id, column: id });
      if (last?.fill === fill) last.width = start + size - last.x;
      else {
        last = { x: start, y: row.start, width: size, height: row.size, fill };
        paints.push(last);
      }
    }
  }
  for (const { cell } of new Set(merged.values())) {
    paints.push({ ...cellBox(table, cell)!, fill: cellFill(table, cell) });
  }
  return paints;
}
