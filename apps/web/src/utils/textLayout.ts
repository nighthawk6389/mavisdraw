import type { FontFamily, TextElement, TextRun } from '@mavisdraw/types';
import {
  formatOf,
  layoutLines,
  lineOffsets,
  lineRanges,
  linesWidth,
  listMarker,
  measureRuns,
  sliceRuns,
  textRuns,
  type LineRoom,
  type TextFormat,
  type TextLine,
} from '@mavisdraw/math';
import { cssFont } from './fonts';

// Shared with exports (packages/math): what's measured is what's drawn
export { wrapLines } from '@mavisdraw/math';

let measureCtx: CanvasRenderingContext2D | null | undefined;

/** A measure of text in a font (canvas units); rough without a canvas (tests). */
function measurer(fontSize: number, family: FontFamily | string | undefined) {
  if (measureCtx === undefined) {
    measureCtx =
      typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  }
  const ctx = measureCtx;
  return ctx
    ? (s: string, format: TextFormat) => {
        ctx.font = cssFont(fontSize, family, format);
        return ctx.measureText(s).width;
      }
    : (s: string) => s.length * fontSize * 0.6;
}

/** A text's lines once wrapped to `maxWidth`, as they're drawn (bold is wider). */
export function wrappedLines(
  text: string,
  maxWidth: LineRoom,
  fontSize: number,
  family: FontFamily | string | undefined,
  runs?: TextRun[],
): TextLine[] {
  const measure = measureRuns(textRuns({ text, runs }), measurer(fontSize, family));
  return layoutLines(text, maxWidth, measure);
}

/** What free text's box has beside its longest line: its outline, and connectors, are right at it. */
export const FREE_TEXT_ROOM = 2;

/** How tall a label's text is once wrapped to `maxWidth` (canvas units). */
export function wrappedTextHeight(
  text: string,
  maxWidth: LineRoom,
  fontSize: number,
  family: FontFamily | string | undefined,
  lineHeight: number,
  runs?: TextRun[],
): number {
  return wrappedLines(text, maxWidth, fontSize, family, runs).length * fontSize * lineHeight;
}

/** The box text takes once wrapped to `maxWidth`: its widest line, and its lines' height. */
export function wrappedTextSize(
  text: string,
  maxWidth: LineRoom,
  fontSize: number,
  family: FontFamily | string | undefined,
  lineHeight: number,
  runs?: TextRun[],
): { width: number; height: number } {
  const lines = wrappedLines(text, maxWidth, fontSize, family, runs);
  return { width: linesWidth(lines), height: lines.length * fontSize * lineHeight };
}

/** What of a text decides how wide its words are. */
type Words = Pick<TextElement, 'text' | 'runs' | 'fontSize' | 'fontFamily' | 'lineHeight'>;

/** How wide a text's longest word is. */
export function widestWord(label: Words): number {
  // Each word on a line of its own
  const apart = (text: string) => text.replace(/\s/g, '\n');
  return wrappedTextSize(
    apart(label.text),
    Infinity,
    label.fontSize,
    label.fontFamily,
    label.lineHeight,
    label.runs?.map((r) => ({ ...r, text: apart(r.text) })),
  ).width;
}

/** A word longer than this is broken over lines rather than making what it's in wider. */
const LONG_WORD = 240;

/**
 * How wide a text's box has to be to keep its words whole, but for one that
 * goes on and on (an address, say): that's broken anyway.
 */
export function wordRoom(label: Words): number {
  const widest = widestWord(label);
  return widest > LONG_WORD ? 0 : widest;
}

/** Linked words as drawn on one line, in canvas units from the top left of the text's box. */
export interface LinkedWords {
  link: string;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Where a text's linked words are drawn: in its box, or, given `maxWidth`
 * (a connector's label), centred about a point.
 */
export function linkedWords(el: TextElement, maxWidth?: LineRoom): LinkedWords[] {
  const { text, fontSize, fontFamily, containerId } = el;
  const runs = textRuns(el);
  const wraps = !!el.width && (!!containerId || el.autoResize === false);
  const lines = wrappedLines(
    text,
    maxWidth ?? (wraps ? el.width : Infinity),
    fontSize,
    fontFamily,
    runs,
  );
  const height = fontSize * el.lineHeight;
  const total = lines.length * height;
  const width = maxWidth === undefined ? el.width : linesWidth(lines);
  const offsets = lineOffsets(lines, width, el.textAlign);
  const left = maxWidth === undefined ? 0 : -width / 2;
  const middle = (el.height - total) / 2;
  const top =
    maxWidth !== undefined
      ? -total / 2
      : ({ top: 0, middle, bottom: middle * 2 }[el.verticalAlign] ?? 0);
  const measure = measurer(fontSize, fontFamily);
  const found: LinkedWords[] = [];
  for (const [i, line] of lines.entries()) {
    let x = left + offsets[i];
    for (const part of sliceRuns(runs, line.from, line.to)) {
      const format = formatOf(part);
      const w = measure(part.text, format);
      const y = top + i * height;
      const last = found[found.length - 1];
      if (last && last.link === format.link && last.y === y && last.x + last.width === x) {
        // The same link, going on in another format
        last.width += w;
        last.text += part.text;
      } else if (format.link) {
        found.push({ link: format.link, text: part.text, x, y, width: w, height });
      }
      x += w;
    }
  }
  return found;
}

/** Where a list item's line goes, for the in-place editor (canvas units). */
export interface ListLine {
  /** From the text's left edge to its marker. */
  indent: number;
  /** From its marker to its words, which its later lines line up with. */
  hang: number;
  /** Its first word is too long for a line, and broken beside the marker. */
  breakWord: boolean;
}

/** Each line of a text as it's placed when drawn: a list item, or null for any other. */
export function listLines(
  label: Pick<TextElement, 'text' | 'runs' | 'fontSize' | 'fontFamily' | 'textAlign'>,
  maxWidth: number,
): (ListLine | null)[] {
  const { text, runs, fontSize, fontFamily } = label;
  const measure = measureRuns(textRuns(label), measurer(fontSize, fontFamily));
  const lines = wrappedLines(text, maxWidth, fontSize, fontFamily, runs);
  const width = Number.isFinite(maxWidth) ? maxWidth : linesWidth(lines);
  const offsets = lineOffsets(lines, width, label.textAlign);
  return lineRanges(text).map(({ from, to }) => {
    const marker = listMarker(text.slice(from, to));
    if (!marker) return null;
    const at = lines.findIndex((l) => l.from === from);
    const cut = lines[at].to;
    return {
      indent: offsets[at],
      hang: measure(from, from + marker.length),
      breakWord:
        cut < to && text[cut] !== ' ' && !text.slice(from + marker.length, cut).includes(' '),
    };
  });
}
