import type { MavisElement, RectangleElement, StencilId } from '@mavisdraw/types';
import { PATTERN_TONES, SHAPES, stencilById } from '@mavisdraw/export/library';
import { defaultShapeSize } from '../components/canvas/gestures/transform';
import { useElementsStore } from '../stores/elementsStore';
import { colourDrawnShape, colourNewShape } from './patternStyle';

/** What a shape is drawn as: a plain shape, or a box drawn as a stencil (a hexagon, a topic…). */
export type ShapeChoice =
  { type: PlainType; stencil: null } | { type: 'rectangle'; stencil: StencilId };
type PlainType = 'rectangle' | 'ellipse' | 'diamond' | 'triangle' | 'cylinder' | 'queue';

/** The plain shapes. */
export const PLAIN_SHAPES: Array<{
  key: string;
  label: string;
  choice: ShapeChoice;
  color?: string;
}> = [
  {
    key: 'box',
    label: 'Box',
    choice: { type: 'rectangle', stencil: null },
  },
  {
    key: 'ellipse',
    label: 'Ellipse',
    choice: { type: 'ellipse', stencil: null },
  },
  {
    key: 'diamond',
    label: 'Diamond',
    choice: { type: 'diamond', stencil: null },
  },
  {
    key: 'triangle',
    label: 'Triangle',
    choice: { type: 'triangle', stencil: null },
  },
  {
    key: 'database',
    label: 'Database',
    choice: { type: 'cylinder', stencil: null },
    color: PATTERN_TONES.data.strokeColor,
  },
  {
    key: 'queue',
    label: 'Queue',
    choice: { type: 'queue', stencil: null },
    color: PATTERN_TONES.messaging.strokeColor,
  },
];

/** The general shapes as choices, after the plain ones. */
export const GENERAL_SHAPES = SHAPES.map((s) => ({
  key: s.id as string,
  label: s.name,
  choice: { type: 'rectangle', stencil: s.id } as ShapeChoice,
}));

export const sameShape = (
  a: { type: string; stencil: string | null } | null | undefined,
  b: { type: string; stencil: string | null },
) => !!a && a.type === b.type && (a.stencil ?? null) === (b.stencil ?? null);

/** What a shape on the diagram is drawn as. */
export const shapeOf = (el: MavisElement) => ({
  type: el.type,
  stencil: el.type === 'rectangle' ? ((el as RectangleElement).stencil ?? null) : null,
});

/** What these are all drawn as, or null when they differ (or there are none). */
export function commonShape(shapes: MavisElement[]) {
  if (shapes.length === 0) return null;
  const first = shapeOf(shapes[0]);
  return shapes.every((el) => sameShape(first, shapeOf(el))) ? first : null;
}

/** What a choice is called. */
export function shapeName({ type, stencil }: { type: string; stencil: string | null }): string {
  if (stencil) return stencilById(stencil)?.name ?? 'Shape';
  return PLAIN_SHAPES.find((p) => p.choice.type === type)?.label ?? 'Shape';
}

/** The size of a new one placed with a click. */
export const sizeOfShape = ({ type, stencil }: ShapeChoice) =>
  stencilById(stencil)?.size ?? defaultShapeSize(type);

/** A new shape drawn as `choice` (not on the diagram yet), in its pattern's colours if it's one. */
export function newShape(
  { type, stencil }: ShapeChoice,
  diagramId: string,
  x: number,
  y: number,
  width: number,
  height: number,
): MavisElement {
  const shape = useElementsStore.getState().createElement(type, diagramId, x, y, width, height);
  if (stencil) {
    (shape as RectangleElement).stencil = stencil;
    colourNewShape(shape, { stencil });
  } else colourDrawnShape(shape);
  return shape;
}
