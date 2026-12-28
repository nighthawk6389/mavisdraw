import type { TextRun } from '@mavisdraw/types';
import {
  formatOf,
  formatRange,
  formatted,
  lineRanges,
  listMarker,
  markdownWords,
  nameChange,
  nameRead,
  nameText,
  plainMarkdown,
  sliceRuns,
  textRuns,
  toMarkdown,
  webLink,
  type Fits,
  type FormattedText,
  type Named,
} from '@mavisdraw/math';
import { labelName, labelParts, renamedWith } from './labels.js';

/**
 * Labels as the Markdown writes them: a name on one line, in quotes, with its
 * formats as Markdown has them and a line break as `<br>`; what's under it, a
 * line of Markdown each. Wherever else a name is said it's said plain, and
 * read plain however it's written.
 */

const LINE_BREAKS = /<br\s*\/?>/gi;

/** On one line, in single quotes: names are written in double ones. */
const oneLine = (text: string) => text.replace(/\s+/g, ' ').replace(/"/g, "'").trim();

/** A name with its formats, on one line. */
export function writtenLabel(label: FormattedText, fits?: Fits): string {
  return toMarkdown(label, fits)
    .trim()
    .split('\n')
    .map((line) => {
      // (How far a list's item is in says what it's under)
      const indent = listMarker(line) ? (/^\s*/.exec(line)?.[0] ?? '') : '';
      return indent + oneLine(line);
    })
    .join('<br>');
}

/** A name alone, as everything that refers to it says it. */
export const writtenName = (name: string): string => plainMarkdown(oneLine(name));

/** What a name as written says, with its formats. */
export function readLabel(written: string): FormattedText {
  return markdownWords(written.trim().replace(LINE_BREAKS, '\n'));
}

/** What a name as written is: its words, on one line. */
export function readName(written: string): string {
  const plain = /[*_~`[&<]/.test(written) ? readLabel(written).text : written;
  // (Nothing but marks: that's its name, then)
  return oneLine(plain) || oneLine(written);
}

/** Names compared: however they're written, on however many lines. */
export const nameKey = (name: string): string => readName(name).toLowerCase();

/** What a connection says, as it goes between brackets: any in it are in pairs. */
const IN_BRACKETS = /^(?:[^[\]]|\[[^[\]]*\])*$/;
export const writtenOnConnection = (label: FormattedText): string =>
  writtenLabel(label, (written) => IN_BRACKETS.test(written));

/** What's under a label's name, a line of Markdown each; none for nothing. */
export function writtenDetails(label: FormattedText): string[] {
  const { details } = labelParts(label);
  if (!details.text) return [];
  const runs = textRuns(details);
  return lineRanges(details.text).map(({ from, to }) =>
    toMarkdown(formatted(sliceRuns(runs, from, to))),
  );
}

/** Text with lists as Markdown usually has them (`- item`), with their items as labels do. */
export const withBullets = (text: string): string =>
  text.replace(/\r\n?/g, '\n').replace(/^([^\S\n]*)[-*+] +(?=\S)/gm, '$1• ');

/** The lines under a name, read. */
export const readDetails = (lines: readonly string[]): FormattedText[] => lines.map(markdownWords);

const joined = (lines: readonly FormattedText[]): FormattedText =>
  formatted(lines.flatMap((line, i) => [...(i > 0 ? [{ text: '\n' }] : []), ...textRuns(line)]));

/** A label from its name and the lines under it (whose first item can be the name). */
export function labelWith(name: FormattedText, lines: readonly FormattedText[]): FormattedText {
  const details = joined(lines);
  if (!details.text.trim()) return name;
  if (!name.text.trim() || nameKey(labelName(details.text)) === nameKey(name.text)) return details;
  return joined([name, details]);
}

/**
 * Words as they're written now, still with what Markdown can't say of those
 * that were there before: underline, colours and links to other diagrams.
 */
export function carriedOver(was: FormattedText, says: FormattedText): FormattedText {
  const before = textRuns(was);
  const unsaid = before.some((run) => Object.keys(unsaidOf(run)).length > 0);
  if (!unsaid) return says;
  const [from, to] = [was.text, says.text];
  const shared = Math.min(from.length, to.length);
  let start = 0;
  while (start < shared && from[start] === to[start]) start++;
  let end = 0;
  while (end < shared - start && from[from.length - 1 - end] === to[to.length - 1 - end]) end++;
  const looks = before.flatMap((run) => Array<TextRun>(run.text.length).fill(run));
  const lookThen = (at: number) =>
    at < start
      ? looks[at]
      : at >= to.length - end
        ? looks[at - to.length + from.length]
        : undefined;
  let at = 0;
  return formatted(
    textRuns(says).flatMap((run) =>
      run.text.split('').map((text) => {
        const then = lookThen(at++);
        return { ...(then && unsaidOf(then)), ...run, text };
      }),
    ),
  );
}

/** What there is to a run that Markdown can't say. */
function unsaidOf(run: TextRun): Partial<TextRun> {
  const { underline, color, highlight, link } = formatOf(run);
  return {
    ...(underline && { underline }),
    ...(color && { color }),
    ...(highlight && { highlight }),
    ...(link && !webLink(link) && { link }),
  };
}

export interface LabelEdit {
  /** What it's called from now on, its formats staying on the words that stay. */
  name?: string;
  /** …or in the formats written, as Markdown has them. */
  written?: string;
  /** What's under its name, as lines of Markdown ('' for nothing); left out: what's there. */
  under?: string;
}

/**
 * A name as a nested system or a frame can have it, in Markdown: on one line,
 * with no links in it (what it's the name of has one). None when nothing in
 * it has a format.
 */
export function writtenTitle(written: string): string | undefined {
  const { text, runs } = readLabel(written);
  const name = formatted(
    formatRange(textRuns({ text: text.replace(/\s/g, ' '), runs }), { link: null }),
  );
  return name.runs && writtenLabel(name);
}

/** What giving a nested system or a frame another name, or other formats, changes in it. */
export function namedAs(el: Named, { name, written }: LabelEdit): Partial<Named> {
  const was = nameText(el);
  const { text, runs } = was;
  return written === undefined
    ? nameChange(el, relabelled({ text, runs }, { name }, true))
    : nameRead(el, relabelled({ text, runs }, { written }, true));
}

/**
 * A label with another name, or something else under it. `whole`: all it says
 * is its name, as with a note's or a connector's.
 */
export function relabelled(
  was: FormattedText,
  { name, written, under }: LabelEdit,
  whole = false,
): FormattedText {
  const { name: title, details } = whole ? { name: was, details: { text: '' } } : labelParts(was);
  const called =
    written !== undefined
      ? carriedOver(title, readLabel(written))
      : name !== undefined && oneLine(name) !== oneLine(title.text)
        ? formatted(textRuns({ text: name, runs: title.runs && textRuns(title) }))
        : null;
  if (whole) return called ?? was;
  if (under === undefined) return called ? renamedWith(was, called) : was;
  // Lines that say what one did keep what Markdown can't say of it
  const lines = textRuns(details);
  const free = lineRanges(details.text).map(({ from, to }) =>
    formatted(sliceRuns(lines, from, to)),
  );
  const read = readDetails(under.replace(/\r\n?/g, '\n').trimEnd().split('\n')).map((line) => {
    const at = free.findIndex((l) => l.text.trim() === line.text.trim());
    return at < 0 ? line : carriedOver(free.splice(at, 1)[0], line);
  });
  return labelWith(called ?? title, read);
}
