import { beforeEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import type { LinearElement, MavisElement, TextElement } from '@mavisdraw/types';
import { readElement, writeElement } from '../collab/ydocElements';
import { sameElementContent } from '../stores/history';
import { applyRemoteChanges, useElementsStore } from '../stores/elementsStore';
import { withoutOrphans } from '../stores/orphans';

/** Two people at one map: one takes away a shape as the other writes in it or joins it. */

type Elements = Map<string, MavisElement>;
const store = () => useElementsStore.getState();
const get = (id: string) => store().elements.get(id)!;
const isLive = (id: string) => !!get(id) && !get(id).isDeleted;

function addBox(id: string, x: number): void {
  store().pushHistory();
  store().addElement({ ...store().createElement('rectangle', 'd', x, 0, 120, 60), id });
}
/** An arrow from one to the other, with words on it. */
function join(from: string, to: string): [string, string] {
  const arrow = { ...store().createElement('arrow', 'd', 0, 0, 10, 10), id: `${from}-${to}` };
  store().pushHistory();
  store().addElement(arrow);
  store().bindArrow(arrow.id, 'start', from, 4);
  store().bindArrow(arrow.id, 'end', to, 4);
  return [arrow.id, store().createBoundText(arrow.id, 'calls').id];
}

beforeEach(() => {
  useElementsStore.setState({ elements: new Map(), history: [], historyIndex: -1 });
});

describe('undoing a shape a teammate has built on', () => {
  it('takes their words and arrows away with it, and redo brings all of it back', () => {
    addBox('b', 400);
    addBox('a', 0);
    let made: string[] = [];
    applyRemoteChanges(() => {
      made = [store().createBoundText('a', 'Payments').id, ...join('a', 'b')];
      store().updateElement('a', { strokeColor: '#e03131' });
    });
    const before = store().elements;
    store().undo();
    expect(['a', ...made].filter(isLive)).toEqual([]);
    expect(isLive('b')).toBe(true);
    expect(get('b').boundElements).toEqual([]);
    store().redo();
    for (const [id, el] of before) {
      expect({ id, same: sameElementContent(get(id), el) }).toEqual({ id, same: true });
    }
    // …and again
    store().undo();
    expect(['a', ...made].filter(isLive)).toEqual([]);
  });

  it('leaves a locked arrow where it is, on nothing', () => {
    addBox('b', 400);
    addBox('a', 0);
    let arrow = '';
    applyRemoteChanges(() => {
      [arrow] = join('a', 'b');
      store().updateElement(arrow, { isLocked: true });
    });
    store().undo();
    expect(isLive(arrow)).toBe(true);
    const { startBinding, endBinding } = get(arrow) as LinearElement;
    expect([startBinding, endBinding?.elementId]).toEqual([null, 'b']);
  });

  it('brings an arrow back without the shape a teammate has deleted since', () => {
    addBox('a', 0);
    addBox('b', 400);
    const [arrow] = join('a', 'b');
    store().pushHistory();
    store().deleteElements([arrow]);
    applyRemoteChanges(() => store().deleteElements(['b']));
    store().undo();
    expect(isLive(arrow)).toBe(true);
    const { startBinding, endBinding } = get(arrow) as LinearElement;
    expect([startBinding?.elementId, endBinding]).toEqual(['a', null]);
  });
});

/** Both of these done at once by two people, and the map each of them has after. */
function atOnce(ana: () => void, ben: () => void): Elements[] {
  const start = store().elements;
  const docs = [new Y.Doc(), new Y.Doc()];
  for (const el of start.values()) writeElement(docs[0].getMap('elements'), el);
  Y.applyUpdate(docs[1], Y.encodeStateAsUpdate(docs[0]));
  const changed = [ana, ben].map((change, i) => {
    useElementsStore.setState({ elements: start, history: [], historyIndex: -1 });
    change();
    const ids = Array.from(store().elements.keys()).filter((id) => get(id) !== start.get(id));
    docs[i].transact(() => {
      for (const id of ids) writeElement(docs[i].getMap('elements'), get(id));
    });
    return new Set(ids);
  });
  Y.applyUpdate(docs[1], Y.encodeStateAsUpdate(docs[0]));
  Y.applyUpdate(docs[0], Y.encodeStateAsUpdate(docs[1]));
  return docs.map((doc, i) => {
    const merged: Elements = new Map();
    doc.getMap('elements').forEach((value, id) => merged.set(id, readElement(value)!));
    // (What the other changed is what came in)
    withoutOrphans(merged, changed[1 - i]);
    return merged;
  });
}
const words = (elements: Elements) =>
  Array.from(elements.values()).flatMap((el) =>
    el.type === 'text' && !el.isDeleted ? [(el as TextElement).text] : [],
  );

describe('two people at the same moment', () => {
  it('one deletes a shape, the other writes in it: neither is left', () => {
    addBox('a', 0);
    const maps = atOnce(
      () => store().deleteElements(['a']),
      () => void store().createBoundText('a', 'Payments'),
    );
    expect(maps.map(words)).toEqual([[], []]);
  });

  it('one deletes a shape, the other joins an arrow to it: the arrow stays, let go', () => {
    addBox('a', 0);
    addBox('b', 400);
    for (const map of atOnce(
      () => store().deleteElements(['b']),
      () => void join('a', 'b'),
    )) {
      const arrow = map.get('a-b') as LinearElement;
      expect(arrow.isDeleted).toBe(false);
      expect([arrow.startBinding?.elementId, arrow.endBinding]).toEqual(['a', null]);
      expect(words(map)).toEqual(['calls']);
    }
  });

  it('both write in the same empty shape: it has one label, the same for both', () => {
    addBox('a', 0);
    const [hers, his] = atOnce(
      () => void store().createBoundText('a', 'Payments'),
      () => void store().createBoundText('a', 'Billing'),
    ).map(words);
    expect(hers).toHaveLength(1);
    expect(his).toEqual(hers);
  });
});
