import type { MavisElement, RectangleElement, TextElement } from '@mavisdraw/types';
import {
  iconById,
  iconOf,
  iconPlacement,
  inkOn,
  tilePath,
  wordsBox,
  type Box,
} from '@mavisdraw/export/library';
import { linesOf } from './excalidraw/words';

/** Icons as pictures, for the apps that have none of ours. */

/** Where a shape's words are, in its own coordinates: its icon keeps clear of them. */
export function wordsIn(el: MavisElement, label: TextElement): Box {
  const { lines, width } = linesOf(label);
  return wordsBox(el, label, { width, height: lines.length * label.fontSize * label.lineHeight });
}

const dataUrl = (svg: string) => `data:image/svg+xml;base64,${btoa(svg)}`;

/** An icon as a picture. */
export const pictureOf = (paths: string[], ink: string): string =>
  dataUrl(
    `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 24 24" fill="none" ` +
      `stroke="${ink}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">` +
      `${paths.map((d) => `<path d="${d}"/>`).join('')}</svg>`,
  );

/** A shape's icon as one picture, with the tile it's on, and where that goes on the shape. */
export function iconPicture(
  el: RectangleElement,
  label: TextElement | undefined,
): (Box & { url: string }) | null {
  const icon = iconById(iconOf(el));
  const at = icon && iconPlacement(el, label ? wordsIn(el, label) : null);
  if (!at) return null;
  const { tile, x, y, size } = at;
  if (!tile) return { x, y, width: size, height: size, url: pictureOf(icon.paths, el.strokeColor) };
  const box = { x: tile.x, y: tile.y, width: tile.size, height: tile.size };
  const url = dataUrl(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${tile.size * 4}" height="${tile.size * 4}" ` +
      `viewBox="${tile.x} ${tile.y} ${tile.size} ${tile.size}">` +
      `<path d="${tilePath(tile)}" fill="${el.strokeColor}"/>` +
      `<g transform="translate(${x} ${y}) scale(${size / 24})" fill="none" ` +
      `stroke="${inkOn(el.strokeColor)}" stroke-width="2" stroke-linecap="round" ` +
      `stroke-linejoin="round">${icon.paths.map((d) => `<path d="${d}"/>`).join('')}</g></svg>`,
  );
  return { ...box, url };
}
