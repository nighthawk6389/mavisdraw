import { sansWidth } from '@mavisdraw/export/library';
import { placedOn, wrapLines } from '@mavisdraw/math';
import type { TextElement } from '@mavisdraw/types';

/** A typewriter's letters are all as wide: this much of the text's size. */
const MONO = 0.6;

/** The lines a text is on, and how wide the widest is: broken where it wraps. */
export function linesOf(text: TextElement): { lines: string[]; width: number } {
  const { fontSize: size, fontFamily } = text;
  const measure = (s: string) =>
    fontFamily === 'monospace' ? s.length * size * MONO : sansWidth(s, size, false);
  const widest = (lines: string[]) => ({ lines, width: Math.max(...lines.map(measure)) });
  if (!text.containerId && text.autoResize !== false) return widest(text.text.split('\n'));
  // What holds it was made to fit its lines: more than there's room for are
  // letters guessed too wide
  const fit = Math.max(1, Math.floor(text.height / (size * text.lineHeight) + 0.01));
  const guesses = [1.02, 1.12, 1.25, 1.4].map((by) =>
    wrapLines(text.text, text.width * by, measure),
  );
  return widest(guesses.find((lines) => lines.length <= fit) ?? guesses[0]);
}

/**
 * A text's words where they're drawn. Ours is as large as the room it has and
 * is set in it (at its middle, say); Excalidraw's is as high as its lines,
 * and has a break wherever they wrap.
 */
export function wordsAsDrawn(text: TextElement) {
  if (!text.containerId && text.autoResize !== false) return {};
  const { lines } = linesOf(text);
  const height = lines.length * text.fontSize * text.lineHeight;
  const spare = text.height - height;
  const y = { top: 0, middle: spare / 2, bottom: spare }[text.verticalAlign] ?? 0;
  return { text: lines.join('\n'), ...placedOn(text, { x: 0, y, width: text.width, height }) };
}
