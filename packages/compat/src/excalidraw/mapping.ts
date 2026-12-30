import type { FontFamily, Arrowhead } from '@mavisdraw/types';
import type { ExcalidrawElement } from './types';

/** Excalidraw fontFamily (number) → MavisDraw FontFamily (string) */
export const FONT_FAMILY_MAP: Record<number, FontFamily> = {
  1: 'hand-drawn',
  2: 'sans-serif',
  3: 'monospace',
  // Its newer ones: Excalifont, Nunito, Lilita One, Comic Shanns, Liberation Sans
  5: 'hand-drawn',
  6: 'rounded',
  7: 'rounded',
  8: 'monospace',
  9: 'sans-serif',
  10: 'sans-serif',
};

/** The font a text is in: a number, or a name for the ones Excalidraw gets from elsewhere. */
export function fontOf(family: number | string | undefined): FontFamily {
  if (!family) return 'hand-drawn';
  const isMono = /mono|code/i.test(String(family));
  return FONT_FAMILY_MAP[family as number] ?? (isMono ? 'monospace' : 'sans-serif');
}

/** MavisDraw FontFamily (string) → Excalidraw fontFamily (number) */
export const FONT_FAMILY_REVERSE: Record<FontFamily, number> = {
  'hand-drawn': 1,
  'sans-serif': 2,
  // (It has no serif)
  serif: 2,
  rounded: 6,
  monospace: 3,
};

/** How round Excalidraw's corners are: this much, or this part of a side that's too short for it. */
const CORNER = { size: 32, part: 0.25 };

/** How round a box's corners are, as Excalidraw draws them. */
export function excalidrawRoundnessToMavis({
  roundness,
  width,
  height,
}: Pick<ExcalidrawElement, 'roundness' | 'width' | 'height'>): number {
  if (!roundness) return 0;
  const part = Math.min(Math.abs(width), Math.abs(height)) * CORNER.part;
  // (Its older kinds, 1 and 2, are always a part of the side)
  const size = roundness.type === 3 ? Math.min(part, roundness.value ?? CORNER.size) : part;
  return Math.round(size * 10) / 10;
}

/** Convert MavisDraw numeric roundness to Excalidraw roundness object. */
export function mavisRoundnessToExcalidraw(
  roundness: number,
): { type: number; value?: number } | null {
  if (roundness <= 0) return null;
  return { type: 3, value: roundness };
}

/** Map Excalidraw arrowhead string to MavisDraw Arrowhead type. */
export function mapArrowheadToMavis(arrowhead: string | null | undefined): Arrowhead {
  if (!arrowhead) return 'none';
  switch (arrowhead) {
    case 'arrow':
      return 'arrow';
    case 'dot':
    case 'circle':
      return 'dot';
    case 'circle_outline':
      return 'circle';
    case 'bar':
    case 'crowfoot_one':
    case 'cardinality_one':
      return 'bar';
    case 'triangle':
      return 'triangle';
    case 'triangle_outline':
      return 'triangle-outline';
    case 'diamond':
      return 'diamond';
    case 'diamond_outline':
      return 'diamond-outline';
    case 'crowfoot_many':
    case 'cardinality_many':
      return 'many';
    case 'crowfoot_one_or_many':
    case 'cardinality_one_or_many':
      return 'one-or-many';
    case 'cardinality_exactly_one':
      return 'one';
    case 'cardinality_zero_or_one':
      return 'zero-or-one';
    case 'cardinality_zero_or_many':
      return 'zero-or-many';
    default:
      return 'arrow';
  }
}

/** Map MavisDraw Arrowhead to Excalidraw arrowhead string. */
export function mapArrowheadToExcalidraw(arrowhead: Arrowhead): string | null {
  if (arrowhead === 'none') return null;
  switch (arrowhead) {
    case 'circle':
      return 'circle_outline';
    case 'triangle-outline':
      return 'triangle_outline';
    case 'diamond-outline':
      return 'diamond_outline';
    // (Those its older versions have too, by the names they know)
    case 'bar':
      return 'bar';
    case 'one':
      return 'cardinality_exactly_one';
    case 'zero-or-one':
      return 'cardinality_zero_or_one';
    case 'zero-or-many':
      return 'cardinality_zero_or_many';
    case 'many':
      return 'crowfoot_many';
    case 'one-or-many':
      return 'crowfoot_one_or_many';
    default:
      return arrowhead;
  }
}

/** Map Excalidraw fillStyle to MavisDraw (drop 'zigzag' → 'hachure'). */
export function mapFillStyle(
  fillStyle: string,
): 'solid' | 'hachure' | 'cross-hatch' | 'none' {
  switch (fillStyle) {
    case 'solid':
      return 'solid';
    case 'hachure':
      return 'hachure';
    case 'cross-hatch':
      return 'cross-hatch';
    case 'zigzag':
      return 'hachure'; // Closest equivalent
    default:
      return 'hachure';
  }
}
