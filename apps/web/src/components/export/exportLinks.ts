import type { MavisElement, ModelLink, PortalElement } from '@mavisdraw/types';
import type { PdfLink } from '@mavisdraw/export';
import { badgeSpots, LINK_BADGE, linkName, parseLink, webLink } from '@mavisdraw/math';
import { linkSpotsKey, readLinkSpots, readWordSpots, wordSpotsKey } from '../../editor/links';

/** What exported files do with links: the shapes', their words' and their components'. */

type Elements = ReadonlyMap<string, MavisElement>;
type ComponentLinks = ReadonlyMap<string, ModelLink[]>;

/**
 * For files of apps where a shape has one link: a shape without its own has
 * its component's first.
 */
export function withComponentLink(el: MavisElement, ofComponents: ComponentLinks): MavisElement {
  const first = el.link ? undefined : ofComponents.get(el.id)?.[0];
  return first ? { ...el, link: first.url } : el;
}

const NO_LAYERS: ReadonlySet<string> = new Set();

/**
 * What opens something on a diagram's page of a PDF: nested systems (their
 * page), linked words, and a badge for each link of a shape. A link to a
 * diagram that isn't in the file has nowhere to go: left out.
 */
export function pdfLinks(
  diagramId: string,
  elements: Elements,
  ofComponents: ComponentLinks,
  /** The diagrams that have a page, by what they're called. */
  pages: ReadonlyMap<string, string>,
): PdfLink[] {
  const goes = (value: string | undefined, name?: string) => {
    const link = parseLink(value);
    if (!link) return null;
    if (link.kind === 'web') return { url: link.url, name: name ?? linkName(link.url) };
    const title = pages.get(link.id);
    return title ? { diagramId: link.id, name: title } : null;
  };

  const systems = Array.from(elements.values()).flatMap((el): PdfLink[] => {
    if (el.type !== 'portal' || el.isDeleted || el.diagramId !== diagramId) return [];
    const { targetDiagramId, x, y, width, height } = el as PortalElement;
    const name = targetDiagramId && pages.get(targetDiagramId);
    return name ? [{ x, y, width, height, diagramId: targetDiagramId, name }] : [];
  });

  const words = readWordSpots(wordSpotsKey(elements, diagramId, NO_LAYERS)).flatMap(
    (spot): PdfLink[] => {
      const to = goes(spot.link);
      if (!to) return [];
      const [cos, sin] = [Math.abs(Math.cos(spot.angle)), Math.abs(Math.sin(spot.angle))];
      const width = spot.width * cos + spot.height * sin;
      const height = spot.width * sin + spot.height * cos;
      return [{ x: spot.cx - width / 2, y: spot.cy - height / 2, width, height, ...to }];
    },
  );

  const { size } = LINK_BADGE;
  const badges = readLinkSpots(linkSpotsKey(elements, diagramId, NO_LAYERS, ofComponents)).flatMap(
    (spot): PdfLink[] => {
      const own = goes(spot.link);
      const theirs = (spot.component ?? []).filter((l) => l.url !== webLink(spot.link));
      const all = [...(own ? [own] : []), ...theirs.flatMap((l) => goes(l.url, l.label) ?? [])];
      const { angle, width } = elements.get(spot.id)!;
      // One beside another along the shape's edge, from where its badge is
      const at = badgeSpots(all.length, width);
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      return all.map((to, i) => {
        const [dx, dy] = [at[i][0] - at[0][0], at[i][1] - at[0][1]];
        return {
          x: spot.x + spot.dx + dx * cos - dy * sin - size / 2,
          y: spot.y + spot.dy + dx * sin + dy * cos - size / 2,
          width: size,
          height: size,
          badge: true,
          ...to,
        };
      });
    },
  );

  return [...systems, ...words, ...badges];
}
