import type { FrameElement, MavisElement, PortalElement, TextElement } from '@mavisdraw/types';
import { FRAME_TITLE, frameInk, isFrame } from './frames.js';
import { frameLinkRoom } from './links.js';
import { formatRange, formatted, rangeFormat, textRuns, type FormattedText } from './richText.js';
import { placedOn } from './turned.js';

/** What nested systems and frames are called, as the texts their names are. */

export type Named = PortalElement | FrameElement;

export const hasName = (el: Pick<MavisElement, 'type'> | null | undefined): el is Named =>
  el?.type === 'portal' || el?.type === 'frame';

/** A nested system's name: how large it is in each style, and how high the bar it's in. */
export const PORTAL_TITLE = {
  card: { fontSize: 14, bar: 38 },
  expanded: { fontSize: 13, bar: 36 },
  /** (As high as it is) */
  badge: { fontSize: 13, bar: null },
  /** Round the name, and the arrow at the other end of its line. */
  pad: 9,
  icon: 12,
  /** The tile before the name, with its icon. */
  tile: 22,
} as const;

/** Where a nested system's tile is, before its name; null when it's too small for both. */
export function portalTile(
  el: Pick<PortalElement, 'portalStyle' | 'width' | 'height'>,
): { x: number; y: number; size: number } | null {
  const { pad, tile } = PORTAL_TITLE;
  const { bar } = PORTAL_TITLE[el.portalStyle] ?? PORTAL_TITLE.card;
  const high = bar ?? el.height;
  if (el.width < 90 || el.height < tile + 4) return null;
  return { x: pad, y: (high - tile) / 2, size: tile };
}

/** A card's title is in bold, like a heading; the others aren't. */
const isBold = (el: Named): boolean => el.type === 'portal' && el.portalStyle !== 'badge';

/** Words on a nested system are in ink, as a label in a shape is, or white on a dark one. */
const inkOf = (el: Named): string =>
  isFrame(el) ? frameInk(el) : isDark(el.backgroundColor) ? '#ffffff' : '#1e1e1e';

function isDark(color: string): boolean {
  const hex = /^#([0-9a-f]{6})$/i.exec(color ?? '')?.[1];
  if (!hex) return false;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b < 128;
}

const NAME = '#name';

/**
 * The id of an element's name as a text, for what works on texts (bold, the
 * text editor), as a cell's words have one. No element has a "#" in its id.
 */
export const nameTextId = (id: string): string => `${id}${NAME}`;

export const parseNameTextId = (id: string): string | null =>
  id.endsWith(NAME) ? id.slice(0, -NAME.length) : null;

const names = new WeakMap<Named, TextElement>();

/**
 * An element's name as the text element it'd be: where it is on the diagram
 * (a frame's as at 100%: it's as large at any zoom), and its words as
 * they're drawn, in bold where its style has them so. On one line, and cut
 * to fit when it's drawn. Words in it have no links: the element has one.
 * (Worked out once for an element, so one mustn't be changed in place after.)
 */
export function nameText(el: Named): TextElement {
  const made = names.get(el);
  if (made) return made;
  const said: unknown = isFrame(el) ? el.name : el.label;
  const text = typeof said === 'string' ? said.replace(/\s+/g, ' ').trim() : '';
  const bold = isBold(el);
  // (What isn't said about bold is as its style has it)
  const own = Array.isArray(el.runs)
    ? el.runs.map((r) => (r && typeof r === 'object' ? { ...r, bold: r.bold ?? bold } : r))
    : [{ text, bold }];
  let runs = formatRange(textRuns({ text, runs: own }), { link: null });
  // All in one colour: that's the text's, as for any other
  const { color } = rangeFormat(runs);
  if (color) runs = formatRange(runs, { color: null });
  const name: TextElement = {
    id: nameTextId(el.id),
    type: 'text',
    diagramId: el.diagramId,
    ...titleBox(el),
    angle: el.angle ?? 0,
    opacity: el.opacity,
    strokeColor: color ?? inkOf(el),
    backgroundColor: 'transparent',
    fillStyle: 'none',
    strokeWidth: 0,
    strokeStyle: 'solid',
    roughness: 0,
    seed: el.seed,
    renderMode: el.renderMode,
    layerId: el.layerId,
    groupIds: [],
    isLocked: el.isLocked,
    isDeleted: el.isDeleted,
    boundElements: [],
    version: el.version,
    updatedAt: el.updatedAt,
    ...formatted(runs),
    fontFamily: 'sans-serif',
    textAlign: 'left',
    verticalAlign: 'middle',
    containerId: el.id,
    autoResize: false,
  };
  names.set(el, name);
  return name;
}

/** The line a name is on, on the diagram. */
function titleBox(el: Named) {
  if (isFrame(el)) {
    const { fontSize, height, gap } = FRAME_TITLE;
    const width = Math.max(1, el.width - frameLinkRoom(el));
    return { x: el.x, y: el.y - gap - height, width, height, fontSize, lineHeight: 1.25 };
  }
  const { pad, icon } = PORTAL_TITLE;
  const { fontSize, bar } = PORTAL_TITLE[el.portalStyle] ?? PORTAL_TITLE.card;
  const height = fontSize * 1.25;
  const tile = portalTile(el);
  const x = tile ? tile.x + tile.size + pad : pad;
  return {
    ...placedOn(el, {
      x,
      y: ((bar ?? el.height) - height) / 2,
      width: Math.max(1, el.width - x - pad * 2 - icon),
      height,
    }),
    fontSize,
    lineHeight: 1.25,
  };
}

/**
 * What a change to a name's text (see `nameText`) changes in its element.
 * Only what differs from how its style has a name is kept, so it goes on
 * reading on whatever its card is filled with, and a style that has it in bold.
 */
export function nameChange(el: Named, change: Partial<TextElement>): Partial<Named> {
  if (!('text' in change || 'runs' in change || 'strokeColor' in change)) return {};
  const now = nameText(el);
  const next = { ...now, ...change };
  const bold = isBold(el);
  const own = next.strokeColor === inkOf(el) ? null : next.strokeColor;
  const { text, runs = [] } = formatted(
    formatRange(textRuns(next), { link: null }).map((r) => ({
      ...r,
      text: r.text.replace(/\s+/g, ' '),
      ...(own && !r.color ? { color: own } : {}),
    })),
  );
  const differing = textRuns({ text, runs }).map(({ bold: isIt = false, ...r }) =>
    isIt === bold ? r : { ...r, bold: isIt },
  );
  const plain = differing.every((r) => Object.keys(r).length === 1);
  return {
    ...(text === now.text ? {} : isFrame(el) ? { name: text } : { label: text }),
    ...(plain && !el.runs ? {} : { runs: plain ? undefined : differing }),
  } as Partial<Named>;
}

/**
 * A name as it's said in writing (Markdown), where bold stands out: that all
 * of a card's is in bold goes without saying, as it's a title.
 */
export function nameSaid(el: Named): FormattedText {
  const runs = textRuns(nameText(el));
  const title = isBold(el) && rangeFormat(runs).bold;
  return formatted(title ? formatRange(runs, { bold: false }) : runs);
}

/** What a name said in writing changes in its element: with none of it in bold, as it was. */
export function nameRead(el: Named, said: FormattedText): Partial<Named> {
  const runs = textRuns(said);
  if (runs.some((r) => r.bold)) return nameChange(el, formatted(runs));
  const now = textRuns(nameText(el));
  const plain = isBold(el) && now.length > 0 && !now.some((r) => r.bold);
  return nameChange(el, formatted(formatRange(runs, { bold: isBold(el) && !plain })));
}
