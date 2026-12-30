import { describe, it, expect, beforeEach } from 'vitest';
import type { LinearElement, MavisElement, RectangleElement, TextElement } from '@mavisdraw/types';
import { portalContents } from '@mavisdraw/export/portal-contents';
import { useElementsStore } from '../stores/elementsStore';
import { useSelectionStore } from '../stores/selectionStore';
import { useStylePrefs } from '../stores/stylePrefsStore';
import { labelledShapeMinHeight, noteFontSize, sizeToFitLabel } from '../stores/elementBindings';
import { addNoteBeside, isNote, newNote } from '../editor/notes';
import { applyStyle, fillChange } from '../editor/styleChanges';
import { tidyUpDiagram } from '../layout/autoLayout';
import { recolourFor } from '../editor/patternStyle';
import { addConnectedShape, copyStyle, pasteStyle } from '../editor/actions';

const D = 'd';
const store = () => useElementsStore.getState();
const live = () => Array.from(store().elements.values()).filter((el) => !el.isDeleted);

beforeEach(() => {
  useElementsStore.setState({ elements: new Map(), history: [], historyIndex: -1 });
  useSelectionStore.getState().clearSelection();
  useStylePrefs.getState().reset();
});

function note(text = '', x = 0, y = 0) {
  const el = newNote(D, x, y);
  store().addElement(el);
  const label = store().createBoundText(el.id, text);
  return { id: el.id, label: () => store().elements.get(label.id) as TextElement };
}

const LONG =
  'Who owns the queue when both teams deploy on the same day and the schema changed? '.repeat(2);

describe('a sticky note', () => {
  it('is paper: yellow, no outline, whatever the last shape looked like', () => {
    useStylePrefs.getState().remember({ strokeWidth: 6, fillStyle: 'hachure', opacity: 30 });
    expect(newNote(D, 0, 0)).toMatchObject({
      stencil: 'sticky-note',
      backgroundColor: '#ffec99',
      fillStyle: 'solid',
      strokeWidth: 0,
      opacity: 100,
    });
  });

  it('writes smaller the more there is to say, and larger on a bigger note', () => {
    const { id, label } = note('Hi');
    const large = label().fontSize;
    store().updateElement(label().id, { text: LONG } as Partial<MavisElement>);
    const small = label().fontSize;
    expect(small).toBeLessThan(large);
    store().updateElement(id, { width: 400, height: 400 });
    expect(label().fontSize).toBeGreaterThan(small);
    // Typing less again brings the size back up
    store().updateElement(label().id, { text: 'Hi' } as Partial<MavisElement>);
    expect(label().fontSize).toBeGreaterThan(large);
  });

  it('is only made taller when its words don’t fit at their smallest', () => {
    const { id, label } = note(LONG);
    const el = store().elements.get(id)!;
    expect(sizeToFitLabel(el, label()).height).toBe(el.height);
    const essay = { ...label(), text: LONG.repeat(6) };
    expect(noteFontSize(el, essay)).toBe(10);
    expect(sizeToFitLabel(el, essay).height).toBeGreaterThan(el.height);
    // And can be made smaller than its words would need at the size they are now
    expect(labelledShapeMinHeight(el, 160, { ...label(), text: 'Hello' })).toBeLessThan(60);
  });

  it('is followed by another beside it, clear of what’s there, not joined to it', () => {
    const first = note('One');
    const second = addNoteBeside(first.id)!;
    expect(store().elements.get(second)).toMatchObject({ x: 180, y: 0, stencil: 'sticky-note' });
    // From the first again: past the second
    const third = addNoteBeside(first.id)!;
    expect(store().elements.get(third)).toMatchObject({ x: 360, y: 0 });
    // Ctrl/Cmd+arrow does the same from a note
    useSelectionStore.getState().select(first.id);
    expect(addConnectedShape({ x: 0, y: 1 })).toBe(true);
    expect(live().filter(isNote)).toHaveLength(4);
    expect(live().some((el) => el.type === 'arrow')).toBe(false);
  });

  it('is taken back whole, with nothing left to redo', () => {
    const first = note('One');
    const mark = store().markHistory();
    const second = addNoteBeside(first.id)!;
    store().addElement({ ...first.label(), id: 'words', containerId: second } as MavisElement);
    store().takeBackTo(mark);
    expect(store().elements.has(second) && !store().elements.get(second)!.isDeleted).toBe(false);
    expect(live().filter(isNote)).toHaveLength(1);
    expect(store().canRedo()).toBe(false);
    // What came before is still there to undo
    store().undo();
    expect(
      live().filter(isNote).length + live().filter((e) => e.type === 'text').length,
    ).toBeLessThan(2);
  });

  it('keeps its colour for the next note, not the next shape', () => {
    const { id } = note();
    const { changesFor, remembered } = fillChange('#fcc2d7');
    applyStyle([store().elements.get(id)!], changesFor, remembered, 'k');
    expect(newNote(D, 0, 0).backgroundColor).toBe('#fcc2d7');
    expect(store().createElement('rectangle', D, 0, 0, 10, 10).backgroundColor).toBe('transparent');
  });

  it('turned into a shape, gets an outline and that shape’s colours', () => {
    const el = newNote(D, 0, 0);
    expect(recolourFor(el, { stencil: 'topic' })).toMatchObject({
      strokeColor: '#f08c00',
      strokeWidth: 1.5,
    });
    expect(recolourFor(el, { type: 'rectangle' })).toMatchObject({
      backgroundColor: 'transparent',
      strokeWidth: 2,
    });
  });

  it('gives and takes a colour with copied styles, never its missing outline', () => {
    const { id } = note();
    const box = store().createElement('rectangle', D, 300, 0, 100, 60) as RectangleElement;
    store().addElement({ ...box, strokeWidth: 4, backgroundColor: '#a5d8ff', fillStyle: 'solid' });
    useSelectionStore.getState().select(id);
    copyStyle();
    useSelectionStore.getState().select(box.id);
    pasteStyle();
    expect(store().elements.get(box.id)).toMatchObject({
      strokeWidth: 4,
      backgroundColor: '#ffec99',
    });
    store().updateElement(box.id, { backgroundColor: '#a5d8ff' });
    copyStyle();
    useSelectionStore.getState().select(id);
    pasteStyle();
    expect(store().elements.get(id)).toMatchObject({ strokeWidth: 0, backgroundColor: '#a5d8ff' });
  });

  it('isn’t listed as something a nested system holds', () => {
    note('Remember the cache');
    expect(portalContents(store().elements, D)).toEqual([]);
  });

  it('is left out of a tidy up unless joined to something, and moved clear of it', async () => {
    const box = (x: number, y: number) => {
      const el = store().createElement('rectangle', D, x, y, 160, 80);
      store().addElement(el);
      return el.id;
    };
    const a = box(0, 0);
    const b = box(10, 10);
    const arrow = store().createElement('arrow', D, 0, 0, 10, 10) as LinearElement;
    store().addElement({
      ...arrow,
      startBinding: { elementId: a, gap: 5 },
      endBinding: { elementId: b, gap: 5 },
    });
    const covered = note('In the way', 20, 0).id;
    const away = note('Fine here', 2000, 2000).id;
    expect(await tidyUpDiagram(D)).toBe(true);
    const at = (id: string) => store().elements.get(id)!;
    expect(at(away)).toMatchObject({ x: 2000, y: 2000 });
    // Below the shapes (and the note that stays)
    expect(at(covered).y).toBeGreaterThan(at(a).y + at(a).height);
    expect(at(covered).x).toBe(Math.min(at(a).x, at(b).x));
  });
});
