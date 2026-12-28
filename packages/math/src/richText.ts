import type { TextElement, TextRun } from '@mavisdraw/types';
import { listMarker, type ListKind } from './text.js';

/**
 * Bold, links and such, and lists. A text's words are its `text`; how they look is
 * its `runs`, the same words cut where the format changes. Positions are
 * characters of the text, as in a string.
 */

export interface TextFormat {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  code: boolean;
  /** Words in a colour of their own (hex); null: the text's. */
  color: string | null;
  /** The colour behind them (hex), as from a marker pen. */
  highlight: string | null;
  /** Where the words go when they're clicked (as kept: check it with `parseLink`). */
  link: string | null;
}

/** The formats that are on or off. */
export const TEXT_MARKS = ['bold', 'italic', 'underline', 'strike', 'code'] as const;
export type TextMark = (typeof TEXT_MARKS)[number];

export type FormattedText = Pick<TextElement, 'text' | 'runs'>;

export const PLAIN_FORMAT: Readonly<TextFormat> = {
  bold: false,
  italic: false,
  underline: false,
  strike: false,
  code: false,
  color: null,
  highlight: null,
  link: null,
};

/** A hex colour, or nothing: what's kept goes into styles and files as it is. */
const hex = (value: unknown): string | null =>
  typeof value === 'string' && /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value)
    ? value.toLowerCase()
    : null;

/** A run's look, spelled out. */
export const formatOf = (run: TextRun | undefined): TextFormat => ({
  bold: run?.bold === true,
  italic: run?.italic === true,
  underline: run?.underline === true,
  strike: run?.strike === true,
  code: run?.code === true,
  color: hex(run?.color),
  highlight: hex(run?.highlight),
  link: typeof run?.link === 'string' && run.link ? run.link : null,
});

const run = (text: string, format: TextFormat): TextRun => {
  const out: TextRun = { text };
  for (const mark of TEXT_MARKS) if (format[mark]) out[mark] = true;
  if (format.color) out.color = format.color;
  if (format.highlight) out.highlight = format.highlight;
  if (format.link) out.link = format.link;
  return out;
};

export const sameLook = (a: TextFormat, b: TextFormat): boolean =>
  a.link === b.link &&
  a.color === b.color &&
  a.highlight === b.highlight &&
  TEXT_MARKS.every((mark) => a[mark] === b[mark]);

const isPlain = (r: TextRun) => sameLook(formatOf(r), PLAIN_FORMAT);

/** Neighbours in the same format made one, and empty ones gone. */
function merged(runs: readonly TextRun[]): TextRun[] {
  const out: TextRun[] = [];
  for (const r of runs) {
    if (!r.text) continue;
    const last = out[out.length - 1];
    if (last && sameLook(formatOf(last), formatOf(r))) last.text += r.text;
    else out.push(run(r.text, formatOf(r)));
  }
  return out;
}

export const plainText = (runs: readonly TextRun[]): string => runs.map((r) => r.text).join('');

/** Runs as they're kept on an element: nothing when no part of the text has a format. */
export function storedRuns(runs: readonly TextRun[]): TextRun[] | undefined {
  const out = merged(runs);
  return out.every(isPlain) ? undefined : out;
}

/** The text and format to keep, from runs. */
export const formatted = (runs: readonly TextRun[]): FormattedText => ({
  text: plainText(runs),
  runs: storedRuns(runs),
});

/** Without the space before and after its words. */
export function trimmed(value: FormattedText): FormattedText {
  const { text } = value;
  const from = text.length - text.trimStart().length;
  return formatted(sliceRuns(textRuns(value), from, text.trimEnd().length));
}

const healed = new WeakMap<object, { text: string; runs: TextRun[] }>();

/**
 * A text's words with their format, always exactly `text`. Where its runs
 * say something else (its words were changed without them), the format stays
 * on the words that stayed, and new ones look like those they replace. Runs
 * can come from a file or another browser: anything malformed counts as none.
 */
export function textRuns(label: FormattedText): TextRun[] {
  const { text, runs } = label;
  const plain = () => (text ? [{ text }] : []);
  if (!Array.isArray(runs) || runs.length === 0) return plain();
  const known = healed.get(runs);
  if (known?.text === text) return known.runs;
  const valid = runs.every((r) => !!r && typeof r === 'object' && typeof r.text === 'string');
  const out = valid ? retext(merged(runs), text) : plain();
  healed.set(runs, { text, runs: out });
  return out;
}

/** Whether any of a text has a format. */
export const isFormatted = (label: FormattedText): boolean => !textRuns(label).every(isPlain);

/** The same format on other words. */
function retext(runs: TextRun[], text: string): TextRun[] {
  const before = plainText(runs);
  if (before === text) return runs;
  const shared = Math.min(before.length, text.length);
  let start = 0;
  while (start < shared && before[start] === text[start]) start++;
  let end = 0;
  while (end < shared - start && before[before.length - 1 - end] === text[text.length - 1 - end]) {
    end++;
  }
  const words = text.slice(start, text.length - end);
  return replaceRange(runs, start, before.length - end, words);
}

/** The runs of part of a text. */
export function sliceRuns(runs: readonly TextRun[], from: number, to = Infinity): TextRun[] {
  const out: TextRun[] = [];
  let at = 0;
  for (const r of runs) {
    const text = r.text.slice(Math.max(0, from - at), Math.max(0, to - at));
    if (text) out.push(run(text, formatOf(r)));
    at += r.text.length;
  }
  return out;
}

/**
 * How text typed at a point looks: like the character before it (on a line's
 * first character, like the one after). A link takes in what's typed within
 * it, not what comes after.
 */
export function formatAt(runs: readonly TextRun[], at: number): TextFormat {
  const text = plainText(runs);
  const before = at > 0 && text[at - 1] !== '\n';
  const index = before ? at - 1 : text[at] !== '\n' ? at : -1;
  if (index < 0) return PLAIN_FORMAT;
  const look = formatOf(sliceRuns(runs, index, index + 1)[0]);
  if (!look.link || (before && formatOf(sliceRuns(runs, at, at + 1)[0]).link === look.link)) {
    return look;
  }
  return { ...look, link: null };
}

/** Part of a text replaced: by words in a format of their own, or like those they replace. */
export function replaceRange(
  runs: readonly TextRun[],
  from: number,
  to: number,
  by: string | readonly TextRun[],
): TextRun[] {
  const middle =
    typeof by !== 'string'
      ? by
      : [run(by, to > from ? formatOf(sliceRuns(runs, from, from + 1)[0]) : formatAt(runs, from))];
  return merged([...sliceRuns(runs, 0, from), ...middle, ...sliceRuns(runs, to)]);
}

/** What all of a stretch of text is (spaces don't count); null for a colour or a link they don't share. */
export function rangeFormat(runs: readonly TextRun[], from = 0, to = Infinity): TextFormat {
  const parts = sliceRuns(runs, from, to).filter((r) => r.text.trim());
  if (parts.length === 0) return PLAIN_FORMAT;
  const looks = parts.map(formatOf);
  const all = (mark: TextMark) => looks.every((l) => l[mark]);
  const shared = (what: 'link' | 'color' | 'highlight') =>
    looks.every((l) => l[what] === looks[0][what]) ? looks[0][what] : null;
  return {
    bold: all('bold'),
    italic: all('italic'),
    underline: all('underline'),
    strike: all('strike'),
    code: all('code'),
    color: shared('color'),
    highlight: shared('highlight'),
    link: shared('link'),
  };
}

/** The stretch around a point that opens the same link, or null when none is there. */
export function linkAt(
  runs: readonly TextRun[],
  at: number,
): { from: number; to: number; link: string } | null {
  const stretches: { from: number; to: number; link: string }[] = [];
  let from = 0;
  for (const r of runs) {
    const to = from + r.text.length;
    const { link } = formatOf(r);
    const last = stretches[stretches.length - 1];
    if (link && last?.link === link && last.to === from) last.to = to;
    else if (link) stretches.push({ from, to, link });
    from = to;
  }
  return stretches.find((l) => at >= l.from && at <= l.to) ?? null;
}

/**
 * The colour linked words are drawn in: blue where the text is dark ink, as
 * links are; where it was given a colour, its own (they're underlined too).
 */
export function linkInk(color: string): string {
  const rgb = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  if (!rgb) return color;
  const [r, g, b] = rgb.slice(1).map((c) => parseInt(c, 16));
  const gray = Math.max(r, g, b) - Math.min(r, g, b) < 40;
  if (!gray) return color;
  return r < 100 ? '#1971c2' : r > 200 ? '#74c0fc' : color;
}

export function formatRange(
  runs: readonly TextRun[],
  change: Partial<TextFormat>,
  from = 0,
  to = Infinity,
): TextRun[] {
  return merged([
    ...sliceRuns(runs, 0, from),
    ...sliceRuns(runs, from, to).map((r) => run(r.text, { ...formatOf(r), ...change })),
    ...sliceRuns(runs, to),
  ]);
}

// ── Lists ────────────────────────────────────────────────────

/** Where each line of a text starts and ends (its line break left out). */
export function lineRanges(text: string): { from: number; to: number }[] {
  let from = 0;
  return text.split('\n').map((line) => {
    const range = { from, to: from + line.length };
    from = range.to + 1;
    return range;
  });
}

/** The kind of list all the lines with words are, between two points; null when they aren't one. */
export function listKind(text: string, from = 0, to = Infinity): ListKind | null {
  const lines = lineRanges(text)
    .filter((l) => l.to >= from && l.from <= to)
    .map((l) => text.slice(l.from, l.to));
  // An empty line between items is no reason to say it isn't a list; only empty lines is
  const written = lines.filter((l) => l.trim());
  const kinds = new Set(written.map((l) => listMarker(l)?.kind ?? null));
  return kinds.size === 1 ? [...kinds][0] : null;
}

/** An edit to a text, and where points in it moved to. */
export interface TextEdit {
  runs: TextRun[];
  /** Where a point of the text before is now. */
  moved: (at: number) => number;
}

/** Several replacements at once, in order; a point in a replaced part goes to its end. */
function edited(
  runs: readonly TextRun[],
  changes: { from: number; to: number; text: string }[],
): TextEdit {
  let out: TextRun[] = [...runs];
  for (const c of [...changes].reverse()) {
    // A marker looks like the words it's in front of
    // (their weight, slant and colour: a bullet isn't a link, or crossed out)
    const next = sliceRuns(runs, c.to, c.to + 1)[0];
    const look = next && next.text !== '\n' ? formatOf(next) : formatAt(runs, c.to);
    const { bold, italic, color } = look;
    out = replaceRange(out, c.from, c.to, [run(c.text, { ...PLAIN_FORMAT, bold, italic, color })]);
  }
  return {
    runs: out,
    moved: (at) => {
      let shift = 0;
      for (const c of changes) {
        if (at < c.from) break;
        if (at <= c.to) return c.from + shift + c.text.length;
        shift += c.text.length - (c.to - c.from);
      }
      return at + shift;
    },
  };
}

/**
 * Make the lines between two points a list of this kind, or plain lines if
 * they already are one. Empty lines among others stay empty.
 */
export function toggleList(
  runs: readonly TextRun[],
  kind: ListKind,
  from = 0,
  to = Infinity,
): TextEdit {
  const text = plainText(runs);
  const off = listKind(text, from, to) === kind;
  const lines = lineRanges(text).filter((l) => l.to >= from && l.from <= to);
  const changes: { from: number; to: number; text: string }[] = [];
  let n = 0;
  for (const line of lines) {
    const words = text.slice(line.from, line.to);
    if (!words.trim() && lines.length > 1) continue;
    const marker = listMarker(words);
    const indent = marker ? marker.indent : words.length - words.trimStart().length;
    changes.push({
      from: line.from + (off ? 0 : indent),
      to: line.from + (marker ? marker.length : indent),
      text: off ? '' : kind === 'bullet' ? '• ' : `${++n}. `,
    });
  }
  return renumbered(edited(runs, changes));
}

/** Spaces a list item inside another starts with. */
const INDENT = 3;

/** Move the list items between two points a level in (or out). Null when none of them is one. */
export function indentList(
  runs: readonly TextRun[],
  by: 1 | -1,
  from: number,
  to: number,
): TextEdit | null {
  const text = plainText(runs);
  const changes: { from: number; to: number; text: string }[] = [];
  let items = 0;
  for (const line of lineRanges(text)) {
    if (line.to < from || line.from > to) continue;
    const marker = listMarker(text.slice(line.from, line.to));
    if (!marker) continue;
    items++;
    if (by > 0) {
      if (marker.indent < INDENT * 4) {
        changes.push({ from: line.from, to: line.from, text: ' '.repeat(INDENT) });
      }
    } else if (marker.indent > 0) {
      changes.push({
        from: line.from,
        to: line.from + Math.min(INDENT, marker.indent),
        text: '',
      });
    }
  }
  return items > 0 ? renumbered(edited(runs, changes)) : null;
}

/**
 * Enter at a point: a new line, going on with the list it's in. On an item
 * with nothing in it, the list ends there instead (or goes a level out).
 */
export function breakLine(runs: readonly TextRun[], at: number): TextEdit {
  const text = plainText(runs);
  const line = lineRanges(text).find((l) => at >= l.from && at <= l.to)!;
  const words = text.slice(line.from, line.to);
  const marker = listMarker(words);
  if (!marker || at < line.from + marker.length) {
    return { runs: replaceRange(runs, at, at, '\n'), moved: (p) => (p >= at ? p + 1 : p) };
  }
  if (!words.slice(marker.length).trim()) {
    const out = marker.indent > 0 ? indentList(runs, -1, line.from, line.from) : null;
    return out ?? edited(runs, [{ from: line.from, to: line.to, text: '' }]);
  }
  const next =
    '\n' +
    ' '.repeat(marker.indent) +
    (marker.kind === 'bullet' ? '• ' : `${marker.number! + 1}. `);
  return renumbered({
    runs: replaceRange(runs, at, at, next),
    moved: (p) => (p >= at ? p + next.length : p),
  });
}

/**
 * Numbered items counted on from the first of their list, after an edit; a
 * list inside another counts from 1.
 * Items further in don't interrupt one; anything else ends it.
 */
export function renumbered(edit: TextEdit): TextEdit {
  const text = plainText(edit.runs);
  const changes: { from: number; to: number; text: string }[] = [];
  /** The last number at each indent, while its list goes on. */
  const counts = new Map<number, number>();
  for (const line of lineRanges(text)) {
    const marker = listMarker(text.slice(line.from, line.to));
    const indent = marker ? marker.indent : -1;
    for (const level of [...counts.keys()]) if (level > indent) counts.delete(level);
    if (!marker) continue;
    if (marker.kind === 'bullet') {
      counts.delete(indent);
      continue;
    }
    const last = counts.get(indent);
    const number = last !== undefined ? last + 1 : indent > 0 ? 1 : marker.number!;
    counts.set(indent, number);
    if (number !== marker.number) {
      const from = line.from + indent;
      changes.push({ from, to: from + String(marker.number).length, text: String(number) });
    }
  }
  if (changes.length === 0) return edit;
  const again = edited(edit.runs, changes);
  return { runs: again.runs, moved: (at) => again.moved(edit.moved(at)) };
}

/** A measure of any stretch of a text whose characters differ in format, for `layoutLines`. */
export function measureRuns(
  runs: readonly TextRun[],
  measure: (text: string, format: TextFormat) => number,
): (from: number, to: number) => number {
  if (runs.length === 1) {
    const [only] = runs;
    const format = formatOf(only);
    return (from, to) => measure(only.text.slice(from, to), format);
  }
  return (from, to) =>
    sliceRuns(runs, from, to).reduce((width, r) => width + measure(r.text, formatOf(r)), 0);
}

/**
 * Words on one line cut to a width, ending in "…" in the look of the last
 * ones left; none when not even that fits.
 */
export function fitRuns(
  runs: readonly TextRun[],
  width: number,
  measure: (text: string, format: TextFormat) => number,
): TextRun[] {
  const wide = (some: readonly TextRun[]) =>
    some.reduce((sum, r) => sum + measure(r.text, formatOf(r)), 0);
  if (wide(runs) <= width) return [...runs];
  const cut = (at: number) => {
    const left = plainText(runs).slice(0, at).trimEnd().length;
    const kept = sliceRuns(runs, 0, left);
    return merged([...kept, run('…', formatOf(kept[kept.length - 1]))]);
  };
  let [low, high] = [0, plainText(runs).length];
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (wide(cut(mid)) <= width) low = mid;
    else high = mid - 1;
  }
  return low > 0 ? cut(low) : [];
}
