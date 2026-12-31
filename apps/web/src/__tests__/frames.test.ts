import { describe, it, expect, beforeEach } from 'vitest';
import type { Diagram, FrameElement, LinearElement, MavisElement } from '@mavisdraw/types';
import { contentsOf } from '@mavisdraw/math';
import { sortByStacking, useElementsStore } from '../stores/elementsStore';
import { useSelectionStore } from '../stores/selectionStore';
import { useDiagramStore } from '../stores/diagramStore';
import { useStylePrefs } from '../stores/stylePrefsStore';
import * as actions from '../editor/actions';
import { applyStyle } from '../editor/styleChanges';
import { arrangeUnits } from '../editor/arrange';
import { addNoteBeside, newNote } from '../editor/notes';
import { framesInOrder } from '../editor/frames';
import { tidyUpDiagram } from '../layout/autoLayout';
import { generateTour } from '../present/tour';
import { diffDiagrams } from '../versions/diff';
import {
  hitTestElement,
  hitTestEraser,
  hitTestSelectionBox,
  selectionFrame,
  setHitTestZoom,
} from '../components/canvas/HitTesting';
import { frameTitleBox } from '../components/canvas/frameTitle';
import { describeSelection } from '../components/canvas/keyboardSelection';

const D = 'd';
const store = () => useElementsStore.getState();
const get = (id: string) => store().elements.get(id)!;
const live = () => Array.from(store().elements.values()).filter((el) => !el.isDeleted);
const select = (...ids: string[]) => useSelectionStore.getState().selectMultiple(ids);

function add(
  type: Parameters<ReturnType<typeof store>['createElement']>[0],
  [x, y, width, height]: [number, number, number, number],
  extra: Partial<MavisElement> = {},
): string {
  const el = { ...store().createElement(type, D, x, y, width, height), ...extra } as MavisElement;
  store().addElement(el);
  return el.id;
}
function join(from: string, to: string): string {
  const id = add('arrow', [0, 0, 100, 0]);
  store().bindArrow(id, 'start', from, 5);
  store().bindArrow(id, 'end', to, 5);
  return id;
}

beforeEach(() => {
  useElementsStore.setState({ elements: new Map(), history: [], historyIndex: -1 });
  useDiagramStore.setState({ activeDiagramId: D });
  useSelectionStore.getState().clearSelection();
  useStylePrefs.getState().reset();
  setHitTestZoom(1);
});

describe('a frame', () => {
  it('is numbered, and looks the same whatever was last drawn', () => {
    useStylePrefs.getState().remember({ strokeWidth: 6, strokeColor: '#e03131' });
    const first = add('frame', [0, 0, 400, 300]);
    expect(get(first)).toMatchObject({ name: 'Frame 1', strokeWidth: 1, strokeColor: '#868e96' });
    expect(get(add('frame', [500, 0, 400, 300]))).toMatchObject({ name: 'Frame 2' });
    store().deleteElements([first]);
    expect(get(add('frame', [0, 0, 400, 300]))).toMatchObject({ name: 'Frame 1' });
  });

  it('keeps its colours to itself', () => {
    const f = add('frame', [0, 0, 400, 300]);
    applyStyle([get(f)], () => ({ strokeColor: '#e03131' }), { strokeColor: '#e03131' }, 'x');
    expect(get(f).strokeColor).toBe('#e03131');
    expect(store().createElement('rectangle', D, 0, 0, 1, 1).strokeColor).not.toBe('#e03131');
  });

  it('is beneath everything, whatever was drawn first or sent to back', () => {
    const box = add('rectangle', [50, 50, 100, 60]);
    const small = add('frame', [20, 20, 200, 200]);
    const large = add('frame', [0, 0, 400, 300]);
    const order = () => sortByStacking(live()).map((el) => el.id);
    expect(order()).toEqual([large, small, box]);
    store().reorderElements([box], 'back');
    store().reorderElements([large], 'front');
    expect(order()).toEqual([large, small, box]);
  });

  it('answers on its edge and its name, not in the middle', () => {
    const f = get(add('frame', [100, 100, 400, 300]));
    expect(hitTestElement({ x: 300, y: 250 }, f)).toBe(false);
    expect(hitTestElement({ x: 100, y: 250 }, f)).toBe(true);
    expect(hitTestElement({ x: 110, y: 88 }, f)).toBe(true);
    // Its name is no wider than what it says
    expect(hitTestElement({ x: 400, y: 80 }, f)).toBe(false);
    // …and as large on screen at any zoom
    setHitTestZoom(0.25);
    expect(hitTestElement({ x: 120, y: 40 }, f)).toBe(true);
  });

  it('is rubbed out by its name only', () => {
    const f = get(add('frame', [100, 100, 400, 300]));
    expect(hitTestEraser({ x: 100, y: 250 }, f, undefined, 6)).toBe(false);
    expect(hitTestEraser({ x: 110, y: 88 }, f, undefined, 6)).toBe(true);
  });

  it('is picked by a selection box only when it is all inside', () => {
    add('frame', [100, 100, 400, 300]);
    const box = add('rectangle', [150, 150, 100, 60]);
    const picked = (x: number, y: number, width: number, height: number) =>
      hitTestSelectionBox({ x, y, width, height }, live()).map((el) => el.id);
    expect(picked(120, 120, 200, 200)).toEqual([box]);
    expect(picked(50, 50, 500, 400)).toHaveLength(2);
  });

  it("can't be turned", () => {
    expect(selectionFrame([get(add('frame', [0, 0, 400, 300]))])?.upright).toBe(true);
    expect(selectionFrame([get(add('rectangle', [0, 0, 100, 60]))])?.upright).toBeUndefined();
  });

  it('says its name above it, cut to its width', () => {
    const f = get(add('frame', [100, 100, 60, 300])) as FrameElement;
    const box = frameTitleBox({ ...f, name: 'A very long name indeed' }, 1)!;
    expect(box).toMatchObject({ x: 100, width: 60 });
    expect(box.y + box.height).toBeLessThan(100);
    // Words in bold take more room
    const [plain, bold] = [undefined, [{ text: 'Pay', bold: true }]].map(
      (runs) => frameTitleBox({ ...f, name: 'Pay', runs, width: 600 }, 1)!.width,
    );
    expect(bold).toBeGreaterThanOrEqual(plain);
    expect(plain).toBeLessThan(60);
  });

  it('is announced by name', () => {
    const f = add('frame', [0, 0, 400, 300]);
    expect(describeSelection(store().elements, new Set([f]))).toBe('Frame “Frame 1” selected');
  });
});

describe('what is in a frame goes with it', () => {
  let frame: string;
  let a: string;
  let b: string;
  let out: string;
  beforeEach(() => {
    frame = add('frame', [0, 0, 500, 300]);
    a = add('rectangle', [50, 50, 100, 60]);
    b = add('rectangle', [300, 50, 100, 60]);
    join(a, b);
    out = add('rectangle', [700, 50, 100, 60]);
  });

  it('when it is copied: a copy holds copies, and is what is selected', () => {
    select(frame);
    actions.duplicate();
    const [copy, ...rest] = Array.from(useSelectionStore.getState().selectedIds);
    expect(rest).toEqual([]);
    expect(get(copy).type).toBe('frame');
    const inside = contentsOf(get(copy), live());
    expect(live().filter((el) => el.type === 'rectangle')).toHaveLength(5);
    expect(inside.length).toBeGreaterThanOrEqual(3);
    expect(live().filter((el) => el.type === 'arrow')).toHaveLength(2);
  });

  it('when it lines up with others', () => {
    store().alignElements([frame, out], 'bottom');
    expect(get(out).y).toBe(240);
    store().alignElements([frame, out], 'right');
    expect(get(frame).x).toBe(300);
    expect(get(a).x).toBe(350);
    expect(get(b).x).toBe(600);
  });

  it('…and picked with just what is in it, it is that which lines up', () => {
    expect(arrangeUnits(store().elements, [frame, a, b]).map((u) => u.ids)).toEqual([[a], [b]]);
  });

  it('not when it is deleted: that keeps them, unless asked otherwise', () => {
    select(frame);
    actions.deleteSelection();
    expect(get(frame).isDeleted).toBe(true);
    expect(get(a).isDeleted).toBe(false);
    store().undo();
    select(frame);
    actions.deleteWithContents();
    expect(live().map((el) => el.id)).toEqual([out]);
    store().undo();
    expect(live()).toHaveLength(5);
  });

  it('mirrored inside it, when it is flipped', () => {
    select(frame);
    actions.flip('horizontal');
    expect(get(frame).x).toBe(0);
    expect(get(a).x).toBe(350);
    expect(get(b).x).toBe(100);
  });

  it('goes round a selection, with room to spare', () => {
    select(a, out);
    actions.frameSelection();
    const [id] = Array.from(useSelectionStore.getState().selectedIds);
    expect(get(id)).toMatchObject({ type: 'frame', name: 'Frame 2', x: 10, y: 10, width: 830 });
    store().undo();
    expect(live()).toHaveLength(5);
  });

  it('is no obstacle to a note placed beside another', () => {
    const note = newNote(D, 20, 130);
    store().addElement(note);
    const next = addNoteBeside(note.id)!;
    expect(get(next)).toMatchObject({ x: 200, y: 130 });
  });

  it('is filled in rows by notes written one after another, and gets longer', () => {
    add('frame', [2000, 0, 400, 400], { id: 'column' } as Partial<MavisElement>);
    add('frame', [2420, 0, 400, 400], { id: 'other' } as Partial<MavisElement>);
    add('rectangle', [2020, 450, 100, 60], { id: 'below' } as Partial<MavisElement>);
    const first = newNote(D, 2020, 20);
    store().addElement(first);
    const places = [];
    for (let i = 0, id: string = first.id; i < 4; i++) {
      id = addNoteBeside(id, { x: 1, y: 0 }, { inRows: true })!;
      places.push([get(id).x, get(id).y]);
    }
    expect(places).toEqual([
      [2200, 20],
      [2020, 200],
      [2200, 200],
      [2020, 380],
    ]);
    expect(get('column')).toMatchObject({ x: 2000, y: 0, width: 400, height: 560 });
    expect(get('other').height).toBe(400);
    expect(get('below').y).toBeGreaterThanOrEqual(580);
    // (All in the step that added it)
    store().undo();
    expect([get('column').height, get('below').y]).toEqual([400, 450]);
  });
});

describe('tidying up with frames', () => {
  it('lays each out within, fits it round, and keeps what is in it in it', async () => {
    const f1 = add('frame', [0, 0, 600, 500], { name: 'Web' } as Partial<MavisElement>);
    const f2 = add('frame', [700, 0, 600, 500], { name: 'Data' } as Partial<MavisElement>);
    const a = add('rectangle', [40, 300, 100, 60]);
    const b = add('rectangle', [400, 40, 100, 60]);
    const c = add('rectangle', [720, 200, 100, 60]);
    const d = add('rectangle', [1000, 60, 100, 60]);
    const outside = add('rectangle', [1500, 400, 100, 60]);
    join(a, b);
    join(b, c);
    join(c, d);
    join(d, outside);
    expect(await tidyUpDiagram(D)).toBe(true);

    const holds = (frame: string) =>
      contentsOf(get(frame), live())
        .filter((el) => el.type === 'rectangle')
        .map((el) => el.id);
    expect(holds(f1)).toEqual([a, b]);
    expect(holds(f2)).toEqual([c, d]);
    // Fitted: the same room all round
    expect(get(a).x - get(f1).x).toBe(40);
    expect(get(f1).x + get(f1).width - (get(b).x + get(b).width)).toBe(40);
    // One after the other, not over each other
    expect(get(f2).x).toBeGreaterThan(get(f1).x + get(f1).width);
    expect(get(outside).x).toBeGreaterThan(get(f2).x + get(f2).width);
    expect((live().find((el) => el.type === 'arrow') as LinearElement).routingMode).toBe('elbow');
    store().undo();
    expect(get(f1)).toMatchObject({ x: 0, y: 0, width: 600, height: 500 });
  });

  it('puts one that’s joined, for all that’s in it, where its connectors run', async () => {
    const f = add('frame', [600, 0, 300, 300], { name: 'Cluster' } as Partial<MavisElement>);
    const inside = add('rectangle', [640, 100, 100, 60]);
    const logs = add('rectangle', [0, 500, 100, 60]);
    const client = add('rectangle', [300, 300, 100, 60]);
    const calls = join(client, f);
    const writes = join(f, logs);
    const own = join(inside, f);
    await tidyUpDiagram(D);
    const right = (id: string) => get(id).x + get(id).width;
    expect(get(f).x).toBeGreaterThan(right(client));
    expect(get(logs).x).toBeGreaterThan(right(f));
    expect(contentsOf(get(f), live()).map((el) => el.id)).toContain(inside);
    // They end on its edge, square to it, through nothing
    for (const id of [calls, writes]) {
      expect(get(id)).toMatchObject({ routingMode: 'elbow' });
    }
    const [x, y] = (get(calls) as LinearElement).points.at(-1)!;
    expect(Math.abs(get(calls).x + x - get(f).x)).toBeLessThan(8);
    expect(get(calls).y + y).toBeGreaterThan(get(f).y);
    expect(get(calls).y + y).toBeLessThan(get(f).y + get(f).height);
    // (One to what it's in says nothing of where things go)
    expect((get(own) as LinearElement).endBinding?.elementId).toBe(f);
  });

  it('leaves a locked frame, and what is in it, alone', async () => {
    const locked = add('frame', [0, 0, 400, 300], { isLocked: true });
    const held = add('rectangle', [40, 100, 100, 60]);
    const a = add('rectangle', [600, 0, 100, 60]);
    const b = add('rectangle', [600, 400, 100, 60]);
    join(a, b);
    await tidyUpDiagram(D);
    expect(get(locked)).toMatchObject({ x: 0, y: 0, width: 400 });
    expect(get(held)).toMatchObject({ x: 40, y: 100 });
  });

  it('can do just what is in one', async () => {
    const f = add('frame', [100, 100, 900, 900]);
    const a = add('rectangle', [140, 400, 100, 60]);
    const b = add('rectangle', [700, 200, 100, 60]);
    const away = add('rectangle', [1500, 0, 100, 60]);
    join(a, b);
    select(f);
    await actions.tidyUp();
    expect(get(f)).toMatchObject({ x: 100, y: 100 });
    expect(get(f).width).toBeLessThan(900);
    expect(get(a).y).toBe(get(b).y);
    expect(get(away)).toMatchObject({ x: 1500, y: 0 });
  });
});

describe('frames elsewhere', () => {
  it('each get a stop on a generated tour, in reading order', () => {
    const right = add('frame', [500, 10, 400, 300], { name: 'Data' } as Partial<MavisElement>);
    const left = add('frame', [0, 0, 400, 300], { name: 'Web' } as Partial<MavisElement>);
    const box = add('rectangle', [50, 50, 100, 60]);
    store().createBoundText(box, 'Checkout');
    expect(framesInOrder(live(), D).map((f) => f.id)).toEqual([left, right]);
    const diagram = { id: D, title: 'Shop', parentDiagramId: null } as Diagram;
    const { stops } = generateTour(new Map([[D, diagram]]), live(), D);
    expect(stops.map((s) => [s.title, s.frameId, s.note])).toEqual([
      ['Shop — overview', undefined, 'Checkout'],
      ['Web', left, 'Checkout'],
      ['Data', right, ''],
    ]);
  });

  it('are renamed, not changed, between versions', () => {
    const before = get(add('frame', [0, 0, 400, 300]));
    const after = { ...before, name: 'Payments' } as MavisElement;
    const { changes } = diffDiagrams([before], [after]);
    expect(changes).toEqual([
      expect.objectContaining({ name: 'Payments', details: ['Renamed “Frame 1” → “Payments”'] }),
    ]);
  });
});
