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
import { BOX_CORNER, cellUnder, isTable } from '@mavisdraw/math';
import { useElementsStore } from '../stores/elementsStore';
import { useDiagramStore } from '../stores/diagramStore';
import { useSelectionStore } from '../stores/selectionStore';
import { getCanvasController } from '../components/canvas/canvasController';
import { defaultShapeSize } from '../components/canvas/gestures/transform';
import { labelBoxFor, widthBesideIcon } from '../stores/elementBindings';
import { makeLabel } from './elementFactory';
import { colourNewShape } from './patternStyle';
import { insertStep } from './flowStep';
import { settle } from './settle';
import { READY_TABLES, type ReadyTable } from './readyTables';
import { PLAIN_SHAPES } from './shapeChoice';

interface NewShape {
  type: ElementType;
  stencil?: StencilShape['id'];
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
    rect.roundness = BOX_CORNER;
    if (spec.stencil) rect.stencil = spec.stencil;
  }
  let label = spec.label ? makeLabel(diagramId, shape, spec.label, 20) : null;
  if (label) {
    // Wide enough for its name beside its icon
    shape.width = widthBesideIcon(shape, label);
    label = { ...label, ...labelBoxFor(shape, label) };
  }
  if (label) shape.boundElements = [{ id: label.id, type: 'text' }];

  store.pushHistory();
  useElementsStore.setState((prev) => {
    const next = new Map(prev.elements);
    next.set(shape.id, shape);
    if (label) next.set(label.id, label);
    return { elements: next };
  });
  settle([shape.id]);
  if (at) insertStep(shape.id);
  useSelectionStore.getState().select(shape.id);
  getCanvasController()?.reveal?.({ x: spot.x, y: spot.y, width, height });
  return shape.id;
}

/** Put a table to fill in on the canvas (where a library entry would go). Returns its id. */
export function insertReadyTable(ready: ReadyTable, at?: { x: number; y: number }): string {
  const table = ready.make();
  const { width, height, diagramId } = table;
  const middle = at ?? getCanvasController()?.getPasteAnchor() ?? { x: 0, y: 0 };
  const corner = { x: Math.round(middle.x - width / 2), y: Math.round(middle.y - height / 2) };
  const placed = { ...table, ...freeSpot(diagramId, corner, width, height, true) };
  useElementsStore.getState().pushHistory();
  useElementsStore.setState((prev) => ({
    elements: new Map(prev.elements).set(placed.id, placed),
  }));
  settle([placed.id]);
  useSelectionStore.getState().select(placed.id);
  getCanvasController()?.reveal?.({ x: placed.x, y: placed.y, width, height });
  return placed.id;
}

/** Steps aside from a spot, the nearest first: to the right, then below, then the other ways. */
const STEPS = Array.from({ length: 17 * 17 }, (_, i) => ({
  col: (i % 17) - 8,
  row: Math.floor(i / 17) - 8,
})).sort((a, b) => {
  const [ringA, ringB] = [a, b].map(({ col, row }) => Math.max(Math.abs(col), Math.abs(row)));
  const back = ({ col, row }: { col: number; row: number }) => Number(col < 0) + Number(row < 0);
  return ringA - ringB || back(a) - back(b) || Math.abs(a.row) - Math.abs(b.row);
});

/**
 * Where a new shape of this size goes: the spot nearest `start` that
 * overlaps nothing on the diagram (so several picks in a row don't land on
 * top of each other). `besideTables`: nor a table, which it could be put in.
 */
export function freeSpot(
  diagramId: string,
  start: { x: number; y: number },
  width: number,
  height: number,
  besideTables = false,
  /** What's about to go: not in the way */
  going?: ReadonlySet<string>,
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
        !going?.has(e.id) &&
        e.type !== 'text' &&
        e.type !== 'frame' &&
        !(isTable(e) && !besideTables && cellUnder(e, middle.x, middle.y)),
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
  for (const { col, row } of STEPS) {
    const x = start.x + col * (width + gap);
    const y = start.y + row * (height + gap);
    if (!overlaps(x, y)) return { x, y };
  }
  return start;
}

/** What a library item carries when it's dragged onto the canvas. */
export const LIBRARY_DRAG_TYPE = 'application/x-mavisdraw-library';

/** A library item, as dragged: which kind and which one. */
export function libraryDragData(item: {
  kind: 'entry' | 'pattern' | 'shape' | 'table';
  id: string;
}): string {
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
  if (item.kind === 'table') {
    const ready = READY_TABLES.find((table) => table.id === item.id);
    if (!ready) return false;
    insertReadyTable(ready, at);
    return true;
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
