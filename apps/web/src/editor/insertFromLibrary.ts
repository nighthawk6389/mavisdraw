import {
  CATALOG,
  entryLook,
  isGeneralShape,
  PROVIDERS,
  stencilById,
  type CatalogEntry,
  type StencilShape,
} from '@mavisdraw/export/library';
import type { ElementType, MavisElement, RectangleElement, StencilId } from '@mavisdraw/types';
import { cellUnder, isTable } from '@mavisdraw/math';
import { useElementsStore } from '../stores/elementsStore';
import { useDiagramStore } from '../stores/diagramStore';
import { useSelectionStore } from '../stores/selectionStore';
import { getCanvasController } from '../components/canvas/canvasController';
import { defaultShapeSize } from '../components/canvas/gestures/transform';
import { makeLabel } from './elementFactory';
import { colourNewShape } from './patternStyle';
import { settle } from './settle';
import { PLAIN_SHAPES } from './shapeChoice';

interface NewShape {
  type: ElementType;
  stencil?: StencilId;
  icon?: string;
  /** A cloud provider's colour, for its services */
  providerColor?: string;
  /** What it is (a catalog entry's kind), for its colour */
  kind?: string;
  label: string;
}

/**
 * Put a library entry on the canvas (at the centre of the view, or `at`):
 * its shape or pattern, with its icon and label, in its provider's colour.
 * One undo step; the new shape is selected. Returns its id.
 */
export function insertFromLibrary(entry: CatalogEntry, at?: { x: number; y: number }): string {
  const look = entryLook(entry);
  return insertShape(
    {
      type: look.shape,
      stencil: look.stencil,
      icon: look.icon,
      providerColor: entry.provider === 'generic' ? undefined : PROVIDERS[entry.provider].color,
      kind: entry.kind,
      label: entry.name,
    },
    at,
  );
}

/**
 * Put a pattern (a topic, a cache…) on the canvas, labelled with its short
 * name; or a general shape, whose name says nothing about what it's for.
 */
export function insertPattern(stencil: StencilShape, at?: { x: number; y: number }): string {
  const label = isGeneralShape(stencil.id) ? '' : stencil.name.replace(/\s*\(.*\)$/, '');
  return insertShape({ type: 'rectangle', stencil: stencil.id, label }, at);
}

function insertShape(spec: NewShape, at?: { x: number; y: number }): string {
  const store = useElementsStore.getState();
  const diagramId = useDiagramStore.getState().activeDiagramId;
  const center = at ?? getCanvasController()?.getPasteAnchor() ?? { x: 0, y: 0 };
  const { width, height } = stencilById(spec.stencil)?.size ?? defaultShapeSize(spec.type);
  const spot = freeSpot(
    diagramId,
    { x: Math.round(center.x - width / 2), y: Math.round(center.y - height / 2) },
    width,
    height,
  );
  const shape = store.createElement(
    spec.type,
    diagramId,
    spot.x,
    spot.y,
    width,
    height,
  ) as MavisElement;
  if (spec.icon) shape.icon = spec.icon;
  colourNewShape(shape, spec);
  if (shape.type === 'rectangle') {
    const rect = shape as RectangleElement;
    rect.roundness = 8;
    if (spec.stencil) rect.stencil = spec.stencil;
  }
  const label = spec.label ? makeLabel(diagramId, shape, spec.label, 20) : null;
  if (label) shape.boundElements = [{ id: label.id, type: 'text' }];

  store.pushHistory();
  useElementsStore.setState((prev) => {
    const next = new Map(prev.elements);
    next.set(shape.id, shape);
    if (label) next.set(label.id, label);
    return { elements: next };
  });
  settle([shape.id]);
  useSelectionStore.getState().select(shape.id);
  return shape.id;
}

/**
 * Where a new shape of this size goes: the first spot from `start` that
 * overlaps nothing on the diagram, stepping right, then down a row (so
 * several picks in a row don't land on top of each other).
 */
export function freeSpot(
  diagramId: string,
  start: { x: number; y: number },
  width: number,
  height: number,
): { x: number; y: number } {
  const gap = 40;
  // Boxes (lines can have negative sizes); labels sit inside their shapes,
  // and one put on a table goes in its cell
  const middle = { x: start.x + width / 2, y: start.y + height / 2 };
  const others = Array.from(useElementsStore.getState().elements.values())
    .filter(
      (e) =>
        e.diagramId === diagramId &&
        !e.isDeleted &&
        e.type !== 'text' &&
        e.type !== 'frame' &&
        !(isTable(e) && cellUnder(e, middle.x, middle.y)),
    )
    .map((e) => ({
      x: Math.min(e.x, e.x + e.width),
      y: Math.min(e.y, e.y + e.height),
      w: Math.abs(e.width),
      h: Math.abs(e.height),
    }));
  const overlaps = (x: number, y: number) =>
    others.some(
      (e) =>
        x < e.x + e.w + gap / 2 &&
        x + width + gap / 2 > e.x &&
        y < e.y + e.h + gap / 2 &&
        y + height + gap / 2 > e.y,
    );
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 6; col++) {
      const x = start.x + col * (width + gap);
      const y = start.y + row * (height + gap);
      if (!overlaps(x, y)) return { x, y };
    }
  }
  return start;
}

/** What a library item carries when it's dragged onto the canvas. */
export const LIBRARY_DRAG_TYPE = 'application/x-mavisdraw-library';

/** A library item, as dragged: which kind and which one. */
export function libraryDragData(item: { kind: 'entry' | 'pattern' | 'shape'; id: string }): string {
  return JSON.stringify(item);
}

/**
 * Put a dragged library item where it was dropped (canvas coordinates).
 * False when the drag didn't carry one we know.
 */
export function dropFromLibrary(data: string, at: { x: number; y: number }): boolean {
  let item: { kind?: unknown; id?: unknown };
  try {
    item = JSON.parse(data) as typeof item;
  } catch {
    return false;
  }
  if (item.kind === 'pattern') {
    const stencil = stencilById(item.id);
    if (!stencil) return false;
    insertPattern(stencil, at);
    return true;
  }
  if (item.kind === 'shape') {
    const stencil = stencilById(item.id);
    const plain = PLAIN_SHAPES.find((p) => p.choice.type === item.id);
    if (stencil) insertPattern(stencil, at);
    else if (plain) insertShape({ type: plain.choice.type, label: '' }, at);
    return !!(stencil ?? plain);
  }
  if (item.kind === 'entry') {
    const entry = CATALOG.find((e) => e.id === item.id);
    if (!entry) return false;
    insertFromLibrary(entry, at);
    return true;
  }
  return false;
}
