import { BOX_CORNER, formatOf, hasName, TABLE, type Named } from '@mavisdraw/math';
import type { MavisElement, RectangleElement, TextElement } from '@mavisdraw/types';
import { isStickyNote, PATTERN_TONES } from './stencils.js';

/**
 * How a person sees the canvas: a look, not a change to the map. Colours
 * are stored as they were picked (and everyone shares them); each person's
 * canvas style decides how they're drawn for them.
 *
 * - **paper**: ink on white, shapes outlined, fills as picked (Excalidraw's
 *   look). Colours are drawn exactly as stored.
 * - **board**: a light grey board with white cards and sticky-note fills
 *   (Miro's look). Palette colours are drawn as the board's version of each,
 *   by what they're for: an outline, a fill, a label, a connector. A colour
 *   typed in that isn't one of the palette's is drawn as it is.
 *
 * Fonts and sizes never change with the style, so a label that fits for one
 * person fits for everyone.
 */
export type CanvasStyle = 'paper' | 'board';

export const CANVAS_STYLES: Array<{ id: CanvasStyle; name: string; description: string }> = [
  { id: 'paper', name: 'Paper', description: 'Ink on white, outlined shapes' },
  {
    id: 'board',
    name: 'Board',
    description: 'A grey board with white cards and sticky-note colours',
  },
];

export const isCanvasStyle = (value: unknown): value is CanvasStyle =>
  value === 'paper' || value === 'board';

/** The board behind the shapes, and its grid dots. */
export const CANVAS_BACKGROUND: Record<CanvasStyle, { background: string; dots: string }> = {
  paper: { background: '#ffffff', dots: '#e0e0e0' },
  board: { background: '#f1f3f6', dots: '#cdd3dc' },
};

/** The stored ink: outlines, labels and connectors nobody coloured. */
const INK = '#1e1e1e';

/** The board's version of each outline colour in the palette (StylePanel's swatches). */
const BOARD_STROKES: Record<string, string> = {
  '#e03131': '#ef4444',
  '#2f9e44': '#22a06b',
  '#1971c2': '#2563eb',
  '#f08c00': '#f97316',
  '#7048e8': '#7c3aed',
  '#0c8599': '#0d9488',
  '#e64980': '#db2777',
  '#868e96': '#6b7280',
};

/** …and of each fill: sticky-note colours. */
const BOARD_FILLS: Record<string, string> = {
  '#ffc9c9': '#ffc7c2',
  '#b2f2bb': '#d5f692',
  '#a5d8ff': '#a6ccf5',
  '#ffec99': '#fff9b1',
  '#ffd8a8': '#ffcf9e',
  '#d0bfff': '#d8c8ff',
  '#99e9f2': '#b6f0e8',
  '#fcc2d7': '#ffcce6',
  '#e9ecef': '#eef0f3',
};

/** The tones patterns wear (a topic's orange, a database's blue), on the board. */
const BOARD_TONES: Record<string, { strokeColor: string; backgroundColor: string }> = {
  messaging: { strokeColor: '#f97316', backgroundColor: '#ffe8cc' },
  data: { strokeColor: '#2563eb', backgroundColor: '#dbeafe' },
  compute: { strokeColor: '#22a06b', backgroundColor: '#dcfce7' },
  client: { strokeColor: '#7c3aed', backgroundColor: '#ede9fe' },
  external: { strokeColor: '#6b7280', backgroundColor: '#f3f4f6' },
  failure: { strokeColor: '#ef4444', backgroundColor: '#fee2e2' },
  system: { strokeColor: '#0d9488', backgroundColor: '#f0fdfa' },
};

const BOARD_INK = {
  text: '#1f2328',
  connector: '#57606a',
  /** A plain shape's outline: a white card's edge. */
  outline: '#c4cad3',
};

/** Shapes drawn as a card on the board (connectors, text and pictures aren't). */
const CARDS = new Set([
  'rectangle',
  'ellipse',
  'diamond',
  'triangle',
  'cylinder',
  'queue',
  'portal',
]);
const LINES = new Set(['arrow', 'line', 'freedraw']);

/** On a dark page: dark cards, and connectors light enough to follow. */
const DARK_CARD = { strokeColor: '#3d4859', backgroundColor: '#1c2433' };
const DARK_CONNECTOR = '#9aa4b2';

const lower = (c: string) => c.trim().toLowerCase();

/** The tone a stored stroke and fill pair is, if it's one (a pattern's colours). */
function toneOf(stroke: string, fill: string): string | null {
  for (const [tone, colors] of Object.entries(PATTERN_TONES)) {
    if (lower(colors.strokeColor) === stroke && lower(colors.backgroundColor) === fill) return tone;
  }
  return null;
}

/**
 * A palette colour as this style draws it, for a swatch: `role` says what
 * it colours. Colours not in the palette come back as they are.
 */
export function styleColor(value: string, role: 'stroke' | 'fill', style: CanvasStyle): string {
  if (style === 'paper') return value;
  const c = lower(value);
  if (role === 'stroke') return c === INK ? BOARD_INK.text : (BOARD_STROKES[c] ?? value);
  return BOARD_FILLS[c] ?? value;
}

/**
 * An element as a style draws it: the same element (the same object when
 * nothing changes) with its colours, fill and corners as that style shows
 * them. Never stored: the map keeps what was picked. (`theme`: of the page
 * a picture goes on; the editor turns its whole canvas dark by itself.)
 */
export function dressElement<T extends MavisElement>(
  el: T,
  style: CanvasStyle,
  theme: 'light' | 'dark' = 'light',
): T {
  if (style === 'paper') return el;
  const stroke = lower(el.strokeColor ?? '');
  const fill = lower(el.backgroundColor ?? 'transparent');
  const changes: Partial<MavisElement> & { roundness?: number } = {};

  if (el.type === 'text' || hasName(el)) {
    const color = stroke === INK ? BOARD_INK.text : BOARD_STROKES[stroke];
    if (color && el.type === 'text') changes.strokeColor = color;
    // Words with a colour of their own, as the rest is
    const { runs } = el as TextElement | Named;
    if (Array.isArray(runs) && runs.some((r) => r?.color || r?.highlight)) {
      (changes as Partial<TextElement>).runs = runs.map((r) => {
        const { color: ink, highlight } = formatOf(r);
        return {
          ...r,
          ...(ink ? { color: styleColor(ink, 'stroke', style) } : {}),
          ...(highlight ? { highlight: styleColor(highlight, 'fill', style) } : {}),
        };
      });
    }
  }
  if (el.type === 'table') {
    // (Its cells' own colours are for whoever draws them: `styleColor`)
    if (stroke === INK || stroke === TABLE.stroke) changes.strokeColor = BOARD_INK.outline;
    else if (BOARD_STROKES[stroke]) changes.strokeColor = BOARD_STROKES[stroke];
    if (BOARD_FILLS[fill]) changes.backgroundColor = BOARD_FILLS[fill];
  } else if (LINES.has(el.type)) {
    const plain = theme === 'dark' ? DARK_CONNECTOR : BOARD_INK.connector;
    const color = stroke === INK ? plain : BOARD_STROKES[stroke];
    if (color) changes.strokeColor = color;
  } else if (CARDS.has(el.type)) {
    const tone = toneOf(stroke, fill);
    if (tone && BOARD_TONES[tone]) {
      Object.assign(changes, BOARD_TONES[tone]);
    } else if (stroke === INK && (fill === 'transparent' || el.fillStyle === 'none')) {
      // Nobody coloured it: a white card
      changes.strokeColor = BOARD_INK.outline;
      changes.backgroundColor = '#ffffff';
      changes.fillStyle = 'solid';
      if (theme === 'dark') Object.assign(changes, DARK_CARD);
    } else {
      if (stroke === INK) changes.strokeColor = BOARD_INK.outline;
      else if (BOARD_STROKES[stroke]) changes.strokeColor = BOARD_STROKES[stroke];
      if (BOARD_FILLS[fill]) changes.backgroundColor = BOARD_FILLS[fill];
    }
    const rect = el as unknown as RectangleElement;
    if (el.type === 'rectangle' && !rect.stencil && (rect.roundness ?? 0) < BOX_CORNER) {
      // Rounded, unless it's rounder already
      changes.roundness = BOX_CORNER;
    }
  }
  return Object.keys(changes).length > 0 ? ({ ...el, ...changes } as T) : el;
}

/** What lies on the board with a soft shadow under it; a sticky note does in any look. */
export function castsShadow(el: MavisElement, style: CanvasStyle): boolean {
  if (el.backgroundColor === 'transparent' || el.fillStyle === 'none') return false;
  return (
    (style === 'board' && (CARDS.has(el.type) || el.type === 'table')) ||
    isStickyNote(el as RectangleElement)
  );
}

/** That shadow: straight down, and faint. */
export const CARD_SHADOW = { color: '#101828', opacity: 0.12, blur: 8, down: 2 };
