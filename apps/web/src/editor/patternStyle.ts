import type { MavisElement, RectangleElement } from '@mavisdraw/types';
import {
  hasPatternTone,
  isStickyNote,
  patternColors,
  tintOf,
  TONE_OUTLINE,
} from '@mavisdraw/export/library';

/** The outline and fill a shape has when nobody has styled it. */
const PLAIN = { strokeColor: '#1e1e1e', backgroundColor: 'transparent' };
/** …and its outline, finer on one that's coloured by what it is. */
const PLAIN_OUTLINE = 2;

const isPlain = (el: MavisElement) =>
  el.strokeColor.toLowerCase() === PLAIN.strokeColor && el.backgroundColor === 'transparent';

const finer = (el: MavisElement) =>
  el.strokeWidth === PLAIN_OUTLINE ? { strokeWidth: TONE_OUTLINE } : {};

/**
 * Colour a new shape by what it is: a pattern's tone (a topic orange, a cache
 * blue…), a database's or a queue's, or a catalog entry's kind. A cloud
 * service keeps its provider's colour, on a light tint of it. Mutates the
 * shape (one being built, before it's committed).
 */
export function colourNewShape(
  shape: MavisElement,
  look: { stencil?: string | null; type?: string; kind?: string; providerColor?: string },
): void {
  if (look.providerColor) {
    shape.strokeColor = look.providerColor;
    shape.backgroundColor = tintOf(look.providerColor, 0.92) ?? 'transparent';
    shape.fillStyle = 'solid';
    Object.assign(shape, finer(shape));
    return;
  }
  const colors = patternColors(look);
  if (!colors) return;
  shape.strokeColor = colors.strokeColor;
  shape.backgroundColor = colors.backgroundColor;
  shape.fillStyle = 'solid';
  if (look.stencil === 'sticky-note') shape.strokeWidth = 0;
  else Object.assign(shape, finer(shape));
}

/**
 * Colour a shape drawn with a tool, if it says what it is by itself (a
 * database, a queue, a nested system) and nobody has picked colours for what
 * they draw. Mutates it.
 */
export function colourDrawnShape(shape: MavisElement): void {
  if (isPlain(shape)) colourNewShape(shape, { type: shape.type });
}

/**
 * The colours a shape takes when it's turned into another (style panel ›
 * Drawn as): the new one's tone, if it was plain or wore a tone. Colours
 * someone picked stay as they are.
 */
export function recolourFor(
  el: MavisElement,
  look: { stencil?: string | null; type?: string },
): Partial<MavisElement> {
  // Paper has no outline, and its colour says nothing of what it turns into
  if (isStickyNote(el as RectangleElement) && look.stencil !== 'sticky-note') {
    const colors = patternColors(look);
    return colors
      ? { ...colors, fillStyle: 'solid', strokeWidth: TONE_OUTLINE }
      : { ...PLAIN, fillStyle: 'none', strokeWidth: PLAIN_OUTLINE };
  }
  const plain = isPlain(el);
  if (!plain && !hasPatternTone(el)) return {};
  const colors = patternColors(look);
  if (!colors) {
    if (plain) return {};
    return { ...PLAIN, ...(el.strokeWidth === TONE_OUTLINE ? { strokeWidth: PLAIN_OUTLINE } : {}) };
  }
  return { ...colors, fillStyle: 'solid', ...finer(el) };
}
