import type { TableCell } from '@mavisdraw/types';
import {
  cellKey,
  formatRange,
  formatted,
  fromMarkdownTable,
  fromTsv,
  isCovered,
  looksLikeCells,
  markdownWords,
  mergedCells,
  TABLE,
  textRuns,
  toTsv,
  writtenAreas,
} from '@mavisdraw/math';
import { labelHtml } from '@mavisdraw/compat/html';
import { toast } from '../stores/toastStore';
import type { PickedCells } from './cells';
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
        if (cell) return `<td${spans(r, c)}>${labelHtml(cell, TAGS)}</td>`;
        return elsewhere(r, c) ? '<td></td>' : '';
      });
      return `<tr>${tds.join('')}</tr>`;
    })
    .join('');
  return {
    text: toTsv(cells.map((row) => row.map((cell) => cell?.text ?? ''))),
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
  return (
    rows &&
    squared(
      writtenAreas(rows).map((row) =>
        row.map(({ words, over }) => ({ ...markdownWords(words), ...(over ? { over } : {}) })),
      ),
    )
  );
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
      // A cell over several: its words in the first, the others are part of it
      let c = 0;
      while (row[c]) c += 1;
      const cell = pastedCell(td);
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
  if (table.querySelectorAll('td, th').length < 2) return null;
  return rows.slice(0, table.rows.length).map((row) => Array.from(row, (c) => c ?? { text: '' }));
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
