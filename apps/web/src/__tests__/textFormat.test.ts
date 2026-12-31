import { beforeEach, describe, expect, it } from 'vitest';
import type { MavisElement, PortalElement, TextElement } from '@mavisdraw/types';
import * as actions from '../editor/actions';
import {
  applyFont,
  commonFormat,
  highlightTexts,
  inkChange,
  isBlank,
  setAutoWidth,
  textsOf,
  toggleFormat,
  toggleListFormat,
} from '../editor/textFormat';
import { readRuns } from '../editor/richTextField';
import { useDiagramStore } from '../stores/diagramStore';
import { useElementsStore } from '../stores/elementsStore';
import { useSelectionStore } from '../stores/selectionStore';

const store = () => useElementsStore.getState();
const get = (id: string) => store().elements.get(id)!;
const text = (id: string) => get(id) as TextElement;
let D = '';

/** A box with a label in it. */
function labelled(words: string, extra: Partial<TextElement> = {}) {
  const box = store().createElement('rectangle', D, 0, 0, 120, 60);
  const label = {
    ...store().createElement('text', D, 0, 0, 100, 25),
    text: words,
    containerId: box.id,
    ...extra,
  } as TextElement;
  store().addElement({ ...box, boundElements: [{ id: label.id, type: 'text' }] } as MavisElement);
  store().addElement(label);
  return { box: box.id, label: label.id };
}

beforeEach(() => {
  useElementsStore.setState({ elements: new Map(), history: [], historyIndex: -1 });
  useSelectionStore.getState().clearSelection();
  D = useDiagramStore.getState().activeDiagramId;
});

describe('formatting what is selected', () => {
  it('makes all of it bold, then none of it, one undo step each', () => {
    const a = labelled('Orders', { runs: [{ text: 'Orders', bold: true }] });
    const b = labelled('Payments');
    useSelectionStore.getState().selectMultiple([a.box, b.box]);
    toggleFormat('bold');
    expect(commonFormat([text(a.label), text(b.label)]).bold).toBe(true);
    toggleFormat('bold');
    expect(text(a.label).runs).toBeUndefined();
    store().undo();
    expect(text(b.label).runs).toEqual([{ text: 'Payments', bold: true }]);
    store().undo();
    expect(text(b.label).runs).toBeUndefined();
    expect(text(a.label).runs).toEqual([{ text: 'Orders', bold: true }]);
  });

  it('makes lists, and gives a shape the room they need', () => {
    const a = labelled('takes payments\nships the orders\nsends receipts\nkeeps the books');
    const before = get(a.box).height;
    useSelectionStore.getState().select(a.box);
    toggleListFormat('number');
    expect(text(a.label).text.split('\n')[3]).toBe('4. keeps the books');
    expect(get(a.box).height).toBeGreaterThan(before);
    store().undo();
    expect(get(a.box).height).toBe(before);
    expect(text(a.label).text).not.toContain('4.');
  });

  it('leaves locked text alone', () => {
    const a = labelled('Orders', { isLocked: true });
    useSelectionStore.getState().select(a.box);
    expect(toggleFormat('italic')).toBe(false);
    expect(text(a.label).runs).toBeUndefined();
  });

  it('fits free text to a larger font', () => {
    const el = { ...store().createElement('text', D, 0, 0, 60, 25), text: 'Orders' } as TextElement;
    store().addElement(el);
    applyFont([el], { fontSize: 40 }, 'size');
    expect(text(el.id).height).toBeCloseTo(40 * el.lineHeight);
  });

  it('goes along when a style is copied', () => {
    const a = labelled('Orders', { runs: [{ text: 'Orders', italic: true }] });
    const b = labelled('Payments');
    useSelectionStore.getState().select(a.box);
    actions.copyStyle();
    useSelectionStore.getState().select(b.box);
    actions.pasteStyle();
    expect(text(b.label).runs).toEqual([{ text: 'Payments', italic: true }]);
  });

  it('goes for the names of nested systems and frames, but no lists do', () => {
    const portal = store().createElement('portal', D, 0, 0, 200, 120);
    const frame = store().createElement('frame', D, 300, 0, 400, 300);
    store().addElement({ ...portal, label: 'Billing' } as MavisElement);
    store().addElement({ ...frame, name: 'Team A' } as MavisElement);
    const runs = () => [portal.id, frame.id].map((id) => (get(id) as PortalElement).runs);
    useSelectionStore.getState().selectAll([portal.id, frame.id]);
    // A card's title is in bold already, a frame's name isn't: all of it first
    toggleFormat('bold');
    expect(runs()).toEqual([undefined, [{ text: 'Team A', bold: true }]]);
    toggleFormat('bold');
    expect(runs()).toEqual([[{ text: 'Billing', bold: false }], undefined]);
    expect(toggleListFormat('bullet')).toBe(false);
    expect(get(portal.id)).toMatchObject({ label: 'Billing', height: 120 });
    store().undo();
    expect(runs()).toEqual([undefined, [{ text: 'Team A', bold: true }]]);
  });

  it('is copied from a name and to one, whose title stays in bold', () => {
    const portal = store().createElement('portal', D, 0, 0, 200, 120);
    store().addElement({
      ...portal,
      label: 'Billing',
      runs: [{ text: 'Billing', italic: true }],
    } as MavisElement);
    const b = labelled('Payments');
    useSelectionStore.getState().select(portal.id);
    actions.copyStyle();
    useSelectionStore.getState().select(b.box);
    actions.pasteStyle();
    expect(text(b.label).runs).toEqual([{ text: 'Payments', italic: true }]);

    toggleFormat('underline', [text(b.label)]);
    actions.copyStyle();
    useSelectionStore.getState().select(portal.id);
    actions.pasteStyle();
    expect((get(portal.id) as PortalElement).runs).toEqual([
      { text: 'Billing', italic: true, underline: true },
    ]);
  });

  it('takes markers with nothing after them for no text', () => {
    expect(isBlank('• \n   1. ')).toBe(true);
    expect(isBlank('• a')).toBe(false);
  });
});

describe('colours and widths', () => {
  const runs = [{ text: 'pay ' }, { text: 'now', color: '#e03131' }];

  it('a marker pen goes over all of a text, beside its words’ colours', () => {
    const { label } = labelled('pay now', { runs });
    expect(highlightTexts('#ffec99', [text(label)])).toBe(true);
    expect(text(label).runs).toEqual([
      { text: 'pay ', highlight: '#ffec99' },
      { text: 'now', color: '#e03131', highlight: '#ffec99' },
    ]);
    expect(commonFormat([text(label)]).highlight).toBe('#ffec99');
    highlightTexts(null, [text(label)]);
    expect(text(label).runs).toEqual(runs);
    expect(commonFormat([text(label)]).highlight).toBeNull();
  });

  it('a colour for the whole text is every word’s; a shape only takes its outline’s', () => {
    const { box, label } = labelled('pay now', { runs });
    expect(inkChange(text(label), '#1971c2')).toEqual({ strokeColor: '#1971c2', runs: undefined });
    expect(inkChange(get(box), '#1971c2')).toEqual({ strokeColor: '#1971c2' });
  });

  it('a colour for the outline of a shape that has none gives it one', () => {
    const { box } = labelled('pay now');
    store().updateElement(box, { strokeWidth: 0 });
    expect(inkChange(get(box), '#1971c2')).toEqual({ strokeColor: '#1971c2', strokeWidth: 2 });
    expect(inkChange(get(box), 'transparent')).toEqual({ strokeColor: 'transparent' });
  });

  it('a name in a colour of its own leaves the outline as it is', () => {
    const portal = store().createElement('portal', D, 0, 0, 200, 120);
    store().addElement({ ...portal, label: 'Billing', strokeColor: '#1971c2' } as MavisElement);
    const [name] = textsOf([get(portal.id)]);
    store().updateElementsSilent([{ id: name.id, changes: inkChange(name, '#e03131') }]);
    expect(get(portal.id)).toMatchObject({
      strokeColor: '#1971c2',
      runs: [{ text: 'Billing', color: '#e03131' }],
    });
    // Back to ink, as a card's name is: nothing of its own
    const [red] = textsOf([get(portal.id)]);
    expect(red.strokeColor).toBe('#e03131');
    store().updateElementsSilent([{ id: red.id, changes: inkChange(red, '#1e1e1e') }]);
    expect((get(portal.id) as PortalElement).runs).toBeUndefined();
  });

  it('free text wraps at its own width, or is as wide as its words', () => {
    const free = {
      ...store().createElement('text', D, 0, 0, 60, 25),
      text: 'as wide as all of its words',
      autoResize: false,
    } as TextElement;
    store().addElement(free);
    setAutoWidth([text(free.id)], true);
    expect(text(free.id).autoResize).toBe(true);
    expect(text(free.id).width).toBeGreaterThan(60);
    const wide = text(free.id).width;
    setAutoWidth([text(free.id)], false);
    expect(text(free.id)).toMatchObject({ autoResize: false, width: wide });
  });
});

describe('reading what is written in the page', () => {
  const read = (html: string) => {
    const root = document.createElement('div');
    root.innerHTML = html;
    return readRuns(root).runs;
  };
  const words = (html: string) =>
    read(html)
      .map((r) => r.text)
      .join('');

  it('takes each block, and each break, for a line', () => {
    expect(words('<div>a</div><div><br></div><div>b</div>')).toBe('a\n\nb');
    expect(words('a<div>b</div>')).toBe('a\nb');
    expect(words('a<br>b')).toBe('a\nb');
    expect(words('<div>a<br></div>')).toBe('a');
    expect(words('<div><div>a</div><div>b</div></div>')).toBe('a\nb');
    expect(words('<div><br></div>')).toBe('');
    expect(words('')).toBe('');
  });

  it('knows bold and italic however the browser wrote them', () => {
    expect(read('<div><b>a</b><span style="font-weight:700">b</span><em>c</em>d</div>')).toEqual([
      { text: 'ab', bold: true },
      { text: 'c', italic: true },
      { text: 'd' },
    ]);
  });
});
