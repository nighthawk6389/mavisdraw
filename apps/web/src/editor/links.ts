import type { Diagram, LinearElement, MavisElement, TextElement } from '@mavisdraw/types';
import {
  canLink,
  CONNECTOR_LABEL_WIDTH,
  diagramLink,
  LINK_BADGE,
  linkName,
  parseLink,
  webAddress,
} from '@mavisdraw/math';
import { useDiagramStore } from '../stores/diagramStore';
import { useElementsStore } from '../stores/elementsStore';
import { usePermissionStore } from '../stores/permissionStore';
import { useSelectionStore } from '../stores/selectionStore';
import { useUIStore } from '../stores/uiStore';
import { connectorLabelPoint } from '../components/canvas/HitTesting';
import { isLinear } from '../stores/elementBindings';
import { linkedWords, type LinkedWords } from '../utils/textLayout';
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

/** Linked words on the canvas: a box about its middle, turned with their text. */
export interface WordSpot {
  id: string;
  link: string;
  text: string;
  cx: number;
  cy: number;
  width: number;
  height: number;
  angle: number;
}

/** Where a text's linked words are in it: worked out once per version of it. */
const wordsIn = new WeakMap<TextElement, LinkedWords[]>();

/**
 * The linked words of a diagram and where they're drawn, as text: equal while
 * none of them moved, however much else on the map does.
 */
export function wordSpotsKey(
  elements: ReadonlyMap<string, MavisElement>,
  diagramId: string,
  hiddenLayers: ReadonlySet<string>,
): string {
  const spots: WordSpot[] = [];
  for (const el of elements.values()) {
    if (el.type !== 'text' || !el.runs || el.isDeleted || el.diagramId !== diagramId) continue;
    if (hiddenLayers.has(el.layerId) || !el.runs.some?.((r) => r?.link)) continue;
    const holder = el.containerId ? elements.get(el.containerId) : undefined;
    const connector = holder && isLinear(holder) ? (holder as LinearElement) : null;
    let words = wordsIn.get(el);
    if (!words) {
      words = linkedWords(el, connector ? CONNECTOR_LABEL_WIDTH : undefined);
      wordsIn.set(el, words);
    }
    const [w, h] = connector ? [0, 0] : [el.width / 2, el.height / 2];
    const middle = connector
      ? connectorLabelPoint(connector, elements as Map<string, MavisElement>)
      : { x: el.x + w, y: el.y + h };
    const angle = connector ? 0 : el.angle || 0;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    words.forEach((word, i) => {
      const dx = word.x + word.width / 2 - w;
      const dy = word.y + word.height / 2 - h;
      spots.push({
        id: `${el.id}:${i}`,
        link: word.link,
        text: word.text,
        cx: middle.x + dx * cos - dy * sin,
        cy: middle.y + dx * sin + dy * cos,
        width: word.width,
        height: word.height,
        angle,
      });
    });
  }
  return spots.length === 0 ? '' : JSON.stringify(spots);
}

export const readWordSpots = (key: string): WordSpot[] =>
  key ? (JSON.parse(key) as WordSpot[]) : [];

/** The linked words at a point of the canvas, with a little room about them. */
export function wordsAt(
  spots: readonly WordSpot[],
  x: number,
  y: number,
  room = 0,
): WordSpot | null {
  for (const s of spots) {
    const [cos, sin] = [Math.cos(s.angle), Math.sin(s.angle)];
    const [dx, dy] = [x - s.cx, y - s.cy];
    const across = Math.abs(dx * cos + dy * sin);
    const down = Math.abs(dy * cos - dx * sin);
    if (across <= s.width / 2 + room && down <= s.height / 2 + room) return s;
  }
  return null;
}
