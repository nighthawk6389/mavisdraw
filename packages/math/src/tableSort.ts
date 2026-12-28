import {
  cellKey,
  firstCell,
  mergedCells,
  tableLayout,
  trackOrder,
  type Grid,
} from './tableLayout.js';
import { reordered, type TableChange } from './tableChanges.js';

/** Sorting a table's rows by what a column of them says. */

/** What a column holds, for how it's sorted and what that's called. */
export type ColumnKind = 'words' | 'numbers' | 'dates';

interface Block {
  /** Rows that stay together. */
  rows: string[];
  said: string;
}

/**
 * The rows that are sorted, in stretches: titles, and a cell merged all the
 * way across (a heading), stay where they are and the rows between them are
 * sorted. Rows joined by a merged cell stay together, by what the first says.
 */
function stretches(table: Grid, column: string): (Block[] | string[])[] {
  const order = trackOrder(table.rows);
  const wide = tableLayout(table).columns.length;
  const reach = order.map((_, i) => i);
  const headings = new Set<string>();
  for (const { cell, rows, columns } of new Set(mergedCells(table).values())) {
    const from = order.indexOf(cell.row);
    reach[from] = Math.max(reach[from], from + rows.length - 1);
    if (columns.length === wide) rows.forEach((id) => headings.add(id));
  }
  const parts: (Block[] | string[])[] = [];
  let open: Block[] | null = null;
  for (let i = 0; i < order.length;) {
    let end = i;
    for (let j = i; j <= end; j++) end = Math.max(end, reach[j]);
    const rows = order.slice(i, end + 1);
    if (rows.some((id) => table.rows[id].header || headings.has(id))) {
      parts.push(rows);
      open = null;
    } else {
      if (!open) parts.push((open = []));
      const at = firstCell(table, { row: rows[0], column });
      open.push({ rows, said: (table.cells[cellKey(at.row, at.column)]?.text ?? '').trim() });
    }
    i = end + 1;
  }
  return parts;
}

const isBlocks = (part: Block[] | string[]): part is Block[] => typeof part[0] !== 'string';

/** "$1,200.50", "-3", "45%", "(12)" or "1.200,50" as a number. */
export function numberIn(said: string): number | null {
  const found = /^(\()?([-+−]?)\s*[$€£¥₹]?\s*([-−]?)([\d.,\s\u00a0']*\d)\s*[$€£¥₹%]?\)?$/.exec(
    said,
  );
  if (!found) return null;
  const [, bracket, sign, inner, digits] = found;
  let plain = digits.replace(/[\s\u00a0']/g, '');
  const european = /^\d{1,3}(\.\d{3})+(,\d+)?$|^\d+,\d{1,2}$|^\d+,\d{4,}$/.test(plain);
  // (1.234 alone reads as a decimal, as most would write one)
  const thousands = european && (plain.includes(',') || plain.split('.').length > 2);
  plain = thousands ? plain.replace(/\./g, '').replace(',', '.') : plain.replace(/,/g, '');
  const n = Number(plain);
  if (!Number.isFinite(n)) return null;
  return bracket || /[-−]/.test(sign + inner) ? -n : n;
}

/** Whether days come before months where this runs: 1/5 is the first of May. */
function dayFirst(): boolean {
  const parts = new Intl.DateTimeFormat().formatToParts(new Date(2026, 0, 31));
  const at = (type: string) => parts.findIndex((p) => p.type === type);
  return at('day') < at('month');
}

/** Every one of these as a time, or null unless they're all dates. */
function datesIn(said: string[]): number[] | null {
  if (said.length === 0) return null;
  const slashed = said.map((s) => /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/.exec(s));
  if (slashed.every((m) => !!m)) {
    const [first, second] = [1, 2].map((i) => slashed.map((m) => Number(m[i])));
    // As the numbers have to be read, else as they're read here
    const days = first.some((n) => n > 12) || (!second.some((n) => n > 12) && dayFirst());
    const times = slashed.map((m, i) => {
      const year = Number(m[3]) + (m[3].length === 2 ? 2000 : 0);
      const [day, month] = days ? [first[i], second[i]] : [second[i], first[i]];
      return month > 12 || day > 31 ? NaN : Date.UTC(year, month - 1, day);
    });
    return times.some(Number.isNaN) ? null : times;
  }
  const times = said.map((s) => {
    const iso = /^\d{4}-\d{2}(-\d{2})?([T ]\d{2}:\d{2}.*)?$/.test(s);
    // "5 Jan 2026", "January 5, 2026", "Mon, 5 Jan 2026": a month's name and a year
    const named =
      /(^|[^a-z])(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?([^a-z]|$)/i.test(s) &&
      /\b\d{4}\b/.test(s) &&
      s.length < 40;
    return iso || named ? Date.parse(s) : NaN;
  });
  return times.some(Number.isNaN) ? null : times;
}

function valuesOf(said: string[]): { kind: ColumnKind; values: Map<string, number> } {
  const written = Array.from(new Set(said.filter(Boolean)));
  const numbers = new Map<string, number>();
  for (const s of written) {
    const n = numberIn(s);
    if (n !== null) numbers.set(s, n);
  }
  if (written.length > 0 && numbers.size === written.length) {
    return { kind: 'numbers', values: numbers };
  }
  const dates = datesIn(written);
  if (dates) return { kind: 'dates', values: new Map(written.map((s, i) => [s, dates[i]])) };
  return { kind: 'words', values: numbers };
}

const saidIn = (table: Grid, column: string): string[] =>
  stretches(table, column).flatMap((part) => (isBlocks(part) ? part.map((b) => b.said) : []));

export const columnKind = (table: Grid, column: string): ColumnKind =>
  valuesOf(saidIn(table, column)).kind;

/**
 * The table's rows in the order of what this column says: numbers by size,
 * dates by time, words by the alphabet ("item 2" before "item 10"), those
 * that say nothing last. Null when they're in that order already.
 */
export function sortRows(table: Grid, column: string, descending = false): TableChange | null {
  const { values } = valuesOf(saidIn(table, column));
  const words = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  const compare = (a: Block, b: Block) => {
    if (!a.said || !b.said) return Number(!a.said) - Number(!b.said);
    const [x, y] = [values.get(a.said), values.get(b.said)];
    const by =
      x !== undefined && y !== undefined
        ? x - y
        : x !== undefined || y !== undefined
          ? Number(x === undefined) - Number(y === undefined)
          : words.compare(a.said, b.said);
    return descending ? -by : by;
  };
  const next = stretches(table, column).flatMap((part) =>
    isBlocks(part) ? [...part].sort(compare).flatMap((b) => b.rows) : part,
  );
  const order = trackOrder(table.rows);
  if (next.every((id, i) => id === order[i])) return null;
  return { rows: reordered(table.rows, next) };
}
