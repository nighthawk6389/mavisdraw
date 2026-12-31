import type {
  Diagram,
  LinearElement,
  MavisElement,
  ModelLink,
  ProjectModel,
  TableElement,
  TextElement,
} from '@mavisdraw/types';
import {
  connectorLabelRoom,
  connectorBadge,
  diagramLink,
  isTable,
  LINK_BADGE,
  linkName,
  parseLink,
  webAddress,
  webLink,
  writtenCells,
} from '@mavisdraw/math';
import { useDiagramStore } from '../stores/diagramStore';
import { useElementsStore } from '../stores/elementsStore';
import { usePermissionStore } from '../stores/permissionStore';
import { useSelectionStore } from '../stores/selectionStore';
import { useUIStore } from '../stores/uiStore';
import { computeElbowPoints, connectorLabelPoint } from '../components/canvas/HitTesting';
import { isLinear } from '../stores/elementBindings';
import { toast } from '../stores/toastStore';
import { goToShape, shapeName } from './findShape';
import { shapeNow } from './movedShapes';
import { linkedWords, wrappedTextSize, type LinkedWords } from '../utils/textLayout';
import { parseRoute, projectPath } from '../routing';
import { isLockedIn } from './styleChanges';

/** A shape's link, ready to show: what to call it and where it goes. */
export interface ShownLink {
  name: string;
  href: string;
  /** Another diagram of this project: opened here, not in a new tab. */
  diagramId: string | null;
  /** The shape on it to open it on. */
  shapeId?: string;
}

/**
 * Null for no link, one that's unsafe to open, or a diagram that's gone. A
 * shape is called by its name once its level has loaded, by the diagram's
 * until then, or when it's gone (the link still opens the diagram).
 */
export function shownLink(
  value: string | undefined,
  diagrams: ReadonlyMap<string, Diagram>,
  elements: ReadonlyMap<string, MavisElement>,
): ShownLink | null {
  const link = parseLink(value);
  if (!link) return null;
  if (link.kind === 'web') return { name: linkName(link.url), href: link.url, diagramId: null };
  // (Where the shape is now, if it has been moved to another diagram)
  const shape = link.shape ? shapeNow(link.shape, elements) : undefined;
  const diagram = diagrams.get(shape?.diagramId ?? link.id) ?? diagrams.get(link.id);
  if (!diagram) return null;
  const shapeId = shape?.id ?? link.shape;
  return {
    name: linkedShapeName(value, elements) ?? diagram.title,
    href: shapePath(diagram, shapeId),
    diagramId: diagram.id,
    ...(shapeId ? { shapeId } : {}),
  };
}

function linkedShapeName(
  value: string | undefined,
  elements: ReadonlyMap<string, MavisElement>,
): string | null {
  const link = value?.includes('#') ? parseLink(value) : null;
  const shape = link?.kind === 'diagram' && link.shape ? shapeNow(link.shape, elements) : undefined;
  return shape ? shapeName(shape, elements) : null;
}

/** The address of a diagram, opened on one of its shapes. */
const shapePath = (diagram: Diagram, shapeId: string | undefined): string =>
  projectPath(diagram.projectId, diagram.id) +
  (shapeId ? `?shape=${encodeURIComponent(shapeId)}` : '');

/**
 * What someone typed, as a link to keep: an address, or one of this
 * project's own (copied from the address bar, or a shape's menu) as a link to
 * that diagram, or the shape on it, so it opens in place and survives the app moving. Null when it's neither.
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
  if (target?.projectId !== route.projectId) return address;
  const shape = url.searchParams.get('shape');
  if (shape && url.searchParams.size === 1) return diagramLink(target.id, shape);
  return url.search ? address : diagramLink(target.id);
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
  if (link.diagramId && link.shapeId) void goToShape(link.diagramId, link.shapeId);
  else if (link.diagramId) useDiagramStore.getState().navigateToDiagram(link.diagramId);
  else if (link.href.startsWith('mailto:')) window.location.href = link.href;
  else window.open(link.href, '_blank', 'noopener,noreferrer');
}

/** The one selected shape, whatever it is: where a link to a shape can go. */
function selectedShape(): MavisElement | null {
  const { selectedIds } = useSelectionStore.getState();
  if (selectedIds.size !== 1) return null;
  const el = useElementsStore.getState().elements.get(Array.from(selectedIds)[0]);
  return el && !el.isDeleted ? el : null;
}

/**
 * Copy the address that opens this map on the selected shape: for a message
 * or a ticket, or to paste as another shape's link.
 */
export async function copyShapeLink(): Promise<void> {
  const el = selectedShape();
  const diagram = el && useDiagramStore.getState().diagrams.get(el.diagramId);
  if (!el || !diagram) {
    toast('Select one shape to copy a link to it');
    return;
  }
  await copyAddress(shapePath(diagram, el.id));
}

/** Copy the address that opens this map on one of its diagrams. */
export async function copyDiagramLink(diagramId: string): Promise<void> {
  const diagram = useDiagramStore.getState().diagrams.get(diagramId);
  if (diagram) await copyAddress(projectPath(diagram.projectId, diagram.id));
}

async function copyAddress(path: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(`${window.location.origin}${path}`);
    toast('Link copied', 'success');
  } catch {
    toast('Your browser didn’t allow copying the link', 'error');
  }
}

/** The one selected shape a link can be put on, if that's what's selected. */
export function linkableSelection(): MavisElement | null {
  const el = usePermissionStore.getState().canEdit ? selectedShape() : null;
  const { elements } = useElementsStore.getState();
  return el && !isLockedIn(elements, el) ? el : null;
}

/** Open the selected shape's link box. False when there's no one shape to link. */
export function editSelectionLink(): boolean {
  const el = linkableSelection();
  if (!el) return false;
  useUIStore.getState().setLinkEditorFor(el.id);
  return true;
}

const NONE: ReadonlyMap<string, ModelLink[]> = new Map();

/** Each shape's component's links (the ones that open), by the shape's id. */
export function componentLinks(model: ProjectModel | null): ReadonlyMap<string, ModelLink[]> {
  const found = new Map<string, ModelLink[]>();
  for (const component of model?.components ?? []) {
    const links = component.links.flatMap(({ label, url }) => {
      const opens = webLink(url);
      return opens ? [{ label, url: opens }] : [];
    });
    if (links.length === 0) continue;
    for (const { elementId } of component.appearances) found.set(elementId, links);
  }
  return found.size > 0 ? found : NONE;
}

/** Where a badge goes: a point on the canvas, and from there in pixels at 100%. */
export interface LinkSpot {
  id: string;
  /** The shape's own link; absent when only its component has any. */
  link?: string;
  /** Its component's links, from its panel. */
  component?: ModelLink[];
  /** The name of the shape it goes to, if it does: part of what's shown. */
  to: string | null;
  x: number;
  y: number;
  dx: number;
  dy: number;
}

/**
 * The linked shapes of a diagram (and those whose component has links:
 * `ofComponents`) and where their badges go, as text: equal
 * while none of them changed, however much else on the map does. Above the
 * top right corner, clear of the resize handle, turned with the shape; a
 * connector's by its label, or where one would be.
 */
export function linkSpotsKey(
  elements: ReadonlyMap<string, MavisElement>,
  diagramId: string,
  hiddenLayers: ReadonlySet<string>,
  ofComponents: ReadonlyMap<string, ModelLink[]> = NONE,
): string {
  const spots: LinkSpot[] = [];
  for (const el of elements.values()) {
    if (el.isDeleted || el.diagramId !== diagramId) continue;
    const component = ofComponents.get(el.id);
    if ((!el.link && !component) || hiddenLayers.has(el.layerId)) continue;
    const goes = {
      id: el.id,
      ...(el.link ? { link: el.link } : {}),
      ...(component ? { component } : {}),
      to: linkedShapeName(el.link, elements),
    };
    if (isLinear(el)) {
      spots.push({
        ...goes,
        ...connectorSpot(el as LinearElement, elements),
      });
      continue;
    }
    const cos = Math.cos(el.angle);
    const sin = Math.sin(el.angle);
    const [w, h] = [el.width / 2, el.height / 2];
    const [dx, dy] = [-LINK_BADGE.right, -LINK_BADGE.above];
    spots.push({
      ...goes,
      x: el.x + w + w * cos + h * sin,
      y: el.y + h + w * sin - h * cos,
      dx: dx * cos - dy * sin,
      dy: dx * sin + dy * cos,
    });
  }
  return spots.length === 0 ? '' : JSON.stringify(spots);
}

/** A connector's label with its backdrop: measured once per version of it. */
const labelSizes = new WeakMap<TextElement, { width: number; height: number; room: number }>();

/** Where a connector's badge goes: a point on the map and, from it, its centre in pixels. */
export function connectorSpot(el: LinearElement, elements: ReadonlyMap<string, MavisElement>) {
  const all = elements as Map<string, MavisElement>;
  const label = el.boundElements
    .map((b) => elements.get(b.id))
    .find((t): t is TextElement => t?.type === 'text' && !t.isDeleted && !!t.text.trim());
  let size = label && labelSizes.get(label);
  const room = connectorLabelRoom(el);
  if (label && size?.room !== room.width) {
    const { width, height } = wrappedTextSize(
      label.text,
      room,
      label.fontSize,
      label.fontFamily,
      label.lineHeight,
      label.runs,
    );
    size = { width: width + 12, height: height + 4, room: room.width };
    labelSizes.set(label, size);
  }
  const middle = connectorLabelPoint(el, all);
  const points = el.routingMode === 'elbow' ? computeElbowPoints(el, all) : el.points;
  const route = points.map(([x, y]) => [el.x + x, el.y + y] as const);
  return connectorBadge(route, [middle.x, middle.y], size ?? null);
}

export const readLinkSpots = (key: string): LinkSpot[] =>
  key ? (JSON.parse(key) as LinkSpot[]) : [];

/** Linked words on the canvas: a box about its middle, turned with their text. */
export interface WordSpot {
  id: string;
  link: string;
  /** The name of the shape it goes to, if it does: part of what's shown. */
  to: string | null;
  text: string;
  cx: number;
  cy: number;
  width: number;
  height: number;
  angle: number;
}

/** A table's cells with links in them, looked for once per version of it. */
const linkedCells = new WeakMap<TableElement, TextElement[]>();
const NO_TEXTS: readonly TextElement[] = [];

const hasLink = (text: Pick<TextElement, 'runs'>) => !!text.runs?.some?.((r) => r?.link);
/** Whether any of a table's cells has: the same cells, wherever the table's dragged to. */
const anyLinked = new WeakMap<NonNullable<TableElement['cells']>, boolean>();

/** The texts an element is on the canvas, those with links in them. */
function linkedTexts(el: MavisElement): readonly TextElement[] {
  if (el.type === 'text') return hasLink(el) ? [el] : NO_TEXTS;
  if (!isTable(el) || !el.cells) return NO_TEXTS;
  let linked = anyLinked.get(el.cells);
  if (linked === undefined) {
    linked = Object.values(el.cells).some((cell) => !!cell && hasLink(cell));
    anyLinked.set(el.cells, linked);
  }
  if (!linked) return NO_TEXTS;
  let cells = linkedCells.get(el);
  if (!cells) {
    cells = writtenCells(el).flatMap(({ text }) => (hasLink(text) ? [text] : []));
    linkedCells.set(el, cells);
  }
  return cells;
}

/** Where a text's linked words are in it: worked out once per version of it. */
const wordsIn = new WeakMap<TextElement, { words: LinkedWords[]; room?: number }>();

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
  const texts = Array.from(elements.values()).flatMap((el) =>
    el.isDeleted || el.diagramId !== diagramId || hiddenLayers.has(el.layerId)
      ? NO_TEXTS
      : linkedTexts(el),
  );
  for (const el of texts) {
    const holder = el.containerId ? elements.get(el.containerId) : undefined;
    const connector = holder && isLinear(holder) ? (holder as LinearElement) : null;
    const room = connector ? connectorLabelRoom(connector) : undefined;
    let known = wordsIn.get(el);
    if (!known || known.room !== room?.width) {
      known = { words: linkedWords(el, room), room: room?.width };
      wordsIn.set(el, known);
    }
    const { words } = known;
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
        to: linkedShapeName(word.link, elements),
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
