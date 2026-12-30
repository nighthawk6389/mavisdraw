import { nanoid } from 'nanoid';
import type { ConnectorBinding, LinearElement, MavisElement } from '@mavisdraw/types';
import { contentsOf, isFrame, isTable, pointAlongPolyline, withContents } from '@mavisdraw/math';
import {
  distanceToSegment,
  drawnRoute,
  getVisualBounds,
  isBindable,
  passThrough,
} from '../components/canvas/HitTesting';
import { getCanvasController } from '../components/canvas/canvasController';
import { useElementsStore } from '../stores/elementsStore';
import { useSelectionStore } from '../stores/selectionStore';
import { isNote } from './notes';
import { newShape, sizeOfShape, type ShapeChoice } from './shapeChoice';

/**
 * A shape put down on a connector becomes a step of that flow (draw.io,
 * Lucidchart): the connector goes to it, another one goes on from it, and
 * what comes after moves along when there's no room for it.
 */

/** Room kept on each side of the step: this much where there's little, a flow's usual where there's more. */
const LEAST_GAP = 40;
const USUAL_GAP = 80;

type Elements = ReadonlyMap<string, MavisElement>;
type Way = { axis: 'x' | 'y'; sign: 1 | -1 };

const isLine = (el: MavisElement): el is LinearElement => el.type === 'arrow' || el.type === 'line';

const live = (elements: Elements, id: string | undefined): MavisElement | undefined => {
  const el = id ? elements.get(id) : undefined;
  return el && !el.isDeleted ? el : undefined;
};

/** The shapes a connector goes between, when it joins two. */
function endsOf(c: LinearElement, elements: Elements): [MavisElement, MavisElement] | null {
  const from = live(elements, c.startBinding?.elementId);
  const to = live(elements, c.endBinding?.elementId);
  return from && to && from !== to ? [from, to] : null;
}

/** Shapes that can be a step: not a note stuck on a line, a table, or one that's connected already. */
function canBeStep(shape: MavisElement, elements: Elements): boolean {
  if (!isBindable(shape) || isTable(shape) || isNote(shape) || shape.isLocked) return false;
  return !shape.boundElements.some((b) => {
    const el = live(elements, b.id);
    return !!el && isLine(el);
  });
}

/** Is `inner`'s middle in this box? */
function covers(shape: MavisElement, inner: MavisElement): boolean {
  const x = inner.x + inner.width / 2;
  const y = inner.y + inner.height / 2;
  return x > shape.x && x < shape.x + shape.width && y > shape.y && y < shape.y + shape.height;
}

/** Where a connector comes closest to a shape's middle, and which way it's going there. */
function crossing(
  c: LinearElement,
  shape: MavisElement,
  elements: Elements,
): { distance: number; way: Way; level: number | null } {
  const middle = { x: shape.x + shape.width / 2, y: shape.y + shape.height / 2 };
  const route = drawnRoute(c, elements as Map<string, MavisElement>);
  let best = {
    distance: Infinity,
    way: { axis: 'x', sign: 1 } as Way,
    level: null as number | null,
  };
  for (let i = 1; i < route.length; i++) {
    const [a, b] = [route[i - 1], route[i]];
    const distance = distanceToSegment(middle, a, b);
    if (distance >= best.distance) continue;
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
    best = {
      distance,
      way: { axis, sign: (axis === 'x' ? dx : dy) < 0 ? -1 : 1 },
      // (Straight across or down: the step can sit right on it)
      level: axis === 'x' ? (Math.abs(dy) < 1 ? a.y : null) : Math.abs(dx) < 1 ? a.x : null,
    };
  }
  return best;
}

/** The connector a shape here would become a step of: one that runs through its middle. */
export function flowUnder(shape: MavisElement, elements: Elements): LinearElement | null {
  if (!canBeStep(shape, elements)) return null;
  const reach = Math.max(10, Math.min(shape.width, shape.height) / 4);
  let found: LinearElement | null = null;
  let nearest = reach;
  // Routed as though the shape weren't there: elbows go around shapes
  passThrough(shape.id);
  for (const c of elements.values()) {
    if (!isLine(c) || c.isDeleted || c.isLocked || c.diagramId !== shape.diagramId) continue;
    const ends = endsOf(c, elements);
    // (A box drawn around things is not a step between them)
    if (!ends || ends.some((end) => end === shape || covers(shape, end) || covers(end, shape)))
      continue;
    const { distance } = crossing(c, shape, elements);
    if (distance > nearest) continue;
    nearest = distance;
    found = c;
  }
  if (!found) passThrough(null);
  return found;
}

const along = (el: MavisElement, { axis, sign }: Way): { near: number; far: number } => {
  const box = getVisualBounds(el);
  const low = axis === 'x' ? box.x : box.y;
  const high = low + (axis === 'x' ? box.width : box.height);
  return sign > 0 ? { near: low, far: high } : { near: -high, far: -low };
};

/** Everything joined to a shape by connectors, however far. */
function joinedTo(start: string, elements: Elements): Set<string> {
  const next = new Map<string, string[]>();
  for (const c of elements.values()) {
    const ends = isLine(c) && !c.isDeleted ? endsOf(c, elements) : null;
    if (!ends) continue;
    for (const [a, b] of [ends, [ends[1], ends[0]]])
      next.set(a.id, [...(next.get(a.id) ?? []), b.id]);
  }
  const all = new Set([start]);
  for (const id of all) for (const other of next.get(id) ?? []) all.add(other);
  return all;
}

export interface StepPlan {
  /** Where the step goes */
  step: { x: number; y: number };
  /** What moves or grows to make room */
  changes: { id: string; changes: Partial<MavisElement> }[];
}

/** Where a step goes on a connector, and what makes room for it. */
export function planStep(shape: MavisElement, c: LinearElement, elements: Elements): StepPlan {
  const step = { x: shape.x, y: shape.y };
  const plan: StepPlan = { step, changes: [] };
  const ends = endsOf(c, elements);
  if (!ends) return plan;
  const { way, level } = crossing(c, shape, elements);
  const [across, size] =
    way.axis === 'x' ? (['y', shape.width] as const) : (['x', shape.height] as const);
  if (level !== null) step[across] = level - (way.axis === 'x' ? shape.height : shape.width) / 2;

  const from = along(ends[0], way).far;
  const to = along(ends[1], way).near;
  const space = to - from;
  // (Not one after the other that way: nowhere to make room)
  if (space <= 0) return plan;
  const put = (near: number) => {
    step[way.axis] = way.sign > 0 ? near : -(near + size);
  };
  if (space >= size + 2 * LEAST_GAP) {
    const now = way.sign > 0 ? shape[way.axis] : -(shape[way.axis] + size);
    put(Math.min(Math.max(now, from + LEAST_GAP), to - LEAST_GAP - size));
    return plan;
  }
  if (ends[1].isLocked) return plan;
  const gap = Math.min(USUAL_GAP, Math.max(LEAST_GAP, space));
  put(from + gap);

  // What's joined to them and further on moves along, so rows and columns
  // stay lined up; a frame around it goes with it, or grows
  const by = (size + 2 * gap - space) * way.sign;
  const past = (el: MavisElement) => along(el, way).near >= to - 1;
  const joined = joinedTo(ends[1].id, elements);
  const moving = new Set(
    Array.from(joined).filter((id) => id !== shape.id && past(elements.get(id)!)),
  );
  const growing: MavisElement[] = [];
  for (const frame of elements.values()) {
    if (!isFrame(frame) || frame.isDeleted || frame.isLocked) continue;
    if (frame.diagramId !== shape.diagramId) continue;
    if (!contentsOf(frame, elements.values()).some((el) => moving.has(el.id))) continue;
    if (past(frame)) moving.add(frame.id);
    else growing.push(frame);
  }
  const all = new Set(
    withContents(elements as Map<string, MavisElement>, moving, { moving: true }),
  );
  // Connectors shaped by hand between two of them keep their shape
  for (const el of elements.values()) {
    if (!isLine(el) || el.isDeleted || el.points.length < 3) continue;
    const both = endsOf(el, elements);
    if (both && both.every((end) => all.has(end.id))) all.add(el.id);
  }
  for (const id of all) {
    const el = elements.get(id)!;
    if (el.isLocked || id === shape.id || id === c.id) continue;
    plan.changes.push({ id, changes: { [way.axis]: el[way.axis] + by } });
  }
  const length = way.axis === 'x' ? 'width' : 'height';
  for (const frame of growing) {
    plan.changes.push({
      id: frame.id,
      changes: {
        [length]: frame[length] + Math.abs(by),
        ...(by < 0 && { [way.axis]: frame[way.axis] + by }),
      },
    });
  }
  return plan;
}

const BOX: ShapeChoice = { type: 'rectangle', stencil: null };

/** Can a step be added on it: does it go from one shape to another? */
export function takesSteps(c: MavisElement): boolean {
  return isLine(c) && !c.isLocked && !!endsOf(c, useElementsStore.getState().elements);
}

/** Add a step in the middle of a connector: a box to type in, like the ones it joins if one is. */
export function addStep(connectorId: string): boolean {
  const store = useElementsStore.getState();
  const c = live(store.elements, connectorId);
  if (!c || !isLine(c) || !takesSteps(c)) return false;
  const like = endsOf(c, store.elements)!.find((el) => el.type === 'rectangle' && !isNote(el));
  const { width, height } = like ?? sizeOfShape(BOX);
  const route = drawnRoute(c, store.elements).map((p): [number, number] => [p.x, p.y]);
  const [x, y] = pointAlongPolyline(route, 0.5);
  const shape = newShape(BOX, c.diagramId, x - width / 2, y - height / 2, width, height);
  if (like) {
    const { strokeColor, backgroundColor, fillStyle, strokeWidth, strokeStyle, roughness } = like;
    Object.assign(shape, {
      strokeColor,
      backgroundColor,
      fillStyle,
      strokeWidth,
      strokeStyle,
      roughness,
    });
  }
  store.addElement(shape);
  insertStep(shape.id, connectorId);
  useSelectionStore.getState().selectMade(shape.id);
  const placed = useElementsStore.getState().elements.get(shape.id)!;
  getCanvasController()?.reveal?.({ x: placed.x, y: placed.y, width, height });
  return true;
}

/** Make a shape on a connector a step of its flow, as part of the undo step that put it there. */
export function insertStep(shapeId: string, connectorId?: string): boolean {
  const store = useElementsStore.getState();
  const shape = live(store.elements, shapeId);
  if (!shape) return false;
  const under = connectorId ? live(store.elements, connectorId) : flowUnder(shape, store.elements);
  passThrough(null);
  if (!under || !isLine(under) || !endsOf(under, store.elements)) return false;
  passThrough(shapeId);
  const { step, changes } = planStep(shape, under, store.elements);
  passThrough(null);
  const { elementId, gap, anchor, fixed, track } = under.endBinding as ConnectorBinding;
  const first = under.points[0];
  const last = under.points[under.points.length - 1];
  store.amendLastHistoryEntry(() => {
    store.updateElementsSilent([
      { id: shapeId, changes: step },
      ...changes,
      // Its bends led to where it went before
      {
        id: under.id,
        changes: {
          points: [first, last],
          elbowManualRoute: false,
          elbowTurns: undefined,
        } as Partial<MavisElement>,
      },
    ]);
    const onward: LinearElement = {
      ...under,
      id: nanoid(),
      seed: Math.floor(Math.random() * 100000),
      points: [first, last],
      startBinding: null,
      endBinding: null,
      boundElements: [],
      elbowManualRoute: false,
      elbowTurns: undefined,
      labelPosition: undefined,
      labelOffset: undefined,
      link: undefined,
    };
    store.addElement(onward);
    store.bindArrow(under.id, 'end', shapeId, gap);
    store.bindArrow(onward.id, 'start', shapeId, gap);
    store.bindArrow(onward.id, 'end', elementId, gap, anchor, fixed, track);
  });
  return true;
}
