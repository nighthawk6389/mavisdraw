import { beforeEach, describe, expect, it } from 'vitest';
import type { Arrowhead, LinearElement, MavisElement } from '@mavisdraw/types';
import { useElementsStore } from '../stores/elementsStore';

/** Connectors stay on what they join. */

const store = () => useElementsStore.getState();
const shape = (id: string, x: number, y: number, width = 140, height = 70): MavisElement => ({
  ...store().createElement('rectangle', 'd', x, y, width, height),
  id,
});
/** Joined, as its own ends say: neither shape has it on its list. */
const arrow = (id: string, from: string, to: string): LinearElement =>
  ({
    ...store().createElement('arrow', 'd', 0, 0, 10, 10),
    id,
    startBinding: { elementId: from, gap: 0 },
    endBinding: { elementId: to, gap: 0 },
    endArrowhead: 'arrow' as Arrowhead,
  }) as LinearElement;
const get = <T extends MavisElement>(id: string) => store().elements.get(id) as T;
const endsOf = (id: string) => {
  const { x, y, points } = get<LinearElement>(id);
  return [points[0], points[points.length - 1]].map(([dx, dy]) => [x + dx, y + dy]);
};

beforeEach(() => store().setElements([]));

describe('a connector its shape has no note of', () => {
  beforeEach(() => {
    store().setElements([shape('a', 0, 0), shape('b', 400, 0), arrow('e', 'a', 'b')]);
  });

  it('comes along when the shape moves', () => {
    store().updateElements([{ id: 'b', changes: { y: 300 } }]);
    const [[sx, sy], [ex, ey]] = endsOf('e');
    expect(sx).toBeGreaterThan(70);
    expect(sx).toBeLessThanOrEqual(141);
    expect(sy).toBeLessThanOrEqual(71);
    expect(ex).toBeGreaterThanOrEqual(399);
    expect(ey).toBeGreaterThanOrEqual(299);
  });

  it('goes when the shape is deleted, and comes back with undo', () => {
    store().pushHistory();
    store().deleteElements(['b']);
    expect(get('e').isDeleted).toBe(true);
    store().undo();
    expect(get('e').isDeleted).toBe(false);
  });
});
