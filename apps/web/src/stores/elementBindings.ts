import type {
  ConnectorBinding,
  LinearElement,
  MavisElement,
  Point,
  RectangleElement,
  TextElement,
} from '@mavisdraw/types';
import {
  anchorPoint,
  anchorSide,
  endLeg,
  getConnectionSide,
  isElbowObstacle,
  isLabel,
  moveSquareEnd,
  OUTWARD,
  openSides,
  pointAlongPolyline,
  segmentCrossesRect,
  sideMidpoint,
} from '@mavisdraw/math';
import {
  BESIDE_LOOK,
  besideWidth,
  iconOf,
  iconPlacement,
  isStickyNote,
  labelBeside,
  labelInsets,
  labelRoom,
  labelShare,
  labelSideOf,
  outlineExit,
  pointInOutline,
  roomBesideIcon,
  withPadding,
  wordsBox,
} from '@mavisdraw/export/library';
import { widestWord, wordRoom, wrappedTextSize } from '../utils/textLayout';
import { besideEachOther, followTracks, inMiddle } from './trackBindings';
import { anchorOnOutline, drawnExit, isBoxShaped, isDotAnchor, outlineOf } from './shapeOutline';

/**
 * Pure helpers that keep relationships between elements consistent:
 * labels (bound text) inside their shapes, arrow endpoints on the shapes
 * they're bound to, and back-references cleaned up on delete.
 *
 * All functions mutate the `next` map passed in (a fresh copy owned by the
 * caller's `set()` call) and never touch store state directly.
 */

const CONTAINER_TYPES = new Set([
  'rectangle',
  'ellipse',
  'diamond',
  'triangle',
  'cylinder',
  'queue',
  'portal',
  'image',
]);

export function isLinear(el: MavisElement): el is LinearElement {
  return el.type === 'line' || el.type === 'arrow' || el.type === 'freedraw';
}

export function isContainer(el: MavisElement): boolean {
  return CONTAINER_TYPES.has(el.type);
}

/** Default size of a connector label box before its text is measured. */
export const ARROW_LABEL_DEFAULT = { width: 120, height: 24 };

/**
 * Point halfway along a linear element's polyline (world coordinates).
 * The renderer refines this for curved/elbow routes; this is what's stored
 * so hit-testing and exports place the label sensibly.
 */
export function linearMidpoint(el: LinearElement): Point {
  const pts = el.points;
  if (pts.length === 0) return { x: el.x, y: el.y };
  // Where its label sits: the middle unless it was slid along
  const [x, y] = pointAlongPolyline(pts, el.labelPosition ?? 0.5);
  const [dx, dy] = el.labelOffset ?? [0, 0];
  return { x: el.x + x + dx, y: el.y + y + dy };
}

/** The box a bound label should occupy inside its container. */
export function boundTextBox(
  container: MavisElement,
  size: { width: number; height: number } = ARROW_LABEL_DEFAULT,
): {
  x: number;
  y: number;
  width: number;
  height: number;
} {
  if (isLinear(container)) {
    // Connector labels sit centred on the connector's midpoint
    const mid = linearMidpoint(container);
    return {
      x: mid.x - size.width / 2,
      y: mid.y - size.height / 2,
      width: size.width,
      height: size.height,
    };
  }
  const shape = { ...container, stencil: stencilOf(container) };
  const side = labelSideOf(shape);
  // (Beside it, before it's written: as wide as it gets)
  return side
    ? labelBeside(shape, side, { width: besideWidth(shape), height: size.height })
    : labelRoom(shape);
}

/** Room kept between a label and its shape's icon. */
const ICON_GAP = 4;

/** What of a label decides where it goes in its shape. */
type LabelLayout = Pick<TextElement, 'text' | 'runs' | 'fontSize' | 'fontFamily' | 'lineHeight'> &
  Partial<Pick<TextElement, 'textAlign' | 'verticalAlign'>>;

/**
 * How far down into a shape's label box its icon reaches, when a label of
 * `size` there would run into it from the side; 0 when it's clear of it, or
 * the shape draws no icon.
 */
function iconReach(
  shape: MavisElement,
  box: { x: number; y: number; width: number; height: number },
  size: { width: number; height: number },
  label: LabelLayout,
): number {
  const drawn = { ...shape, stencil: stencilOf(shape) };
  if (!iconOf(drawn)) return 0;
  const words = wordsBox(shape, { ...label, ...box }, size);
  const at = iconPlacement(drawn, words);
  if (!at) return 0;
  const icon = at.tile ?? at;
  const clear =
    words.x + words.width <= icon.x - ICON_GAP || words.x >= icon.x + icon.size + ICON_GAP;
  return clear ? 0 : Math.max(0, shape.y + icon.y + icon.size + ICON_GAP - box.y);
}

/**
 * The room for a label beside its shape's icon, when the icon is on a tile
 * there and none of the label's words would have to be broken to fit.
 */
function besideIcon(shape: MavisElement, label: LabelLayout) {
  const room = roomBesideIcon({ ...shape, stencil: stencilOf(shape) });
  return room && widestWord(label) <= room.width ? room : null;
}

/** How wide a new shape has to be for its label to go beside its icon. */
export function widthBesideIcon(shape: MavisElement, label: LabelLayout): number {
  const room = roomBesideIcon({ ...shape, stencil: stencilOf(shape) });
  const lacks = room ? widestWord(label) - room.width : 0;
  // (On a wider shape, the icon's tile may be wider too)
  return lacks > 0 ? shape.width + Math.ceil(lacks * 1.35) : shape.width;
}

/** The smallest a sticky note's words get before the note grows instead. */
const NOTE_MIN_FONT = 10;
/** …and the largest, on a big note. */
const NOTE_MAX_FONT = 72;
const noteFonts = new Map<string, number>();

/**
 * The size of the words on a sticky note: as large as reads well on a note
 * that size, smaller the more there is to fit (Miro, FigJam). Words aren't
 * broken to make them larger.
 */
export function noteFontSize(note: MavisElement, label: LabelLayout): number {
  const box = boundTextBox(note);
  const { text, runs, fontFamily, lineHeight } = label;
  const look = runs ? JSON.stringify(runs) : '';
  const key = `${box.width}|${box.height}|${fontFamily}|${lineHeight}|${look}|${text}`;
  const known = noteFonts.get(key);
  if (known !== undefined) return known;
  const words = text.split(/\s+/).filter(Boolean);
  const fits = (size: number) =>
    wrappedTextSize(text, box.width, size, fontFamily, lineHeight, runs).height <= box.height &&
    words.every(
      (w) => wrappedTextSize(w, Infinity, size, fontFamily, lineHeight).width <= box.width,
    );
  let low = NOTE_MIN_FONT;
  let high = Math.round(Math.min(note.width, note.height) * 0.15);
  high = Math.max(low, Math.min(NOTE_MAX_FONT, high));
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (fits(mid)) low = mid;
    else high = mid - 1;
  }
  if (noteFonts.size > 500) noteFonts.clear();
  noteFonts.set(key, low);
  return low;
}

const isNote = (el: MavisElement) => isStickyNote(el as RectangleElement);

/**
 * What the shape a label is in decides of its look: on a sticky note, how
 * large it is; beside its shape, which way it's set.
 */
export function labelSizeIn(
  shape: MavisElement,
  label: LabelLayout,
): Partial<Pick<TextElement, 'fontSize' | 'textAlign' | 'verticalAlign'>> {
  if (isNote(shape)) return { fontSize: noteFontSize(shape, label) };
  const side = sideOf(shape);
  return side ? BESIDE_LOOK[side] : {};
}

const sideOf = (shape: MavisElement) => labelSideOf({ ...shape, stencil: stencilOf(shape) });

/** How far round a shape's label is: with its shape, or level when it's beside it. */
export const labelAngleIn = (shape: MavisElement): number =>
  isLinear(shape) || sideOf(shape) ? 0 : (shape.angle ?? 0);

/** A label beside its shape: as large as its words are. */
function besideBox(
  shape: MavisElement,
  side: NonNullable<ReturnType<typeof labelSideOf>>,
  label: LabelLayout,
) {
  const { text, runs, fontSize, fontFamily, lineHeight } = label;
  const wide = besideWidth(shape);
  const size = wrappedTextSize(text, wide, fontSize, fontFamily, lineHeight, runs);
  return labelBeside(shape, side, {
    // (A little over, for it to wrap where it was measured to)
    width: text.trim() ? Math.min(wide, Math.ceil(size.width) + 2) : wide,
    height: Math.max(size.height, fontSize * lineHeight),
  });
}

/** A label's lines once wrapped in its box, and how far its shape's icon reaches into them. */
function labelFit(shape: MavisElement, label: LabelLayout) {
  const beside = besideIcon(shape, label);
  const box = beside ?? boundTextBox(shape);
  const size = wrappedTextSize(
    label.text,
    box.width,
    labelSizeIn(shape, label).fontSize ?? label.fontSize,
    label.fontFamily,
    label.lineHeight,
    label.runs,
  );
  return { box, size, reach: beside ? 0 : iconReach(shape, box, size, label) };
}

/**
 * Where a shape's label goes: its box in the shape, but clear of the
 * shape's icon. It's beside the icon's tile where there's room for its words;
 * else, when the text runs into the icon, it starts below it (as far as
 * there's room: the shape grows to fit when the label is next edited, or the
 * icon is picked).
 */
export function labelBoxFor(
  shape: MavisElement,
  label: LabelLayout,
): { x: number; y: number; width: number; height: number } {
  const side = sideOf(shape);
  if (side) return besideBox(shape, side, label);
  if (isLinear(shape) || !iconOf({ ...shape, stencil: stencilOf(shape) })) {
    return boundTextBox(shape);
  }
  const { box, size, reach } = labelFit(shape, label);
  if (reach <= 0) return box;
  const top =
    label.verticalAlign === 'top'
      ? box.y
      : label.verticalAlign === 'bottom'
        ? box.y + box.height - size.height
        : box.y + (box.height - size.height) / 2;
  if (top >= box.y + reach) return box;
  // Below the icon, kept inside the shape
  const down = Math.max(0, Math.min(reach, box.height - size.height));
  if (down <= 0) return box;
  return { ...box, y: box.y + down, height: box.height - down };
}

const stencilOf = (el: MavisElement) =>
  el.type === 'rectangle' ? (el as RectangleElement).stencil : undefined;

/**
 * How tall a shape has to be for a label `labelHeight` tall to fit inside it
 * (no shorter than it already is): shapes grow to fit their labels rather
 * than letting them spill out (Excalidraw, tldraw).
 */
export function containerHeightForLabel(container: MavisElement, labelHeight: number): number {
  if (sideOf(container)) return container.height;
  const inside = withPadding(container.type, labelHeight) / labelShare(container.type);
  // A taller cylinder has a deeper lid (up to a limit): size for the one it will have
  const caps = labelInsets(
    container.type,
    container.width,
    Math.max(container.height, inside * 2),
    stencilOf(container),
  );
  const needed = inside + caps.top + caps.bottom;
  return Math.max(container.height, Math.ceil(needed));
}

/**
 * The size a shape grows to so its label fits inside: a box grows taller, and
 * wider only for a word that would be broken ("AdmissionRevie/w");
 * an ellipse or a diamond, whose middle holds less, grows both ways and
 * keeps its proportions rather than turning into a tall sliver (tldraw).
 * Never smaller than it is.
 */
export function sizeToFitLabel(
  shape: MavisElement,
  label: LabelLayout,
): { width: number; height: number } {
  if (sideOf(shape)) return { width: shape.width, height: shape.height };
  // The label's lines, below the shape's icon if they'd run into it
  const needed = (width: number, height: number) => {
    const { size, reach } = labelFit({ ...shape, width, height } as MavisElement, label);
    return size.height + reach;
  };
  // Its words whole, too
  const word = wordRoom(label);
  if (labelShare(shape.type) === 1) {
    // (On a sticky note they get smaller instead)
    let { width } = shape;
    // (Some of what a small one grows by is for its padding)
    for (let i = 0; i < 8 && !isNote(shape); i++) {
      const lacks = word - boundTextBox({ ...shape, width }).width;
      if (lacks <= 0) break;
      width = Math.ceil(width + lacks);
    }
    return {
      width,
      height: containerHeightForLabel({ ...shape, width }, needed(width, shape.height)),
    };
  }
  let k = 1;
  for (let i = 0; i < 60; i++) {
    const width = shape.width * k;
    const height = shape.height * k;
    const probe = { ...shape, width, height } as MavisElement;
    if (
      boundTextBox(probe).width >= word &&
      containerHeightForLabel(probe, needed(width, height)) <= height + 0.5
    ) {
      return { width, height };
    }
    k *= 1.06;
  }
  return { width: shape.width * k, height: shape.height * k };
}

/**
 * The least height a shape `width` wide can have and still hold its label:
 * resizing stops there instead of leaving the label hanging out (Excalidraw).
 */
export function labelledShapeMinHeight(
  shape: MavisElement,
  width: number,
  label: TextElement,
): number {
  if (!label.text || sideOf(shape)) return 0;
  // A note's words shrink before the note has to stay taller for them
  const height = isNote(shape) ? 0 : shape.height;
  const { size, reach } = labelFit({ ...shape, width, height } as MavisElement, label);
  return containerHeightForLabel(
    { ...shape, width, height: 0 } as MavisElement,
    size.height + reach,
  );
}

function bump<T extends MavisElement>(el: T, changes: Partial<T>): T {
  return { ...el, ...changes, version: el.version + 1, updatedAt: Date.now() };
}

/**
 * Point on an element's outline in the direction of (fromX, fromY), pushed
 * out by `gap`. Used to keep bound arrow endpoints glued to shapes.
 */
export function getBindingEdgePoint(
  element: MavisElement,
  fromX: number,
  fromY: number,
  gap: number,
): Point {
  if (element.angle) {
    // Work in the shape's own frame, then turn the result back with it
    const cx = element.x + element.width / 2;
    const cy = element.y + element.height / 2;
    const cos = Math.cos(element.angle);
    const sin = Math.sin(element.angle);
    const dx = fromX - cx;
    const dy = fromY - cy;
    const local = getBindingEdgePoint(
      { ...element, angle: 0 },
      cx + dx * cos + dy * sin,
      cy - dx * sin + dy * cos,
      gap,
    );
    const lx = local.x - cx;
    const ly = local.y - cy;
    return { x: cx + lx * cos - ly * sin, y: cy + lx * sin + ly * cos };
  }
  const cx = element.x + element.width / 2;
  const cy = element.y + element.height / 2;
  const angle = Math.atan2(fromY - cy, fromX - cx);

  // Where the line from its middle leaves what's drawn (a person's head, a
  // drum's lid, a triangle's side), not its box
  const onOutline = drawnExit(element, fromX, fromY, gap);
  if (onOutline) return onOutline;

  switch (element.type) {
    case 'ellipse': {
      const rx = element.width / 2 + gap;
      const ry = element.height / 2 + gap;
      return { x: cx + rx * Math.cos(angle), y: cy + ry * Math.sin(angle) };
    }
    case 'diamond': {
      const hw = element.width / 2 + gap;
      const hh = element.height / 2 + gap;
      const denom = Math.abs(Math.cos(angle)) / hw + Math.abs(Math.sin(angle)) / hh;
      if (denom === 0) return { x: cx, y: cy };
      const r = 1 / denom;
      return { x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) };
    }
    default: {
      const hw = element.width / 2 + gap;
      const hh = element.height / 2 + gap;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      if (cosA === 0) return { x: cx, y: cy + (sinA > 0 ? hh : -hh) };
      if (sinA === 0) return { x: cx + (cosA > 0 ? hw : -hw), y: cy };
      const t = Math.min(hw / Math.abs(cosA), hh / Math.abs(sinA));
      return { x: cx + t * cosA, y: cy + t * sinA };
    }
  }
}

/**
 * A fixed attachment point on a shape (0–1 across its box), `gap` outside
 * the side it's on, turned with the shape, and always on the drawn outline
 * (see `anchorOnOutline`).
 */
export function anchoredPoint(element: MavisElement, anchor: [number, number], gap: number): Point {
  const { x, y } = anchorOnOutline(element, anchor, gap);
  if (!element.angle) return { x, y };
  const cx = element.x + element.width / 2;
  const cy = element.y + element.height / 2;
  const cos = Math.cos(element.angle);
  const sin = Math.sin(element.angle);
  return {
    x: cx + (x - cx) * cos - (y - cy) * sin,
    y: cy + (x - cx) * sin + (y - cy) * cos,
  };
}

/** Put a shape's label where its shape has it, as large as it is there. */
function placeLabel(next: Map<string, MavisElement>, shape: MavisElement, text: TextElement): void {
  const box = labelBoxFor(shape, text);
  // The label shares the shape's centre, so turning it by the same angle keeps it inside
  const angle = labelAngleIn(shape);
  const sized = labelSizeIn(shape, text);
  if (
    Object.entries(sized).some(([key, value]) => text[key as keyof typeof sized] !== value) ||
    text.x !== box.x ||
    text.y !== box.y ||
    text.width !== box.width ||
    text.height !== box.height ||
    (text.angle ?? 0) !== angle
  ) {
    next.set(text.id, bump(text, { ...box, ...sized, angle }));
  }
}

/** The labels of shapes from another app's file, where ours have them. */
export function placeLabels(next: Map<string, MavisElement>, shapes: Iterable<MavisElement>): void {
  for (const shape of shapes) {
    if (isLinear(shape) || shape.type === 'text') continue;
    for (const { id } of shape.boundElements) {
      const el = next.get(id);
      if (el?.type === 'text' && el.containerId === shape.id) placeLabel(next, shape, el);
    }
  }
}

/** The connectors of a map, by the shapes they say they join. */
const joinedIn = new WeakMap<ReadonlyMap<string, MavisElement>, Map<string, string[]>>();

function joinedOf(elements: ReadonlyMap<string, MavisElement>): Map<string, string[]> {
  const known = joinedIn.get(elements);
  if (known) return known;
  const joined = new Map<string, string[]>();
  for (const el of elements.values()) {
    if (el.isDeleted || !isLinear(el)) continue;
    for (const id of new Set([el.startBinding?.elementId, el.endBinding?.elementId])) {
      if (!id) continue;
      const at = joined.get(id);
      if (at) at.push(el.id);
      else joined.set(id, [el.id]);
    }
  }
  joinedIn.set(elements, joined);
  return joined;
}

/**
 * The connectors joined to a shape. Its own list can miss some: two people
 * who joined one each at once have the list of whoever was last, and other
 * apps' files may have none. (That list has those joined since `elements`,
 * being changed, was first asked.)
 */
export function connectorsAt(
  elements: ReadonlyMap<string, MavisElement>,
  id: string,
): LinearElement[] {
  const listed = (elements.get(id)?.boundElements ?? []).map((b) => b.id);
  return Array.from(new Set([...listed, ...(joinedOf(elements).get(id) ?? [])])).flatMap((at) => {
    const el = elements.get(at);
    if (!el || el.isDeleted || !isLinear(el)) return [];
    return el.startBinding?.elementId === id || el.endBinding?.elementId === id ? [el] : [];
  });
}

/**
 * After a container moved or resized, re-fit its label and re-glue every
 * arrow bound to it. Safe to call for any element id; no-ops otherwise.
 */
export function syncBoundElements(next: Map<string, MavisElement>, id: string): void {
  const shape = next.get(id);
  if (!shape || shape.isDeleted || isLabel(shape)) return;
  if (isLinear(shape)) {
    syncConnectorLabels(next, shape);
    return;
  }

  for (const bound of shape.boundElements) {
    const el = next.get(bound.id);
    if (el && !el.isDeleted && el.type === 'text' && el.containerId === id) {
      placeLabel(next, shape, el);
    }
  }
  for (const { id: arrow } of connectorsAt(next, id)) {
    // (As it is by now: the one before may have moved it to a lane beside its own)
    const el = next.get(arrow) as LinearElement;
    glueEndpoints(next, el, (targetId) => (targetId === id ? shape : null), true);
  }
}

/** Room between connectors that join the same two shapes, side by side. */
const PARALLEL_SPACING = 16;

/** A straight (unbent) connector joined at both ends to two different shapes. */
function isFloatingStraight(el: MavisElement | undefined): el is LinearElement {
  if (!el || el.isDeleted || (el.type !== 'arrow' && el.type !== 'line')) return false;
  const l = el as LinearElement;
  return (
    l.routingMode !== 'elbow' &&
    l.points.length === 2 &&
    !!l.startBinding &&
    !!l.endBinding &&
    l.startBinding.elementId !== l.endBinding.elementId
  );
}

/** What's neither a connector nor text, by id, in a map with so many elements. */
const shapesIn = new WeakMap<ReadonlyMap<string, MavisElement>, { size: number; ids: string[] }>();

/** The shapes on a connector's diagram that it goes around. */
function* obstaclesOf(next: Map<string, MavisElement>, arrow: LinearElement) {
  let shapes = shapesIn.get(next);
  if (shapes?.size !== next.size) {
    const ids: string[] = [];
    for (const el of next.values()) if (el.type !== 'text' && !isLinear(el)) ids.push(el.id);
    shapes = { size: next.size, ids };
    shapesIn.set(next, shapes);
  }
  // (Each as it is by now: the map's being changed)
  for (const id of shapes.ids) {
    const el = next.get(id);
    if (el && el.diagramId === arrow.diagramId && isElbowObstacle(el)) yield el;
  }
}

/**
 * Where a connector joined at both ends would rest without a lane: an end
 * at a connection dot on its dot, any other where it's glued (an elbow
 * one's at the middle of the side facing the other shape, a straight
 * one's on the outline toward the other end). Connectors that rest at the
 * same two points, either way round, would be drawn on top of each other
 * (a request from one shape's dot and its reply from the other's).
 */
function restingEnds(next: Map<string, MavisElement>, l: LinearElement): [Point, Point] | null {
  const a = next.get(l.startBinding!.elementId);
  const b = next.get(l.endBinding!.elementId);
  if (!a || !b || a.isDeleted || b.isDeleted) return null;
  const elbow = l.routingMode === 'elbow';
  const centre = (el: MavisElement) => ({ x: el.x + el.width / 2, y: el.y + el.height / 2 });
  const dot = (
    shape: MavisElement,
    binding: ConnectorBinding,
    other: MavisElement,
  ): Point | null => {
    if (!binding.anchor || !pinHolds(shape, binding, centre(other), !elbow)) return null;
    return elbow
      ? anchorOnOutline(shape, binding.anchor, binding.gap)
      : anchoredPoint(shape, binding.anchor, binding.gap);
  };
  const pa = dot(a, l.startBinding!, b);
  const pb = dot(b, l.endBinding!, a);
  if (elbow) {
    const [fa, fb] = openSides(a, b, obstaclesOf(next, l));
    const ma = laneEdgePoint(a, fa, 0, l.startBinding!.gap);
    const mb = laneEdgePoint(b, fb, 0, l.endBinding!.gap);
    return [pa ?? { x: ma[0], y: ma[1] }, pb ?? { x: mb[0], y: mb[1] }];
  }
  const ta = pb ?? centre(b);
  const tb = pa ?? centre(a);
  return [
    pa ?? getBindingEdgePoint(a, ta.x, ta.y, l.startBinding!.gap),
    pb ?? getBindingEdgePoint(b, tb.x, tb.y, l.endBinding!.gap),
  ];
}

/** Two pairs of ends at the same two points, either way round. */
function sameEnds(p: [Point, Point], q: [Point, Point]): boolean {
  const near = (u: Point, v: Point) => Math.abs(u.x - v.x) < 0.5 && Math.abs(u.y - v.y) < 0.5;
  return (near(p[0], q[0]) && near(p[1], q[1])) || (near(p[0], q[1]) && near(p[1], q[0]));
}

/**
 * A connection dot's point, moved `by` along its side (kept on the side):
 * where a connector in a lane meets a dot it shares with others.
 */
function laneDotPoint(
  shape: MavisElement,
  anchor: [number, number],
  gap: number,
  by: number,
): [number, number] {
  const p = anchoredPoint(shape, anchor, gap);
  if (!by || shape.angle) return [p.x, p.y];
  const across = anchorSide(anchor) === 'left' || anchorSide(anchor) === 'right';
  const half = (across ? shape.height : shape.width) / 2 - 4;
  const from = across ? p.y - (shape.y + shape.height / 2) : p.x - (shape.x + shape.width / 2);
  const d = Math.max(-half, Math.min(half, from + by)) - from;
  return across ? [p.x, p.y + d] : [p.x + d, p.y];
}

/**
 * An elbow connector the app routes, joined at both ends to two different
 * shapes: it can take a lane beside others attached the same way.
 */
function isFloatingElbow(el: MavisElement | undefined): el is LinearElement {
  if (!el || el.isDeleted || (el.type !== 'arrow' && el.type !== 'line')) return false;
  const l = el as LinearElement;
  return (
    l.routingMode === 'elbow' &&
    !(l.elbowManualRoute && l.points.length > 2) &&
    !l.autoRoute &&
    !!l.startBinding &&
    !!l.endBinding &&
    l.startBinding.elementId !== l.endBinding.elementId
  );
}

/**
 * The connectors of the same kind (`kind`: straight or elbow) joining the
 * same two shapes as `arrow` and resting at the same two points (it too),
 * in a stable order.
 */
function parallelsOf(
  next: Map<string, MavisElement>,
  arrow: LinearElement,
  kind: (el: MavisElement | undefined) => el is LinearElement = isFloatingStraight,
): LinearElement[] {
  if (!kind(arrow)) return [];
  const a = arrow.startBinding!.elementId;
  const b = arrow.endBinding!.elementId;
  const mine = restingEnds(next, arrow);
  if (!mine) return [];
  const found: LinearElement[] = [];
  for (const el of connectorsAt(next, a)) {
    if (!kind(el)) continue;
    const ends = [el.startBinding!.elementId, el.endBinding!.elementId];
    if (!ends.includes(a) || !ends.includes(b)) continue;
    const theirs = el.id === arrow.id ? mine : restingEnds(next, el);
    if (theirs && sameEnds(mine, theirs)) found.push(el);
  }
  // Being drawn, or dragged onto the shape: not one of its connectors yet
  if (!found.some((el) => el.id === arrow.id)) found.push(arrow);
  return found.sort((p, q) => (p.id < q.id ? -1 : p.id > q.id ? 1 : 0));
}

/**
 * How far to the side a straight connector runs so it doesn't lie on
 * another joining the same two shapes (a request and its reply, draw.io):
 * spread evenly about the line between their middles, measured the same
 * way whichever direction each one goes.
 */
function parallelOffset(next: Map<string, MavisElement>, arrow: LinearElement): number {
  const all = parallelsOf(next, arrow);
  if (all.length < 2) return 0;
  const k = all.findIndex((el) => el.id === arrow.id);
  const offset = (k - (all.length - 1) / 2) * PARALLEL_SPACING;
  return arrow.startBinding!.elementId < arrow.endBinding!.elementId ? offset : -offset;
}

/**
 * The lane an elbow connector runs in so it doesn't lie on another joining
 * the same two shapes: how far beside the middles of their sides both its
 * ends sit, spread evenly, the same whichever way each one goes. The
 * router reads it back off the ends (`elbowLane`) and turns accordingly.
 */
function elbowLaneOffset(next: Map<string, MavisElement>, arrow: LinearElement): number {
  const all = parallelsOf(next, arrow, isFloatingElbow);
  if (all.length < 2) return 0;
  const k = all.findIndex((el) => el.id === arrow.id);
  return (k - (all.length - 1) / 2) * PARALLEL_SPACING;
}

/**
 * Where an elbow connector in `lane` meets a shape's side: that far beside
 * the side's middle, on the outline, `gap` outside. Where the outline
 * slopes away too far for the end to read as on that side (a diamond's
 * point), on the line of the box's side instead; kept within the side.
 */
function laneEdgePoint(
  shape: MavisElement,
  side: ReturnType<typeof anchorSide>,
  lane: number,
  gap: number,
): [number, number] {
  const middle = sideMidpoint(shape, side, gap);
  const across = side === 'left' || side === 'right';
  const room = (across ? shape.height : shape.width) / 2 - 4;
  // A box's side is its outline; anything else is met where it's drawn
  if (room <= 0 || (!lane && isBoxShaped(shape))) return middle;
  const d = Math.max(-room, Math.min(room, lane));
  const [nx, ny] = OUTWARD[side];
  const sx = shape.x + shape.width / 2 + (across ? 0 : d);
  const sy = shape.y + shape.height / 2 + (across ? d : 0);
  const polys = outlineOf(shape);
  if (pointInOutline(polys, sx, sy)) {
    const far = shape.width + shape.height;
    const hit = outlineExit(polys, sx, sy, sx + nx * far, sy + ny * far);
    if (hit) {
      const p: [number, number] = [hit[0] + nx * gap, hit[1] + ny * gap];
      const onSide = getConnectionSide(p[0], p[1], shape.x, shape.y, shape.width, shape.height);
      if (onSide === side) return p;
    }
  }
  return across ? [middle[0], middle[1] + d] : [middle[0] + d, middle[1]];
}

/**
 * Where a straight connector between two shapes leaves `shape` when it runs
 * `offset` to the side of the line between their middles, `gap` outside;
 * null when that line would miss the shape (too far to the side).
 */
function offsetEdgePoint(
  shape: MavisElement,
  other: MavisElement,
  offset: number,
  gap: number,
): Point | null {
  const from = { x: shape.x + shape.width / 2, y: shape.y + shape.height / 2 };
  const to = { x: other.x + other.width / 2, y: other.y + other.height / 2 };
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return null;
  const nx = -dy / len;
  const ny = dx / len;
  const start: [number, number] = [from.x + nx * offset, from.y + ny * offset];
  const polys = outlineOf(shape);
  if (!pointInOutline(polys, start[0], start[1])) return null;
  const hit = outlineExit(polys, start[0], start[1], start[0] + dx, start[1] + dy);
  if (!hit) return null;
  return { x: hit[0] + (dx / len) * gap, y: hit[1] + (dy / len) * gap };
}

/**
 * After a connector is joined to two shapes, or switches between straight
 * and elbow: the others joining the same two take their places side by
 * side (straight ones spread, elbow ones in lanes).
 */
export function reglueParallels(next: Map<string, MavisElement>, arrowId: string): void {
  const arrow = next.get(arrowId);
  if (!arrow || (arrow.type !== 'arrow' && arrow.type !== 'line')) return;
  const { startBinding, endBinding } = arrow as LinearElement;
  if (!startBinding || !endBinding || startBinding.elementId === endBinding.elementId) return;
  const ends = [startBinding.elementId, endBinding.elementId];
  for (const el of connectorsAt(next, ends[0])) {
    if (el.id === arrowId || (!isFloatingStraight(el) && !isFloatingElbow(el))) continue;
    const joins = [el.startBinding!.elementId, el.endBinding!.elementId];
    if (joins.includes(ends[0]) && joins.includes(ends[1])) reglueArrowEndpoints(next, el.id);
  }
}

/**
 * Whether an end attached at a connection dot keeps it: not once where the
 * connector goes (`toward`) is behind its shape, past the far side from the
 * dot, nor for a straight line that would cut back across the shape. Then
 * it floats to the side that faces, until the shapes move back (the dot is
 * remembered). A turned shape keeps its dot.
 */
export function anchorHolds(
  shape: MavisElement,
  anchor: [number, number],
  toward: Point,
  straight: boolean,
): boolean {
  if (shape.angle) return true;
  const behind = {
    top: toward.y > shape.y + shape.height,
    bottom: toward.y < shape.y,
    left: toward.x > shape.x + shape.width,
    right: toward.x < shape.x,
  }[anchorSide(anchor)];
  if (behind) return false;
  if (!straight) return true;
  const [x, y] = anchorPoint(shape, anchor, 0);
  const inner = {
    x: shape.x + 2,
    y: shape.y + 2,
    width: Math.max(0, shape.width - 4),
    height: Math.max(0, shape.height - 4),
  };
  return !segmentCrossesRect({ x, y }, toward, inner);
}

/**
 * Whether a pinned end stays at its pin with the connector going `toward`.
 * A spot picked on the outline always does, and so does a connection dot
 * chosen although the connector crosses the shape (`fixed`); any other dot
 * (or the middle of a table's row) only while its side faces (`anchorHolds`).
 */
function pinHolds(
  shape: MavisElement,
  binding: ConnectorBinding,
  toward: Point,
  straight: boolean,
): boolean {
  const { anchor, fixed } = binding;
  if (!anchor) return false;
  const moves = binding.track ? inMiddle(binding) : isDotAnchor(anchor);
  return !!fixed || !moves || anchorHolds(shape, anchor, toward, straight);
}

/** A right-angled connector with legs someone put where they are. */
function isHandShaped(l: LinearElement): boolean {
  return l.routingMode === 'elbow' && !!l.elbowManualRoute && l.points.length > 2;
}

const samePoints = (a: [number, number][], b: [number, number][]) =>
  a.length === b.length && a.every(([x, y], i) => x === b[i][0] && y === b[i][1]);

/**
 * A right-angled route shaped by hand, with its ends on the shapes they're
 * bound to: at the spot they're pinned to, or else where the leg at that end
 * meets the side that faces it. Its corners stay square.
 */
function squareEnds(next: Map<string, MavisElement>, arrow: LinearElement): [number, number][] {
  let route = arrow.points.map(([x, y]) => [arrow.x + x, arrow.y + y] as [number, number]);
  for (const end of ['start', 'end'] as const) {
    const binding = end === 'start' ? arrow.startBinding : arrow.endBinding;
    const shape = binding && next.get(binding.elementId);
    if (!shape || shape.isDeleted || isLabel(shape)) continue;
    const [, near] = end === 'start' ? route : [...route].reverse();
    const toward = { x: near[0], y: near[1] };
    if (binding.anchor && pinHolds(shape, binding, toward, false)) {
      const { x, y } = anchoredPoint(shape, binding.anchor, binding.gap);
      // (At a spot inside it, like a lifeline's line, it goes either way)
      const [ax, ay] = binding.anchor;
      const onEdge = (ax === 0 || ax === 1) !== (ay === 0 || ay === 1);
      const side = onEdge && !shape.angle ? anchorSide(binding.anchor) : null;
      route = moveSquareEnd(route, end, [x, y], side);
      continue;
    }
    const runs = shape.angle ? null : endLeg(route, end);
    if (!runs) {
      const { x, y } = getBindingEdgePoint(shape, toward.x, toward.y, binding.gap);
      route = moveSquareEnd(route, end, [x, y]);
      continue;
    }
    const [dx, dy] = [
      toward.x - (shape.x + shape.width / 2),
      toward.y - (shape.y + shape.height / 2),
    ];
    const [side, beside] =
      runs === 'across'
        ? ([dx < 0 ? 'left' : 'right', dy] as const)
        : ([dy < 0 ? 'top' : 'bottom', dx] as const);
    route = moveSquareEnd(route, end, laneEdgePoint(shape, side, beside, binding.gap), side);
  }
  return route.map(([x, y]) => [x - arrow.x, y - arrow.y]);
}

/**
 * Connectors with bends go along with the shapes that `changed` by moving: the
 * whole of one whose ends both moved the same way (two shapes moved together,
 * or one it goes out of and back to), and of a right-angled one shaped by hand
 * the leg at the end that moved, for it to stay at its spot on the shape.
 * `before`: everything as it was. The ends are glued after.
 */
export function carryBends(
  before: ReadonlyMap<string, MavisElement>,
  next: Map<string, MavisElement>,
  changed: Iterable<string>,
): void {
  const ids = new Set(changed);
  /** How far a shape moved, if that's all that changed about where it is. */
  const movedBy = (binding: ConnectorBinding | null | undefined): [number, number] | null => {
    if (!binding || !ids.has(binding.elementId)) return null;
    const [was, now] = [before.get(binding.elementId), next.get(binding.elementId)];
    if (!was || !now || now.isDeleted) return null;
    if (was.width !== now.width || was.height !== now.height || was.angle !== now.angle)
      return null;
    const by: [number, number] = [now.x - was.x, now.y - was.y];
    return by[0] || by[1] ? by : null;
  };
  const seen = new Set<string>();
  for (const id of ids) {
    const shape = next.get(id);
    if (!shape || isLinear(shape)) continue;
    for (const el of connectorsAt(next, id)) {
      if (ids.has(el.id) || seen.has(el.id)) continue;
      seen.add(el.id);
      if (el.points.length < 3 || el.autoRoute) continue;
      const byHand = isHandShaped(el);
      if (el.routingMode === 'elbow' && !byHand) continue;
      const [start, end] = [movedBy(el.startBinding), movedBy(el.endBinding)];
      if (start && end && start[0] === end[0] && start[1] === end[1]) {
        next.set(el.id, bump(el, { x: el.x + start[0], y: el.y + start[1] }));
      } else if (byHand && (start || end)) {
        let points = el.points;
        const [[sx, sy], [ex, ey]] = [points[0], points[points.length - 1]];
        if (start) points = moveSquareEnd(points, 'start', [sx + start[0], sy + start[1]]);
        if (end) points = moveSquareEnd(points, 'end', [ex + end[0], ey + end[1]]);
        next.set(el.id, bump(el, { points }));
      }
    }
  }
}

/**
 * Put an arrow's bound endpoints back on the outline of the shapes they're
 * bound to. `targetFor` picks which bindings to honour. With `always`, the
 * arrow is rewritten even when nothing moved (the historical behaviour of
 * `syncBoundElements`); otherwise only when an endpoint actually changed.
 */
function glueEndpoints(
  next: Map<string, MavisElement>,
  connector: LinearElement,
  targetFor: (targetId: string) => MavisElement | null,
  always: boolean,
): void {
  if (connector.points.length < 2) return;
  // Ends at a table's row or column: wherever that is now
  const arrow = followTracks(next, connector);
  const points = arrow.points.map((p) => [...p] as [number, number]);
  let glued = false;
  let moved = arrow !== connector;
  const setPoint = (index: number, x: number, y: number) => {
    const value: [number, number] = [x - arrow.x, y - arrow.y];
    if (value[0] !== points[index][0] || value[1] !== points[index][1]) moved = true;
    points[index] = value;
    glued = true;
  };
  const place = (
    index: number,
    otherIndex: number,
    target: MavisElement,
    binding: ConnectorBinding,
  ) => {
    const other = points[otherIndex];
    // Attached at a fixed point (a connection dot): it stays there, while
    // that side faces where the connector goes
    const toward = { x: arrow.x + other[0], y: arrow.y + other[1] };
    if (binding.anchor && (beside || pinHolds(target, binding, toward, true))) {
      const at = anchoredPoint(target, binding.anchor, binding.gap);
      setPoint(index, at.x, at.y);
      return;
    }
    const edge = getBindingEdgePoint(target, arrow.x + other[0], arrow.y + other[1], binding.gap);
    setPoint(index, edge.x, edge.y);
  };
  // Between two rows on the same side of their tables: it says which those are
  const beside = besideEachOther(arrow.startBinding, arrow.endBinding);
  const last = points.length - 1;
  const start = arrow.startBinding ? targetFor(arrow.startBinding.elementId) : null;
  const end = arrow.endBinding ? targetFor(arrow.endBinding.elementId) : null;
  if (arrow.autoRoute && (start || end) && rerouteAround(next, arrow, always || moved)) return;
  // An auto-routed elbow connector leaves and arrives through the sides that
  // face each other, so its route runs between the shapes, not through them
  const autoElbow = arrow.routingMode === 'elbow' && !isHandShaped(arrow);
  if (isHandShaped(arrow) && (start || end)) {
    // Shaped by hand: its corners stay square, whichever of its shapes moved
    const route = squareEnds(next, arrow);
    if (always || moved || !samePoints(route, arrow.points)) {
      const updated = bump(arrow, { points: route });
      next.set(arrow.id, updated);
      syncConnectorLabels(next, updated);
    }
    return;
  }
  // Which sides face depends on both shapes, and either end can change side
  // when one of them moves: both are looked up, whichever one moved
  const shapeOf = (binding: LinearElement['startBinding']) => {
    const el = binding ? next.get(binding.elementId) : undefined;
    return el && !el.isDeleted && !isLabel(el) ? el : null;
  };
  const startShape = autoElbow && (start || end) ? shapeOf(arrow.startBinding) : null;
  const endShape = autoElbow && (start || end) ? shapeOf(arrow.endBinding) : null;
  if (autoElbow && (startShape || endShape) && !startShape?.angle && !endShape?.angle) {
    const looseEnd = (index: number) => ({
      x: arrow.x + points[index][0],
      y: arrow.y + points[index][1],
      width: 0,
      height: 0,
    });
    const [fromSide, toSide] = openSides(
      startShape ?? looseEnd(0),
      endShape ?? looseEnd(last),
      obstaclesOf(next, arrow),
    );
    // An end attached at a connection dot keeps it (while that side faces
    // the other end); the other faces it
    const centreOf = (box: { x: number; y: number; width: number; height: number }) => ({
      x: box.x + box.width / 2,
      y: box.y + box.height / 2,
    });
    // Beside others joining the same two shapes, in a lane of its own
    const lane = startShape && endShape ? elbowLaneOffset(next, arrow) : 0;
    const endAt = (
      shape: MavisElement,
      binding: ConnectorBinding,
      facing: ReturnType<typeof anchorSide>,
      toward: Point,
    ): [number, number] => {
      if (!binding.anchor || !pinHolds(shape, binding, toward, false)) {
        return laneEdgePoint(shape, facing, lane, binding.gap);
      }
      if (lane) return laneDotPoint(shape, binding.anchor, binding.gap, lane);
      const { x, y } = anchorOnOutline(shape, binding.anchor, binding.gap);
      return [x, y];
    };
    if (startShape && arrow.startBinding) {
      const toward = centreOf(endShape ?? looseEnd(last));
      const [x, y] = endAt(startShape, arrow.startBinding, fromSide, toward);
      setPoint(0, x, y);
    }
    if (endShape && arrow.endBinding) {
      const toward = centreOf(startShape ?? looseEnd(0));
      const [x, y] = endAt(endShape, arrow.endBinding, toSide, toward);
      setPoint(last, x, y);
    }
  } else {
    // A straight one beside others joining the same two shapes runs alongside them
    const offset = start || end ? parallelOffset(next, arrow) : 0;
    const from = offset ? next.get(arrow.startBinding!.elementId) : undefined;
    const to = offset ? next.get(arrow.endBinding!.elementId) : undefined;
    // An end at a connection dot stays on its side, moved along it to the
    // same side of the line as the rest of the connector
    const laneEnd = (
      shape: MavisElement,
      other: MavisElement,
      binding: ConnectorBinding,
      by: number,
    ): Point | null => {
      const toward = { x: other.x + other.width / 2, y: other.y + other.height / 2 };
      if (binding.anchor && pinHolds(shape, binding, toward, true)) {
        const dx = toward.x - (shape.x + shape.width / 2);
        const dy = toward.y - (shape.y + shape.height / 2);
        const side = anchorSide(binding.anchor);
        const across = side === 'left' || side === 'right';
        // The line's left, along the dot's side
        const sign = Math.sign(across ? dx : -dy) || 1;
        const [x, y] = laneDotPoint(shape, binding.anchor, binding.gap, by * sign);
        return { x, y };
      }
      return offsetEdgePoint(shape, other, by, binding.gap);
    };
    const s =
      from && to && !from.angle && !to.angle
        ? laneEnd(from, to, arrow.startBinding!, offset)
        : null;
    const e = s && from && to ? laneEnd(to, from, arrow.endBinding!, -offset) : null;
    let rest: [Point, Point] | null;
    if (s && e) {
      setPoint(0, s.x, s.y);
      setPoint(last, e.x, e.y);
    } else if (
      (start || end) &&
      !beside &&
      isFloatingStraight(arrow) &&
      (rest = restingEnds(next, arrow))
    ) {
      // Both ends face each other, whichever of the shapes moved
      setPoint(0, rest[0].x, rest[0].y);
      setPoint(last, rest[1].x, rest[1].y);
    } else {
      // Each end aims at its neighbouring point: a bent connector keeps the
      // side it leaves from (for a straight one that's the other end)
      if (start && arrow.startBinding) place(0, 1, start, arrow.startBinding);
      if (end && arrow.endBinding) place(last, last - 1, end, arrow.endBinding);
    }
  }
  if (glued && (always || moved)) {
    // (The corners an auto-routed one had went around where its shapes were:
    // nothing draws them, and they'd still count in its size)
    const updated = bump(arrow, {
      points: autoElbow && points.length > 2 ? [points[0], points[last]] : points,
    });
    next.set(arrow.id, updated);
    syncConnectorLabels(next, updated);
  }
}

/**
 * Whether the straight way between two ends would go across a table one of
 * them is at a row of: into it, or (between two rows of one) along its edge.
 */
export function acrossOwnTables(
  elements: ReadonlyMap<string, MavisElement>,
  start: ConnectorBinding,
  end: ConnectorBinding,
  [p, q]: Point[],
): boolean {
  if (start.elementId === end.elementId) return true;
  return [start, end].some(({ track, elementId }) => {
    const el = track && elements.get(elementId);
    if (!el) return false;
    const { x, y, width, height } = el;
    const inner = { width: Math.max(0, width - 6), height: Math.max(0, height - 6) };
    return segmentCrossesRect(p, q, { x: x + 3, y: y + 3, ...inner });
  });
}

/**
 * A connector the app placed (`autoRoute`), routed again for where its
 * shapes are now: straight between them when nothing's in the way (as a
 * layout leaves neighbours), otherwise an elbow connector, which steers
 * around the shapes in between as they move. Bends a layout gave it stay
 * until one of its ends moves. False when it isn't joined at both ends
 * (then it's glued as any other connector).
 */
function rerouteAround(
  next: Map<string, MavisElement>,
  arrow: LinearElement,
  always: boolean,
): boolean {
  const live = (binding: LinearElement['startBinding']) => {
    const el = binding ? next.get(binding.elementId) : undefined;
    return el && !el.isDeleted && !isLabel(el) && !isLinear(el) ? el : null;
  };
  const from = live(arrow.startBinding);
  const to = live(arrow.endBinding);
  if (!from || !to || !arrow.startBinding || !arrow.endBinding) return false;
  const startBinding = arrow.startBinding;
  const endBinding = arrow.endBinding;
  const endTowards = (shape: MavisElement, binding: ConnectorBinding, toward: Point) =>
    binding.anchor
      ? anchoredPoint(shape, binding.anchor, binding.gap)
      : getBindingEdgePoint(shape, toward.x, toward.y, binding.gap);
  const centre = (el: MavisElement) => ({ x: el.x + el.width / 2, y: el.y + el.height / 2 });
  const n = arrow.points.length;
  if (n > 2) {
    // A layout's bends, its ends still where its shapes would put them:
    // neither moved (a restyle, a label), so it keeps them
    const at = (i: number) => ({
      x: arrow.x + arrow.points[i][0],
      y: arrow.y + arrow.points[i][1],
    });
    const near = (p: Point, q: Point) => Math.abs(p.x - q.x) < 0.5 && Math.abs(p.y - q.y) < 0.5;
    if (
      near(at(0), endTowards(from, startBinding, at(1))) &&
      near(at(n - 1), endTowards(to, endBinding, at(n - 2)))
    ) {
      if (always) next.set(arrow.id, bump(arrow, {}));
      return true;
    }
  }
  const holds = (el: MavisElement, p: Point) =>
    p.x > el.x && p.x < el.x + el.width && p.y > el.y && p.y < el.y + el.height;
  const straight = [
    endTowards(from, startBinding, centre(to)),
    endTowards(to, endBinding, centre(from)),
  ];
  let blocked = acrossOwnTables(next, startBinding, endBinding, straight);
  for (const el of next.values()) {
    if (blocked) break;
    if (el.id === from.id || el.id === to.id || el.diagramId !== arrow.diagramId) continue;
    // Not a box drawn around either end
    if (!isElbowObstacle(el) || holds(el, centre(from)) || holds(el, centre(to))) continue;
    if (segmentCrossesRect(straight[0], straight[1], el, 8)) {
      blocked = true;
      break;
    }
  }
  let path = straight;
  let routingMode: LinearElement['routingMode'] = 'straight';
  if (blocked && !from.angle && !to.angle) {
    // Leaving and arriving through the sides that face each other, as an
    // elbow connector does; its route around the rest is worked out as drawn
    const [fromSide, toSide] = openSides(from, to, obstaclesOf(next, arrow));
    const endAt = (
      shape: MavisElement,
      binding: ConnectorBinding,
      side: ReturnType<typeof anchorSide>,
    ) => {
      if (binding.anchor) return anchorOnOutline(shape, binding.anchor, binding.gap);
      const [x, y] = laneEdgePoint(shape, side, 0, binding.gap);
      return { x, y };
    };
    path = [endAt(from, startBinding, fromSide), endAt(to, endBinding, toSide)];
    routingMode = 'elbow';
  }
  const origin = path[0];
  const points = path.map((p) => [p.x - origin.x, p.y - origin.y] as [number, number]);
  const same =
    arrow.x === origin.x &&
    arrow.y === origin.y &&
    arrow.routingMode === routingMode &&
    n === points.length &&
    arrow.points.every((p, i) => p[0] === points[i][0] && p[1] === points[i][1]);
  if (same && !always) return true;
  const updated = bump(arrow, {
    x: origin.x,
    y: origin.y,
    points,
    routingMode,
    elbowManualRoute: false,
    width: Math.abs(points[1][0]),
    height: Math.abs(points[1][1]),
  });
  next.set(arrow.id, updated);
  syncConnectorLabels(next, updated);
  return true;
}

/** The most changed shapes checked against app-routed connectors (big drags stay fast). */
const REROUTE_CHECK_LIMIT = 50;

/**
 * Connectors the app routes (`autoRoute`) whose way a changed shape now
 * blocks, or no longer does (moved, resized, added or deleted): worked
 * out again, as when one of their own ends moves. Ones the change already
 * re-attached (it was one of their ends, or them) are left alone.
 */
export function rerouteAroundChanged(
  prev: Map<string, MavisElement>,
  next: Map<string, MavisElement>,
  ids: Iterable<string>,
): void {
  const changed = new Set(ids);
  if (changed.size === 0 || changed.size > REROUTE_CHECK_LIMIT) return;
  const boxes: MavisElement[] = [];
  for (const id of changed) {
    for (const el of [prev.get(id), next.get(id)]) {
      if (el && isElbowObstacle(el)) boxes.push(el);
    }
  }
  if (boxes.length === 0) return;
  const centre = (el: MavisElement) => ({ x: el.x + el.width / 2, y: el.y + el.height / 2 });
  for (const el of next.values()) {
    if (el.isDeleted || (el.type !== 'arrow' && el.type !== 'line')) continue;
    const c = el as LinearElement;
    if (!c.autoRoute || !c.startBinding || !c.endBinding || changed.has(c.id)) continue;
    if (changed.has(c.startBinding.elementId) || changed.has(c.endBinding.elementId)) continue;
    const from = next.get(c.startBinding.elementId);
    const to = next.get(c.endBinding.elementId);
    if (!from || !to || from.isDeleted || to.isDeleted) continue;
    const a = centre(from);
    const b = centre(to);
    if (boxes.some((box) => box.diagramId === c.diagramId && segmentCrossesRect(a, b, box, 8))) {
      reglueArrowEndpoints(next, c.id);
    }
  }
}

/**
 * After an arrow itself moved (dragged along with a selection), keep its
 * bound ends attached to their shapes — including shapes that stayed put —
 * so connectors stretch instead of detaching (Miro/tldraw behaviour).
 */
export function reglueArrowEndpoints(next: Map<string, MavisElement>, arrowId: string): void {
  const arrow = next.get(arrowId);
  if (!arrow || arrow.isDeleted || (arrow.type !== 'arrow' && arrow.type !== 'line')) return;
  glueEndpoints(
    next,
    arrow as LinearElement,
    (targetId) => {
      const target = next.get(targetId);
      return target && !target.isDeleted && !isLabel(target) ? target : null;
    },
    false,
  );
}

/**
 * Attach a connector's end to a shape, which remembers it, and put its ends
 * where that leaves them: on the outlines at once, not the next time a shape
 * moves.
 */
export function attachEnd(
  next: Map<string, MavisElement>,
  arrowId: string,
  endpoint: 'start' | 'end',
  binding: ConnectorBinding,
): void {
  const arrow = next.get(arrowId);
  if (!arrow || (arrow.type !== 'arrow' && arrow.type !== 'line')) return;
  const { startBinding, endBinding, elbowTurns } = arrow as LinearElement;
  const was = endpoint === 'start' ? startBinding : endBinding;
  next.set(
    arrowId,
    bump(arrow as LinearElement, {
      ...(endpoint === 'start' ? { startBinding: binding } : { endBinding: binding }),
      // (Where a layout had it turn was on its way to something else)
      ...(elbowTurns?.length && was?.elementId !== binding.elementId ? { elbowTurns: [] } : {}),
    }),
  );
  // The shape it was on forgets it, unless its other end is there
  const other = endpoint === 'start' ? endBinding : startBinding;
  const left = was && was.elementId !== binding.elementId && next.get(was.elementId);
  if (left && other?.elementId !== left.id && left.boundElements.some((b) => b.id === arrowId)) {
    next.set(
      left.id,
      bump(left, { boundElements: left.boundElements.filter((b) => b.id !== arrowId) }),
    );
  }
  const target = next.get(binding.elementId);
  if (target && !target.boundElements.some((b) => b.id === arrowId)) {
    next.set(
      target.id,
      bump(target, { boundElements: [...target.boundElements, { id: arrowId, type: 'arrow' }] }),
    );
  }
  reglueArrowEndpoints(next, arrowId);
}

/** Keep a connector's labels centred on it (their size is kept). */
function syncConnectorLabels(next: Map<string, MavisElement>, connector: LinearElement): void {
  for (const bound of connector.boundElements) {
    if (bound.type !== 'text') continue;
    const label = next.get(bound.id);
    if (!label || label.isDeleted || label.type !== 'text' || label.containerId !== connector.id) {
      continue;
    }
    const box = boundTextBox(connector, { width: label.width, height: label.height });
    if (label.x !== box.x || label.y !== box.y) {
      next.set(label.id, bump(label, { x: box.x, y: box.y }));
    }
  }
}

/**
 * Soft-delete `ids` plus everything that can't live without them (labels
 * inside deleted shapes), and clean up every reference to the deleted
 * elements so nothing points at a ghost. Locked elements are skipped.
 * Returns the ids that were actually deleted.
 */
export function cascadeDelete(next: Map<string, MavisElement>, ids: Iterable<string>): Set<string> {
  const toDelete = new Set<string>();
  const withLabel = (el: MavisElement) => {
    toDelete.add(el.id);
    for (const bound of el.boundElements ?? []) {
      if (bound.type === 'text') toDelete.add(bound.id);
    }
  };
  for (const id of ids) {
    const el = next.get(id);
    if (!el || el.isDeleted || el.isLocked) continue;
    withLabel(el);
    // A connector says how this relates to something else: without it, it
    // means nothing, so it goes too (a locked one is only let go, below)
    for (const arrow of connectorsAt(next, id)) if (!arrow.isLocked) withLabel(arrow);
  }

  for (const id of toDelete) {
    const el = next.get(id);
    if (!el || el.isDeleted) {
      toDelete.delete(id);
      continue;
    }
    next.set(id, bump(el, { isDeleted: true }));
  }

  for (const id of toDelete) {
    const el = next.get(id)!;

    // Arrow deleted: drop it from the shapes it was attached to.
    if (el.type === 'arrow' || el.type === 'line') {
      const arrow = el as LinearElement;
      for (const binding of [arrow.startBinding, arrow.endBinding]) {
        if (!binding) continue;
        removeBackReference(next, binding.elementId, id, toDelete);
      }
    }

    // Label deleted on its own: detach it from its container.
    if (el.type === 'text') {
      const containerId = (el as TextElement).containerId;
      if (containerId) removeBackReference(next, containerId, id, toDelete);
    }

    // Shape deleted: a locked arrow that pointed at it stays, let go of it.
    for (const arrow of connectorsAt(next, id)) {
      if (toDelete.has(arrow.id)) continue;
      next.set(
        arrow.id,
        bump(arrow, {
          startBinding: arrow.startBinding?.elementId === id ? null : arrow.startBinding,
          endBinding: arrow.endBinding?.elementId === id ? null : arrow.endBinding,
        }),
      );
    }
  }

  return toDelete;
}

function removeBackReference(
  next: Map<string, MavisElement>,
  ownerId: string,
  refId: string,
  deleting: Set<string>,
): void {
  if (deleting.has(ownerId)) return;
  const owner = next.get(ownerId);
  if (!owner || owner.isDeleted) return;
  if (!owner.boundElements.some((b) => b.id === refId)) return;
  next.set(
    ownerId,
    bump(owner, { boundElements: owner.boundElements.filter((b) => b.id !== refId) }),
  );
}

/** Ids of labels bound inside the given containers (for copy/duplicate). */
export function withBoundLabels(
  elements: Map<string, MavisElement>,
  ids: Iterable<string>,
): string[] {
  const result = new Set<string>();
  for (const id of ids) {
    const el = elements.get(id);
    if (!el || el.isDeleted) continue;
    result.add(id);
    for (const bound of el.boundElements ?? []) {
      if (bound.type !== 'text') continue;
      const label = elements.get(bound.id);
      if (label && !label.isDeleted) result.add(bound.id);
    }
  }
  return Array.from(result);
}
