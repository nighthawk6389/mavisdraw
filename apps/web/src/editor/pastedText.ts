import type { TextElement } from '@mavisdraw/types';
import { listMarker, type FormattedText } from '@mavisdraw/math';
import { readLabelHtml } from '@mavisdraw/compat/html';
import { measureText } from '../utils/fonts';
import { FREE_TEXT_ROOM, wrappedTextHeight } from '../utils/textLayout';

/**
 * What was copied elsewhere, as text here: with its bold, links, lists and
 * such when the page or document it's from gave it any (`html`), otherwise
 * exactly the words (`text`), whose spaces and lines HTML can lose.
 */
export function pastedText(text: string, html: string): FormattedText {
  const words = text.replace(/\r\n?/g, '\n');
  if (!html) return { text: words };
  const read = readLabelHtml(html);
  const hasLook = !!read.runs || read.text.split('\n').some((line) => listMarker(line));
  return read.text.trim() && (hasLook || !words) ? read : { text: words };
}

/** The longest line that's easy to read, in letter heights: some 65 letters. */
const READABLE_EMS = 30;
/** Never narrower than this (canvas units), however far in the canvas is zoomed. */
const NARROWEST = 200;

type Words = Pick<TextElement, 'text' | 'runs' | 'fontSize' | 'fontFamily' | 'lineHeight'>;

/**
 * The box pasted words wrap in, when a line of them is too long to read (or
 * doesn't fit in most of what's visible of the canvas, `viewWidth`). Null
 * when they're fine on the lines they have.
 */
export function readableBox(
  words: Words,
  viewWidth: number,
): Pick<TextElement, 'width' | 'height' | 'autoResize' | 'verticalAlign'> | null {
  const { text, runs, fontSize, fontFamily, lineHeight } = words;
  const widest = Math.max(NARROWEST, Math.min(READABLE_EMS * fontSize, viewWidth * 0.8));
  if (measureText(text, fontSize, fontFamily, lineHeight, runs).width <= widest) return null;
  const height = wrappedTextHeight(text, widest, fontSize, fontFamily, lineHeight, runs);
  return { width: widest, height, autoResize: false, verticalAlign: 'top' };
}

/**
 * Where words pasted on the canvas go, about a point. Words taller than most
 * of what's visible (`view`) start at the point rather than above it.
 */
export function pastedTextBox(
  words: Words,
  at: { x: number; y: number },
  view: { width: number; height: number },
): Partial<TextElement> & { x: number; y: number; width: number; height: number } {
  const { text, runs, fontSize, fontFamily, lineHeight } = words;
  let box: Partial<TextElement> & { width: number; height: number };
  const wrapped = readableBox(words, view.width);
  if (wrapped) box = wrapped;
  else {
    const free = measureText(text, fontSize, fontFamily, lineHeight, runs);
    box = {
      width: Math.max(20, free.width + FREE_TEXT_ROOM),
      height: Math.max(fontSize * lineHeight, free.height),
    };
  }
  const y = box.height > view.height * 0.8 ? at.y : at.y - box.height / 2;
  return { ...box, x: at.x - box.width / 2, y };
}
