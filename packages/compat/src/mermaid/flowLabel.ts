import type { TextRun } from '@mavisdraw/types';
import { formatted, markdownWords, textRuns, type FormattedText } from '@mavisdraw/math';
import { readLabelHtml } from '../html';
import { iconNamed } from './flowShapes';

/** What a label in a flowchart says, with its formats. */
export interface FlowLabel {
  text: string;
  /** The words with their formats, when they have any. */
  runs?: TextRun[];
  /** An icon it's written with (`fa:fa-user`), from the library here. */
  icon?: string;
}

/** The HTML Mermaid reads in a label. Anything else in angle brackets is words (`List<String>`). */
const TAGS =
  /<(?!\/?(?:a|b|strong|i|em|u|ins|s|del|strike|code|kbd|mark|span|font|small|big|sub|sup|br|hr|p|div|ul|ol|li|h[1-6]|center)\b[^<>]*>)/gi;
/** `fa:fa-user`, `fab:fa-aws`: which set, and which icon of it. */
const ICON = /\bfa[a-z]?:fa-[a-z0-9-]+/gi;

/**
 * A label as it's written between its brackets (or bars): in quotes or not,
 * plain or Markdown (in backticks), over several lines, with HTML and
 * characters by their number (`#9829;`).
 */
export function readFlowLabel(raw: string): FlowLabel {
  let written = raw.trim();
  if (written.length > 1 && written.startsWith('"') && written.endsWith('"')) {
    written = written.slice(1, -1).trim();
  }
  const markdown = written.length > 1 && written.startsWith('`') && written.endsWith('`');
  if (markdown) written = written.slice(1, -1);

  const icons = written.match(ICON) ?? [];
  if (icons.length > 0) written = written.replace(ICON, '');
  const icon = icons.map(iconNamed).find(Boolean);

  const lines = linesOf(written);
  const words = markdown ? inMarkdown(lines) : inHtml(lines);
  return { ...words, ...(icon ? { icon } : {}) };
}

/** Words written on a line by themselves (a message, a note): in quotes, the quotes are theirs. */
export const readWords = (raw: string): FormattedText => inHtml(linesOf(raw));

/** The lines of what's written, characters by their number (`#9829;`) as HTML has them. */
const linesOf = (written: string): string =>
  written
    .replace(/#(\d+|x[0-9a-f]+|[a-z][a-z0-9]*);/gi, (_, name: string) =>
      /^x?\d/i.test(name) ? `&#${name};` : `&${name};`,
    )
    .replace(/\\n|<br\s*\/?>/gi, '\n')
    .split('\n')
    .map((line) => line.trim())
    .join('\n')
    .trim();

const inHtml = (lines: string): FormattedText =>
  readLabelHtml(
    lines.replace(TAGS, '&lt;').replace(/\n/g, /<[a-z]/i.test(lines) ? '<br>' : '\n'),
    {},
    {
      colours: true,
    },
  );

/** (Characters by number are put in once the marks are read: `#42;` isn't one) */
function inMarkdown(lines: string): FormattedText {
  return formatted(
    textRuns(markdownWords(lines)).map((run) => ({
      ...run,
      text: run.text.includes('&') ? readLabelHtml(run.text.replace(/</g, '&lt;')).text : run.text,
    })),
  );
}
