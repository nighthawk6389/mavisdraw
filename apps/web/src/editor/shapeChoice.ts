import type { MavisElement, RectangleElement, StencilId } from '@mavisdraw/types';
import { PATTERN_TONES, SHAPES, stencilById } from '@mavisdraw/export/library';
import { defaultShapeSize } from '../components/canvas/gestures/transform';
import { useElementsStore } from '../stores/elementsStore';
import { colourNewShape } from './patternStyle';

/** What a shape is drawn as: a plain shape, or a box drawn as a stencil (a hexagon, a topic…). */
export type ShapeChoice =
  { type: PlainType; stencil: null } | { type: 'rectangle'; stencil: StencilId };
type PlainType = 'rectangle' | 'ellipse' | 'diamond' | 'triangle' | 'cylinder' | 'queue';

/** The plain shapes, drawn small (64 × 40). */
export const PLAIN_SHAPES: Array<{
  key: string;
  label: string;
  choice: ShapeChoice;
  outline: string;
  color?: string;
}> = [
  {
    key: 'box',
    label: 'Box',
    choice: { type: 'rectangle', stencil: null },
    outline: 'M 4 6 H 60 V 34 H 4 Z',
  },
  {
    key: 'ellipse',
    label: 'Ellipse',
    choice: { type: 'ellipse', stencil: null },
    outline: 'M 4 20 A 28 14 0 1 0 60 20 A 28 14 0 1 0 4 20 Z',
  },
  {
    key: 'diamond',
    label: 'Diamond',
    choice: { type: 'diamond', stencil: null },
    outline: 'M 32 4 L 60 20 L 32 36 L 4 20 Z',
  },
  {
    key: 'triangle',
    label: 'Triangle',
    choice: { type: 'triangle', stencil: null },
    outline: 'M 32 4 L 56 36 L 8 36 Z',
  },
  {
    key: 'database',
    label: 'Database',
    choice: { type: 'cylinder', stencil: null },
    outline: 'M 18 8 A 14 4 0 0 1 46 8 V 32 A 14 4 0 0 1 18 32 Z M 18 8 A 14 4 0 0 0 46 8',
    color: PATTERN_TONES.data.strokeColor,
  },
  {
    key: 'queue',
    label: 'Queue',
    choice: { type: 'queue', stencil: null },
    outline: 'M 10 10 H 52 A 4 10 0 0 1 52 30 H 10 A 4 10 0 0 1 10 10 Z M 52 10 A 4 10 0 0 0 52 30',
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
  }
  return shape;
}
