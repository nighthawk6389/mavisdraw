import type {
  Bounds,
  FrameElement,
  LinearElement,
  MavisElement,
  Point,
  PortalElement,
  RectangleElement,
} from '@mavisdraw/types';
import { canShowComponent, componentKeyOf, getGivenLabel } from '@mavisdraw/llm';
import { patternColors } from '@mavisdraw/export/library';
import { relinked } from '@mavisdraw/export/remap';
import { rightAngleEnds } from '@mavisdraw/export/right-angle';
import {
  contentsOf,
  diagramLink,
  isFrame,
  isTable,
  parseLink,
  withContents,
} from '@mavisdraw/math';
import { getCanvasController } from '../components/canvas/canvasController';
import { defaultShapeSize } from '../components/canvas/gestures/transform';
import { isBindable, unionVisualBounds } from '../components/canvas/HitTesting';
import { catchUp } from '../services/diagramSync';
import { connectorsAt, withBoundLabels } from '../stores/elementBindings';
import { useElementsStore } from '../stores/elementsStore';
import { useSelectionStore } from '../stores/selectionStore';
import { toast } from '../stores/toastStore';
import { shapeName } from './findShape';
import { isUnnamed } from './frameName';
import { FRAME_PADDING } from './frames';
import { makeLabel } from './elementFactory';
import { freeSpot } from './insertFromLibrary';
import { cardsInto, giveLevel } from './levels';
import { makeRoomSince } from './makeRoom';
import { wasOnce } from './movedShapes';
import { isNote } from './notes';
import { colourDrawnShape } from './patternStyle';
import { settle } from './settle';

/**
 * A diagram that has grown gets levels: a part of it goes into a nested
 * diagram, a box opens into one of its own, and what's in one comes back out.
 * Connectors keep saying what they said, on both levels: joined to the
 * nested system outside, and inside from its parts to the shapes they were
 * joined to, which are shown there too. Each is one undo step.
 */

type Elements = Map<string, MavisElement>;
type Connector = LinearElement & { type: 'arrow' | 'line' };
type End = 'startBinding' | 'endBinding';

/** Room left between shapes. */
const APART = 40;

const store = () => useElementsStore.getState();
const isConnector = (el: MavisElement): el is Connector =>
  el.type === 'arrow' || el.type === 'line';
const sizeOf = ({ width, height }: MavisElement) => ({ width, height });
const isBox = (el: MavisElement): el is RectangleElement => el.type === 'rectangle';
const otherEnd = (end: End): End => (end === 'startBinding' ? 'endBinding' : 'startBinding');
const endOf = (end: End) => (end === 'startBinding' ? 'start' : 'end');

const selection = (): MavisElement[] => {
  const { elements } = store();
  return Array.from(useSelectionStore.getState().selectedIds).flatMap((id) => {
    const el = elements.get(id);
    return el && !el.isDeleted ? [el] : [];
  });
};

/**
 * One connector is told from another by what it joins (`joined`, at its
 * `outer` end), which way it goes and what it says.
 */
function saying(
  c: Connector,
  outer: End,
  elements: Elements,
  joined = c[outer]?.elementId,
): { way: string; says: string } {
  const [there, here] =
    outer === 'startBinding'
      ? [c.startArrowhead, c.endArrowhead]
      : [c.endArrowhead, c.startArrowhead];
  const way = [joined, there !== 'none', here !== 'none'].join('|');
  return { way, says: getGivenLabel(c, elements) ?? '' };
}

/** Its bends led to where it went before. */
function straighten(c: Connector): void {
  if (c.points.length < 3 && !c.elbowManualRoute && !c.elbowTurns?.length) return;
  store().updateElement(c.id, {
    points: [c.points[0], c.points[c.points.length - 1]],
    elbowManualRoute: false,
    elbowTurns: undefined,
  } as Partial<MavisElement>);
}

/**
 * Join these ends to a shape they weren't on. Those of connectors at right
 * angles are spread along its sides, as Tidy up has them.
 */
function joinTo(shape: MavisElement, ends: Array<{ line: string; end: End; gap: number }>): void {
  const { elements } = store();
  const elbows = ends.flatMap(({ line, end }) => {
    const c = elements.get(line) as Connector;
    const other = elements.get(c[otherEnd(end)]?.elementId ?? '');
    return other && c.routingMode === 'elbow' ? [{ line, end, other }] : [];
  });
  const shapes = new Set([shape, ...elbows.map(({ other }) => other)]);
  const sides = rightAngleEnds(
    Array.from(shapes, (el) => {
      const { id, x, y, width, height } = el;
      const box = { id, x, y, width, height };
      if (isFrame(el)) return { ...box, isOpen: true };
      return { ...box, ...(isTable(el) ? { table: el } : { shape: el }) };
    }),
    elbows.map(({ end, other }) =>
      end === 'startBinding' ? { from: shape.id, to: other.id } : { from: other.id, to: shape.id },
    ),
  );
  const anchors = new Map(
    elbows.map(({ line, end }, i) => [
      line,
      end === 'startBinding' ? sides[i].startAnchor : sides[i].endAnchor,
    ]),
  );
  for (const { line, end, gap } of ends) {
    store().bindArrow(line, endOf(end), shape.id, gap, anchors.get(line));
  }
}

/** These on another diagram, where they are here, showing the same components. */
function bringTo(diagramId: string, shapes: MavisElement[]): Map<string, MavisElement> {
  const { clipboard, setClipboardFromEnvelope, pasteElements } = store();
  setClipboardFromEnvelope({ type: 'mavisdraw-clipboard', elements: shapes });
  const there = pasteElements(diagramId, undefined, { x: 0, y: 0 });
  useElementsStore.setState({ clipboard });
  return new Map(shapes.map((el, i) => [el.id, there[i]]));
}

/** The changes that make these the ones that went to another diagram, not copies of them. */
const asMoved = (went: MavisElement[], there: ReadonlyMap<string, MavisElement>) =>
  went.flatMap((el) => {
    const copy = there.get(el.id);
    return copy ? [{ id: copy.id, changes: { was: wasOnce(el) } }] : [];
  });

/** Links to shapes that went to another diagram go there. */
function linksFollow(from: string, to: string, moved: ReadonlyMap<string, MavisElement>): void {
  const updates = Array.from(store().elements.values()).flatMap((el) => {
    if (el.isDeleted) return [];
    const now = relinked(el, (value) => {
      const link = parseLink(value);
      const shape = link?.kind === 'diagram' && link.id === from && moved.get(link.shape ?? '');
      return shape ? diagramLink(to, shape.id) : value;
    });
    return now === el ? [] : [{ id: el.id, changes: now }];
  });
  if (updates.length > 0) store().updateElementsSilent(updates);
}

/**
 * Where something larger goes in a shape's place: about its middle, but not
 * over what's on its left or above it, nor out of a frame it's in. (What's on
 * its right and below makes room.)
 */
function inPlaceOf(el: MavisElement, width: number, height: number): Point {
  const others = Array.from(store().elements.values()).filter(
    (o) => o !== el && !o.isDeleted && o.diagramId === el.diagramId && !isConnector(o),
  );
  const from = (
    [at, long]: ['x', 'width'] | ['y', 'height'],
    grown: number,
    [across, wide]: ['x', 'width'] | ['y', 'height'],
    [low, high]: [number, number],
  ): number => {
    const limits = others.flatMap((o) => {
      if (isFrame(o) && contentsOf(o, [el]).length > 0) return [o[at] + FRAME_PADDING / 2];
      const before = o[at] + o[long] <= el[at] + 1;
      const level = o[across] < high && o[across] + o[wide] > low;
      return before && level ? [o[at] + o[long] + APART] : [];
    });
    return Math.min(el[at], Math.max(el[at] + (el[long] - grown) / 2, ...limits));
  };
  const x = from(['x', 'width'], width, ['y', 'height'], [el.y, el.y + el.height]);
  const y = from(['y', 'height'], height, ['x', 'width'], [x, x + width]);
  return { x: Math.round(x), y: Math.round(y) };
}

function newCard(diagramId: string, box: Bounds, look: Partial<PortalElement> = {}): PortalElement {
  const { x, y, width, height } = box;
  const card = store().createElement('portal', diagramId, x, y, width, height) as PortalElement;
  colourDrawnShape(card);
  Object.assign(card, look);
  return card;
}

/** Select a nested system or a frame just made, its name ready to type if it hasn't got one. */
function show(id: string): void {
  useSelectionStore.getState().selectMade(id);
  const made = store().elements.get(id) as PortalElement | FrameElement;
  const controller = getCanvasController();
  controller?.reveal?.({ x: made.x, y: made.y, width: made.width, height: made.height });
  controller?.invalidate();
  if (isUnnamed(made)) controller?.editLabel?.(id, undefined, true);
}

// ── Into a nested diagram ──────────────────────────────────────────────

/** Room between what a level is about and the shapes outside it that it works with. */
const BESIDE = 160;

interface Part {
  /** What goes in, labels and the connectors between them too. */
  going: Set<string>;
  /** The connectors that lead out of it, and the end that's outside. */
  leading: Map<Connector, End>;
  /** Of a frame: its name is the part's, and it isn't needed in there. */
  frame: FrameElement | null;
  /** …nor are the connectors that join it as a whole (with their other end). */
  whole: Map<Connector, End>;
}

/** What would go into a nested diagram, for what's selected: null when there's nothing to put in. */
function partOf(selected: MavisElement[], elements: Elements): Part | null {
  const picked = selected.filter((el) => !el.isLocked);
  if (picked.length === 0) return null;
  const frame = picked.length === 1 && isFrame(picked[0]) ? picked[0] : null;
  const ids = picked.map((el) => el.id);
  const going = new Set<string>();
  for (const id of withContents(elements, ids, { moving: true })) {
    const el = elements.get(id)!;
    if (!el.isLocked && el !== frame) going.add(id);
  }

  const there = (id: string | undefined) => {
    const el = id ? elements.get(id) : undefined;
    return !!el && !el.isDeleted;
  };
  const leading: Part['leading'] = new Map();
  const whole: Part['whole'] = new Map();
  for (const c of elements.values()) {
    if (!isConnector(c) || c.isDeleted || c.diagramId !== picked[0].diagramId) continue;
    const ends = [c.startBinding?.elementId, c.endBinding?.elementId].filter(there);
    if (ends.length === 0) continue;
    if (frame && ends.includes(frame.id)) {
      going.delete(c.id);
      whole.set(c, c.startBinding?.elementId === frame.id ? 'endBinding' : 'startBinding');
      continue;
    }
    const inside = ends.filter((id) => going.has(id!));
    if (inside.length === ends.length) going.add(c.id);
    else going.delete(c.id);
    if (inside.length === 1 && ends.length === 2) {
      leading.set(c, going.has(c.startBinding!.elementId) ? 'endBinding' : 'startBinding');
    }
  }
  if (!Array.from(going).some((id) => !isConnector(elements.get(id)!))) return null;
  return { going: new Set(withBoundLabels(elements, going)), leading, frame, whole };
}

/**
 * A frame that's outside, as a box with its name where it's nearest: what's
 * in it stays there.
 */
function boxFor(frame: FrameElement, part: Bounds): MavisElement[] {
  const { width, height } = defaultShapeSize('rectangle');
  const near = (middle: number, low: number, room: number) =>
    Math.min(Math.max(middle, low), low + Math.max(0, room));
  const box = store().createElement(
    'rectangle',
    frame.diagramId,
    near(part.x + (part.width - width) / 2, frame.x, frame.width - width),
    near(part.y + (part.height - height) / 2, frame.y, frame.height - height),
    width,
    height,
  );
  const shape = { ...box, id: frame.id };
  const label = makeLabel(frame.diagramId, shape, frame.name.trim() || 'Frame', 16, frame.runs);
  return [{ ...shape, boundElements: [{ id: label.id, type: 'text' }] }, label];
}

/** Where the shapes a part works with go beside it: near, clear of each other. */
function placeBeside(part: Bounds, neighbours: MavisElement[]): Map<string, Point> {
  const between = (value: number, low: number, high: number) =>
    Math.min(Math.max(value, low), high);
  const wanted = neighbours.map((el) => ({
    el,
    x: between(el.x, part.x - BESIDE - el.width, part.x + part.width + BESIDE),
    y: between(el.y, part.y - BESIDE - el.height, part.y + part.height + BESIDE),
  }));
  const stays = ({ el, x, y }: (typeof wanted)[number]) => el.x === x && el.y === y;
  const placed: Bounds[] = wanted.filter(stays).map(({ el }) => el);
  const places = new Map<string, Point>();
  for (const { el, x, y } of wanted.filter((at) => !stays(at))) {
    const { width, height } = el;
    const free = (at: Point) =>
      placed.every(
        (p) =>
          at.x >= p.x + p.width + APART ||
          at.x + width + APART <= p.x ||
          at.y >= p.y + p.height + APART ||
          at.y + height + APART <= p.y,
      );
    // On along the side it's on, one way and the other
    const [dx, dy] = el.x === x ? [width + APART, 0] : [0, height + APART];
    let at = { x, y };
    for (let i = 1; !free(at) && i < 400; i++) {
      const step = i % 2 ? (i + 1) / 2 : -i / 2;
      at = { x: x + (dx / 2) * step, y: y + (dy / 2) * step };
    }
    placed.push({ ...at, width, height });
    places.set(el.id, at);
  }
  return places;
}

/** Whether there's something selected to put in a nested diagram. */
export const canNest = (): boolean => !!partOf(selection(), store().elements);

/**
 * Put the selection (or what's in the frame selected) in a new nested
 * diagram, whose card stands where it was, its name ready to type (a
 * frame's is its name). False with nothing to put in.
 */
export function nestSelection(): boolean {
  const elements: Elements = new Map(store().elements);
  const selected = selection();
  const part = partOf(selected, elements);
  if (!part) return false;
  const { going, leading, frame, whole } = part;
  const here = selected[0].diagramId;
  const of = (ids: Iterable<string>) => Array.from(ids, (id) => elements.get(id)!);
  const box = unionVisualBounds(of(going).filter((el) => !isConnector(el)))!;
  const outside = new Set(Array.from(leading, ([c, outer]) => c[outer]!.elementId));
  for (const el of of(outside)) {
    if (isFrame(el)) for (const drawn of boxFor(el, box)) elements.set(drawn.id, drawn);
  }

  let made: string;
  store().beginHistoryBatch();
  try {
    const { width, height } = defaultShapeSize('portal');
    const around = frame ?? box;
    const corner = {
      x: Math.round(around.x + (around.width - width) / 2),
      y: Math.round(around.y + (around.height - height) / 2),
    };
    // (Connectors find their way round it)
    const gone = new Set(going);
    for (const el of elements.values()) if (isConnector(el)) gone.add(el.id);
    const spot = freeSpot(here, corner, width, height, false, gone);
    const named = frame && !isUnnamed(frame) ? { label: frame.name, runs: frame.runs } : {};
    const card = newCard(here, { ...spot, width, height }, named);
    if (frame) card.was = wasOnce(frame);
    store().addElement(card);
    giveLevel(card);
    const level = (store().elements.get(card.id) as PortalElement).targetDiagramId;

    // Inside: the part, and what it works with beside it
    const beside = withBoundLabels(elements, withContents(elements, outside));
    const lines = withBoundLabels(
      elements,
      Array.from(leading.keys(), (c) => c.id),
    );
    const there = bringTo(level, of(new Set([...going, ...beside, ...lines])));
    const neighbours = of(outside);
    const places = placeBeside(box, neighbours);
    const moves = neighbours.flatMap((el) => {
      const at = places.get(el.id) ?? el;
      return withContents(elements, [el.id]).flatMap((id) => {
        const copy = there.get(id);
        if (!copy) return [];
        // A box or a system is in grey, as on maps made from code: it isn't this part's
        const plain = id === el.id && (el.type === 'portal' || (isBox(el) && !el.stencil));
        // One without a name is still known as the one it shows: what it's
        // the component of, once it has one
        const shows = id === el.id && !copy.componentId && canShowComponent(el);
        const changes = {
          ...(shows ? { componentId: el.id } : {}),
          ...(plain ? patternColors({ kind: 'external' }) : {}),
          ...{ x: copy.x + at.x - el.x, y: copy.y + at.y - el.y, groupIds: [] },
        };
        return [{ id: copy.id, changes }];
      });
    });
    for (const [c, outer] of leading) {
      if (places.has(c[outer]!.elementId)) straighten(there.get(c.id) as Connector);
    }
    store().updateElementsSilent([...moves, ...asMoved(of(going), there)]);

    // Here: each neighbour joined to the card, once for each thing said
    const said = new Map<string, Set<string>>();
    const again: string[] = [];
    const joined: Parameters<typeof joinTo>[1] = [];
    const lead = [...leading, ...whole].map(([c, outer]) => ({
      ...{ c, outer },
      ...saying(c, outer, elements),
    }));
    for (const { c, outer, way, says } of lead.sort((a, b) => +!a.says - +!b.says)) {
      const known = said.get(way);
      // (Between the frame and something in it: it's in there)
      if (going.has(c[outer]?.elementId ?? '')) {
        again.push(c.id);
        continue;
      }
      if (known && (!says || known.has(says))) {
        again.push(c.id);
        continue;
      }
      said.set(way, (known ?? new Set()).add(says));
      straighten(c);
      const end = otherEnd(outer);
      joined.push({ line: c.id, end, gap: c[end]!.gap });
    }
    // (Once what goes in is out of their way)
    for (const { line, end } of joined) store().unbindArrow(line, endOf(end), false);
    store().deleteElements([...going, ...again, ...(frame ? [frame.id] : [])]);
    joinTo(card, joined);
    linksFollow(here, level, there);
    settle([card.id]);
    made = card.id;
  } finally {
    store().endHistoryBatch();
  }
  show(made);
  return true;
}

/** Whether a shape could be a nested system instead: a box, a database…, not words or a picture. */
export const canOpenUp = (el: MavisElement | null | undefined): boolean =>
  !!el && isBindable(el) && !el.isLocked && !isNote(el) && !NOT_A_SYSTEM.has(el.type);
const NOT_A_SYSTEM = new Set<string>(['portal', 'image', 'table']);

/** Make a box a nested system, with a diagram of its own to draw in: the same thing, that opens. */
export function openUp(id: string): boolean {
  const { elements } = store();
  const el = elements.get(id);
  if (!el || el.isDeleted || !canOpenUp(el)) return false;
  const least = defaultShapeSize('portal');
  const width = Math.max(least.width, el.width);
  const height = Math.max(least.height, el.height);
  const words = el.boundElements.flatMap(({ id: text }) => elements.get(text) ?? []);
  const label = words.find((text) => text.type === 'text' && !text.isDeleted);
  const card = newCard(
    el.diagramId,
    { ...inPlaceOf(el, width, height), width, height },
    {
      componentId: componentKeyOf(el, elements) ?? undefined,
      groupIds: el.groupIds,
      layerId: el.layerId,
      zIndex: el.zIndex,
      link: el.link,
      icon: el.icon,
      was: wasOnce(el),
    },
  );
  const name = getGivenLabel(el, elements)?.replace(/\s+/g, ' ');
  if (name) card.label = name;
  if (name && label?.type === 'text' && label.text === name && label.runs) card.runs = label.runs;

  store().beginHistoryBatch();
  try {
    store().addElement(card);
    giveLevel(card);
    for (const c of connectorsAt(elements, id)) {
      for (const end of ['startBinding', 'endBinding'] as const) {
        const binding = c[end];
        if (binding?.elementId !== id) continue;
        const { gap, anchor, fixed } = binding;
        store().bindArrow(c.id, endOf(end), card.id, gap, anchor, fixed);
      }
    }
    store().deleteElements([id]);
    linksFollow(el.diagramId, el.diagramId, new Map([[id, card]]));
    // (What's right of it and below, if it's grown over that)
    const before = new Map(store().elements);
    const { x, y } = el;
    makeRoomSince(card.id, before.set(card.id, { ...card, ...{ x, y }, ...sizeOf(el) }));
  } finally {
    store().endHistoryBatch();
  }
  show(card.id);
  return true;
}

/** What can be done with what's selected: a box opens into a diagram of its own, anything else goes in one. */
export function nestingOffered(): { label: string; run: () => void } | null {
  const selected = selection();
  const only = selected.length === 1 ? selected[0] : null;
  if (only && canOpenUp(only)) {
    return { label: 'Make it a nested diagram', run: () => void openUp(only.id) };
  }
  if (!canNest()) return null;
  return { label: 'Put in a nested diagram', run: () => void nestSelection() };
}

// ── And back out ───────────────────────────────────────────────────────

/**
 * What's in a nested system, in its place: in a frame with its name. Its
 * connectors go to the parts they're for, as its diagram has them.
 */
export async function unpack(id: string): Promise<boolean> {
  const opened = store().elements.get(id) as PortalElement | undefined;
  if (opened?.type !== 'portal' || opened.isDeleted || opened.isLocked) return false;
  const level = opened.targetDiagramId;
  try {
    // (As it is now: teammates may be at work in it)
    await catchUp(level, { always: true });
  } catch {
    toast(`Couldn’t open “${opened.label}”: it didn’t load`, 'error');
    return false;
  }
  const { elements } = store();
  const card = elements.get(id) as PortalElement | undefined;
  if (!card || card.isDeleted || card.targetDiagramId !== level) return false;
  const here = card.diagramId;

  // The shapes there that show something that's here as well: those are here
  const shown = new Map<string, MavisElement>();
  const inside: MavisElement[] = [];
  for (const el of elements.values()) {
    if (el.isDeleted) continue;
    if (el.diagramId === level) inside.push(el);
    if (el.diagramId !== here || el.id === id) continue;
    const key = componentKeyOf(el, elements) ?? el.id;
    if (!shown.has(key)) shown.set(key, el);
  }
  const outer = connectorsAt(elements, id).filter(isConnector);
  const isHere = new Map<string, MavisElement>();
  for (const el of inside) {
    const same = shown.get(componentKeyOf(el, elements) ?? '') ?? drawnAgain(el);
    if (same) isHere.set(el.id, same);
  }
  /** What the card is joined to that this is, by its name (if only one there has it). */
  function drawnAgain(el: MavisElement): MavisElement | undefined {
    const named = (o: MavisElement) => shapeName(o, elements)?.toLowerCase();
    const name = isBindable(el) && el.type !== 'portal' && named(el);
    if (!name || inside.some((o) => o !== el && isBindable(o) && named(o) === name)) return;
    return outer
      .flatMap((c) => [c.startBinding, c.endBinding])
      .map((b) => elements.get(b?.elementId ?? ''))
      .find((o) => o && o.id !== id && (isBindable(o) || isFrame(o)) && named(o) === name);
  }
  const leaving = new Set(withBoundLabels(elements, withContents(elements, isHere.keys())));
  const joins = inside.filter(isConnector).flatMap((c) => {
    const start = isHere.get(c.startBinding?.elementId ?? '');
    const end = isHere.get(c.endBinding?.elementId ?? '');
    if (start && end) leaving.add(c.id); // (Between two that are here: so is that)
    return (start || end) && !(start && end) ? [{ c, start, end }] : [];
  });
  const coming = inside.filter(
    (el) => !leaving.has(el.id) && !(el.type === 'text' && leaving.has(el.containerId ?? '')),
  );
  const parts = coming.filter((el) => !isConnector(el) && !(el.type === 'text' && el.containerId));
  const box = unionVisualBounds(parts);
  if (!box) {
    toast(`There’s nothing in “${card.label}” yet`);
    return false;
  }

  const [width, height] = [box.width + 2 * FRAME_PADDING, box.height + 2 * FRAME_PADDING];
  const { x, y } = inPlaceOf(card, width, height);
  const frame = store().createElement('frame', here, x, y, width, height) as FrameElement;
  frame.was = wasOnce(card);
  if (!isUnnamed(card)) Object.assign(frame, { name: card.label, runs: card.runs });

  store().beginHistoryBatch();
  try {
    // What the card's connectors say that none of its parts' do: to the part
    // that stands for it, or else to the frame, for all that's in it
    const said = joins.map(({ c, start, end }) => {
      const there: End = start ? 'startBinding' : 'endBinding';
      return saying(c, there, elements, (start ?? end)!.id);
    });
    const self = parts.filter((el) => el.componentId && el.componentId === card.componentId);
    const boxes = parts.filter(isBindable);
    const stands = self[0] ?? (boxes.length === 1 ? boxes[0] : undefined);
    const loose = outer.flatMap((c) => {
      const end: End = c.startBinding?.elementId === id ? 'startBinding' : 'endBinding';
      const { way, says } = saying(c, otherEnd(end), elements);
      const isSaid = said.some((s) => s.way === way && (!says || s.says === says));
      if (isSaid || c[otherEnd(end)]?.elementId === id) return [];
      return [{ line: c.id, end, gap: c[end]!.gap }];
    });
    for (const { line, end } of loose) store().unbindArrow(line, endOf(end), false);
    store().deleteElements([id]);
    store().addElement(frame);
    const before = new Map(store().elements);
    const small = { ...frame, x: card.x, y: card.y, ...sizeOf(card) };
    makeRoomSince(frame.id, before.set(frame.id, small));

    const dx = x + FRAME_PADDING - box.x;
    const dy = y + FRAME_PADDING - box.y;
    const there = bringTo(here, coming);
    const moves = Array.from(there.values(), (el) => ({
      id: el.id,
      changes: { x: el.x + dx, y: el.y + dy },
    }));
    store().updateElementsSilent(moves);
    const joined = new Map<MavisElement, typeof loose>();
    for (const { c, start, end } of joins) {
      const line = there.get(c.id) as Connector;
      straighten(line);
      const at: End = start ? 'startBinding' : 'endBinding';
      const shape = (start ?? end)!;
      const ends = joined.get(shape) ?? [];
      joined.set(shape, [...ends, { line: line.id, end: at, gap: c[at]!.gap }]);
    }
    joined.set(stands ? there.get(stands.id)! : frame, loose);
    for (const [shape, ends] of joined) joinTo(store().elements.get(shape.id)!, ends);
    linksFollow(level, here, there);
    // Moved, not copied: unless its diagram is opened from somewhere else too
    if (cardsInto(level).length === 0) {
      store().updateElementsSilent(asMoved(coming, there));
      store().deleteElements([...there.keys()]);
    }
  } finally {
    store().endHistoryBatch();
  }
  show(frame.id);
  return true;
}
