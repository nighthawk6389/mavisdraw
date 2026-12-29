import type { MavisElement, RectangleElement, TextElement } from '@mavisdraw/types';
import { isGeneralShape, stencilById } from '@mavisdraw/export/library';
import { BOX_CORNER } from '@mavisdraw/math';
import { labelledShapeMinHeight } from '../stores/elementBindings';
import { recolourFor } from './patternStyle';
import { applyStyle } from './styleChanges';
import { useElementsStore } from '../stores/elementsStore';
import type { ShapeChoice } from './shapeChoice';

/**
 * Shapes that can be drawn as another (a box, an ellipse, a diamond, a
 * triangle, a database, a queue, a pattern), keeping their label and links.
 */
export const PATTERN_SHAPES: ReadonlySet<string> = new Set([
  'rectangle',
  'ellipse',
  'diamond',
  'triangle',
  'cylinder',
  'queue',
]);

/** A shape's label, if it has one. */
export function labelOfShape(
  el: MavisElement,
  elements: ReadonlyMap<string, MavisElement>,
): TextElement | undefined {
  for (const b of el.boundElements ?? []) {
    const t = b.type === 'text' ? elements.get(b.id) : undefined;
    if (t && !t.isDeleted && t.type === 'text') return t as TextElement;
  }
  return undefined;
}

/** What makes a shape at least this big, growing about its centre. */
export function grownTo(el: MavisElement, width: number, height: number): Partial<MavisElement> {
  if (width <= el.width && height <= el.height) return {};
  const w = Math.max(width, el.width);
  const h = Math.max(height, el.height);
  return { width: w, height: h, x: el.x - (w - el.width) / 2, y: el.y - (h - el.height) / 2 };
}

/**
 * The changes that draw a shape as another: a pattern is never smaller than
 * its own size (its glyph and its label both fit), growing about the
 * shape's centre. Plain or toned shapes take the new one's colours; picked
 * ones stay.
 */
export function drawnAs(
  el: MavisElement,
  choice: { type: string; stencil: string | null },
  label: TextElement | undefined,
): Partial<MavisElement> {
  const def = stencilById(choice.stencil);
  const changes: Record<string, unknown> = { type: choice.type, ...recolourFor(el, choice) };
  if (choice.stencil || (el as RectangleElement).stencil) changes.stencil = choice.stencil;
  if (choice.type === 'rectangle' && (el as RectangleElement).roundness === undefined) {
    changes.roundness = BOX_CORNER;
  }
  // (A general shape has no glyph to fit: it keeps the size it was given)
  const least = def && !isGeneralShape(def.id) ? def.size : { width: 0, height: 0 };
  const width = Math.max(el.width, least.width);
  let height = Math.max(el.height, least.height);
  // Its label still fits inside the new outline (a diamond holds less)
  if (label) {
    const as = { ...el, type: choice.type, stencil: choice.stencil } as MavisElement;
    height = Math.max(height, labelledShapeMinHeight(as, width, label));
  }
  return { ...changes, ...grownTo(el, width, height) } as Partial<MavisElement>;
}

/** Draw shapes as another. Each switch is an undo step of its own. */
export function drawAs(shapes: MavisElement[], choice: ShapeChoice): void {
  const { elements } = useElementsStore.getState();
  const ids = shapes.map((el) => el.id).sort();
  applyStyle(
    shapes,
    (el) => drawnAs(el, choice, labelOfShape(el, elements)),
    // Not remembered for the next shape drawn
    {},
    `pattern:${choice.type}:${choice.stencil ?? ''}:${ids.join(',')}`,
  );
}
