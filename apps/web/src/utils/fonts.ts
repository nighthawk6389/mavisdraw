import '@fontsource/architects-daughter/latin-400.css';
import type { FontFamily, TextRun } from '@mavisdraw/types';
import { lineRanges, measureRuns, textRuns, type TextFormat } from '@mavisdraw/math';

/**
 * Single source of truth for the CSS font stacks behind each FontFamily.
 * The canvas renderer, the inline text editor, text measurement and SVG
 * export must all agree, or text boxes are sized for one font and drawn
 * in another.
 *
 * The hand-drawn face is bundled (not left to the OS) so every
 * collaborator sees and measures the same glyphs.
 */
export const HAND_DRAWN_FONT = 'Architects Daughter';

const FONT_STACKS: Record<FontFamily, string> = {
  'hand-drawn': `"${HAND_DRAWN_FONT}", "Segoe Print", "Comic Sans MS", cursive`,
  'sans-serif': '"Helvetica Neue", Helvetica, Arial, sans-serif',
  monospace: '"Cascadia Code", "Fira Code", Menlo, Consolas, monospace',
};

export function fontStack(family: FontFamily | string | undefined): string {
  return FONT_STACKS[(family as FontFamily) ?? 'sans-serif'] ?? FONT_STACKS['sans-serif'];
}

export function cssFont(
  fontSize: number,
  family: FontFamily | string | undefined,
  format?: TextFormat,
): string {
  const look = `${format?.italic ? 'italic ' : ''}${format?.bold ? 'bold ' : ''}`;
  return `${look}${fontSize}px ${fontStack(format?.code ? 'monospace' : family)}`;
}

/**
 * How far below the top of a line its baseline is, as CSS places it: the
 * font's own height centred in the line. The canvas draws text there (with
 * `textBaseline = 'alphabetic'`), so a label stays put when the in-place
 * editor closes. `ctx.font` must be set.
 */
export function baselineInLine(
  ctx: CanvasRenderingContext2D,
  fontSize: number,
  lineHeightPx: number,
): number {
  const m = ctx.measureText('x');
  const ascent = m.fontBoundingBoxAscent ?? fontSize * 0.905;
  const descent = m.fontBoundingBoxDescent ?? fontSize * 0.212;
  return (lineHeightPx - ascent - descent) / 2 + ascent;
}

let measureCtx: CanvasRenderingContext2D | null = null;

/** Measure the widest line and total height of a block of text. */
export function measureText(
  text: string,
  fontSize: number,
  family: FontFamily | string | undefined,
  lineHeight: number,
  runs?: TextRun[],
): { width: number; height: number } {
  if (!measureCtx && typeof document !== 'undefined') {
    measureCtx = document.createElement('canvas').getContext('2d');
  }
  const lines = text.split('\n');
  let width = 0;
  if (measureCtx) {
    const ctx = measureCtx;
    const measure = measureRuns(textRuns({ text, runs }), (s, format) => {
      ctx.font = cssFont(fontSize, family, format);
      return ctx.measureText(s).width;
    });
    for (const { from, to } of lineRanges(text)) width = Math.max(width, measure(from, to));
  } else {
    width = Math.max(...lines.map((l) => l.length)) * fontSize * 0.6;
  }
  return { width, height: lines.length * fontSize * lineHeight };
}

/**
 * Resolve once the bundled faces are ready, so the first canvas paint (and
 * text measurement) use the real glyphs instead of a fallback.
 */
export function whenFontsReady(): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts?.load) return Promise.resolve();
  return document.fonts
    .load(`20px "${HAND_DRAWN_FONT}"`)
    .then(() => undefined)
    .catch(() => undefined);
}
