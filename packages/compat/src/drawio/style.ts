import type { StrokeStyle } from '@mavisdraw/types';
import { hexColour } from '../html';
import { mapStrokeStyle, parseDrawioStyle } from './mapping';

/**
 * draw.io's styles, resolved: what a cell's own style leaves out comes from
 * the named styles in it ("text;", "ellipse;") and from the default for
 * shapes or for edges, in the order they're written.
 */

export type Style = ReadonlyMap<string, string>;

const TEXT = { fillColor: 'none', strokeColor: 'none', align: 'left', verticalAlign: 'top' };
const LABEL = { fontStyle: '1', align: 'left', spacingLeft: '52', rounded: '1' };
const coloured = (fillColor: string, strokeColor: string) => ({ fillColor, strokeColor });

/** draw.io's named styles, as far as they matter here. */
const NAMED: Record<string, Record<string, string>> = {
  text: TEXT,
  edgeLabel: { ...TEXT, labelBackgroundColor: 'default', fontSize: '11' },
  label: LABEL,
  icon: { ...LABEL, align: 'center', verticalLabelPosition: 'bottom', verticalAlign: 'top' },
  swimlane: { shape: 'swimlane', fontStyle: '1', startSize: '23', verticalAlign: 'top' },
  group: { verticalAlign: 'top', fillColor: 'none', strokeColor: 'none' },
  ellipse: { shape: 'ellipse' },
  rhombus: { shape: 'rhombus' },
  triangle: { shape: 'triangle' },
  line: { shape: 'line', strokeWidth: '4', verticalAlign: 'top' },
  image: { shape: 'image', verticalLabelPosition: 'bottom', verticalAlign: 'top' },
  roundImage: { shape: 'image', verticalLabelPosition: 'bottom', verticalAlign: 'top' },
  arrow: { shape: 'arrow' },
  gray: coloured('#F5F5F5', '#666666'),
  blue: coloured('#DAE8FC', '#6C8EBF'),
  green: coloured('#D5E8D4', '#82B366'),
  turquoise: coloured('#D5E8D4', '#6A9153'),
  yellow: coloured('#FFF2CC', '#D6B656'),
  orange: coloured('#FFE6CC', '#D79B00'),
  red: coloured('#F8CECC', '#B85450'),
  pink: coloured('#E6D0DE', '#996185'),
  purple: coloured('#E1D5E7', '#9673A6'),
};

const DEFAULTS = {
  shape: { fillColor: 'default', strokeColor: 'default', fontSize: '12' },
  edge: { strokeColor: 'default', endArrow: 'classic', fontSize: '11' },
};

/**
 * A cell's whole style. `_shape` is the last name in it, as
 * `parseDrawioStyle` has it.
 */
export function resolveStyle(style: string, kind: 'shape' | 'edge'): Map<string, string> {
  const own = parseDrawioStyle(style);
  const out = new Map<string, string>(Object.entries(DEFAULTS[kind]));
  for (const token of style.split(';')) {
    const name = token.trim();
    if (!name) continue;
    if (!name.includes('=')) {
      if (Object.hasOwn(NAMED, name))
        for (const [k, v] of Object.entries(NAMED[name])) out.set(k, v);
      continue;
    }
    const key = name.slice(0, name.indexOf('=')).trim();
    out.set(key, own.get(key)!);
  }
  const shape = own.get('_shape');
  if (shape !== undefined) out.set('_shape', shape);
  return out;
}

/** The colours people write by name (the rest are read as the default). */
const BY_NAME: Record<string, string> = {
  white: '#ffffff',
  black: '#000000',
  red: '#ff0000',
  green: '#008000',
  blue: '#0000ff',
  yellow: '#ffff00',
  orange: '#ffa500',
  purple: '#800080',
  pink: '#ffc0cb',
  gray: '#808080',
  grey: '#808080',
  lightgray: '#d3d3d3',
  lightgrey: '#d3d3d3',
  darkgray: '#a9a9a9',
  darkgrey: '#a9a9a9',
  lightblue: '#add8e6',
  lightgreen: '#90ee90',
  lightyellow: '#ffffe0',
  navy: '#000080',
  teal: '#008080',
  brown: '#a52a2a',
  cyan: '#00ffff',
  magenta: '#ff00ff',
  gold: '#ffd700',
  silver: '#c0c0c0',
  maroon: '#800000',
  olive: '#808000',
};

/** A colour as hex: `usual` where the style says its default, null where it says none. */
export function colourOf(value: string | undefined, usual: string): string | null {
  const said = value?.trim() ?? '';
  if (!said || said === 'none' || said === 'transparent') return null;
  // `light-dark(a, b)`: one for each theme (either may have commas of its own)
  const light = /^light-dark\(\s*((?:[^(),]|\([^()]*\))+)/i.exec(said)?.[1];
  if (light) return colourOf(light, usual);
  if (/^#[0-9a-f]{8}$/i.test(said)) return said.slice(0, 7).toLowerCase();
  return hexColour(said) ?? BY_NAME[said.toLowerCase()] ?? usual;
}

const share = (value: string | undefined): number => {
  const percent = parseFloat(value ?? '');
  return percent >= 0 && percent <= 100 ? percent / 100 : 1;
};

/** A colour, that much of it over white paper: a shape here has one opacity for all of it. */
export function faded(color: string, by: number): string {
  if (by >= 1) return color;
  const part = (at: number) => {
    const n = parseInt(color.slice(at, at + 2), 16);
    return Math.round(n * by + 255 * (1 - by))
      .toString(16)
      .padStart(2, '0');
  };
  return `#${part(1)}${part(3)}${part(5)}`;
}

/** What draw.io draws where a file doesn't say: black on white. */
export const INK = '#000000';
export const PAPER = '#ffffff';

export interface Colours {
  /** Null: no outline, or nothing in it. */
  stroke: string | null;
  fill: string | null;
}

export function coloursOf(style: Style): Colours {
  const fill = colourOf(style.get('fillColor'), PAPER);
  const stroke = colourOf(style.get('strokeColor'), INK);
  const [behind, line] = [share(style.get('fillOpacity')), share(style.get('strokeOpacity'))];
  return {
    fill: fill && behind > 0 ? faded(fill, behind) : null,
    stroke: stroke && line > 0 ? faded(stroke, line) : null,
  };
}

/** How those are on an element: one without an outline has a line of no width. */
export function paint(style: Style): {
  strokeColor: string;
  strokeWidth: number;
  strokeStyle: StrokeStyle;
  backgroundColor: string;
  fillStyle: 'none' | 'solid';
} {
  const { fill, stroke } = coloursOf(style);
  return {
    strokeColor: stroke ?? INK,
    strokeWidth: stroke ? numberOf(style, 'strokeWidth', 1) || 1 : 0,
    strokeStyle: mapStrokeStyle(style as Map<string, string>),
    backgroundColor: fill ?? 'transparent',
    fillStyle: fill ? 'solid' : 'none',
  };
}

export function numberOf(style: Style, key: string, usual = 0): number {
  const n = parseFloat(style.get(key) ?? '');
  return Number.isFinite(n) ? n : usual;
}

/** How round a rounded box's corners are: a share of its shorter side, or what it says. */
export function cornerOf(style: Style, width: number, height: number): number {
  if (style.get('rounded') !== '1') return 0;
  const size = Math.min(width, height);
  const arc = numberOf(style, 'arcSize', style.get('absoluteArcSize') === '1' ? 20 : 15);
  const radius = style.get('absoluteArcSize') === '1' ? arc / 2 : (size * arc) / 100;
  return Math.round(Math.min(size / 2, Math.max(0, radius)) * 10) / 10;
}
