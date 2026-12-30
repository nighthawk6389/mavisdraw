import { beforeEach, describe, expect, it } from 'vitest';
import type { Arrowhead, LinearElement, MavisElement, TextElement } from '@mavisdraw/types';
import { findBindingTarget } from '../components/canvas/HitTesting';
import { endTargetAt } from '../components/canvas/connectorEnds';
import { tidyUpDiagram } from '../layout/autoLayout';
import { useElementsStore } from '../stores/elementsStore';

/** Connectors stay on what they join: shapes, and words on their own. */

const store = () => useElementsStore.getState();
const shape = (id: string, x: number, y: number, width = 140, height = 70): MavisElement => ({
  ...store().createElement('rectangle', 'd', x, y, width, height),
  id,
});
const words = (id: string, x: number, y: number, text: string, width = 120): TextElement =>
  ({ ...store().createElement('text', 'd', x, y, width, 25), id, text }) as TextElement;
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

describe('words on their own', () => {
  it('hold a connector put on them, or right beside them', () => {
    const els = [shape('a', 0, 0), words('t', 300, 20, 'Everyone')];
    expect(findBindingTarget(360, 30, els)?.element.id).toBe('t');
    expect(findBindingTarget(360, 52, els)?.element.id).toBe('t');
    expect(findBindingTarget(360, 64, els)).toBeNull();
    // It stops short of the letters
    expect(endTargetAt({ x: 360, y: 30 }, els, new Set(), 1)?.gap).toBeGreaterThan(0);
  });

  it('leave it to the shape they’re written on, or that’s as near', () => {
    const els = [shape('a', 0, 0, 300, 200), words('on', 80, 80, 'On it'), words('by', 90, 208, 'By it')]; // prettier-ignore
    expect(findBindingTarget(120, 90, els)?.element.id).toBe('a');
    expect(findBindingTarget(120, 204, els)?.element.id).toBe('a');
    expect(findBindingTarget(120, 220, els)?.element.id).toBe('by');
  });

  it('aren’t a label', () => {
    const label = { ...words('l', 300, 20, 'yes'), containerId: 'e' } as MavisElement;
    expect(findBindingTarget(360, 30, [label])).toBeNull();
  });

  it('bring it along when they move or grow', () => {
    store().setElements([shape('a', 0, 0), words('t', 300, 20, 'Everyone'), arrow('e', 't', 'a')]);
    store().updateElements([{ id: 't', changes: { x: 300, y: 320 } }]);
    const [[, y]] = endsOf('e');
    expect(y).toBeGreaterThanOrEqual(318);
    expect(y).toBeLessThanOrEqual(320);
    store().updateElement('t', { width: 420 });
    const [[x]] = endsOf('e');
    // (From its middle toward the shape: further along than it was)
    expect(x).toBeGreaterThan(420);
  });

  it('are laid out with what they’re joined to; others stay where they are', async () => {
    store().setElements([
      shape('a', 0, 0),
      shape('b', 10, 10),
      words('t', 20, 20, 'Everyone'),
      words('aside', 900, 900, 'Draft'),
      arrow('e', 't', 'a'),
      arrow('f', 'a', 'b'),
    ]);
    await tidyUpDiagram('d');
    const [t, a, b] = ['t', 'a', 'b'].map((id) => get(id));
    expect(t.x + t.width).toBeLessThan(a.x);
    expect(a.x + a.width).toBeLessThan(b.x);
    expect(get('aside')).toMatchObject({ x: 900, y: 900 });
  });
});
