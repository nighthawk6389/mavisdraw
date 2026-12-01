import type { FontFamily } from '@mavisdraw/types';
import { cssFont } from './fonts';

// Shared with exports (packages/math): what's measured is what's drawn
export { wrapLines } from '@mavisdraw/math';
import { wrapLines } from '@mavisdraw/math';

let measureCtx: CanvasRenderingContext2D | null | undefined;

/** A measure of text in a font (canvas units); rough without a canvas (tests). */
function measurer(fontSize: number, family: FontFamily | string | undefined) {
  if (measureCtx === undefined) {
    measureCtx =
      typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  }
  const ctx = measureCtx;
  return ctx
    ? (s: string) => {
        ctx.font = cssFont(fontSize, family);
        return ctx.measureText(s).width;
      }
    : (s: string) => s.length * fontSize * 0.6;
}

/** How tall a label's text is once wrapped to `maxWidth` (canvas units). */
export function wrappedTextHeight(
  text: string,
  maxWidth: number,
  fontSize: number,
  family: FontFamily | string | undefined,
  lineHeight: number,
): number {
  return wrapLines(text, maxWidth, measurer(fontSize, family)).length * fontSize * lineHeight;
}

/** The box text takes once wrapped to `maxWidth`: its widest line, and its lines' height. */
export function wrappedTextSize(
  text: string,
  maxWidth: number,
  fontSize: number,
  family: FontFamily | string | undefined,
  lineHeight: number,
): { width: number; height: number } {
  const measure = measurer(fontSize, family);
  const lines = wrapLines(text, maxWidth, measure);
  return {
    width: Math.max(0, ...lines.map(measure)),
    height: lines.length * fontSize * lineHeight,
  };
}
