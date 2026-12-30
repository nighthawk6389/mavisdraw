import type { LabelSide, MavisElement, TextElement } from '@mavisdraw/types';
import { labelSideOf } from '@mavisdraw/export/library';
import { useElementsStore } from '../stores/elementsStore';
import { sizeToFitLabel } from '../stores/elementBindings';
import { labelOfShape } from './drawnAs';
import { applyStyle } from './styleChanges';

/** Whether a shape's label can be beside it (a note's, a table's or a nested system's can't). */
export const canLabelBeside = (el: MavisElement): boolean =>
  labelSideOf({ type: el.type, stencil: stencilOf(el), labelSide: 'bottom' }) !== null;

/** Where a shape's label is: beside one of its sides, or (null) inside it. */
export const labelSideIn = (el: MavisElement): LabelSide | null =>
  labelSideOf({ type: el.type, stencil: stencilOf(el), labelSide: el.labelSide });

/** …of all these shapes: undefined when they differ, or there are none. */
export const commonLabelSide = (shapes: MavisElement[]): LabelSide | null | undefined => {
  const [first, ...others] = shapes.map(labelSideIn);
  return others.every((side) => side === first) ? first : undefined;
};

const stencilOf = (el: MavisElement) => (el.type === 'rectangle' ? el.stencil : undefined);

/**
 * Put the labels of these shapes beside one of their sides, or back inside,
 * where a shape grows (about its middle) if its label doesn't fit.
 */
export function setLabelSide(
  shapes: MavisElement[],
  side: LabelSide | null,
  undoKey: string,
): void {
  const { elements } = useElementsStore.getState();
  const changes = new Map<string, Partial<MavisElement>>();
  for (const shape of shapes.filter(canLabelBeside)) {
    if (labelSideIn(shape) === side) continue;
    changes.set(shape.id, { labelSide: side });
    const label = labelOfShape(shape, elements);
    if (side || !label) continue;
    const centred: Partial<TextElement> = { textAlign: 'center', verticalAlign: 'middle' };
    changes.set(label.id, centred as Partial<MavisElement>);
    const size = sizeToFitLabel({ ...shape, labelSide: null }, { ...label, ...centred });
    if (size.width <= shape.width + 0.5 && size.height <= shape.height + 0.5) continue;
    changes.set(shape.id, {
      labelSide: null,
      ...size,
      x: shape.x - (size.width - shape.width) / 2,
      y: shape.y - (size.height - shape.height) / 2,
    });
  }
  const changed = [...changes.keys()].flatMap((id) => elements.get(id) ?? []);
  applyStyle(changed, (el) => changes.get(el.id)!, {}, undoKey);
}
