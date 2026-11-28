import { describe, it, expect, beforeEach } from 'vitest';
import type { LinearElement, MavisElement } from '@mavisdraw/types';
import { useElementsStore } from '../stores/elementsStore';
import { arrangeUnits, distributeOffsets } from '../editor/arrange';

const D = 'diagram-1';
const store = () => useElementsStore.getState();
const get = (id: string) => store().elements.get(id)!;

function addRect(x: number, y: number, width = 100, height = 60): MavisElement {
  const el = store().createElement('rectangle', D, x, y, width, height);
  store().addElement(el);
  return el;
}

beforeEach(() => {
  useElementsStore.setState({
    elements: new Map(),
    history: [],
    historyIndex: -1,
    clipboard: null,
  });
});

describe('aligning', () => {
  it('moves a whole selected group as one, keeping its layout', () => {
    const a = addRect(0, 0);
    const b = addRect(200, 100);
    store().groupElements([a.id, b.id]);
    const c = addRect(500, 300);
    store().alignElements([a.id, b.id, c.id], 'top');
    // The group's top (0) is the topmost: c moves up, the group stays
    expect(get(c.id).y).toBe(0);
    expect(get(a.id).y).toBe(0);
    expect(get(b.id).y).toBe(100);

    store().alignElements([a.id, b.id, c.id], 'right');
    // The group's right edge is 300, c's is 600: the group moves 300, together
    expect(get(a.id).x).toBe(300);
    expect(get(b.id).x).toBe(500);
    expect(get(c.id).x).toBe(500);
  });

  it('lines up members of a group when only some of it is selected', () => {
    const a = addRect(0, 0);
    const b = addRect(200, 100);
    store().groupElements([a.id, b.id]);
    expect(arrangeUnits(store().elements, [a.id, b.id]).length).toBe(1);
    expect(arrangeUnits(store().elements, [a.id]).length).toBe(1);
    const c = addRect(0, 400);
    store().alignElements([b.id, c.id], 'left');
    expect(get(b.id).x).toBe(0);
    expect(get(a.id).x).toBe(0);
  });

  it('uses how a turned shape looks, not its unturned box', () => {
    const turned = addRect(0, 0, 100, 60);
    store().updateElement(turned.id, { angle: Math.PI / 2 });
    // Turned a quarter, it's drawn 60 wide and 100 tall about (50, 30): x 20..80
    const other = addRect(200, 0);
    store().alignElements([turned.id, other.id], 'left');
    expect(get(other.id).x).toBeCloseTo(20);
    expect(get(turned.id).x).toBeCloseTo(0);
  });

  it("doesn't move connectors or labels on their own; they follow their shapes", () => {
    const a = addRect(0, 0);
    const b = addRect(300, 200);
    const label = store().createBoundText(b.id, 'API');
    const arrow = store().createElement('arrow', D, 100, 30, 200, 200);
    store().addElement(arrow);
    store().bindArrow(arrow.id, 'start', a.id, 0);
    store().bindArrow(arrow.id, 'end', b.id, 0);
    const units = arrangeUnits(store().elements, [a.id, b.id, arrow.id, label.id]);
    expect(units.map((u) => u.ids)).toEqual([[a.id], [b.id]]);

    const labelBefore = get(label.id);
    store().alignElements([a.id, b.id, arrow.id, label.id], 'top');
    expect(get(b.id).y).toBe(0);
    // The label rode along with its shape
    expect(get(label.id).y).toBeCloseTo(labelBefore.y - 200);
    // The connector's end is still on the shape it's bound to
    const moved = get(arrow.id) as LinearElement;
    const [, lastY] = moved.points[moved.points.length - 1];
    expect(moved.y + lastY).toBeLessThanOrEqual(60 + 1);
  });

  it('is one undo step, and skips locked shapes', () => {
    const a = addRect(0, 0);
    const b = addRect(300, 200);
    const locked = addRect(600, 400);
    store().setElementsLocked([locked.id], true);
    store().alignElements([a.id, b.id, locked.id], 'top');
    expect(get(b.id).y).toBe(0);
    expect(get(locked.id).y).toBe(400);
    store().undo();
    expect(get(b.id).y).toBe(200);
  });
});

describe('spacing evenly', () => {
  it('leaves equal gaps between units, the outer two staying put', () => {
    const a = addRect(0, 0, 100, 60);
    const b = addRect(130, 0, 40, 60);
    const c = addRect(400, 0, 100, 60);
    store().distributeElements([c.id, a.id, b.id], 'horizontal');
    // Span 0..500 holds 240 of shapes: two gaps of 130
    expect(get(a.id).x).toBe(0);
    expect(get(b.id).x).toBe(230);
    expect(get(c.id).x).toBe(400);
  });

  it('needs three units, and moves nothing with fewer', () => {
    const a = addRect(0, 0);
    const b = addRect(500, 0);
    store().distributeElements([a.id, b.id], 'horizontal');
    expect(get(b.id).x).toBe(500);
    expect(distributeOffsets(arrangeUnits(store().elements, [a.id, b.id]), 'horizontal')).toEqual([
      { dx: 0, dy: 0 },
      { dx: 0, dy: 0 },
    ]);
  });
});
