import { beforeEach, describe, expect, it } from 'vitest';
import type { MavisElement, RectangleElement, TextElement } from '@mavisdraw/types';
import { useElementsStore } from '../../stores/elementsStore';
import {
  findNearbyShapeForAnchors,
  getQuickAddPoints,
  rotationHandleCenter,
  selectionFrame,
} from '../../components/canvas/HitTesting';
import { canLabelBeside, commonLabelSide, setLabelSide } from '../labelSide';

const store = () => useElementsStore.getState();
const get = <T extends MavisElement>(id: string) => store().elements.get(id) as T;
const box = (extra: Partial<RectangleElement> = {}, x = 100, y = 100) => {
  const el = { ...store().createElement('rectangle', 'd', x, y, 80, 80), ...extra } as MavisElement;
  store().addElement(el);
  return el;
};
const middle = (el: MavisElement) => ({ x: el.x + el.width / 2, y: el.y + el.height / 2 });

beforeEach(() => {
  useElementsStore.setState({ elements: new Map() });
});

describe('a label beside its shape', () => {
  it('goes below it, above it or to either side, as large as its words', () => {
    const shape = box();
    const label = store().createBoundText(shape.id, 'Object storage');
    const side = (to: Parameters<typeof setLabelSide>[1]) => {
      setLabelSide([get(shape.id)], to, 'side');
      return get<TextElement>(label.id);
    };
    const below = side('bottom');
    expect(below.y).toBeGreaterThan(180);
    expect(middle(below).x).toBeCloseTo(140);
    expect(below.width).toBeGreaterThan(80);
    expect(below).toMatchObject({ textAlign: 'center', verticalAlign: 'top' });
    const above = side('top');
    expect(above.y + above.height).toBeLessThan(100);
    const right = side('right');
    expect(right).toMatchObject({ textAlign: 'left' });
    expect(right.x).toBeGreaterThan(180);
    expect(middle(right).y).toBeCloseTo(140);
    const left = side('left');
    expect(left).toMatchObject({ textAlign: 'right' });
    expect(left.x + left.width).toBeLessThan(100);
    // The shape stays as it is
    expect(get(shape.id)).toMatchObject({ x: 100, y: 100, width: 80, height: 80 });
  });

  it('follows its shape, and grows with its words instead of the shape', () => {
    const shape = box();
    const label = store().createBoundText(shape.id, 'Files');
    setLabelSide([get(shape.id)], 'bottom', 'side');
    store().updateElement(shape.id, { x: 300, y: 50 });
    expect(middle(get(label.id)).x).toBeCloseTo(340);
    expect(get(label.id).y).toBeCloseTo(134);
    const { width } = get(label.id);
    store().updateElement(label.id, { text: 'Files and folders' } as Partial<MavisElement>);
    expect(get(label.id).width).toBeGreaterThan(width);
    expect(middle(get(label.id)).x).toBeCloseTo(340);
    expect(get(shape.id)).toMatchObject({ width: 80, height: 80 });
  });

  it('stays level, clear of a shape that’s turned', () => {
    const shape = box({ angle: Math.PI / 4 });
    const label = store().createBoundText(shape.id, 'Files');
    setLabelSide([get(shape.id)], 'bottom', 'side');
    expect(get(label.id).angle).toBe(0);
    // Below its lowest corner
    expect(get(label.id).y).toBeGreaterThan(140 + 40 * Math.SQRT2);
  });

  it('goes back inside, where the shape grows to hold it: one undo each', () => {
    const shape = box();
    const label = store().createBoundText(shape.id, 'Authentication and sessions');
    const { width, height } = get(shape.id);
    setLabelSide([get(shape.id)], 'bottom', 'out');
    setLabelSide([get(shape.id)], null, 'in');
    const inside = get<TextElement>(label.id);
    expect(inside).toMatchObject({ textAlign: 'center', verticalAlign: 'middle' });
    const grown = get(shape.id);
    expect(grown.width).toBeGreaterThan(width);
    expect(middle(grown).x).toBeCloseTo(140);
    expect(inside.x).toBeGreaterThanOrEqual(grown.x);
    expect(inside.x + inside.width).toBeLessThanOrEqual(grown.x + grown.width);
    store().undo();
    expect(get(shape.id)).toMatchObject({ labelSide: 'bottom', width, height });
    store().undo();
    expect(get(shape.id).labelSide ?? null).toBeNull();
  });

  it('has the controls round a shape keep clear of it', () => {
    const shape = box();
    const label = store().createBoundText(shape.id, 'Object storage');
    const arrow = (side: string) =>
      getQuickAddPoints(get(shape.id), 1, [...store().elements.values()]).find(
        (spot) => spot.position === side,
      )!;
    expect(arrow('bottom').y).toBe(205);
    expect(rotationHandleCenter(selectionFrame([get(shape.id)])!).y).toBe(200);
    setLabelSide([get(shape.id)], 'bottom', 'side');
    const under = get(label.id).y + get(label.id).height;
    expect(arrow('bottom').y).toBeCloseTo(under + 25);
    expect(arrow('top').y).toBe(75);
    expect(rotationHandleCenter(selectionFrame([get(shape.id)])!).y).toBe(80);
    // …which the pointer can get to without leaving the shape
    const near = (y: number) =>
      findNearbyShapeForAnchors(140, y, [...store().elements.values()], new Set(), 30)?.id;
    expect([under - 5, under + 25].map(near)).toEqual([shape.id, shape.id]);
    expect(near(under + 40)).toBeUndefined();
    setLabelSide([get(shape.id)], 'left', 'side');
    expect(arrow('left').x).toBeCloseTo(get(label.id).x - 25);
  });

  it('isn’t for a note, a table or a nested system', () => {
    const note = box({ stencil: 'sticky-note' });
    const portal = { ...box(), type: 'portal' } as MavisElement;
    expect([note, portal].map(canLabelBeside)).toEqual([false, false]);
    setLabelSide([note], 'bottom', 'side');
    expect(get(note.id).labelSide).toBeUndefined();
    const [a, b] = [box(), box({ labelSide: 'bottom' })];
    expect(commonLabelSide([a])).toBeNull();
    expect(commonLabelSide([b])).toBe('bottom');
    expect(commonLabelSide([a, b])).toBeUndefined();
  });
});
