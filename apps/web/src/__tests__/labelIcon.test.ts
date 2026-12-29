import { describe, it, expect, beforeEach } from 'vitest';
import type { MavisElement, TextElement } from '@mavisdraw/types';
import { iconPlacement } from '@mavisdraw/export/library';
import { useElementsStore } from '../stores/elementsStore';
import {
  boundTextBox,
  labelBoxFor,
  sizeToFitLabel,
  widthBesideIcon,
} from '../stores/elementBindings';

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
  it('is beside the icon’s tile when its words fit there', () => {
    const { shape, label } = labelled('API', 'database', 120, 60);
    const { tile } = iconPlacement(shape)!;
    const { x, width, ...rest } = boundTextBox(shape);
    const box = labelBoxFor(shape, label);
    expect(box).toMatchObject(rest);
    expect(box.x).toBeGreaterThanOrEqual(tile!.x + tile!.size + 4);
    // …and as far from the other side as ever
    expect(box.x + box.width).toBeCloseTo(x + width);
    expect(label.y).toBe(boundTextBox(shape).y);
  });

  it('goes below the icon, up in the corner, when a word needs that room', () => {
    const { shape, label } = labelled('Payments service gateway', 'database');
    // (Drawn there given where its words are)
    const { tile } = iconPlacement(shape, label)!;
    expect(tile!.y).toBeLessThan(20);
    expect(label.y).toBeGreaterThanOrEqual(shape.y + tile!.y + tile!.size);
    // Still inside the shape
    expect(label.y + label.height).toBeLessThanOrEqual(shape.y + shape.height);
  });

  it('the shape grows to fit it below the icon; without one, it doesn’t need to', () => {
    const { shape, label } = labelled('Payments service', undefined, 120, 60);
    const plain = sizeToFitLabel(shape, label);
    const withIcon = sizeToFitLabel({ ...shape, icon: 'database' } as MavisElement, label);
    expect(withIcon.height).toBeGreaterThan(plain.height);
  });

  it('a new shape is as wide as it takes for its longest word to be beside the icon', () => {
    const { shape, label } = labelled('Authentication', 'database', 160, 80);
    const width = widthBesideIcon(shape, label);
    expect(width).toBeGreaterThan(shape.width);
    const wide = { ...shape, width } as MavisElement;
    const { tile } = iconPlacement(wide)!;
    expect(labelBoxFor(wide, label).x).toBeGreaterThan(tile!.x + tile!.size);
    // Wide enough already, or nothing to be beside
    expect(widthBesideIcon(wide, label)).toBe(width);
    expect(widthBesideIcon({ ...shape, icon: undefined } as MavisElement, label)).toBe(160);
  });

  it('an icon that isn’t known (it draws nothing) leaves the label where it was', () => {
    const { shape, label } = labelled('Payments service gateway', 'no-such-icon');
    expect(labelBoxFor(shape, label)).toEqual(boundTextBox(shape));
  });
});

describe('a label in a triangle', () => {
  const triangle = (text: string) => {
    const shape = store().createElement('triangle', D, 0, 0, 120, 100);
    store().addElement(shape);
    const label = store().createBoundText(shape.id, '') as TextElement;
    return { shape, label: { ...label, text } };
  };

  it('has its words whole: the triangle grows', () => {
    const { shape, label } = triangle('Triangle');
    const size = sizeToFitLabel(shape, label);
    expect(size.width).toBeGreaterThan(shape.width);
    const room = boundTextBox({ ...shape, ...size } as MavisElement).width;
    // (8 letters, each measured as 0.6 of the font's size here)
    expect(room).toBeGreaterThanOrEqual(8 * 0.6 * label.fontSize);
  });

  it('but for one that goes on and on, which is broken over lines', () => {
    const { shape, label } = triangle('x'.repeat(200));
    const { width } = sizeToFitLabel(shape, label);
    expect(width).toBeLessThan(200 * 0.6 * label.fontSize);
  });
});
