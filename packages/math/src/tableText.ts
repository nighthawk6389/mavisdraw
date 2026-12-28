import type { TextRun } from '@mavisdraw/types';
import { formatted, type FormattedText } from './richText.js';
import { webLink } from './links.js';

/**
 * Tables as text: what spreadsheets put on the clipboard (tabs between
 * cells), and Markdown's tables. Both ways, words only.
 */

const plainLines = (text: string): string => text.replace(/\r\n?/g, '\n');

/** Rows of cells as a spreadsheet copies them: quoted where a cell has a tab, a line or a quote. */
export function toTsv(rows: readonly (readonly string[])[]): string {
  const cell = (words: string) =>
    /["\t\n]/.test(words) ? `"${words.replace(/"/g, '""')}"` : words;
  return rows.map((row) => row.map((w) => cell(plainLines(w))).join('\t')).join('\n');
}

/** What a spreadsheet copied, as rows of cells (all the same length). */
export function fromTsv(text: string): string[][] {
  const source = plainLines(text).replace(/\n$/, '');
  const rows: string[][] = [[]];
  let at = 0;
  while (at <= source.length) {
    const row = rows[rows.length - 1];
    let words: string;
    // A quoted cell, if its closing quote ends it
    const quoted = source[at] === '"' && /^"((?:[^"]|"")*)"(?=\t|\n|$)/.exec(source.slice(at));
    if (quoted) {
      words = quoted[1].replace(/""/g, '"');
      at += quoted[0].length;
    } else {
      const next = source.slice(at).search(/[\t\n]/);
      const end = next < 0 ? source.length : at + next;
      words = source.slice(at, end);
      at = end;
    }
    row.push(words);
    if (source[at] === '\n') rows.push([]);
    at += 1;
  }
  return evened(rows);
}

/** Every row as long as the longest. */
function evened(rows: string[][]): string[][] {
  const width = Math.max(1, ...rows.map((r) => r.length));
  return rows.map((r) => [...r, ...Array<string>(width - r.length).fill('')]);
}

/**
 * Whether plain text is cells rather than words: a few lines with the same
 * number of tabs, and not all of them indented (that's code).
 */
export function looksLikeCells(text: string): boolean {
  const lines = plainLines(text).replace(/\n+$/, '').split('\n');
  if (!text.includes('\t')) return false;
  if (text.includes('"')) {
    const rows = fromTsv(text);
    return rows.length > 1 && rows[0].length > 1 && rows.some((r) => r[0].trim());
  }
  const tabs = lines.map((l) => l.split('\t').length - 1);
  return (
    lines.length > 1 &&
    tabs[0] > 0 &&
    tabs.every((n) => n === tabs[0]) &&
    lines.filter((l) => l.startsWith('\t')).length <= lines.length / 2
  );
}

/** Rows of cells as a Markdown table; the first is its titles, as Markdown has it. */
export function toMarkdownTable(rows: readonly (readonly string[])[]): string {
  if (rows.length === 0) return '';
  const cell = (words: string) =>
    plainLines(words).trim().replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\n/g, '<br>');
  const line = (row: readonly string[]) => `| ${row.map(cell).join(' | ')} |`;
  const [titles, ...rest] = rows;
  return [line(titles), `| ${titles.map(() => '---').join(' | ')} |`, ...rest.map(line)].join('\n');
}

const RULE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

/** A line of a Markdown table's cells. */
function markdownCells(line: string): string[] {
  const inner = line.trim().replace(/^\|/, '');
  const cells: string[] = [''];
  for (let i = 0; i < inner.length; i++) {
    if (inner[i] === '\\' && i + 1 < inner.length && /[\\|]/.test(inner[i + 1])) {
      cells[cells.length - 1] += inner[++i];
    } else if (inner[i] === '|') cells.push('');
    else cells[cells.length - 1] += inner[i];
  }
  // (The bar that closes the line starts no cell)
  if (cells.length > 1 && !cells[cells.length - 1].trim()) cells.pop();
  return cells.map((c) => c.trim().replace(/<br\s*\/?>/gi, '\n'));
}

/** Whether a Markdown table starts at this line: titles, then a rule of dashes under them. */
export function isMarkdownTableAt(lines: readonly string[], at: number): boolean {
  const [titles, rule] = [lines[at], lines[at + 1]];
  return (
    !!titles?.includes('|') &&
    !!rule &&
    rule.includes('-') &&
    RULE.test(rule) &&
    markdownCells(titles).length === markdownCells(rule).length
  );
}

/** The Markdown table that starts at a line, and how many lines it takes; null if none does. */
export function markdownTableAt(
  lines: readonly string[],
  at: number,
): { rows: string[][]; lines: number } | null {
  if (!isMarkdownTableAt(lines, at)) return null;
  const rows = [markdownCells(lines[at])];
  let end = at + 2;
  while (end < lines.length && lines[end].includes('|') && lines[end].trim()) {
    rows.push(markdownCells(lines[end]));
    end += 1;
  }
  // As wide as its titles, as Markdown shows it
  const width = rows[0].length;
  return { rows: evened(rows.map((r) => r.slice(0, width))), lines: end - at };
}

/** Text that is one Markdown table and nothing else. */
export function fromMarkdownTable(text: string): string[][] | null {
  const lines = plainLines(text).trim().split('\n');
  const found = markdownTableAt(lines, 0);
  return found && found.lines === lines.length ? found.rows : null;
}

// (Every part ends at the first mark that can't be in it, so a long line takes no longer to read)
const INLINE =
  /`([^`]+)`|\*\*(.+?)\*\*|~~(.+?)~~|\*([^\s*](?:[^*]*[^\s*])?)\*|\[([^[\]]+)\]\(((?:[^\s()]|\([^\s()]*\))+)\)/;
const MARKS = /[*`~[]/g;
const WRITTEN_MARKS = /&#(42|96|126|91);/g;

/** What a cell of a Markdown table says, with its bold, italic, code and links as formats. */
export function markdownWords(written: string): FormattedText {
  const runs: TextRun[] = [];
  const read = (text: string, look: Omit<TextRun, 'text'>) => {
    let rest = text;
    for (let found = INLINE.exec(rest); found; found = INLINE.exec(rest)) {
      const [all, code, bold, strike, italic, linked, url] = found;
      if (found.index > 0) runs.push({ ...look, text: rest.slice(0, found.index) });
      if (code !== undefined) runs.push({ ...look, code: true, text: code });
      else if (linked !== undefined) {
        const link = webLink(url);
        read(linked, link ? { ...look, link } : look);
      } else if (strike !== undefined) read(strike, { ...look, strike: true });
      else if (italic !== undefined) read(italic, { ...look, italic: true });
      else read(bold, { ...look, bold: true });
      rest = rest.slice(found.index + all.length);
    }
    if (rest) runs.push({ ...look, text: rest });
  };
  read(written, {});
  return formatted(
    runs.map((run) => ({
      ...run,
      text: run.text.replace(WRITTEN_MARKS, (_, code: string) => String.fromCharCode(Number(code))),
    })),
  );
}

/** Plain words for a cell of a Markdown table: any that would be read as a format, as they are. */
export function plainMarkdown(words: string): string {
  const read = markdownWords(words);
  return read.runs || read.text !== words
    ? words.replace(MARKS, (mark) => `&#${mark.charCodeAt(0)};`)
    : words;
}
