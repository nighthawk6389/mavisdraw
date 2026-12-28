import type { TextElement } from '@mavisdraw/types';
import { fitRuns, formatOf, linkInk, parseLink, textRuns, type TextFormat } from '@mavisdraw/math';
import { cssFont, fontStack } from '../../utils/fonts';

/** Behind words set as code: seen on paper, on a colour and in the dark. */
const CODE_TINT = 'rgba(127, 127, 127, 0.18)';

/** A stretch of a line in one format, in the current font, from `x` on the baseline `y`. */
export function drawWords(
  ctx: CanvasRenderingContext2D,
  words: string,
  format: TextFormat,
  x: number,
  y: number,
  width: number,
  fontSize: number,
): void {
  const ink = ctx.fillStyle;
  if (format.highlight) {
    // As a line of marker pen: the height of the words, so lines don't run together
    ctx.fillStyle = format.highlight;
    ctx.fillRect(x, y - fontSize * 0.92, width, fontSize * 1.2);
    ctx.fillStyle = ink;
  }
  if (format.code) {
    ctx.fillStyle = CODE_TINT;
    ctx.beginPath();
    const pad = fontSize * 0.1;
    ctx.roundRect(x - pad, y - fontSize * 0.95, width + pad * 2, fontSize * 1.25, fontSize * 0.2);
    ctx.fill();
    ctx.fillStyle = ink;
  }
  const linked = !!format.link && !!parseLink(format.link);
  const own = format.color ?? String(ink);
  ctx.fillStyle = linked ? linkInk(own) : own;
  ctx.fillText(words, x, y);
  const thick = Math.max(1, fontSize / 15);
  if (linked || format.underline) ctx.fillRect(x, y + fontSize * 0.12, width, thick);
  if (format.strike) ctx.fillRect(x, y - fontSize * 0.3, width, thick);
  ctx.fillStyle = ink;
}

/** The font a name's words are in; `weight`: of those that aren't in bold. */
export const nameFont = (size: number, format: TextFormat, weight?: number): string =>
  weight && !format.bold && !format.code
    ? `${format.italic ? 'italic ' : ''}${weight} ${size}px ${fontStack('sans-serif')}`
    : cssFont(size, 'sans-serif', format);

/**
 * The name of a nested system or a frame (see `nameText`) on one line, its
 * middle at `y`: cut to `width` with an ellipsis, all of its words in their
 * own formats.
 */
export function drawName(
  ctx: CanvasRenderingContext2D,
  name: Pick<TextElement, 'text' | 'runs' | 'fontSize' | 'strokeColor'>,
  x: number,
  y: number,
  width: number,
  weight?: number,
): void {
  const { fontSize } = name;
  const measure = (words: string, format: TextFormat) => {
    ctx.font = nameFont(fontSize, format, weight);
    return ctx.measureText(words).width;
  };
  ctx.save();
  ctx.fillStyle = name.strokeColor;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  // (Letters stand on the line: that far below the middle of them)
  const baseline = y + fontSize * 0.35;
  let at = x;
  for (const part of fitRuns(textRuns(name), width, measure)) {
    const format = formatOf(part);
    const wide = measure(part.text, format);
    drawWords(ctx, part.text, format, at, baseline, wide, fontSize);
    at += wide;
  }
  ctx.restore();
}
