import { BOX_CORNER } from '@mavisdraw/math';
import type { FontFamily, Arrowhead } from '@mavisdraw/types';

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
};

/** MavisDraw FontFamily (string) → Excalidraw fontFamily (number) */
export const FONT_FAMILY_REVERSE: Record<FontFamily, number> = {
  'hand-drawn': 1,
  'sans-serif': 2,
  // (It has no serif)
  serif: 2,
  rounded: 6,
  monospace: 3,
};

/** Convert Excalidraw roundness object to a MavisDraw numeric roundness. */
export function excalidrawRoundnessToMavis(
  roundness: { type: number; value?: number } | null,
): number {
  if (!roundness) return 0;
  // Excalidraw type 3 = proportional rounding
  if (roundness.type === 3) return roundness.value ?? BOX_CORNER;
  if (roundness.type === 2) return roundness.value ?? 4;
  return 0;
}

/** Convert MavisDraw numeric roundness to Excalidraw roundness object. */
export function mavisRoundnessToExcalidraw(
  roundness: number,
): { type: number } | null {
  if (roundness <= 0) return null;
  return { type: 3 };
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
      return 'many';
    case 'crowfoot_one_or_many':
      return 'one-or-many';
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
    // Its crow's feet don't tell "zero or" apart, or "one" from "exactly one"
    case 'one':
    case 'zero-or-one':
      return 'crowfoot_one';
    case 'many':
    case 'zero-or-many':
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
