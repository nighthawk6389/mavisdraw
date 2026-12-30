import type { FontFamily, TextElement } from '@mavisdraw/types';
import { textRuns, type FormattedText } from '@mavisdraw/math';
import { sansWidth } from '@mavisdraw/export/library';
import { readLabelHtml } from '../html';
import { colourOf, INK, numberOf, resolveStyle, type Style } from './style';
import type { DrawioCell } from './types';

/** The words in a draw.io cell: what they say, how they look, and how large they come out. */

/** Words with what decides their size. */
export type Words = Pick<TextElement, 'text' | 'runs' | 'fontSize' | 'fontFamily' | 'lineHeight'>;

/** How large words are, wrapped at a width; `word`: how wide the longest one is. */
export interface Drawn {
  width: number;
  height: number;
  word: number;
}
export type Measure = (words: Words, width?: number) => Drawn;

const LINE_HEIGHT = 1.25;

/** An app's sans-serif is a little wider than the Helvetica draw.io writes in. */
const WIDER = 1.07;
const LETTER: Partial<Record<FontFamily, number>> = { monospace: 0.6 };

/** How large words come out, where there are no fonts to measure with. */
export const estimate: Measure = (words, width = Infinity) => {
  const letter = LETTER[words.fontFamily];
  const wide = isBold(words);
  const inCode = (line: string, share = LETTER.monospace!) => line.length * share * words.fontSize;
  const plain = (line: string) =>
    letter ? inCode(line, letter) : sansWidth(line, words.fontSize, wide) * WIDER;
  const names = new Set(textRuns(words).flatMap((run) => (run.code ? run.text.split(/\s+/) : [])));
  const widthOf = (line: string) =>
    names.size === 0
      ? plain(line)
      : line
          .split(' ')
          .map((word) => (names.has(word) ? inCode(word) : plain(word)))
          .reduce((sum, w) => sum + plain(' ') + w);
  const lines = wrapped(words.text, width, widthOf);
  return {
    width: Math.max(0, ...lines.map(widthOf)),
    height: lines.length * words.fontSize * words.lineHeight,
    word: Math.max(0, ...words.text.split(/\s+/).map(widthOf)),
  };
};

/** Mostly bold: that much wider. */
function isBold(words: Pick<Words, 'text' | 'runs'>): boolean {
  let bold = 0;
  for (const run of textRuns(words)) if (run.bold) bold += run.text.length;
  return bold * 2 > words.text.length;
}

function wrapped(text: string, width: number, widthOf: (line: string) => number): string[] {
  return text.split('\n').flatMap((line) => {
    if (widthOf(line) <= width) return [line];
    const lines: string[] = [];
    let on = '';
    for (const word of line.split(' ')) {
      const next = on ? `${on} ${word}` : word;
      if (on && widthOf(next) > width) {
        lines.push(on);
        on = word;
      } else on = next;
    }
    return [...lines, on];
  });
}

/**
 * How many lines draw.io writes them on in that much room: its font is
 * Helvetica, and a little is allowed for its widths being guessed here.
 */
export const linesThere = (words: Words, width: number) =>
  wrapped(words.text, width + 3, (line) => sansWidth(line, words.fontSize, isBold(words))).length;

/** The font nearest one draw.io names. */
export function fontOf(name: string | undefined): FontFamily {
  if (!name) return 'sans-serif';
  if (/mono|courier|consolas|menlo|\bcode\b/i.test(name)) return 'monospace';
  if (/architects|comic|hand|marker|script|cursive|caveat/i.test(name)) return 'hand-drawn';
  if (/nunito|rounded|quicksand|varela/i.test(name)) return 'rounded';
  if (/sans/i.test(name)) return 'sans-serif';
  if (/serif|georgia|times|garamond|lora|palatino|cambria/i.test(name)) return 'serif';
  return 'sans-serif';
}

/** What a cell says; its style can make all of it bold (1), italic (2), underlined (4) or crossed out (8). */
export function cellLabel(cell: DrawioCell, style: Style = styleOf(cell)): FormattedText {
  const fontStyle = numberOf(style, 'fontStyle');
  // Names from code among other words are that here too; words all in that font just have it
  const all = labelFont(cell, style) === 'monospace';
  return readLabelHtml(
    cell.value,
    {
      bold: (fontStyle & 1) !== 0,
      italic: (fontStyle & 2) !== 0,
      underline: (fontStyle & 4) !== 0,
      strike: (fontStyle & 8) !== 0,
    },
    { colours: true, isCode: (font) => !all && fontOf(font) === 'monospace' },
  );
}

/** The font a cell's words are in, or most of them: a text here has one. */
const labelFont = (cell: DrawioCell, style: Style): FontFamily =>
  fontOf(insideLook(cell.value).fontFamily ?? style.get('fontFamily'));

export const styleOf = (cell: DrawioCell): Map<string, string> =>
  resolveStyle(cell.style, cell.edge ? 'edge' : 'shape');

export const says = (cell: DrawioCell): boolean => readLabelHtml(cell.value).text.trim() !== '';

/** How a cell's words look: their size, font and colour. */
export function labelLook(
  cell: DrawioCell,
  style: Style = styleOf(cell),
): Pick<TextElement, 'fontSize' | 'fontFamily' | 'strokeColor'> {
  const inside = insideLook(cell.value);
  return {
    fontSize: inside.fontSize ?? (numberOf(style, 'fontSize', 12) || 12),
    fontFamily: labelFont(cell, style),
    strokeColor: colourOf(style.get('fontColor') ?? 'default', INK) ?? INK,
  };
}

/** Where in its box a label is written. */
export function labelPlace(
  cell: DrawioCell,
  style: Style = styleOf(cell),
): Pick<TextElement, 'textAlign' | 'verticalAlign'> {
  const across = insideLook(cell.value).align ?? style.get('align');
  const down = style.get('verticalAlign');
  return {
    textAlign: across === 'left' || across === 'right' ? across : 'center',
    verticalAlign: down === 'top' || down === 'bottom' ? down : 'middle',
  };
}

export const wordsOf = (cell: DrawioCell, style: Style = styleOf(cell)): Words => {
  const { fontSize, fontFamily } = labelLook(cell, style);
  return { ...cellLabel(cell, style), fontSize, fontFamily, lineHeight: LINE_HEIGHT };
};

/** The size of `<font size="n">`, in pixels. */
const FONT_SIZES = [0, 10, 13, 16, 18, 24, 32, 48];
const looks = new Map<string, InsideLook>();

interface InsideLook {
  fontSize?: number;
  fontFamily?: string;
  align?: string;
}

/**
 * What most of a label's words are given in its HTML, over what the cell's
 * style says: a text here has one size, one font and one side.
 */
function insideLook(html: string): InsideLook {
  if (!/font|size|align|<center/i.test(html) || !html.includes('<')) return {};
  const known = looks.get(html);
  if (known) return known;
  const { body } = new DOMParser().parseFromString(html, 'text/html');
  const counts = { fontSize: new Map(), fontFamily: new Map(), align: new Map() } as Record<
    keyof InsideLook,
    Map<string | number | undefined, number>
  >;
  let all = 0;
  const visit = (node: Node, look: InsideLook) => {
    if (node.nodeType === 3) {
      const letters = (node.nodeValue ?? '').trim().length;
      all += letters;
      for (const key of ['fontSize', 'fontFamily', 'align'] as const) {
        counts[key].set(look[key], (counts[key].get(look[key]) ?? 0) + letters);
      }
      return;
    }
    if (node.nodeType !== 1) return;
    const el = node as HTMLElement;
    const { style } = el;
    const px = /^([\d.]+)(px|pt)$/.exec(style.fontSize);
    const size = el.nodeName === 'FONT' ? Number(el.getAttribute('size')) : 0;
    const own: InsideLook = {
      ...look,
      ...(px ? { fontSize: Math.round(Number(px[1]) * (px[2] === 'pt' ? 4 / 3 : 1)) } : {}),
      ...(!px && FONT_SIZES[size] ? { fontSize: FONT_SIZES[size] } : {}),
      ...(style.fontFamily || el.getAttribute('face')
        ? { fontFamily: style.fontFamily || el.getAttribute('face')! }
        : {}),
      ...(style.textAlign || el.getAttribute('align')
        ? { align: style.textAlign || el.getAttribute('align')! }
        : {}),
      ...(el.nodeName === 'CENTER' ? { align: 'center' } : {}),
    };
    for (const child of Array.from(el.childNodes)) visit(child, own);
  };
  visit(body, {});
  const mostly = <T>(of: Map<unknown, number>): T | undefined => {
    for (const [value, letters] of of) if (letters * 2 > all) return value as T;
    return undefined;
  };
  // (Most of them in a font for code: only when there's hardly another word)
  const font = mostly<string>(counts.fontFamily);
  const inFont = counts.fontFamily.get(font) ?? 0;
  const found: InsideLook = {
    fontSize: mostly<number>(counts.fontSize),
    fontFamily: font && fontOf(font) === 'monospace' && inFont < all * 0.9 ? undefined : font,
    align: mostly<string>(counts.align),
  };
  if (looks.size > 2000) looks.clear();
  looks.set(html, found);
  return found;
}

/** The space draw.io keeps between a box and its words, on each side. */
export function spacing(style: Style) {
  const all = numberOf(style, 'spacing', 2);
  const side = (name: string) => all + numberOf(style, `spacing${name}`);
  return { left: side('Left'), right: side('Right'), top: side('Top'), bottom: side('Bottom') };
}

/** Whether a cell's words wrap at its width, rather than run on past it. */
export const wraps = (style: Style) => style.get('whiteSpace') === 'wrap';

/** Words get no smaller than this share of the size they were, nor than so many pixels. */
const LEAST = { share: 0.7, size: 8 };

/** Rather a little smaller, down to this share of their size, than on more lines. */
export const SAME_LINES = 0.8;

/**
 * How large words can be in the room they have here, and still be whole: on
 * as many lines as draw.io writes them on in `there`, or on more within the
 * room's height. Null when they don't fit even smaller.
 */
export function fittingSize(
  words: Words,
  room: { width: number; height: number },
  there: number,
  measure: Measure,
): number | null {
  const lines = linesThere(words, there);
  const least = Math.min(words.fontSize, Math.max(LEAST.size, words.fontSize * LEAST.share));
  let taller: number | null = null;
  for (let fontSize = words.fontSize; fontSize >= least; fontSize--) {
    const drawn = measure({ ...words, fontSize }, room.width);
    const count = Math.round(drawn.height / (fontSize * words.lineHeight));
    if (drawn.word > room.width) continue;
    if (count <= lines && (taller === null || fontSize >= words.fontSize * SAME_LINES)) {
      return fontSize;
    }
    if (drawn.height <= room.height) taller ??= fontSize;
  }
  return taller;
}
