import { describe, it, expect, beforeEach } from 'vitest';
import type { LinearElement, MavisElement, TextElement } from '@mavisdraw/types';
import { useElementsStore } from '../stores/elementsStore';
import { useSelectionStore } from '../stores/selectionStore';
import { useDiagramStore } from '../stores/diagramStore';
import { useUIStore } from '../stores/uiStore';
import { flipChanges } from '../editor/flip';
import * as actions from '../editor/actions';

const store = () => useElementsStore.getState();
const get = (id: string) => store().elements.get(id)!;
let D = '';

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
  useSelectionStore.getState().clearSelection();
  D = useDiagramStore.getState().activeDiagramId;
});

describe('flipping', () => {
  it('swaps shapes left and right about the middle of the selection, in one undo step', () => {
    const a = addRect(0, 0);
    const b = addRect(300, 100, 50, 50);
    useSelectionStore.getState().selectMultiple([a.id, b.id]);
    actions.flip('horizontal');
    // The selection spans 0..350: a (0..100) goes to 250..350, b (300..350) to 0..50
    expect(get(a.id).x).toBe(250);
    expect(get(b.id).x).toBe(0);
    expect(get(a.id).y).toBe(0);
    store().undo();
    expect(get(a.id).x).toBe(0);
    expect(get(b.id).x).toBe(300);
  });

  it('mirrors lines point by point, and turns shapes the other way', () => {
    const line = store().createElement('line', D, 0, 0, 100, 40) as LinearElement;
    const drawn = {
      ...line,
      points: [
        [0, 0],
        [100, 40],
      ] as [number, number][],
    };
    const turned = { ...store().createElement('rectangle', D, 200, 0, 100, 60), angle: 0.5 };
    const [l, t] = flipChanges([drawn, turned], 'vertical');
    // Spans y 0..~(60 + rotation): the line's end goes up instead of down
    expect((l.changes as Partial<LinearElement>).points).toEqual([
      [0, -0],
      [100, -40],
    ]);
    expect(t.changes.angle).toBeCloseTo(Math.PI * 2 - 0.5);
  });

  it('leaves locked shapes and labels where they are (labels follow their shape)', () => {
    const a = addRect(0, 0);
    const b = addRect(300, 0);
    const label = store().createBoundText(a.id, 'API') as TextElement;
    const locked = addRect(600, 0);
    store().setElementsLocked([locked.id], true);
    const changes = flipChanges(
      [get(a.id), get(b.id), get(label.id), get(locked.id)],
      'horizontal',
    );
    expect(changes.map((c) => c.id)).toEqual([a.id, b.id]);
  });
});

describe('paste in place', () => {
  it('puts the copy exactly over the original', () => {
    const a = addRect(40, 70);
    useSelectionStore.getState().select(a.id);
    actions.copySelection();
    const [copy] = actions.pasteInPlace();
    expect(copy.id).not.toBe(a.id);
    expect(copy.x).toBe(40);
    expect(copy.y).toBe(70);
    expect(useSelectionStore.getState().selectedIds.has(copy.id)).toBe(true);
  });
});

describe('copy and paste style', () => {
  it('copies one shape’s look onto others, fill only where it applies', () => {
    const source = addRect(0, 0);
    store().updateElement(source.id, {
      strokeColor: '#e03131',
      backgroundColor: '#a5d8ff',
      fillStyle: 'solid',
      strokeWidth: 4,
    });
    const target = addRect(200, 0);
    const arrow = store().createElement('arrow', D, 0, 200, 100, 0);
    store().addElement(arrow);
    useSelectionStore.getState().select(source.id);
    expect(actions.copyStyle()).toBe(true);
    useSelectionStore.getState().selectMultiple([target.id, arrow.id]);
    actions.pasteStyle();
    expect(get(target.id)).toMatchObject({
      strokeColor: '#e03131',
      backgroundColor: '#a5d8ff',
      fillStyle: 'solid',
      strokeWidth: 4,
    });
    expect(get(arrow.id).strokeColor).toBe('#e03131');
    expect(get(arrow.id).backgroundColor).toBe('transparent');
    // One step to undo
    store().undo();
    expect(get(target.id).strokeColor).not.toBe('#e03131');
    expect(get(arrow.id).strokeColor).not.toBe('#e03131');
  });

  it('carries a label’s font to text and to the labels of shapes it is pasted on', () => {
    const source = addRect(0, 0);
    const label = store().createBoundText(source.id, 'API') as TextElement;
    store().updateElement(label.id, { fontFamily: 'monospace', fontSize: 28 });
    const target = addRect(200, 0);
    const targetLabel = store().createBoundText(target.id, 'DB') as TextElement;
    useSelectionStore.getState().select(source.id);
    actions.copyStyle();
    useSelectionStore.getState().select(target.id);
    actions.pasteStyle();
    expect(get(targetLabel.id)).toMatchObject({ fontFamily: 'monospace', fontSize: 28 });
  });
});

describe('the diagram tree', () => {
  it('opens on its own only for a project with several diagrams, until someone chooses', () => {
    const ui = useUIStore.getState();
    ui.openDiagramTreeFor(1);
    expect(useUIStore.getState().showDiagramTree).toBe(false);
    ui.openDiagramTreeFor(3);
    expect(useUIStore.getState().showDiagramTree).toBe(true);
    ui.toggleDiagramTree();
    expect(useUIStore.getState().showDiagramTree).toBe(false);
    // Closed on purpose: another project doesn't open it again
    useUIStore.getState().openDiagramTreeFor(5);
    expect(useUIStore.getState().showDiagramTree).toBe(false);
  });
});
