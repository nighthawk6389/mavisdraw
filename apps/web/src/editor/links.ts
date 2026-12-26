import type { Diagram, MavisElement } from '@mavisdraw/types';
import { canLink, diagramLink, LINK_BADGE, linkName, parseLink, webAddress } from '@mavisdraw/math';
import { useDiagramStore } from '../stores/diagramStore';
import { useElementsStore } from '../stores/elementsStore';
import { usePermissionStore } from '../stores/permissionStore';
import { useSelectionStore } from '../stores/selectionStore';
import { useUIStore } from '../stores/uiStore';
import { parseRoute, projectPath } from '../routing';
import { isLockedIn } from './styleChanges';

/** A shape's link, ready to show: what to call it and where it goes. */
export interface ShownLink {
  name: string;
  href: string;
  /** Another diagram of this project: opened here, not in a new tab. */
  diagramId: string | null;
}

/** Null for no link, one that's unsafe to open, or a diagram that's gone. */
export function shownLink(
  value: string | undefined,
  diagrams: ReadonlyMap<string, Diagram>,
): ShownLink | null {
  const link = parseLink(value);
  if (!link) return null;
  if (link.kind === 'web') return { name: linkName(link.url), href: link.url, diagramId: null };
  const diagram = diagrams.get(link.id);
  if (!diagram) return null;
  return {
    name: diagram.title,
    href: projectPath(diagram.projectId, diagram.id),
    diagramId: diagram.id,
  };
}

/**
 * What someone typed, as a link to keep: an address, or one of this
 * project's own (copied from the address bar) as a link to that diagram, so
 * it opens in place and survives the app moving. Null when it's neither.
 */
export function linkFromText(
  typed: string,
  diagrams: ReadonlyMap<string, Diagram>,
  origin: string,
): string | null {
  const address = webAddress(typed);
  if (!address) return null;
  const url = new URL(address);
  if (url.origin !== origin) return address;
  const route = parseRoute(url.pathname);
  if (route.name !== 'project') return address;
  const target = route.diagramId
    ? diagrams.get(route.diagramId)
    : Array.from(diagrams.values()).find((d) => !d.parentDiagramId);
  // (?thread=… opens a comment: keep the address as it is)
  return target?.projectId === route.projectId && !url.search ? diagramLink(target.id) : address;
}

/** Give a shape a link, or take it away (null). One undo step. */
export function setLink(elementId: string, link: string | null): void {
  const store = useElementsStore.getState();
  const el = store.elements.get(elementId);
  if (!el || el.isDeleted || (el.link ?? null) === link) return;
  store.updateElement(elementId, { link: link ?? undefined });
}

/** Go where a link goes: a diagram here, a page in a new tab. */
export function openLink(link: ShownLink): void {
  if (link.diagramId) useDiagramStore.getState().navigateToDiagram(link.diagramId);
  else if (link.href.startsWith('mailto:')) window.location.href = link.href;
  else window.open(link.href, '_blank', 'noopener,noreferrer');
}

/** The one selected shape a link can be put on, if that's what's selected. */
export function linkableSelection(): MavisElement | null {
  const { selectedIds } = useSelectionStore.getState();
  if (selectedIds.size !== 1 || !usePermissionStore.getState().canEdit) return null;
  const { elements } = useElementsStore.getState();
  const el = elements.get(Array.from(selectedIds)[0]);
  return el && !el.isDeleted && canLink(el) && !isLockedIn(elements, el) ? el : null;
}

/** Open the selected shape's link box. False when there's no one shape to link. */
export function editSelectionLink(): boolean {
  const el = linkableSelection();
  if (!el) return false;
  useUIStore.getState().setLinkEditorFor(el.id);
  return true;
}

/** Where a badge goes: a point on the canvas, and from there in pixels at 100%. */
export interface LinkSpot {
  id: string;
  link: string;
  x: number;
  y: number;
  dx: number;
  dy: number;
}

/**
 * The linked shapes of a diagram and where their badges go, as text: equal
 * while none of them changed, however much else on the map does. Above the
 * top right corner, clear of the resize handle, turned with the shape.
 */
export function linkSpotsKey(
  elements: ReadonlyMap<string, MavisElement>,
  diagramId: string,
  hiddenLayers: ReadonlySet<string>,
): string {
  const spots: LinkSpot[] = [];
  for (const el of elements.values()) {
    if (!el.link || el.isDeleted || el.diagramId !== diagramId || !canLink(el)) continue;
    if (hiddenLayers.has(el.layerId)) continue;
    const cos = Math.cos(el.angle);
    const sin = Math.sin(el.angle);
    const [w, h] = [el.width / 2, el.height / 2];
    const [dx, dy] = [-LINK_BADGE.right, -LINK_BADGE.above];
    spots.push({
      id: el.id,
      link: el.link,
      x: el.x + w + w * cos + h * sin,
      y: el.y + h + w * sin - h * cos,
      dx: dx * cos - dy * sin,
      dy: dx * sin + dy * cos,
    });
  }
  return spots.length === 0 ? '' : JSON.stringify(spots);
}

export const readLinkSpots = (key: string): LinkSpot[] =>
  key ? (JSON.parse(key) as LinkSpot[]) : [];
