import type { FontFamily, TextElement, TextRun } from '@mavisdraw/types';
import {
  layoutLines,
  lineOffsets,
  lineRanges,
  linesWidth,
  listMarker,
  measureRuns,
  textRuns,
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
  maxWidth: number,
  fontSize: number,
  family: FontFamily | string | undefined,
  runs?: TextRun[],
): TextLine[] {
  const measure = measureRuns(textRuns({ text, runs }), measurer(fontSize, family));
  return layoutLines(text, maxWidth, measure);
}

/** How tall a label's text is once wrapped to `maxWidth` (canvas units). */
export function wrappedTextHeight(
  text: string,
  maxWidth: number,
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
  maxWidth: number,
  fontSize: number,
  family: FontFamily | string | undefined,
  lineHeight: number,
  runs?: TextRun[],
): { width: number; height: number } {
  const lines = wrappedLines(text, maxWidth, fontSize, family, runs);
  return { width: linesWidth(lines), height: lines.length * fontSize * lineHeight };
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
