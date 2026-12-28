import type { TableCell } from '@mavisdraw/types';
import {
  cellKey,
  formatRange,
  formatted,
  fromMarkdownTable,
  fromTsv,
  looksLikeCells,
  markdownWords,
  TABLE,
  textRuns,
  toTsv,
} from '@mavisdraw/math';
import { labelHtml } from '@mavisdraw/compat/html';
import { toast } from '../stores/toastStore';
import type { PickedCells } from './cells';
import { pastedText } from './pastedText';

type Cells = TableCell[][];

const TAGS = { bold: 'b', italic: 'i', underline: 'u', strike: 's', code: 'code' };

/** Picked cells for the clipboard, as spreadsheets and documents put theirs on it. */
export function copiedCells({ table, rows, columns }: PickedCells): { text: string; html: string } {
  const cells = rows.map((row) =>
    columns.map((column): TableCell => table.cells[cellKey(row, column)] ?? { text: '' }),
  );
  const html = cells
    .map((row) => `<tr>${row.map((cell) => `<td>${labelHtml(cell, TAGS)}</td>`).join('')}</tr>`)
    .join('');
  return {
    text: toTsv(cells.map((row) => row.map((cell) => cell.text))),
    html: `<table>${html}</table>`,
  };
}

/** Rows as wide as the widest, and no more of them than a table holds. */
function squared(rows: Cells): Cells | null {
  const wide = Math.min(TABLE.maxCells, Math.max(0, ...rows.map((row) => row.length)));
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
 * and nothing besides it), or Markdown's. Null for anything else.
 */
export function readCells(text: string, html = ''): Cells | null {
  const found = html ? tableIn(html) : null;
  if (found) return squared(found);
  if (looksLikeCells(text)) {
    return squared(fromTsv(text).map((row) => row.map((words) => ({ text: words }))));
  }
  const rows = fromMarkdownTable(text);
  return rows && squared(rows.map((row) => row.map(markdownWords)));
}

function tableIn(html: string): Cells | null {
  if (!/<table[\s>]/i.test(html)) return null;
  // (Parsed on its own: nothing in it loads or runs)
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('style, script, meta, title').forEach((el) => el.remove());
  const table = doc.querySelector('table');
  const words = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, '');
  if (!table || words(doc.body) !== words(table)) return null;
  const rows: Cells = [];
  Array.from(table.rows).forEach((tr, r) => {
    const row = (rows[r] ??= []);
    for (const td of Array.from(tr.cells)) {
      // A cell over several: its words in the first, the others empty
      let c = 0;
      while (row[c]) c += 1;
      const cell = pastedCell(td);
      const [down, across] = [Math.min(td.rowSpan, 200), Math.min(td.colSpan, 200)];
      for (let i = 0; i < Math.max(1, down); i++) {
        for (let j = 0; j < Math.max(1, across); j++) {
          (rows[r + i] ??= [])[c + j] = i === 0 && j === 0 ? cell : { text: '' };
        }
      }
    }
  });
  const cells = rows
    .slice(0, table.rows.length)
    .map((row) => Array.from(row, (c) => c ?? { text: '' }));
  // (One cell is a page's way of laying itself out, or just words)
  return cells.length * Math.max(0, ...cells.map((row) => row.length)) > 1 ? cells : null;
}

function pastedCell(td: HTMLTableCellElement): TableCell {
  const words = (td.textContent ?? '').replace(/[ \t\r\n]+/g, ' ').trim();
  const read = td.querySelector('*') ? pastedText('', td.innerHTML) : { text: words };
  const text = read.text.trim();
  if (text !== read.text) return { text };
  // Titles, and what a spreadsheet styles as bold (its cells, not their words)
  const bold =
    td.tagName === 'TH' ||
    Number(td.style.fontWeight || 0) >= 600 ||
    td.style.fontWeight === 'bold';
  const { runs } = bold && text ? formatted(formatRange(textRuns(read), { bold: true })) : read;
  return { text, ...(runs ? { runs } : {}) };
}
