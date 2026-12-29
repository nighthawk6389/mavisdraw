import type { MavisElement, TextElement } from '@mavisdraw/types';

/**
 * The dark theme shows the canvas inverted (styles/globals.css): what's
 * drawn black shows white. A sticky note is paper, though, and stays its
 * colour with dark ink on it, as in Miro and FigJam: it's drawn in the
 * colours that the inversion turns into its own.
 */

/** globals.css: invert(93%) hue-rotate(180deg) */
const INVERT = 0.93;
/** A light colour a little dimmer than on white, not to glare (and so the filter can reach it). */
const DIM = 0.85;

type Rgb = [number, number, number];

const read = (color: string): Rgb | null => {
  const hex = /^#([0-9a-f]{6})$/i.exec(color)?.[1];
  if (!hex) return null;
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as Rgb;
};
const write = (rgb: Rgb): string =>
  `#${rgb
    .map((v) =>
      Math.round(Math.min(1, Math.max(0, v)) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;

/** hue-rotate(180deg), which is its own opposite. */
const turnHue = (rgb: Rgb): Rgb => {
  const light = 0.213 * rgb[0] + 0.715 * rgb[1] + 0.072 * rgb[2];
  return rgb.map((v) => 2 * light - v) as Rgb;
};

/** How a colour drawn on the canvas shows in the dark theme. */
export function shownInDark(color: string): string {
  const rgb = read(color);
  if (!rgb) return color;
  return write(turnHue(rgb.map((v) => INVERT + (1 - 2 * INVERT) * v) as Rgb));
}

/** What to draw for a colour to show as itself in the dark theme. */
export function keptInDark(color: string, role: 'stroke' | 'fill'): string {
  const rgb = read(color);
  if (!rgb) return color;
  const wanted = role === 'fill' ? (rgb.map((v) => v * DIM) as Rgb) : rgb;
  return write(turnHue(wanted).map((v) => (INVERT - v) / (2 * INVERT - 1)) as Rgb);
}

/** On the dark board, what nobody has coloured is a card a little lighter than the board… */
const DARK_CARD = {
  strokeColor: keptInDark('#565b66', 'stroke'),
  backgroundColor: keptInDark('#2b2e35', 'stroke'),
};

/**
 * …and drawn so: inverted, a white card would be a hole, blacker than the
 * board it's on. `el` as the board draws it, `stored` as it is in the map.
 */
export function liftedInDark<T extends MavisElement>(el: T, stored: T): T {
  const plain = stored.backgroundColor === 'transparent' || stored.fillStyle === 'none';
  return plain && el.backgroundColor === '#ffffff' ? { ...el, ...DARK_CARD } : el;
}

/** A sticky note, or the words on one, to be drawn so it stays as it is in the dark. */
export function keepInDark<T extends MavisElement>(el: T): T {
  const kept: Partial<MavisElement> = {
    strokeColor: keptInDark(el.strokeColor, 'stroke'),
    backgroundColor: keptInDark(el.backgroundColor, 'fill'),
  };
  const runs = (el as MavisElement as TextElement).runs;
  if (el.type === 'text' && Array.isArray(runs)) {
    (kept as Partial<TextElement>).runs = runs.map((r) => ({
      ...r,
      ...(r?.color ? { color: keptInDark(r.color, 'stroke') } : {}),
      ...(r?.highlight ? { highlight: keptInDark(r.highlight, 'fill') } : {}),
    }));
  }
  return { ...el, ...kept };
}
