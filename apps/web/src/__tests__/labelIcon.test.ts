import { describe, it, expect, beforeEach } from 'vitest';
import type { MavisElement, TextElement } from '@mavisdraw/types';
import { iconPlacement } from '@mavisdraw/export/library';
import { useElementsStore } from '../stores/elementsStore';
import { boundTextBox, labelBoxFor, sizeToFitLabel } from '../stores/elementBindings';

const D = 'd';
const store = () => useElementsStore.getState();

beforeEach(() => {
  useElementsStore.setState({
    elements: new Map(),
    history: [],
    historyIndex: -1,
    clipboard: null,
  });
});

/** A box with a label (and an icon, if given), the label's words set as typing them would. */
function labelled(text: string, icon: string | undefined, width = 120, height = 140) {
  const box = store().createElement('rectangle', D, 0, 0, width, height);
  store().addElement({ ...box, ...(icon ? { icon } : {}) } as MavisElement);
  const label = store().createBoundText(box.id, '') as TextElement;
  store().updateElement(label.id, { text } as Partial<MavisElement>);
  return {
    shape: store().elements.get(box.id)!,
    label: store().elements.get(label.id) as TextElement,
  };
}

describe('a label in a shape with an icon', () => {
  it('stays in the middle when it’s short enough to keep clear of the icon', () => {
    const { shape, label } = labelled('API', 'database', 120, 60);
    expect(labelBoxFor(shape, label)).toEqual(boundTextBox(shape));
    expect(label.y).toBe(boundTextBox(shape).y);
  });

  it('goes below the icon when it would run into it', () => {
    const { shape, label } = labelled('Payments service gateway', 'database');
    const icon = iconPlacement(shape)!;
    expect(label.y).toBeGreaterThanOrEqual(shape.y + icon.y + icon.size + 4);
    // Still inside the shape
    expect(label.y + label.height).toBeLessThanOrEqual(shape.y + shape.height);
  });

  it('the shape grows to fit it below the icon; without one, it doesn’t need to', () => {
    const { shape, label } = labelled('Payments service', undefined, 120, 60);
    const plain = sizeToFitLabel(shape, label);
    const withIcon = sizeToFitLabel({ ...shape, icon: 'database' } as MavisElement, label);
    expect(withIcon.height).toBeGreaterThan(plain.height);
  });

  it('an icon that isn’t known (it draws nothing) leaves the label where it was', () => {
    const { shape, label } = labelled('Payments service gateway', 'no-such-icon');
    expect(labelBoxFor(shape, label)).toEqual(boundTextBox(shape));
  });
});
