import { hexColour } from '../html';

/** How `style`, `classDef` and `linkStyle` say something looks. */
export interface MermaidStyle {
  /** Colours in hex; a `fill` may also be `none`. */
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  dashed?: boolean;
  /** Its words'. */
  color?: string;
}

/** CSS colours by name: those people write in diagrams. */
const NAMED: Record<string, string> = {
  aqua: '#00ffff',
  azure: '#f0ffff',
  beige: '#f5f5dc',
  black: '#000000',
  blue: '#0000ff',
  brown: '#a52a2a',
  coral: '#ff7f50',
  crimson: '#dc143c',
  cyan: '#00ffff',
  darkblue: '#00008b',
  darkgray: '#a9a9a9',
  darkgreen: '#006400',
  darkgrey: '#a9a9a9',
  darkorange: '#ff8c00',
  darkred: '#8b0000',
  gold: '#ffd700',
  gray: '#808080',
  green: '#008000',
  grey: '#808080',
  indigo: '#4b0082',
  ivory: '#fffff0',
  khaki: '#f0e68c',
  lavender: '#e6e6fa',
  lightblue: '#add8e6',
  lightcoral: '#f08080',
  lightcyan: '#e0ffff',
  lightgray: '#d3d3d3',
  lightgreen: '#90ee90',
  lightgrey: '#d3d3d3',
  lightpink: '#ffb6c1',
  lightsalmon: '#ffa07a',
  lightskyblue: '#87cefa',
  lightyellow: '#ffffe0',
  lime: '#00ff00',
  magenta: '#ff00ff',
  maroon: '#800000',
  mediumpurple: '#9370db',
  mistyrose: '#ffe4e1',
  navy: '#000080',
  olive: '#808000',
  orange: '#ffa500',
  orangered: '#ff4500',
  orchid: '#da70d6',
  palegreen: '#98fb98',
  pink: '#ffc0cb',
  plum: '#dda0dd',
  purple: '#800080',
  red: '#ff0000',
  royalblue: '#4169e1',
  salmon: '#fa8072',
  silver: '#c0c0c0',
  skyblue: '#87ceeb',
  steelblue: '#4682b4',
  tan: '#d2b48c',
  teal: '#008080',
  tomato: '#ff6347',
  turquoise: '#40e0d0',
  violet: '#ee82ee',
  wheat: '#f5deb3',
  white: '#ffffff',
  whitesmoke: '#f5f5f5',
  yellow: '#ffff00',
};

/** A colour as CSS says it, in hex. */
export const colourOf = (value: string): string | undefined =>
  hexColour(value) ?? (Object.hasOwn(NAMED, value) ? NAMED[value] : undefined);

/** What `fill:#f9f,stroke:#333,stroke-width:4px` says of how something looks. */
export function readStyle(declarations: string): MermaidStyle {
  const style: MermaidStyle = {};
  // (Not at the commas in `rgb(1, 2, 3)`)
  for (const declaration of declarations.match(/(?:\([^()]*\)|[^,;])+/g) ?? []) {
    const [, name, given] =
      /^\s*([\w-]+)\s*:\s*(.*?)\s*(?:!important)?\s*$/.exec(declaration) ?? [];
    const value = given?.toLowerCase();
    if (!value) continue;
    const clear = value === 'none' || value === 'transparent';
    if (name === 'fill' || name === 'background' || name === 'background-color') {
      const fill = clear ? 'none' : colourOf(value);
      if (fill) style.fill = fill;
    } else if (name === 'stroke' || name === 'border-color') {
      const stroke = colourOf(value);
      if (stroke) style.stroke = stroke;
      else if (clear) style.strokeWidth = 0;
    } else if (name === 'color') {
      const color = colourOf(value);
      if (color) style.color = color;
    } else if (name === 'stroke-width') {
      const width = parseFloat(value);
      if (width >= 0) style.strokeWidth = Math.min(20, width);
    } else if (name === 'stroke-dasharray') {
      style.dashed = !clear && !/^0(?:px)?$/.test(value);
    }
  }
  return style;
}
