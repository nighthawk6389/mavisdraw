import type { TableCell } from '@mavisdraw/types';
import {
  cellKey,
  formatRange,
  formatted,
  fromCsv,
  fromMarkdownTable,
  fromTsv,
  isCovered,
  looksLikeCells,
  markdownWords,
  mergedCells,
  numberIn,
  TABLE,
  textRuns,
  toTsv,
  writtenAreas,
} from '@mavisdraw/math';
import { labelHtml, readLabelHtml } from '@mavisdraw/compat/html';
import { toast } from '../stores/toastStore';
import type { PickedCells } from './cells';
import { lookAttributes, lookOfCell, ownLook, sheetStyles, type ReadLook } from './cellLooks';
import { pastedText } from './pastedText';

/** A cell from the clipboard: `over` how many rows and columns, when it was merged. */
export type PastedCell = TableCell & { over?: [number, number] };

type Cells = PastedCell[][];

const TAGS = { bold: 'b', italic: 'i', underline: 'u', strike: 's', code: 'code' };

/** Picked cells for the clipboard, as spreadsheets and documents put theirs on it. */
export function copiedCells({ table, rows, columns }: PickedCells): { text: string; html: string } {
  const merged = mergedCells(table);
  const cells = rows.map((row) =>
    columns.map((column): TableCell | null =>
      isCovered(table, row, column) ? null : (table.cells[cellKey(row, column)] ?? { text: '' }),
    ),
  );
  /** How many of the picked rows and columns a cell is over, as HTML says it. */
  const spans = (r: number, c: number) => {
    const area = merged.get(cellKey(rows[r], columns[c]));
    if (!area) return '';
    const down = area.rows.filter((id) => rows.includes(id)).length;
    const across = area.columns.filter((id) => columns.includes(id)).length;
    return `${down > 1 ? ` rowspan="${down}"` : ''}${across > 1 ? ` colspan="${across}"` : ''}`;
  };
  // (One merged from outside what's picked is an empty cell here)
  const elsewhere = (r: number, c: number) => {
    const from = merged.get(cellKey(rows[r], columns[c]))!.cell;
    return !rows.includes(from.row) || !columns.includes(from.column);
  };
  const html = cells
    .map((row, r) => {
      const tds = row.map((cell, c) => {
        if (cell) {
          const look = lookAttributes(table, { row: rows[r], column: columns[c] }, cell);
          return `<td${spans(r, c)}${look}>${labelHtml(cell, TAGS)}</td>`;
        }
        return elsewhere(r, c) ? '<td></td>' : '';
      });
      return `<tr>${tds.join('')}</tr>`;
    })
    .join('');
  return {
    text: toTsv(cells.map((row) => row.map((cell) => cell?.text ?? ''))),
    html: `<table style="border-collapse: collapse">${html}</table>`,
  };
}

/** Rows as wide as the widest, and no more of them than a table holds. */
function squared(rows: Cells): Cells | null {
  const widest = rows.reduce((most, row) => Math.max(most, row.length), 0);
  const wide = Math.min(TABLE.maxColumns, widest);
  if (wide === 0) return null;
  const room = Math.max(1, Math.floor(TABLE.maxCells / wide));
  if (rows.length > room) {
    toast(
      `A table holds ${TABLE.maxCells.toLocaleString()} cells: the first ${room} rows are in it`,
    );
  }
  return rows
    .slice(0, room)
    .map((row) => Array.from({ length: wide }, (_, i) => row[i] ?? { text: '' }));
}

/**
 * Cells copied elsewhere: from a spreadsheet, a document or a page (a table,
 * and nothing besides it), or Markdown's. Null for anything else. `one`: a
 * single cell is cells too (into a table, not onto the canvas).
 */
export function readCells(text: string, html = '', { one = false } = {}): Cells | null {
  const found = html ? tableIn(html, one ? 1 : 2) : null;
  if (found) return squared(found);
  if (looksLikeCells(text)) {
    return squared(fromTsv(text).map((row) => row.map((words) => ({ text: words }))));
  }
  const table = fromMarkdownTable(text);
  return (
    table &&
    squared(
      writtenAreas(table.rows).map((row) =>
        row.map(({ words, over }, c) => {
          const side = table.aligned?.[c];
          return {
            ...markdownWords(words),
            ...(side ? { textAlign: side } : {}),
            ...(over ? { over } : {}),
          };
        }),
      ),
    )
  );
}

/** A CSV file's cells, whatever separates them; its numbers line up on the right, as in a spreadsheet. */
export function readCsv(text: string): Cells | null {
  const rows = fromCsv(text, 2 * TABLE.maxCells);
  if (!rows) return null;
  const numbers = rows[0].map((_, c) => {
    const said = rows.slice(1).flatMap((row) => row[c].trim() || []);
    return said.length > 0 && said.every((words) => numberIn(words) !== null);
  });
  return squared(
    rows.map((row) =>
      row.map((words, c) => ({
        text: words.trim(),
        ...(numbers[c] ? { textAlign: 'right' as const } : {}),
      })),
    ),
  );
}

function tableIn(html: string, least: number): Cells | null {
  if (!/<table[\s>]/i.test(html)) return null;
  // (Parsed on its own: nothing in it loads or runs)
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const sheet = sheetStyles(doc);
  doc.querySelectorAll('style, script, meta, title').forEach((el) => el.remove());
  const table = doc.querySelector('table');
  const words = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, '');
  if (!table || words(doc.body) !== words(table)) return null;
  const rows: Cells = [];
  Array.from(table.rows).forEach((tr, r) => {
    const row = (rows[r] ??= []);
    for (const td of Array.from(tr.cells)) {
      // A cell over several: its words in the first, the others are part of it
      let c = 0;
      while (row[c]) c += 1;
      const cell = pastedCell(td, sheet);
      const [down, across] = [Math.min(td.rowSpan, 200), Math.min(td.colSpan, 200)];
      for (let i = 0; i < Math.max(1, down); i++) {
        for (let j = 0; j < Math.max(1, across); j++) {
          const first = i === 0 && j === 0;
          const over = first && down * across > 1 ? { over: [down, across] as const } : {};
          (rows[r + i] ??= [])[c + j] = first ? ({ ...cell, ...over } as PastedCell) : { text: '' };
        }
      }
    }
  });
  // (One cell is a page's way of laying itself out, or just words)
  if (table.querySelectorAll('td, th').length < least) return null;
  return rows.slice(0, table.rows.length).map((row) => Array.from(row, (c) => c ?? { text: '' }));
}

function pastedCell(
  td: HTMLTableCellElement,
  sheet: ReadonlyMap<Element, CSSStyleDeclaration[]>,
): TableCell {
  // From a table here: just as it was
  const own = ownLook(td);
  if (own) return { ...own, ...readLabelHtml(td.innerHTML, {}, { colours: true }) };
  const words = (td.textContent ?? '').replace(/[ \t\r\n]+/g, ' ').trim();
  const read = td.querySelector('*') ? pastedText('', td.innerHTML) : { text: words };
  const { look, ...marks } = lookOfCell(td, sheet);
  const text = read.text.trim();
  if (text !== read.text || !text) return { ...look, text };
  // Titles, and what a spreadsheet says of its cells rather than their words
  const { runs } = Object.values(marks).some(Boolean)
    ? formatted(formatRange(textRuns(read), marked(marks)))
    : read;
  return { ...look, text, ...(runs ? { runs } : {}) };
}

/** Only those that are on: words in bold in a cell that isn't stay so. */
const marked = (marks: Omit<ReadLook, 'look'>) =>
  Object.fromEntries(Object.entries(marks).filter(([, on]) => on));
