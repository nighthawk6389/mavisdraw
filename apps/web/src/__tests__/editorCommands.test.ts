import { describe, it, expect, beforeEach } from 'vitest';
import type { LinearElement, MavisElement, TextElement } from '@mavisdraw/types';
import { useElementsStore } from '../stores/elementsStore';
import { useSelectionStore } from '../stores/selectionStore';
import { useDiagramStore } from '../stores/diagramStore';
import { useUIStore } from '../stores/uiStore';
import { flipChanges } from '../editor/flip';
import { turnedAbout } from '../components/canvas/gestures/transform';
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

  it('a label dragged off its line goes to the other side with it, and round with it', () => {
    const line = store().createElement('arrow', D, 0, 0, 100, 0) as LinearElement;
    const drawn: LinearElement = { ...line, labelOffset: [20, -40] };
    const offset = (changes: Partial<MavisElement>) =>
      (changes as Partial<LinearElement>).labelOffset;
    expect(offset(flipChanges([drawn], 'vertical')[0].changes)).toEqual([20, 40]);
    expect(offset(flipChanges([drawn], 'horizontal')[0].changes)).toEqual([-20, -40]);
    const [x, y] = offset(turnedAbout(drawn, { x: 50, y: 0 }, Math.PI / 2))!;
    expect([x, y].map(Math.round)).toEqual([40, 20]);
  });

  it('a triangle flipped top to bottom points the other way; side to side it stays as it is', () => {
    const tri = store().createElement('triangle', D, 0, 0, 100, 80);
    expect(flipChanges([tri], 'vertical')[0].changes.angle).toBeCloseTo(Math.PI);
    expect(flipChanges([tri], 'horizontal')[0].changes.angle ?? 0).toBeCloseTo(0);
    const turned = { ...tri, angle: 0.5 };
    expect(flipChanges([turned], 'vertical')[0].changes.angle).toBeCloseTo(Math.PI - 0.5);
    // Twice: back where it was
    const once = { ...tri, angle: flipChanges([turned], 'vertical')[0].changes.angle ?? 0 };
    expect(flipChanges([once], 'vertical')[0].changes.angle).toBeCloseTo(0.5);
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

describe('the next step of a flow (Ctrl/Cmd+Arrow)', () => {
  const live = () => Array.from(store().elements.values()).filter((e) => !e.isDeleted);

  it('adds a shape like the selected one beside it, joined to it, and selects it', () => {
    const a = addRect(0, 0);
    store().updateElement(a.id, { strokeColor: '#e03131' });
    useSelectionStore.getState().select(a.id);
    expect(actions.addConnectedShape({ x: 1, y: 0 })).toBe(true);
    const next = live().find((e) => e.type === 'rectangle' && e.id !== a.id)!;
    expect(next).toMatchObject({ x: 180, y: 0, width: 100, height: 60, strokeColor: '#e03131' });
    const arrow = live().find((e) => e.type === 'arrow') as LinearElement;
    expect(arrow.startBinding?.elementId).toBe(a.id);
    expect(arrow.endBinding?.elementId).toBe(next.id);
    expect(Array.from(useSelectionStore.getState().selectedIds)).toEqual([next.id]);
    // One undo step takes both away
    store().undo();
    expect(live().map((e) => e.id)).toEqual([a.id]);
  });

  it('again the same way: alongside the last, not on top of it', () => {
    const a = addRect(0, 0);
    useSelectionStore.getState().select(a.id);
    actions.addConnectedShape({ x: 0, y: 1 });
    useSelectionStore.getState().select(a.id);
    actions.addConnectedShape({ x: 0, y: 1 });
    const below = live().filter((e) => e.type === 'rectangle' && e.id !== a.id);
    expect(below).toHaveLength(2);
    expect(below[0].y).toBe(140);
    expect(below[1].y).toBe(140);
    expect(Math.abs(below[1].x - below[0].x)).toBeGreaterThanOrEqual(100);
    expect(live().filter((e) => e.type === 'arrow')).toHaveLength(2);
  });

  it('from a shape that isn’t selected (its hover arrows): that one, whatever is selected', () => {
    const a = addRect(0, 0);
    const b = addRect(0, 300);
    useSelectionStore.getState().select(b.id);
    expect(actions.addConnectedShape({ x: 0, y: -1 }, a.id)).toBe(true);
    const next = live().find((e) => e.type === 'rectangle' && e.id !== a.id && e.id !== b.id)!;
    expect(next).toMatchObject({ x: 0, y: -140 });
    const arrow = live().find((e) => e.type === 'arrow') as LinearElement;
    expect(arrow.startBinding?.elementId).toBe(a.id);
    expect(Array.from(useSelectionStore.getState().selectedIds)).toEqual([next.id]);
    // Not from a locked one
    store().updateElement(a.id, { isLocked: true });
    expect(actions.addConnectedShape({ x: 1, y: 0 }, a.id)).toBe(false);
  });

  it('nothing for text, a connector or several shapes', () => {
    const a = addRect(0, 0);
    const b = addRect(300, 0);
    useSelectionStore.getState().selectMultiple([a.id, b.id]);
    expect(actions.addConnectedShape({ x: 1, y: 0 })).toBe(false);
    const t = store().createElement('text', D, 0, 200, 50, 20);
    store().addElement(t);
    useSelectionStore.getState().select(t.id);
    expect(actions.addConnectedShape({ x: 1, y: 0 })).toBe(false);
  });
});

describe('reversing a connector', () => {
  it('runs it the other way between the same shapes, heads and label with it, in one step', () => {
    const a = addRect(0, 0);
    const b = addRect(300, 0);
    const arrow = store().createElement('arrow', D, 100, 30, 200, 0) as LinearElement;
    store().addElement({ ...arrow, labelPosition: 0.2 } as MavisElement);
    store().bindArrow(arrow.id, 'start', a.id, 0);
    store().bindArrow(arrow.id, 'end', b.id, 0);
    // …and where a layout had it turn: told from the other end now
    store().updateElement(arrow.id, { elbowTurns: [0.25, 60, 0.5] } as Partial<MavisElement>);
    useSelectionStore.getState().select(arrow.id);
    expect(actions.reverseConnectors()).toBe(true);
    const r = get(arrow.id) as LinearElement;
    expect(r.startBinding?.elementId).toBe(b.id);
    expect(r.endBinding?.elementId).toBe(a.id);
    expect([r.startArrowhead, r.endArrowhead]).toEqual(['arrow', 'none']);
    expect(r.labelPosition).toBeCloseTo(0.8);
    expect(r.elbowTurns).toEqual([0.5, 60, 0.75]);
    expect(r.x + r.points[0][0]).toBeCloseTo(300);
    store().undo();
    expect((get(arrow.id) as LinearElement).startBinding?.elementId).toBe(a.id);
  });
});

describe('where a layout had a connector go', () => {
  const laid = () => {
    const [a, b] = [addRect(0, 0), addRect(600, 0)];
    const arrow = store().createElement('arrow', D, 100, 30, 500, 0) as LinearElement;
    store().addElement({ ...arrow, routingMode: 'elbow' } as MavisElement);
    store().bindArrow(arrow.id, 'start', a.id, 0);
    store().bindArrow(arrow.id, 'end', b.id, 0);
    store().updateElement(arrow.id, { elbowTurns: [0.2, 80, 0.8] } as Partial<MavisElement>);
    return { a, b, id: arrow.id };
  };
  const turnsOf = (id: string) => (get(id) as LinearElement).elbowTurns;

  it('is mirrored with it', () => {
    const { a, b, id } = laid();
    useSelectionStore.getState().selectMultiple([a.id, b.id, id]);
    actions.flip('vertical');
    expect(turnsOf(id)).toEqual([0.2, -80, 0.8]);
    actions.flip('horizontal');
    expect(turnsOf(id)).toEqual([0.2, -80, 0.8]);
  });

  it('is forgotten when it’s joined to something else, not when it’s where it was', () => {
    const { b, id } = laid();
    store().bindArrow(id, 'end', b.id, 0, [0, 0.25]);
    expect(turnsOf(id)).toEqual([0.2, 80, 0.8]);
    store().bindArrow(id, 'end', addRect(600, 300).id, 0);
    expect(turnsOf(id)).toEqual([]);
  });
});

describe('a shape for a connector’s loose end', () => {
  it('goes beside the end, facing it, joined, styled like where it starts, an undo step of its own', () => {
    const a = addRect(0, 0);
    store().updateElement(a.id, { strokeColor: '#2f9e44' });
    // A connector out of A's right side, let go over nothing at (300, 30)
    const arrow = store().createElement('arrow', D, 100, 30, 200, 0) as LinearElement;
    store().addElement(arrow);
    store().bindArrow(arrow.id, 'start', a.id, 0);
    expect(actions.shapeAtConnectorEnd(arrow.id, { type: 'diamond', stencil: null })).toBe(true);
    const diamond = Array.from(store().elements.values()).find((e) => e.type === 'diamond')!;
    // Its left point on the end
    expect(diamond.x).toBeCloseTo(300);
    expect(diamond.y + diamond.height / 2).toBeCloseTo(30);
    expect(diamond.strokeColor).toBe('#2f9e44');
    expect((get(arrow.id) as LinearElement).endBinding?.elementId).toBe(diamond.id);
    expect(Array.from(useSelectionStore.getState().selectedIds)).toEqual([diamond.id]);
    // Undone: the shape goes, the connector is loose again, still out of A
    store().undo();
    expect(store().elements.get(diamond.id)?.isDeleted ?? true).toBe(true);
    const loose = get(arrow.id) as LinearElement;
    expect(loose.isDeleted).toBe(false);
    expect(loose.endBinding).toBeNull();
    expect(loose.startBinding?.elementId).toBe(a.id);
    // Not for a connector that already ends on something
    expect(actions.shapeAtConnectorEnd('nope', { type: 'rectangle', stencil: null })).toBe(false);
  });
});
