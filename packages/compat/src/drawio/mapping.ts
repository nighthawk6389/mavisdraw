import { BOX_CORNER } from '@mavisdraw/math';
import type { ElementType, Arrowhead, RoutingMode } from '@mavisdraw/types';

/**
 * Parse a draw.io style string into a Map.
 * Format: "rounded=0;whiteSpace=wrap;html=1;fillColor=#dae8fc;"
 * The first token may be a shape identifier without "=" (e.g., "ellipse;rounded=0;").
 */
export function parseDrawioStyle(style: string): Map<string, string> {
  const map = new Map<string, string>();
  if (!style) return map;

  const parts = style.split(';').filter(Boolean);
  for (const part of parts) {
    const eqIndex = part.indexOf('=');
    if (eqIndex === -1) {
      // Shape identifier token (e.g., "ellipse", "rhombus", "text")
      map.set('_shape', part.trim());
    } else {
      const key = part.slice(0, eqIndex).trim();
      const value = part.slice(eqIndex + 1).trim();
      map.set(key, value);
    }
  }

  return map;
}

/**
 * Build a draw.io style string from a Map.
 */
export function buildDrawioStyle(styles: Map<string, string>): string {
  const parts: string[] = [];
  const shape = styles.get('_shape');
  if (shape) parts.push(shape);

  for (const [key, value] of styles) {
    if (key === '_shape') continue;
    parts.push(`${key}=${value}`);
  }

  return parts.join(';') + ';';
}

/**
 * Determine MavisDraw element type from draw.io style.
 */
export function inferElementType(style: Map<string, string>, isEdge: boolean): ElementType {
  if (isEdge) {
    return 'arrow';
  }

  const shape = style.get('_shape') || '';

  if (shape === 'ellipse' || style.get('shape') === 'ellipse') {
    return 'ellipse';
  }
  if (shape === 'rhombus' || style.get('shape') === 'rhombus') {
    return 'diamond';
  }
  // Datastores: draw.io's cylinders (on their side: a queue)
  if (/^cylinder\d*$|^datastore$/.test(style.get('shape') ?? '') || /^cylinder\d*$/.test(shape)) {
    const direction = style.get('direction');
    return direction === 'south' || direction === 'north' ? 'queue' : 'cylinder';
  }
  if (
    shape === 'triangle' ||
    style.get('shape') === 'triangle' ||
    style.get('shape')?.includes('triangle')
  ) {
    return 'triangle';
  }
  if (shape === 'text') {
    return 'text';
  }

  return 'rectangle';
}

/**
 * Map draw.io edge style to MavisDraw RoutingMode.
 */
export function inferRoutingMode(style: Map<string, string>): RoutingMode {
  // (Every one of its styles runs at right angles, or close: an entity's
  // leaves and arrives level, with a slant between)
  const edgeStyle = style.get('edgeStyle') || 'none';
  if (edgeStyle !== 'none' && edgeStyle !== 'isometricEdgeStyle') {
    return style.get('curved') === '1' ? 'curved' : 'elbow';
  }
  if (style.get('curved') === '1') {
    return 'curved';
  }
  return 'straight';
}

/**
 * Map draw.io arrowhead style to MavisDraw Arrowhead.
 */
export function mapArrowhead(arrowStyle: string | undefined, filled = true): Arrowhead {
  if (!arrowStyle || arrowStyle === 'none') return 'none';
  switch (arrowStyle) {
    case 'block':
    case 'blockThin':
      return filled ? 'triangle' : 'triangle-outline';
    case 'diamond':
    case 'diamondThin':
      return filled ? 'diamond' : 'diamond-outline';
    case 'ERone':
      return 'bar';
    case 'ERmandOne':
      return 'one';
    case 'ERmany':
      return 'many';
    case 'ERoneToMany':
      return 'one-or-many';
    case 'ERzeroToOne':
      return 'zero-or-one';
    case 'ERzeroToMany':
      return 'zero-or-many';
    case 'classic':
    case 'classicThin':
      return 'arrow';
    case 'oval':
    case 'circle':
      return filled ? 'dot' : 'circle';
    case 'dash':
      return 'bar';
    case 'open':
    case 'openThin':
      return 'arrow';
    default:
      return 'arrow';
  }
}

/**
 * Map MavisDraw Arrowhead to draw.io arrow style string.
 */
export function mapArrowheadToDrawio(arrowhead: Arrowhead): string {
  switch (arrowhead) {
    case 'none':
      return 'none';
    case 'arrow':
      return 'classic';
    case 'triangle':
      return 'block';
    case 'triangle-outline':
      return 'block';
    case 'dot':
    case 'circle':
      return 'oval';
    case 'diamond':
    case 'diamond-outline':
      return 'diamond';
    case 'bar':
      return 'ERone';
    case 'one':
      return 'ERmandOne';
    case 'many':
      return 'ERmany';
    case 'one-or-many':
      return 'ERoneToMany';
    case 'zero-or-one':
      return 'ERzeroToOne';
    case 'zero-or-many':
      return 'ERzeroToMany';
    default:
      return 'classic';
  }
}

/**
 * Extract colors from draw.io style.
 */
export function mapColors(style: Map<string, string>): {
  strokeColor: string;
  backgroundColor: string;
} {
  // "none" is draw.io's word for no colour at all
  const fill = style.get('fillColor');
  return {
    strokeColor: style.get('strokeColor') || '#000000',
    backgroundColor: fill && fill !== 'none' ? fill : 'transparent',
  };
}

/** How thick its lines are: 1 where draw.io doesn't say. */
export function mapStrokeWidth(style: Map<string, string>): number {
  const sw = style.get('strokeWidth');
  return parseFloat(sw ?? '') || 1;
}

/**
 * Extract opacity from draw.io style (0-100).
 */
export function mapOpacity(style: Map<string, string>): number {
  const op = style.get('opacity');
  return op ? parseFloat(op) || 100 : 100;
}

/**
 * Check if the style indicates dashed stroke.
 */
export function mapStrokeStyle(style: Map<string, string>): 'solid' | 'dashed' | 'dotted' {
  if (style.get('dotted') === '1') return 'dotted';
  // (Its dotted lines are dashed ones with dashes as short as they're wide)
  if (style.get('dashed') === '1') {
    return parseFloat(style.get('dashPattern') ?? '') <= 1 ? 'dotted' : 'dashed';
  }
  return 'solid';
}

/**
 * Check if rectangle is rounded.
 */
export function mapRoundness(style: Map<string, string>): number {
  if (style.get('rounded') === '1') return BOX_CORNER;
  return 0;
}
