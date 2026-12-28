import type {
  FontFamily,
  ProposedCellLook,
  ProposedTableLook,
  TableCell,
  TableElement,
  TableLines,
  TextAlign,
  VerticalAlign,
} from '@mavisdraw/types';
import {
  cellKey,
  cellSpace,
  changeCells,
  colorCalled,
  colorName,
  isCovered,
  resizeTracks,
  spacedTable,
  TABLE,
  tableLayout,
  trackName,
  trackNamed,
  type Axis,
} from '@mavisdraw/math';
import { readName, writtenName } from './labelMarkdown.js';
import { columnAlign } from './tables.js';

/**
 * How a table looks, in Markdown: lines under its rows that say only what
 * isn't as a new table has it.
 *
 *     - style: striped, compact, lines: rows, border: grey
 *     - style row "Search": fill: light red
 *     - style column "Owner": font: monospace
 *     - style "API", "Owner": text: blue, size: 20
 *     - widths: "Service" 200, "Owner" 120
 *     - heights: "API" 80
 *
 * What's said of a cell counts for more than what's said of its row, and that
 * for more than what's said of its column. What isn't said stays as it is.
 */

type TableLook = NonNullable<ProposedTableLook['table']>;
type LookField = keyof ProposedCellLook;

/** What's said of the cells of a row, of a column, or (both) of one cell. */
export interface CellsLook {
  row?: string;
  column?: string;
  look: ProposedCellLook;
}

/** What a table's Markdown says of its looks, by the ids of its rows and columns. */
export interface TableLooks {
  table: TableLook;
  cells: CellsLook[];
  widths: Record<string, number>;
  heights: Record<string, number | null>;
}

export const noLooks = (): TableLooks => ({ table: {}, cells: [], widths: {}, heights: {} });

// ── What can be said ────────────────────────────────────────

const LINES: readonly string[] = ['all', 'rows', 'columns', 'outline', 'none'];
const FONTS: readonly string[] = ['hand-drawn', 'sans-serif', 'serif', 'rounded', 'monospace'];
const SIDES: readonly string[] = ['left', 'center', 'right'];
const HEIGHTS: readonly string[] = ['top', 'middle', 'bottom'];
/** Text sizes, as the editor has them; and how large a row or a column can be. */
const TEXT = { least: 8, most: 200 };
const TRACK = { least: 18, most: 4000 };

const oneOf = (values: readonly string[], same: Record<string, string> = {}) => ({
  read: (said: string) => {
    const word = same[said] ?? said;
    return values.includes(word) ? word : undefined;
  },
  help: values.join(', '),
});
const colorOf = (of: 'stroke' | 'fill') => ({
  read: (said: string) => colorCalled(said, of) ?? undefined,
  help: 'a colour by its name (light red, blue, grey…) or as #rrggbb',
});
const textSize = {
  read: (said: string) => {
    const size = /^\d+(\.\d+)?(px)?$/.test(said) ? Math.round(parseFloat(said)) : NaN;
    return size >= TEXT.least && size <= TEXT.most ? size : undefined;
  },
  help: `a number, ${TEXT.least} to ${TEXT.most}`,
};
const yes = {
  read: (said: string) =>
    ['', 'yes', 'on', 'true'].includes(said)
      ? true
      : ['no', 'off', 'false'].includes(said)
        ? null
        : undefined,
  help: 'yes or no',
};

interface Said {
  field: string;
  read: (said: string) => string | number | true | null | undefined;
  help: string;
}
const FONT = oneOf(FONTS, { code: 'monospace', mono: 'monospace', handwritten: 'hand-drawn' });
const OF_CELLS: Record<string, Said> = {
  fill: { field: 'backgroundColor', ...colorOf('fill') },
  text: { field: 'strokeColor', ...colorOf('stroke') },
  size: { field: 'fontSize', ...textSize },
  font: { field: 'fontFamily', ...FONT },
  align: { field: 'textAlign', ...oneOf(SIDES, { centre: 'center', middle: 'center' }) },
  vertical: { field: 'verticalAlign', ...oneOf(HEIGHTS, { center: 'middle', centre: 'middle' }) },
};
const OF_TABLE: Record<string, Said> = {
  striped: { field: 'striped', ...yes },
  compact: { field: 'compact', ...yes },
  lines: { field: 'lines', ...oneOf(LINES) },
  fill: { field: 'backgroundColor', ...colorOf('fill') },
  border: { field: 'strokeColor', ...colorOf('stroke') },
  size: { field: 'fontSize', ...textSize },
  font: { field: 'fontFamily', ...FONT },
};
/** As anything of it is when nothing's said. */
const USUAL = new Set(['none', 'default', 'usual', 'normal', 'transparent']);

/** Each value's name in the Markdown, by its field. */
const nameOf = (said: Record<string, Said>) =>
  new Map(Object.entries(said).map(([name, { field }]) => [field, name]));
const CELL_NAMES = nameOf(OF_CELLS);
const TABLE_NAMES = nameOf(OF_TABLE);

// ── Reading ─────────────────────────────────────────────────

type Name = string | number;
/** A line about looks as it's written: its rows and columns by name, or by number from 1. */
export type WrittenLook =
  | { of: 'table'; look: TableLook }
  | { of: 'cells'; row?: Name; column?: Name; look: ProposedCellLook }
  | { of: 'sizes'; axis: Axis; sizes: { name: Name; size: number | null }[] };

/** A line that's about looks, whether or not it can be read; and how to write one that can. */
export const IS_LOOK = /^-\s*(?:style|widths|heights)\b/;
export const LOOK_HELP =
  'write it as - style row "Name": fill: light red (or column "Title", or "Row", "Title" for a cell, or - style: striped for all of it), or - widths: "Title" 200';

/** All of it, as agents are told. */
export const TABLE_LOOKS_HELP =
  'How it looks is said in lines under it too: - style: striped, compact, lines: rows, fill: light yellow, border: grey (all of it); - style row "Payments": fill: light red; - style column "Owner": font: monospace; - style "Payments", "Owner": text: blue, size: 20, align: center (a cell, which counts for more than its row, and that for more than its column); - widths: "Owner" 240; - heights: "Payments" 80. Row 1 is the titles. Colours by name (red, light blue, grey…) or #rrggbb. What isn\'t said stays as it is; fill: none takes a colour away.';

/** A row or column a line names that there isn't. */
export const missingTrack = ({ axis, name }: { axis: Axis; name: Name }): string =>
  typeof name === 'number' ? `${axis} ${name}` : `${axis} called "${name}"`;

const NAMED = '("[^"]+"|\\d+)';
const OF_ONE = new RegExp(`^(row|column)\\s+${NAMED}$`);
const OF_CELL = new RegExp(`^(?:cell\\s+)?${NAMED}\\s*,\\s*${NAMED}$`);
const SIZE = new RegExp(`^${NAMED}\\s*[:=]?\\s*(\\d+(?:\\.\\d+)?|default)(?:px)?$`);
const nameIn = (said: string): Name =>
  said.startsWith('"') ? readName(said.slice(1, -1)) : Number(said);

/** What a line says of a table's looks, with what in it can't be read; null when it isn't one. */
export function readLook(line: string): { look: WrittenLook | null; problems: string[] } | null {
  const sizes = /^-\s*(widths|heights)\s*:\s*(.+)$/.exec(line);
  if (sizes) return readSizes(sizes[1] === 'widths' ? 'column' : 'row', sizes[2]);
  // (The names can have a colon in them)
  const found = /^-\s*style((?:\s|,|row|column|cell|\d|"[^"]*")*):\s*(.+)$/.exec(line);
  if (!found) return null;
  const [, where, said] = found;
  const target = where.trim();
  const problems: string[] = [];
  const read = (known: Record<string, Said>) => {
    const look: Record<string, unknown> = {};
    for (const part of said.split(',')) {
      const [, name, written] = /^\s*([\w-]+)\s*(?::\s*|\s+|$)(.*?)\s*$/.exec(part) ?? [];
      const key = name?.toLowerCase();
      const of = key && Object.hasOwn(known, key) ? known[key] : undefined;
      if (!of) {
        problems.push(`"${part.trim()}" isn't one of ${Object.keys(known).join(', ')}`);
        continue;
      }
      const words = written.toLowerCase().replace(/^"(.*)"$/, '$1');
      const value = of.read(words) ?? (USUAL.has(words) || words === 'no' ? null : undefined);
      if (value === undefined) problems.push(`${key} is ${of.help}, not "${written}"`);
      else look[of.field] = value;
    }
    return look;
  };
  if (!target) return { look: { of: 'table', look: read(OF_TABLE) as TableLook }, problems };
  const one = OF_ONE.exec(target);
  const cell = OF_CELL.exec(target);
  if (!one && !cell) {
    problems.push(
      `"style ${target}" is of row "…", column "…", or a cell: "its row", "its column"`,
    );
    return { look: null, problems };
  }
  const place = one
    ? { [one[1]]: nameIn(one[2]) }
    : { row: nameIn(cell![1]), column: nameIn(cell![2]) };
  return { look: { of: 'cells', ...place, look: read(OF_CELLS) as ProposedCellLook }, problems };
}

function readSizes(axis: Axis, said: string) {
  const problems: string[] = [];
  const sizes: { name: Name; size: number | null }[] = [];
  for (const part of said.match(/(?:"[^"]*"|[^,"])+/g) ?? []) {
    const found = SIZE.exec(part.trim());
    const size = found?.[2] === 'default' ? null : Math.round(Number(found?.[2]));
    if (!found || (size !== null && !(size >= TRACK.least && size <= TRACK.most))) {
      problems.push(
        `"${part.trim()}": write a ${axis} and its size, as "Name" 200 (${TRACK.least} to ${TRACK.most})`,
      );
    } else sizes.push({ name: nameIn(found[1]), size });
  }
  return { look: { of: 'sizes' as const, axis, sizes }, problems };
}

/** The lines of a table by its rows' and columns' ids, with those it hasn't got. */
export function looksOn(
  table: TableElement,
  written: readonly WrittenLook[],
): { looks: TableLooks; missing: { axis: Axis; name: Name }[] } {
  const { rows, columns } = tableLayout(table);
  const missing: { axis: Axis; name: Name }[] = [];
  const idOf = (axis: Axis, name: Name): string | null => {
    const tracks = axis === 'row' ? rows : columns;
    const id =
      typeof name === 'number'
        ? tracks[name - 1]?.id
        : (trackNamed(table, name, axis)?.id ?? titleRow(table, axis, name));
    if (!id) missing.push({ axis, name });
    return id ?? null;
  };
  const looks = noLooks();
  for (const said of written) {
    if (said.of === 'table') Object.assign(looks.table, said.look);
    else if (said.of === 'sizes') {
      for (const { name, size } of said.sizes) {
        const id = idOf(said.axis, name);
        if (!id) continue;
        if (said.axis === 'row') looks.heights[id] = size;
        else looks.widths[id] = size ?? TABLE.column;
      }
    } else {
      const { row, column, look } = said;
      const place: Pick<CellsLook, 'row' | 'column'> = {};
      if (row !== undefined) place.row = idOf('row', row) ?? '';
      if (column !== undefined) place.column = idOf('column', column) ?? '';
      if (place.row !== '' && place.column !== '') looks.cells.push({ ...place, look });
    }
  }
  return { looks, missing };
}

/** The row of titles, by the first of them: `trackNamed` only knows the others. */
function titleRow(table: TableElement, axis: Axis, name: string): string | undefined {
  const { rows, columns } = tableLayout(table);
  if (axis !== 'row' || !rows[0]?.header) return undefined;
  return trackNamed(table, name, 'column')?.id === columns[0].id ? rows[0].id : undefined;
}

// ── A table that looks so ───────────────────────────────────

/** What a cell looks like where nothing's said of it. */
const CELL: Required<Pick<TableCell, 'textAlign' | 'verticalAlign'>> = {
  textAlign: 'left',
  verticalAlign: 'middle',
};
const FIELDS = Array.from(CELL_NAMES.keys()) as LookField[];

/** A value of a cell's look, null where it says nothing its table (or any) doesn't. */
export function lookValue(
  table: TableElement,
  cell: Partial<TableCell> | undefined,
  field: LookField,
) {
  return usual(table, field, cell?.[field]) ? null : cell![field]!;
}

const usual = (table: TableElement, field: LookField, value: unknown): boolean =>
  value === undefined ||
  value === null ||
  (field === 'strokeColor' && value === '#1e1e1e') ||
  (field === 'backgroundColor' && value === 'transparent') ||
  ((field === 'fontSize' || field === 'fontFamily') && value === table[field]) ||
  ((field === 'textAlign' || field === 'verticalAlign') && value === CELL[field]);

/** …and of the look of a table as a whole: null where it's as a new one has it. */
export function tableLookValue(table: TableElement, field: string): unknown {
  const value = table[field as keyof TableLook];
  if (field === 'lines' && value === 'all') return null;
  return !value || value === NEW_TABLE[field] ? null : value;
}

/** What's said of a column counts least, then of a row, and most what's said of a cell. */
const order = ({ row, column }: CellsLook): number =>
  row === undefined ? 0 : column === undefined ? 1 : 2;

/** What's said of each cell, the more particular over the rest: by its key, then by field. */
export function saidOfCells(
  table: TableElement,
  said: readonly CellsLook[],
): Map<string, ProposedCellLook> {
  const { rows, columns } = tableLayout(table);
  const out = new Map<string, ProposedCellLook>();
  for (const { row, column, look } of [...said].sort((a, b) => order(a) - order(b))) {
    for (const r of row === undefined ? rows.map((t) => t.id) : [row]) {
      for (const c of column === undefined ? columns.map((t) => t.id) : [column]) {
        if (isCovered(table, r, c)) continue;
        out.set(cellKey(r, c), { ...out.get(cellKey(r, c)), ...look });
      }
    }
  }
  return out;
}

/** Nothing a proposal from outside can break: only values there are. */
const VALID: Record<string, (value: unknown) => boolean> = {
  striped: (v) => typeof v === 'boolean',
  compact: (v) => typeof v === 'boolean',
  lines: (v) => LINES.includes(v as string),
  backgroundColor: (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v),
  strokeColor: (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v),
  fontSize: (v) => typeof v === 'number' && v >= TEXT.least && v <= TEXT.most,
  fontFamily: (v) => FONTS.includes(v as string),
  textAlign: (v) => SIDES.includes(v as string),
  verticalAlign: (v) => HEIGHTS.includes(v as string),
};
const valid = (look: object | undefined, names: ReadonlyMap<string, string>) =>
  Object.entries(look ?? {}).filter(
    ([field, value]) => names.has(field) && (value === null || VALID[field](value)),
  );
const trackSize = (value: unknown): value is number =>
  typeof value === 'number' && value >= TRACK.least && value <= TRACK.most;

/** How a new table looks as a whole. */
const NEW_TABLE: Record<string, unknown> = {
  backgroundColor: TABLE.background,
  strokeColor: TABLE.stroke,
  fontSize: TABLE.fontSize,
  fontFamily: 'sans-serif',
};

/** A table that looks as it's said to: what's gone from it since is left out. */
export function withLook(table: TableElement, look: ProposedTableLook): TableElement {
  let next = table;
  for (const [field, value] of valid(look.table, TABLE_NAMES)) {
    if (field === 'compact') next = { ...next, ...spacedTable(next, !!value) };
    else {
      const plain = value === null || value === false || (field === 'lines' && value === 'all');
      next = { ...next, [field]: plain ? NEW_TABLE[field] : value };
    }
  }
  for (const [id, size] of Object.entries(look.widths ?? {})) {
    if (next.columns[id] && trackSize(size)) {
      next = { ...next, ...resizeTracks(next, 'column', [id], size) };
    }
  }
  for (const [id, size] of Object.entries(look.heights ?? {})) {
    if (!next.rows[id]) continue;
    if (trackSize(size)) next = { ...next, ...resizeTracks(next, 'row', [id], size) };
    else if (size === null) {
      const { min: _min, ...track } = next.rows[id];
      const rows = { ...next.rows, [id]: { ...track, size: cellSpace(next).row } };
      const { width, height } = tableLayout({ ...next, rows });
      next = { ...next, rows, width, height };
    }
  }
  const cells: Record<string, Partial<TableCell>> = {};
  for (const [key, said] of Object.entries(look.cells ?? {})) {
    const change = valid(said, CELL_NAMES).map(([field, value]) => [
      field,
      usual(next, field as LookField, value) ? undefined : value,
    ]);
    if (change.length > 0) cells[key] = Object.fromEntries(change) as Partial<TableCell>;
  }
  return Object.keys(cells).length > 0 ? { ...next, ...changeCells(next, cells) } : next;
}

/** A table with all that its Markdown says of its looks. */
export const withLooks = (table: TableElement, looks: TableLooks): TableElement =>
  withLook(table, { ...looks, cells: Object.fromEntries(saidOfCells(table, looks.cells)) });

// ── What a table looks like ─────────────────────────────────

/**
 * How a table looks where it isn't as a new one, in as few lines as say it.
 * (Not its sizes: like where things are, they're not in the Markdown.)
 */
export function looksOf(table: TableElement): TableLooks {
  const looks = noLooks();
  const whole: Record<string, unknown> = {};
  for (const field of TABLE_NAMES.keys()) {
    const value = tableLookValue(table, field);
    if (value !== null && VALID[field](value)) whole[field] = value;
  }
  looks.table = whole as TableLook;
  const { rows, columns } = tableLayout(table);

  // Each of a cell's colours and such, by row, by column, and what's left one by one
  const lines = new Map<string, CellsLook>();
  const say = (row: string | undefined, column: string | undefined, look: object) => {
    const key = `${row ?? ''}:${column ?? ''}`;
    const line = lines.get(key) ?? { ...(row && { row }), ...(column && { column }), look: {} };
    Object.assign(line.look, look);
    lines.set(key, line);
  };
  for (const field of FIELDS) {
    const cells = rows.flatMap(({ id: row }) =>
      columns.flatMap(({ id: column }) => {
        if (isCovered(table, row, column)) return [];
        const value = lookValue(table, table.cells?.[cellKey(row, column)], field);
        if (value !== null && !VALID[field](value)) return [];
        // (Which side a whole column is on is said with its titles)
        const base = field === 'textAlign' ? (columnAlign(table, column) ?? null) : null;
        return [{ row, column, value, base }];
      }),
    );
    if (cells.every((c) => c.value === c.base)) continue;
    const byRow = { axis: 'row' as const, tracks: rows };
    const byColumn = { axis: 'column' as const, tracks: columns };
    const ways = [[byRow], [byColumn, byRow]].map((axes) => {
      let left = cells;
      const said: { axis: Axis; id: string; value: unknown }[] = [];
      for (const { axis, tracks } of axes) {
        for (const { id } of tracks) {
          const own = left.filter((c) => c[axis] === id);
          const counts = new Map<unknown, number>();
          for (const c of own) {
            if (c.value !== c.base) counts.set(c.value, (counts.get(c.value) ?? 0) + 1);
          }
          const [most, count] = Array.from(counts).sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
          const except = own.filter((c) => c.value === c.base).length;
          if (count - 1 - except <= 0) continue;
          said.push({ axis, id, value: most });
          left = left.map((c) => (c[axis] === id ? { ...c, base: most as typeof c.base } : c));
        }
      }
      return { said, rest: left.filter((c) => c.value !== c.base) };
    });
    const size = (way: (typeof ways)[number]) => way.said.length + way.rest.length;
    const { said, rest } = size(ways[1]) < size(ways[0]) ? ways[1] : ways[0];
    for (const { axis, id, value } of said) {
      say(axis === 'row' ? id : undefined, axis === 'column' ? id : undefined, { [field]: value });
    }
    for (const { row, column, value } of rest) say(row, column, { [field]: value });
  }
  // (In the order they count)
  looks.cells = Array.from(lines.values()).sort((a, b) => order(a) - order(b));
  return looks;
}

// ── Writing ─────────────────────────────────────────────────

const writtenValue = (field: string, value: unknown): string => {
  if (field === 'backgroundColor')
    return value === null ? 'none' : colorName(String(value), 'fill');
  if (field === 'textAlign' || field === 'verticalAlign') return String(value ?? CELL[field]);
  if (value === null) return 'default';
  return field === 'strokeColor' ? colorName(String(value), 'stroke') : String(value);
};

const written = (look: object, names: ReadonlyMap<string, string>): string =>
  Array.from(names, ([field, name]) => {
    const value = (look as Record<string, unknown>)[field];
    if (value === undefined) return '';
    if (field === 'striped' || field === 'compact') return value ? name : `${name}: no`;
    return `${name}: ${writtenValue(field, value)}`;
  })
    .filter(Boolean)
    .join(', ');

/** What to call a row or a column in a line about it: its name when nothing else has that, or its number. */
export function trackCalled(table: TableElement, axis: Axis, id: string): string {
  const name = trackName(table, { axis, id }, true);
  const at = tableLayout(table)[axis === 'row' ? 'rows' : 'columns'].findIndex((t) => t.id === id);
  return name ? `"${writtenName(name)}"` : String(at + 1);
}

/** What's said of a table's looks, a line of Markdown each. */
export function lookLines(table: TableElement, looks: TableLooks): string[] {
  const lines: string[] = [];
  const whole = written(looks.table, TABLE_NAMES);
  if (whole) lines.push(`- style: ${whole}`);
  for (const { row, column, look } of looks.cells) {
    const said = written(look, CELL_NAMES);
    if (!said) continue;
    const of =
      row !== undefined && column !== undefined
        ? `${trackCalled(table, 'row', row)}, ${trackCalled(table, 'column', column)}`
        : row !== undefined
          ? `row ${trackCalled(table, 'row', row)}`
          : `column ${trackCalled(table, 'column', column!)}`;
    lines.push(`- style ${of}: ${said}`);
  }
  for (const [name, axis, sizes] of [
    ['widths', 'column', looks.widths],
    ['heights', 'row', looks.heights],
  ] as const) {
    // (In the order they're in, not the one they were said in)
    const all = tableLayout(table)[axis === 'row' ? 'rows' : 'columns'].flatMap(({ id }) =>
      sizes[id] === undefined ? [] : [`${trackCalled(table, axis, id)} ${sizes[id] ?? 'default'}`],
    );
    if (all.length > 0) lines.push(`- ${name}: ${all.join(', ')}`);
  }
  return lines;
}

// ── For reviewers ───────────────────────────────────────────

const LINES_SAID: Record<TableLines, string> = {
  all: 'all its lines',
  rows: 'lines between its rows only',
  columns: 'lines between its columns only',
  outline: 'only its outline',
  none: 'no lines',
};
const side = (value: TextAlign | null) =>
  value === 'center' ? 'words in the middle' : `words on the ${value ?? 'left'}`;
const height = (value: VerticalAlign | null) =>
  value === 'top' || value === 'bottom' ? `words at the ${value}` : 'words halfway up';

const SAID: Record<string, (value: never) => string> = {
  striped: (v: boolean | null) => (v ? 'every other row shaded' : 'no shaded rows'),
  compact: (v: boolean | null) =>
    v ? 'less room around its words' : 'the usual room around its words',
  lines: (v: TableLines | null) => LINES_SAID[v ?? 'all'],
  backgroundColor: (v: string | null) =>
    v ? `${colorName(v, 'fill')} fill` : 'no fill of its own',
  strokeColor: (v: string | null) =>
    v ? `${colorName(v, 'stroke')} text` : 'text in the usual colour',
  fontSize: (v: number | null) => (v ? `text size ${v}` : 'text in the usual size'),
  fontFamily: (v: FontFamily | null) => (v ? `${v} text` : 'text in the usual font'),
  textAlign: side,
  verticalAlign: height,
};
/** Of a table, its own colour is that of its lines. */
const sayLook = (field: string, value: unknown, ofTable: boolean): string => {
  if (ofTable && field === 'strokeColor') {
    return value === null
      ? 'lines in the usual colour'
      : `${colorName(String(value), 'stroke')} lines`;
  }
  return SAID[field](value as never);
};

/** A look in words, for people. */
export const sayTableLook = (look: TableLook): string[] =>
  Object.entries(look).map(([field, value]) => sayLook(field, value, true));
export const sayCellLook = (look: ProposedCellLook): string[] =>
  Object.entries(look).map(([field, value]) => sayLook(field, value, false));
