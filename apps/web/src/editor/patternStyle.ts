import type { MavisElement, RectangleElement } from '@mavisdraw/types';
import { hasPatternTone, isStickyNote, patternColors, tintOf } from '@mavisdraw/export/library';

/** The outline and fill a shape has when nobody has styled it. */
const PLAIN = { strokeColor: '#1e1e1e', backgroundColor: 'transparent' };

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
    return;
  }
  const colors = patternColors(look);
  if (!colors) return;
  shape.strokeColor = colors.strokeColor;
  shape.backgroundColor = colors.backgroundColor;
  shape.fillStyle = 'solid';
  if (look.stencil === 'sticky-note') shape.strokeWidth = 0;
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
      ? { ...colors, fillStyle: 'solid', strokeWidth: 2 }
      : { ...PLAIN, fillStyle: 'none', strokeWidth: 2 };
  }
  const plain =
    el.strokeColor.toLowerCase() === PLAIN.strokeColor && el.backgroundColor === 'transparent';
  if (!plain && !hasPatternTone(el)) return {};
  const colors = patternColors(look);
  if (!colors) return plain ? {} : { ...PLAIN };
  return { ...colors, fillStyle: 'solid' };
}
