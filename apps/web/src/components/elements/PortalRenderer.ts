import type { PortalElement } from '@mavisdraw/types';
import { nameText } from '@mavisdraw/math';
import {
  PORTAL_ICON,
  PORTAL_PAPER,
  iconById,
  portalCard,
  portalLines,
  shadeOf,
  type PortalCard,
  type Tile,
} from '@mavisdraw/export/library';
import { UNNAMED_PORTAL } from '../../editor/frameName';
import { fontStack } from '../../utils/fonts';
import { drawName } from '../canvas/drawWords';

const SANS = fontStack('sans-serif');

/** What draws a card's surfaces: clean, or by hand. */
export interface CardPen {
  /** A sheet of the card: filled, and outlined as the element is. */
  sheet(path: string, fill: string): void;
  /** Its icon, on a tile. */
  tile(tile: Tile, icon: string): void;
}

// ─── Cached thumbnail images ──────────────────────────────────────
const thumbnailImageCache = new Map<string, HTMLImageElement>();

function getCachedThumbnailImage(dataUrl: string): HTMLImageElement | null {
  const cached = thumbnailImageCache.get(dataUrl);
  if (cached && cached.complete) return cached;
  if (!cached) {
    const img = new Image();
    img.src = dataUrl;
    thumbnailImageCache.set(dataUrl, img);
  }
  return null;
}

// ─── What's inside ────────────────────────────────────────────────

/** What's inside a nested system, by name (set by the canvas) */
let contentsOf: ((diagramId: string) => string[]) | null = null;

/** Where portals find the names of what's inside them: their cards list them. */
export function setPortalContents(provider: ((diagramId: string) => string[]) | null): void {
  contentsOf = provider;
}

/** Plain words on one line, their middle at `y`, cut to a width. */
function drawLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  fontSize: number,
): void {
  ctx.font = `${fontSize}px ${SANS}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  let shown = text;
  if (ctx.measureText(shown).width > maxWidth) {
    while (shown.length > 1 && ctx.measureText(`${shown}…`).width > maxWidth) {
      shown = shown.slice(0, -1);
    }
    shown = `${shown.trimEnd()}…`;
  }
  ctx.fillText(shown, x, y);
}

/**
 * The names of what's inside, a line each, as many as fit. Readable at any
 * zoom, unlike a thumbnail. Returns false when there's nothing named to list.
 */
function drawContents(
  ctx: CanvasRenderingContext2D,
  names: string[],
  list: NonNullable<PortalCard['list']>,
): boolean {
  if (names.length === 0) return false;
  portalLines(names, list.fits).forEach(({ text, more }, i) => {
    ctx.save();
    ctx.globalAlpha *= more ? 0.5 : 0.72;
    drawLine(ctx, text, list.x, list.y + list.line * (i + 0.5), list.width, list.fontSize);
    ctx.restore();
  });
  return true;
}

/** A picture of what's inside, as large as there's room for without stretching it. */
function drawPicture(
  ctx: CanvasRenderingContext2D,
  dataUrl: string,
  room: NonNullable<PortalCard['picture']>,
): void {
  const img = getCachedThumbnailImage(dataUrl);
  if (!img || !(img.width > 0) || !(img.height > 0)) return;
  const scale = Math.min(room.width / img.width, room.height / img.height);
  const width = img.width * scale;
  const height = img.height * scale;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(room.x, room.y, room.width, room.height, 6);
  ctx.clip();
  ctx.drawImage(
    img,
    room.x + (room.width - width) / 2,
    room.y + (room.height - height) / 2,
    width,
    height,
  );
  ctx.restore();
}

/** The repository it's drawn from, on the line under its name (or under a badge). */
function drawRepository(
  ctx: CanvasRenderingContext2D,
  { owner, repo }: { owner: string; repo: string },
  x: number,
  y: number,
  width: number,
): void {
  ctx.save();
  ctx.globalAlpha *= 0.55;
  ctx.lineWidth = 1.25;
  ctx.lineCap = 'round';
  ctx.setLineDash([]);
  // A branch: two commits, and the line between them
  ctx.beginPath();
  ctx.arc(x + 2.5, y + 3, 2, 0, Math.PI * 2);
  ctx.moveTo(x + 9.5, y - 3);
  ctx.arc(x + 7.5, y - 3, 2, 0, Math.PI * 2);
  ctx.moveTo(x + 4.5, y + 3);
  ctx.quadraticCurveTo(x + 7.5, y + 3, x + 7.5, y - 1);
  ctx.stroke();
  drawLine(ctx, `${owner}/${repo}`, x + 14, y, width - 14, 11);
  ctx.restore();
}

/** How many teammates are in there, on its top edge at the right. */
function drawPeopleInside(ctx: CanvasRenderingContext2D, width: number, people: number): void {
  const text = `${people} editing`;
  ctx.save();
  ctx.font = `600 10px ${SANS}`;
  const wide = ctx.measureText(text).width + 12;
  ctx.fillStyle = '#0c8599';
  ctx.beginPath();
  ctx.roundRect(width - wide - 10, -8, wide, 16, 8);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillText(text, width - 10 - wide / 2, 0.5);
  ctx.restore();
}

/**
 * A nested system, in its own coordinates (see `portalCard`): its card on
 * another sheet, its icon and name, and what's inside it. `people`: how
 * many teammates are in it now.
 */
export function renderPortal(
  ctx: CanvasRenderingContext2D,
  element: PortalElement,
  pen: CardPen,
  people = 0,
): void {
  const { width, height, portalStyle, githubLink, thumbnailDataUrl } = element;
  const badge = portalStyle === 'badge';
  const card = portalCard(element, !!githubLink);
  const fill = element.backgroundColor === 'transparent' ? PORTAL_PAPER : element.backgroundColor;
  if (card.under) {
    pen.sheet(card.under, shadeOf({ ...element, backgroundColor: fill, fillStyle: 'solid' }).color);
  }
  pen.sheet(card.body, fill);
  if (card.tile) {
    pen.tile(card.tile, iconById(element.icon) ? element.icon! : PORTAL_ICON);
  }

  const name = nameText(element.label ? element : { ...element, label: UNNAMED_PORTAL });
  drawName(ctx, name, card.name.x, card.name.y, card.name.width);

  ctx.save();
  const ink = name.strokeColor;
  ctx.fillStyle = ink;
  ctx.strokeStyle = ink;
  ctx.save();
  ctx.globalAlpha *= 0.55;
  ctx.lineWidth = 1.75;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.setLineDash([]);
  ctx.stroke(new Path2D(card.chevron));
  ctx.restore();

  if (githubLink) {
    const { x } = card.name;
    // (A badge has no room inside for it)
    const y = badge ? height + 10 : card.repository;
    if (y !== null) drawRepository(ctx, githubLink, badge ? 4 : x, y, width - x - 8);
  }

  const names = element.targetDiagramId ? (contentsOf?.(element.targetDiagramId) ?? []) : [];
  const pictured = portalStyle === 'expanded' && thumbnailDataUrl;
  if (pictured || !card.list || !drawContents(ctx, names, card.list)) {
    if (thumbnailDataUrl && card.picture) drawPicture(ctx, thumbnailDataUrl, card.picture);
  }
  ctx.restore();
  if (people > 0) drawPeopleInside(ctx, width, people);
}
