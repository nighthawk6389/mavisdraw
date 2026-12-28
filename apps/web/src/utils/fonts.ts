import '@fontsource/architects-daughter/latin-400.css';
import '@fontsource/lora/latin-400.css';
import '@fontsource/lora/latin-400-italic.css';
import '@fontsource/lora/latin-700.css';
import '@fontsource/lora/latin-700-italic.css';
import '@fontsource/nunito/latin-400.css';
import '@fontsource/nunito/latin-400-italic.css';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-700-italic.css';
import type { FontFamily, TextRun } from '@mavisdraw/types';
import { lineRanges, measureRuns, textRuns, type TextFormat } from '@mavisdraw/math';

/**
 * Single source of truth for the CSS font stacks behind each FontFamily.
 * The canvas renderer, the inline text editor, text measurement and SVG
 * export must all agree, or text boxes are sized for one font and drawn
 * in another.
 *
 * The hand-drawn, serif and rounded faces are bundled (not left to the OS)
 * so every collaborator sees and measures the same glyphs.
 */
export const HAND_DRAWN_FONT = 'Architects Daughter';

const FONT_STACKS: Record<FontFamily, string> = {
  'hand-drawn': `"${HAND_DRAWN_FONT}", "Segoe Print", "Comic Sans MS", cursive`,
  'sans-serif': '"Helvetica Neue", Helvetica, Arial, sans-serif',
  serif: 'Lora, Georgia, "Times New Roman", serif',
  rounded: 'Nunito, "Arial Rounded MT Bold", Verdana, sans-serif',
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

/** How wide words are drawn, on one line (what a picture's lines break by). */
export function measureWords(
  words: string,
  fontSize: number,
  family: FontFamily | string | undefined,
  format?: TextFormat,
): number {
  if (!measureCtx && typeof document !== 'undefined') {
    measureCtx = document.createElement('canvas').getContext('2d');
  }
  if (!measureCtx) return words.length * fontSize * 0.6;
  measureCtx.font = cssFont(fontSize, family, format);
  return measureCtx.measureText(words).width;
}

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

/** The bundled faces: loaded by the browser when something first uses one. */
const BUNDLED: Partial<Record<FontFamily, string>> = {
  'hand-drawn': HAND_DRAWN_FONT,
  serif: 'Lora',
  rounded: 'Nunito',
};

/**
 * Resolve once these faces are ready, so text is measured and drawn in the
 * real glyphs instead of a fallback's.
 */
export function whenFontsReady(families: Iterable<FontFamily> = ['hand-drawn']): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts?.load) return Promise.resolve();
  const faces = [...new Set(families)].flatMap((family) => {
    const name = BUNDLED[family];
    if (!name) return [];
    // (The hand-drawn one has no bold or italic of its own)
    const looks = family === 'hand-drawn' ? [''] : ['', 'bold ', 'italic ', 'italic bold '];
    return looks.map((look) => document.fonts.load(`${look}20px "${name}"`));
  });
  return Promise.allSettled(faces).then(() => undefined);
}

/** Whether a font can be measured now (the ones left to the OS always can). */
export function fontLoaded(family: FontFamily): boolean {
  const name = BUNDLED[family];
  if (!name || typeof document === 'undefined' || !document.fonts?.check) return true;
  return document.fonts.check(`20px "${name}"`) && document.fonts.check(`bold 20px "${name}"`);
}

/** Told when a face has loaded (one a diagram started using): what was measured without it is stale. */
export function onFontsLoaded(run: () => void): () => void {
  const fonts = typeof document === 'undefined' ? undefined : document.fonts;
  if (!fonts?.addEventListener) return () => {};
  fonts.addEventListener('loadingdone', run);
  return () => fonts.removeEventListener('loadingdone', run);
}
