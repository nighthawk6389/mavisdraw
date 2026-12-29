import { PORTAL_TITLE, portalTile } from '@mavisdraw/math';
import type { PortalElement } from '@mavisdraw/types';
import { clamp, f, roundRect } from './paths.js';
import type { Tile } from './stencils.js';

/**
 * How a nested system is drawn, for the editor's canvas and for pictures: a
 * card with its icon on a tile, its name, and what's inside it, on another
 * sheet whose edge shows below, as there's more underneath.
 */

/** Without a colour of its own, a card is white. */
export const PORTAL_PAPER = '#ffffff';
/** The icon of one nobody picked an icon for. */
export const PORTAL_ICON = 'layers';

/** How far the sheet behind shows below the card. */
const SHEET = 5;
const CORNER = 12;
/** What's inside: a line each. */
const LINE = 18;
const FONT = 12;

export interface PortalCard {
  /** The sheet behind it: filled a shade darker, and outlined. */
  under: string | null;
  /** The card itself, on top of it: filled and outlined. */
  body: string;
  tile: Tile | null;
  /** Its name's line: from `x`, this wide, its middle at `y`. */
  name: { x: number; y: number; width: number };
  /** The middle of the line for the repository it's drawn from, when that's asked for. */
  repository: number | null;
  /** The way in, at the end of its name's line: stroked. */
  chevron: string;
  /** The room for what's inside it: below its name. Null when there's none. */
  list: {
    x: number;
    y: number;
    width: number;
    line: number;
    fontSize: number;
    fits: number;
  } | null;
  /** The room for a picture of what's inside it. */
  picture: { x: number; y: number; width: number; height: number } | null;
}

export function portalCard(
  el: Pick<PortalElement, 'portalStyle' | 'width' | 'height'>,
  /** Whether the first line inside says which repository it's drawn from. */
  repository = false,
): PortalCard {
  const { pad, icon } = PORTAL_TITLE;
  const { bar } = PORTAL_TITLE[el.portalStyle] ?? PORTAL_TITLE.card;
  const w = el.width;
  const badge = bar === null;
  const stacked = !badge && el.height >= bar + SHEET && w >= 48;
  const h = stacked ? el.height - SHEET : el.height;
  const corner = clamp(Math.min(w, h) / 2, 0, CORNER);
  const tile = portalTile(el);
  const at = { x: w - pad - icon / 2, y: (bar ?? h) / 2 };
  const c = 4;
  const x = tile ? tile.x + tile.size + pad : pad;
  const inside = (bar ?? 0) - 1;
  const says = repository && !badge && h - inside >= LINE;
  const top = inside + (says ? LINE : 0);
  const room = h - top - pad + 2;
  return {
    under: stacked ? roundRect(9, h - corner, w - 18, corner + SHEET, corner * 0.75) : null,
    body: roundRect(0, 0, w, h, corner),
    tile,
    name: { x, y: at.y, width: Math.max(1, w - x - pad * 2 - icon) },
    repository: says ? inside + LINE / 2 : null,
    chevron: `M ${f(at.x - c / 2)} ${f(at.y - c)} L ${f(at.x + c / 2)} ${f(at.y)} L ${f(at.x - c / 2)} ${f(at.y + c)}`,
    list:
      !badge && room >= LINE
        ? {
            x,
            y: top,
            width: w - x - pad,
            line: LINE,
            fontSize: FONT,
            fits: Math.floor(room / LINE),
          }
        : null,
    picture:
      !badge && room > pad
        ? { x: pad, y: top + 1, width: w - pad * 2, height: h - top - 1 - pad }
        : null,
  };
}

/** What's inside, as many names as there's room for: "+3 more" when not all are. */
export function portalLines(names: string[], fits: number): { text: string; more: boolean }[] {
  if (names.length <= fits) return names.map((text) => ({ text, more: false }));
  const shown = names.slice(0, Math.max(0, fits - 1));
  return [
    ...shown.map((text) => ({ text, more: false })),
    { text: `+${names.length - shown.length} more`, more: true },
  ];
}
