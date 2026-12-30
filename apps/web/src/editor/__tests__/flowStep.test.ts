import { beforeEach, describe, expect, it } from 'vitest';
import type { FrameElement, LinearElement, MavisElement } from '@mavisdraw/types';
import { useElementsStore } from '../../stores/elementsStore';
import { useSelectionStore } from '../../stores/selectionStore';
import { addStep, flowUnder, insertStep } from '../flowStep';

/** A shape put on a connector becomes a step of its flow. */

const store = () => useElementsStore.getState();
const el = (id: string) => store().elements.get(id)!;
const live = () => Array.from(store().elements.values()).filter((e) => !e.isDeleted);
const lines = () => live().filter((e) => e.type === 'arrow') as LinearElement[];

function box(id: string, x: number, y = 100, over: Partial<MavisElement> = {}): string {
  const made = store().createElement('rectangle', 'd', x, y, 160, 80);
  store().addElement({ ...made, id, ...over } as MavisElement);
  return id;
}
function join(id: string, from: string, to: string, over: Partial<LinearElement> = {}): string {
  const made = store().createElement('arrow', 'd', 0, 0, 1, 1) as LinearElement;
  const points: [number, number][] = [
    [0, 0],
    [1, 1],
  ];
  store().addElement({ ...made, id, points, routingMode: 'straight', ...over } as MavisElement);
  store().bindArrow(id, 'start', from, 4);
  store().bindArrow(id, 'end', to, 4);
  return id;
}
/** Every connector as "from → to". */
const flow = () =>
  lines()
    .map((a) => `${a.startBinding?.elementId} → ${a.endBinding?.elementId}`)
    .sort();

beforeEach(() => {
  useElementsStore.setState({ elements: new Map(), history: [], historyIndex: -1 });
});

describe('flowUnder', () => {
  it('finds the connector running through a shape’s middle, and no other', () => {
    box('a', 0);
    box('b', 600);
    join('c', 'a', 'b');
    box('s', 300, 110);
    const at = (over: Partial<MavisElement>) =>
      flowUnder({ ...el('s'), ...over } as MavisElement, store().elements)?.id;
    expect(at({})).toBe('c');
    // Its edge only touches the line
    expect(at({ y: 130 })).toBeUndefined();
    expect(at({ y: 300 })).toBeUndefined();
    // A box drawn around them all, a note stuck on it, a locked one
    expect(at({ x: -50, y: 40, width: 900, height: 200 })).toBeUndefined();
    expect(at({ stencil: 'sticky-note' } as Partial<MavisElement>)).toBeUndefined();
    expect(at({ isLocked: true })).toBeUndefined();
  });

  it('leaves alone a connector that is loose at an end, and a shape that’s connected already', () => {
    box('a', 0);
    box('b', 600);
    join('c', 'a', 'b');
    box('s', 300);
    box('z', 300, 500);
    join('other', 's', 'z');
    expect(flowUnder(el('s'), store().elements)).toBeNull();
    store().unbindArrow('c', 'end');
    box('t', 300);
    expect(flowUnder(el('t'), store().elements)).toBeNull();
  });

  it('finds an elbow connector that would go around the shape', () => {
    box('a', 0);
    box('b', 600);
    join('c', 'a', 'b', { routingMode: 'elbow' });
    box('s', 300);
    expect(flowUnder(el('s'), store().elements)?.id).toBe('c');
  });
});

describe('insertStep', () => {
  it('splits the connector: its words stay with the first half, its look goes on', () => {
    box('a', 0);
    box('b', 600);
    join('c', 'a', 'b', { strokeColor: '#c92a2a', strokeStyle: 'dashed', link: 'https://x.dev' });
    store().createBoundText('c', 'yes');
    box('s', 300, 108);
    expect(insertStep('s')).toBe(true);
    expect(flow()).toEqual(['a → s', 's → b']);
    const onward = lines().find((l) => l.id !== 'c')!;
    expect(onward).toMatchObject({ strokeColor: '#c92a2a', strokeStyle: 'dashed' });
    expect(onward.link).toBeUndefined();
    expect(onward.boundElements).toEqual([]);
    expect(el('c').boundElements).toHaveLength(1);
    // Right on the line, the rest where it was
    expect(el('s')).toMatchObject({ x: 300, y: 100 });
    expect(el('b').x).toBe(600);
  });

  it('is undone with what put the shape there, and redone', () => {
    box('a', 0);
    box('b', 240);
    join('c', 'a', 'b');
    const s = store().createElement('rectangle', 'd', 120, 100, 160, 80);
    store().addElement({ ...s, id: 's' } as MavisElement);
    insertStep('s');
    expect(el('b').x).toBe(480);
    store().undo();
    expect(flow()).toEqual(['a → b']);
    expect(el('b').x).toBe(240);
    expect(
      live()
        .map((e) => e.id)
        .sort(),
    ).toEqual(['a', 'b', 'c']);
    store().redo();
    expect(flow()).toEqual(['a → s', 's → b']);
  });

  it('makes room: what comes after moves along, in its rows and columns', () => {
    box('a', 0);
    box('b', 240);
    box('after', 480);
    box('below', 240, 300);
    box('back', 0, 300);
    box('apart', 480, 700);
    join('c', 'a', 'b');
    join('d', 'b', 'after');
    join('e', 'a', 'below');
    join('f', 'a', 'back');
    box('s', 120);
    insertStep('s');
    // An even flow stays even: 80 between each two
    expect(['a', 's', 'b', 'after'].map((id) => el(id).x)).toEqual([0, 240, 480, 720]);
    // In line with b, so it goes along; what isn't past it, or joined to it, stays
    expect(['below', 'back', 'apart'].map((id) => el(id).x)).toEqual([480, 0, 480]);
  });

  it('…downwards, and leftwards, all the same', () => {
    box('a', 100, 0);
    box('b', 100, 140);
    join('c', 'a', 'b');
    box('s', 110, 70);
    insertStep('s');
    expect(el('s')).toMatchObject({ x: 100, y: 140 });
    expect(el('b').y).toBe(280);

    box('p', 1000, 600);
    box('q', 760, 600);
    join('r', 'p', 'q');
    box('t', 880, 600);
    insertStep('t');
    expect([el('t').x, el('q').x]).toEqual([760, 520]);
  });

  it('a frame around the flow grows with it; one further on goes along whole', () => {
    box('a', 0);
    box('b', 240);
    box('z', 600);
    const frame = (id: string, x: number, width: number) => {
      const made = store().createElement('frame', 'd', x, 40, width, 200);
      store().addElement({ ...made, id } as FrameElement);
    };
    frame('around', -40, 480);
    frame('later', 560, 240);
    box('loose', 620, 190, { width: 40, height: 20 });
    join('c', 'a', 'b');
    join('d', 'b', 'z');
    box('s', 120);
    insertStep('s');
    expect(el('around')).toMatchObject({ x: -40, width: 720 });
    expect(el('later')).toMatchObject({ x: 800, width: 240 });
    expect([el('z').x, el('loose').x]).toEqual([840, 860]);
  });

  it('keeps where the connector was attached to the shape after it', () => {
    box('a', 0);
    box('b', 600);
    join('c', 'a', 'b');
    store().bindArrow('c', 'end', 'b', 0, [0.5, 0], true);
    box('s', 300, 60);
    insertStep('s', 'c');
    const onward = lines().find((l) => l.id !== 'c')!;
    expect(onward.endBinding).toMatchObject({ elementId: 'b', anchor: [0.5, 0], fixed: true });
    expect(el('c')).toMatchObject({ endBinding: { elementId: 's' } });
  });
});

describe('addStep', () => {
  it('puts a box like its neighbours in the middle, ready to type in, undone at once', () => {
    box('a', 0, 100, { backgroundColor: '#d0ebff' });
    box('b', 240);
    join('c', 'a', 'b');
    expect(addStep('c')).toBe(true);
    const made = useSelectionStore.getState().made!;
    expect(el(made)).toMatchObject({ x: 240, y: 100, width: 160, backgroundColor: '#d0ebff' });
    expect(flow()).toEqual([`a → ${made}`, `${made} → b`].sort());
    store().undo();
    expect(flow()).toEqual(['a → b']);
    expect(el('b').x).toBe(240);
    store().unbindArrow('c', 'end');
    expect(addStep('c')).toBe(false);
  });
});
