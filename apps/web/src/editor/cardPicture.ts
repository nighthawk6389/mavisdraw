import type { MavisElement, PortalElement } from '@mavisdraw/types';
import { portalCard } from '@mavisdraw/export/library';
import { portalContents } from '@mavisdraw/export/portal-contents';
import { useElementsStore, withoutHistory } from '../stores/elementsStore';

/**
 * Whether a nested system's card shows a picture of what's inside: it's set
 * to, or nothing in there has a name to list.
 */
export function showsPicture(card: PortalElement, elements: Map<string, MavisElement>): boolean {
  if (!portalCard(card, !!card.githubLink).picture) return false;
  return (
    card.portalStyle === 'expanded' || portalContents(elements, card.targetDiagramId).length === 0
  );
}

/**
 * Leaving a diagram: the cards that show a picture of it get a fresh one.
 * (Only those: it's saved with the map, and sent to everyone in it.)
 */
export function refreshCardPictures(diagramId: string, draw: () => string | null): void {
  const { elements, updateElementSilent } = useElementsStore.getState();
  let picture: string | null | undefined;
  for (const el of elements.values()) {
    if (el.type !== 'portal' || el.isDeleted || el.targetDiagramId !== diagramId) continue;
    if (!showsPicture(el, elements)) continue;
    picture ??= draw();
    if (!picture || picture === el.thumbnailDataUrl) continue;
    const thumbnailDataUrl = picture;
    withoutHistory(() =>
      updateElementSilent(el.id, { thumbnailDataUrl } as Partial<PortalElement>),
    );
  }
}
