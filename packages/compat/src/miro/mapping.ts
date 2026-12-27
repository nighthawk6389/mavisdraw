import type { Arrowhead } from '@mavisdraw/types';
import type { MiroShapeItem, MiroConnectorItem } from './types';

/** The general shapes Miro has too. */
const GENERAL_SHAPES: Record<string, MiroShapeItem['data']['shape']> = {
  parallelogram: 'parallelogram',
  trapezoid: 'trapezoid',
  pentagon: 'pentagon',
  hexagon: 'hexagon',
  octagon: 'octagon',
  star: 'star',
  cross: 'cross',
  cloud: 'cloud',
  'speech-bubble': 'wedge_round_rectangle_callout',
  subprocess: 'flow_chart_predefined_process',
  'arrow-right': 'right_arrow',
  'arrow-left': 'left_arrow',
  'arrow-both': 'left_right_arrow',
};

/**
 * Map MavisDraw element type to Miro shape name.
 */
export function mapShapeToMiro(
  elementType: string,
  roundness?: number,
  stencil?: string | null,
): MiroShapeItem['data']['shape'] | null {
  switch (elementType) {
    case 'rectangle':
      if (stencil && Object.hasOwn(GENERAL_SHAPES, stencil)) return GENERAL_SHAPES[stencil];
      return roundness && roundness > 0 ? 'round_rectangle' : 'rectangle';
    case 'ellipse':
      return 'circle';
    case 'diamond':
      return 'rhombus';
    case 'triangle':
      return 'triangle';
    case 'cylinder':
    case 'queue':
      return 'can';
    default:
      return null;
  }
}

/** The colours Miro has for sticky notes. */
const NOTE_COLORS: Record<string, [number, number, number]> = {
  gray: [245, 246, 248],
  light_yellow: [255, 249, 177],
  yellow: [245, 209, 40],
  orange: [255, 157, 72],
  light_green: [213, 246, 146],
  green: [201, 223, 86],
  dark_green: [147, 210, 117],
  cyan: [103, 198, 192],
  light_pink: [255, 206, 224],
  pink: [234, 148, 187],
  violet: [190, 136, 199],
  red: [240, 147, 157],
  light_blue: [166, 204, 245],
  blue: [108, 216, 250],
  dark_blue: [159, 169, 255],
};

/** The nearest of Miro's sticky note colours (light yellow for anything that isn't a hex colour). */
export function mapNoteColorToMiro(color: string): string {
  const m = /^#([0-9a-f]{6})$/i.exec(color);
  if (!m) return 'light_yellow';
  const rgb = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
  let best = 'light_yellow';
  let nearest = Infinity;
  for (const [name, c] of Object.entries(NOTE_COLORS)) {
    const d = c.reduce((sum, v, i) => sum + (v - rgb[i]) ** 2, 0);
    if (d < nearest) {
      nearest = d;
      best = name;
    }
  }
  return best;
}

/**
 * Map MavisDraw routing mode to Miro connector shape.
 */
export function mapRoutingToMiro(
  routingMode: string,
): MiroConnectorItem['data']['shape'] {
  switch (routingMode) {
    case 'elbow':
      return 'elbowed';
    case 'curved':
      return 'curved';
    default:
      return 'straight';
  }
}

type StrokeCap = MiroConnectorItem['style']['endStrokeCap'];

const CAPS: Record<Arrowhead, StrokeCap> = {
  none: 'none',
  arrow: 'arrow',
  triangle: 'filled_triangle',
  'triangle-outline': 'triangle',
  dot: 'filled_oval',
  circle: 'oval',
  diamond: 'filled_diamond',
  'diamond-outline': 'diamond',
  bar: 'erd_one',
  one: 'erd_only_one',
  many: 'erd_many',
  'one-or-many': 'erd_one_or_many',
  'zero-or-one': 'erd_zero_or_one',
  'zero-or-many': 'erd_zero_or_many',
};

/**
 * Map MavisDraw arrowhead to Miro stroke cap.
 */
export function mapArrowheadToMiro(
  arrowhead: Arrowhead,
): MiroConnectorItem['style']['endStrokeCap'] {
  return CAPS[arrowhead] ?? 'arrow';
}

/**
 * Map MavisDraw stroke style to Miro border/stroke style.
 */
export function mapStrokeStyleToMiro(
  strokeStyle: string,
): 'normal' | 'dashed' | 'dotted' {
  switch (strokeStyle) {
    case 'dashed':
      return 'dashed';
    case 'dotted':
      return 'dotted';
    default:
      return 'normal';
  }
}

/**
 * Map MavisDraw font family to the nearest of the fonts Miro's API names.
 */
export function mapFontToMiro(fontFamily: string): string {
  switch (fontFamily) {
    case 'hand-drawn':
      return 'caveat';
    case 'serif':
      return 'pt_serif';
    case 'rounded':
      return 'open_sans';
    case 'monospace':
      return 'roboto_mono';
    default:
      return 'arial';
  }
}

/**
 * Convert radians to degrees.
 */
export function radToDeg(radians: number): number {
  return (radians * 180) / Math.PI;
}
