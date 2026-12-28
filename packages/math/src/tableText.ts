import type { TableCell, TextRun } from '@mavisdraw/types';
import { formatted, textRuns, type FormattedText } from './richText.js';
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
export const fromTsv = (text: string): string[][] =>
  evened(separated(plainLines(text).replace(/\n$/, ''), '\t'));

/** Rows of cells as they're written with a separator between them, up to so many cells. */
function separated(source: string, separator: string, most = Infinity): string[][] {
  const rows: string[][] = [[]];
  const plain = new RegExp(`[^${separator.replace(/[\\\]^-]/, '\\$&')}\\n]*`, 'y');
  const ends = (i: number) => i >= source.length || source[i] === separator || source[i] === '\n';
  let quotes = true;
  let at = 0;
  for (let cells = 0; at <= source.length && cells < most; cells++) {
    let words: string | undefined;
    // A quoted cell, if its closing quote ends it
    if (quotes && source[at] === '"') {
      let close = source.indexOf('"', at + 1);
      while (close >= 0 && source[close + 1] === '"') close = source.indexOf('"', close + 2);
      // (None left to close one: every other quote is just a quote)
      quotes = close >= 0;
      if (quotes && ends(close + 1)) {
        words = source.slice(at + 1, close).replace(/""/g, '"');
        at = close + 1;
      }
    }
    if (words === undefined) {
      plain.lastIndex = at;
      words = plain.exec(source)![0];
      at += words.length;
    }
    rows[rows.length - 1].push(words);
    if (source[at] === '\n') rows.push([]);
    at += 1;
  }
  return rows.filter((row) => row.length > 0);
}

/** What a spreadsheet would run rather than show, when it opens the file. */
const FORMULA = /^[=@\t]|^[+-].*[(|!]/;

/** Rows of cells as a CSV file. */
export function toCsv(rows: readonly (readonly string[])[]): string {
  const cell = (words: string) => {
    const said = FORMULA.test(words) ? `'${words}` : words;
    return /[",\n]|^\s|\s$/.test(said) ? `"${said.replace(/"/g, '""')}"` : said;
  };
  return rows.map((row) => row.map((w) => cell(plainLines(w))).join(',')).join('\r\n') + '\r\n';
}

/**
 * A CSV file's cells, whatever separates them (a comma, a semicolon where
 * that's the decimal point, a tab), up to so many. Null when it's empty.
 */
export function fromCsv(text: string, most = Infinity): string[][] | null {
  let source = plainLines(text.replace(/^\uFEFF/, '')).replace(/\n+$/, '');
  // (Excel's own way to say it)
  const said = /^sep=(.)\n/i.exec(source);
  if (said) source = source.slice(said[0].length);
  if (!source.trim()) return null;
  const width = (separator: string) => {
    const rows = separated(source, separator, 400).slice(0, 10);
    if (rows.length > 1) rows.pop();
    const [first] = rows;
    if (first.length < 2) return 0;
    return first.length * (rows.every((row) => row.length === first.length) ? 1000 : 1);
  };
  const separators = [',', ';', '\t', '|'];
  const separator =
    said?.[1] ?? separators.reduce((best, s) => (width(s) > width(best) ? s : best));
  const rows = separated(source, separator, most);
  // (The mark that keeps a spreadsheet from running it isn't part of what it says)
  const shown = (w: string) => (w[0] === "'" && FORMULA.test(w.slice(1)) ? w.slice(1) : w);
  return evened(rows.map((row) => row.map(shown)));
}

/** Every row as long as the longest. */
function evened(rows: string[][]): string[][] {
  const width = rows.reduce((most, r) => Math.max(most, r.length), 1);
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

/** Which side a column's words are on, where Markdown says (`---:`). */
export type ColumnAlign = TableCell['textAlign'];

/** Rows of cells as a Markdown table; the first is its titles, as Markdown has it. */
export function toMarkdownTable(
  rows: readonly (readonly string[])[],
  aligned: readonly ColumnAlign[] = [],
): string {
  if (rows.length === 0) return '';
  const cell = (words: string) =>
    plainLines(words).trim().replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\n/g, '<br>');
  const line = (row: readonly string[]) => `| ${row.map(cell).join(' | ')} |`;
  const [titles, ...rest] = rows;
  const rules = titles.map((_, c) => (aligned[c] && RULES[aligned[c]]) || '---');
  return [line(titles), `| ${rules.join(' | ')} |`, ...rest.map(line)].join('\n');
}

const RULES: Partial<Record<string, string>> = { center: ':---:', right: '---:' };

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

export interface MarkdownTable {
  rows: string[][];
  /** Which side each column's words are on, when it says for any. */
  aligned?: ColumnAlign[];
  /** How many lines it takes. */
  lines: number;
  /** The first row that says something past its titles (which is left out), if one does. */
  wide?: number;
}

/** The Markdown table that starts at a line; null if none does. */
export function markdownTableAt(lines: readonly string[], at: number): MarkdownTable | null {
  if (!isMarkdownTableAt(lines, at)) return null;
  const rows = [markdownCells(lines[at])];
  let end = at + 2;
  while (end < lines.length && lines[end].includes('|') && lines[end].trim()) {
    rows.push(markdownCells(lines[end]));
    end += 1;
  }
  // As wide as its titles, as Markdown shows it
  const width = rows[0].length;
  const wide = rows.findIndex((row) => row.slice(width).some((words) => words.trim()));
  const aligned = markdownCells(lines[at + 1]).map((rule): ColumnAlign => {
    if (!rule.endsWith(':')) return undefined;
    return rule.startsWith(':') ? 'center' : 'right';
  });
  return {
    rows: evened(rows.map((r) => r.slice(0, width))),
    ...(aligned.some(Boolean) ? { aligned } : {}),
    lines: end - at,
    ...(wide > 0 ? { wide } : {}),
  };
}

/** Text that is one Markdown table and nothing else. */
export function fromMarkdownTable(text: string): MarkdownTable | null {
  const lines = plainLines(text).trim().split('\n');
  const found = markdownTableAt(lines, 0);
  return found && found.lines === lines.length ? found : null;
}

/** In a Markdown table, for a cell that's part of the one to its left, or above it (Markdown has none). */
export const MERGED_LEFT = '<';
export const MERGED_UP = '^';

export interface WrittenCell {
  words: string;
  /** How many rows and columns it's over, when it's merged. */
  over?: [number, number];
}

/** A Markdown table's cells, with those marked as part of another merged into it. */
export function writtenAreas(rows: readonly (readonly string[])[]): WrittenCell[][] {
  const marks = new Set([MERGED_LEFT, MERGED_UP]);
  if (!rows.some((row) => row.some((w) => marks.has(w)))) {
    return rows.map((row) => row.map((words) => ({ words })));
  }
  // Whose each cell is: its own, or the one it says it's part of
  const owners: string[][] = [];
  const areas = new Map<string, { bottom: number; right: number; cells: number }>();
  rows.forEach((row, r) => {
    owners.push([]);
    row.forEach((words, c) => {
      const left = words === MERGED_LEFT && c > 0 ? owners[r][c - 1] : undefined;
      const up = words === MERGED_UP && r > 0 ? owners[r - 1][c] : undefined;
      const owner = left ?? up ?? `${r}:${c}`;
      owners[r][c] = owner;
      const area = areas.get(owner) ?? { bottom: r, right: c, cells: 0 };
      areas.set(owner, {
        bottom: Math.max(area.bottom, r),
        right: Math.max(area.right, c),
        cells: area.cells + 1,
      });
    });
  });
  return rows.map((row, r) =>
    row.map((words, c): WrittenCell => {
      if (marks.has(words)) return { words: '' };
      const area = areas.get(`${r}:${c}`)!;
      const [down, across] = [area.bottom - r + 1, area.right - c + 1];
      // (Not a rectangle: nothing merged can be that)
      return area.cells > 1 && down * across === area.cells
        ? { words, over: [down, across] }
        : { words };
    }),
  );
}

// (Every part ends at the first mark that can't be in it, so a long line takes no longer to read)
const INLINE = new RegExp(
  [
    '`([^`]+)`',
    '\\*\\*\\*([^*]+)\\*\\*\\*',
    '\\*\\*(.+?)\\*\\*',
    '~~(.+?)~~',
    '\\*([^\\s*](?:[^*]*[^\\s*])?)\\*',
    // (Round words, not in them: snake_case_names are names)
    '(?<![\\p{L}\\p{N}_])_([^\\s_](?:[^_]*[^\\s_])?)_(?![\\p{L}\\p{N}_])',
    '\\[([^[\\]]+)\\]\\(((?:[^\\s()]|\\([^\\s()]*\\))+)\\)',
  ].join('|'),
  'u',
);
/** Characters that can start or end a format, as they're written when they don't. */
const MARKS = /[*`~[\]_]|&(?=#\d+;)|<(?=br\s*\/?>)/gi;
/** What's a new line where words are written on one. */
const LINE_BREAK = /<br\s*\/?>/i;
const asCode = (mark: string) => `&#${mark.charCodeAt(0)};`;
const WRITTEN_MARKS = /&#(38|42|96|126|91|93|95|60|94);/g;

/** What a cell of a Markdown table says, with its bold, italic, code and links as formats. */
export function markdownWords(written: string): FormattedText {
  const runs: TextRun[] = [];
  const read = (text: string, look: Omit<TextRun, 'text'>) => {
    let rest = text;
    for (let found = INLINE.exec(rest); found; found = INLINE.exec(rest)) {
      const [all, code, both, bold, strike, starred, scored, linked, url] = found;
      const italic = starred ?? scored;
      if (found.index > 0) runs.push({ ...look, text: rest.slice(0, found.index) });
      if (code !== undefined) runs.push({ ...look, code: true, text: code });
      else if (linked !== undefined) {
        const link = webLink(url);
        read(linked, link ? { ...look, link } : look);
      } else if (strike !== undefined) read(strike, { ...look, strike: true });
      else if (italic !== undefined) read(italic, { ...look, italic: true });
      else if (both !== undefined) read(both, { ...look, bold: true, italic: true });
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

/** Whether a way to write something will do where it goes (between brackets, say). */
export type Fits = (written: string) => boolean;

/** Plain words for a cell of a Markdown table: any that would be read as a format, as they are. */
export function plainMarkdown(words: string, fits: Fits = () => true): string {
  if ([MERGED_LEFT, MERGED_UP].includes(words.trim())) return words.replace(/[<^]/, asCode);
  const read = markdownWords(words);
  const asIs = !read.runs && read.text === words && !LINE_BREAK.test(words) && fits(words);
  return asIs ? words : words.replace(MARKS, asCode);
}

/** The looks Markdown has a way to write, on each word: what's underlined or coloured isn't said. */
function sayable(label: FormattedText): TextRun[] {
  const runs = textRuns(label).map(({ text, bold, italic, strike, code, link }): TextRun => {
    if (!text.trim()) return { text };
    const url = webLink(link)?.replace(/[()[\]]/g, (c) => `%${c.charCodeAt(0).toString(16)}`);
    return {
      text,
      ...(bold && { bold }),
      ...(italic && { italic }),
      ...(strike && { strike }),
      // (A backtick can't be in code)
      ...(code && !text.includes('`') && { code }),
      ...(url && { link: url }),
    };
  });
  return textRuns(formatted(runs));
}

/** The same thing said, whatever look the spaces in it have. */
const saidIn = (runs: readonly TextRun[]): string =>
  runs
    .map(({ text, ...look }) =>
      Array.from(text, (c) => (/\s/.test(c) ? c : c + JSON.stringify(look))).join(''),
    )
    .join('');

/** Which words have their marks (`*`) written so that they're not read as formats. */
type Escaped = 'none' | 'words' | 'code too';

/** A stretch of a line in one look, its marks close round its words. */
function markedUp(run: TextRun, line: string, escaped: Escaped): string {
  const words = line.trim();
  if (!words) return line;
  const { bold, italic, strike, code, link } = run;
  const plain = escaped === 'none' || (code && escaped === 'words');
  let out = plain ? words : words.replace(MARKS, asCode);
  if (code) out = `\`${out}\``;
  if (italic) out = bold || strike ? `_${out}_` : `*${out}*`;
  if (strike) out = `~~${out}~~`;
  if (bold) out = `**${out}**`;
  if (link) out = `[${out}](${link})`;
  const from = line.indexOf(words);
  return line.slice(0, from) + out + line.slice(from + words.length);
}

/** What a cell says as Markdown writes it, bold, italic, code and links included: `markdownWords` reads it. */
export function toMarkdown(label: FormattedText, fits: Fits = () => true): string {
  const runs = sayable(label);
  if (runs.every((run) => Object.keys(run).length === 1)) return plainMarkdown(label.text, fits);
  let out = '';
  for (const escaped of ['none', 'words', 'code too'] as const) {
    const written = ({ text, ...look }: TextRun) =>
      text.split('\n').map((line) => markedUp({ text, ...look }, line, escaped));
    out = runs.map((run) => written(run).join('\n')).join('');
    if (LINE_BREAK.test(out) || !fits(out)) continue;
    if (saidIn(sayable(markdownWords(out))) === saidIn(runs)) break;
  }
  return out;
}
