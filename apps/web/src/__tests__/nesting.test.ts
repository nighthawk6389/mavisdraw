import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  Diagram,
  FrameElement,
  LinearElement,
  MavisElement,
  PortalElement,
  TextElement,
} from '@mavisdraw/types';
import { componentKeyOf } from '@mavisdraw/llm';
import { diagramLink } from '@mavisdraw/math';
import { canNest, nestSelection, openUp, unpack } from '../editor/nesting';
import * as api from '../services/api';
import { followMovedLevels } from '../services/levelMoves';
import { markDiagramLoaded, resetDiagramSync, whenCreated } from '../services/diagramSync';
import { recordSaved, resetSaveTracking } from '../services/saveTracker';
import { useDiagramStore } from '../stores/diagramStore';
import { useElementsStore } from '../stores/elementsStore';
import { sameElementContent } from '../stores/history';
import { useSelectionStore } from '../stores/selectionStore';

vi.mock('../services/api', async (original) => ({
  ...(await original<typeof api>()),
  apiCreateDiagram: vi.fn(async () => ({})),
  apiDeleteDiagram: vi.fn(async () => ({})),
  apiGetDiagram: vi.fn(async () => ({ diagram: { elements: [] } })),
  apiUpdateDiagram: vi.fn(async () => ({})),
}));

/** Giving a diagram levels: parts of it into nested diagrams, and out again. */

const store = () => useElementsStore.getState();
const diagrams = () => useDiagramStore.getState().diagrams;
const live = (on?: string) =>
  Array.from(store().elements.values()).filter(
    (el) => !el.isDeleted && (!on || el.diagramId === on),
  );
const select = (...ids: string[]) => useSelectionStore.getState().selectMultiple(ids);
const selected = () => store().elements.get([...useSelectionStore.getState().selectedIds][0])!;

function box(id: string, x: number, y: number, extra: Partial<MavisElement> = {}) {
  const shape = { ...store().createElement('rectangle', 'root', x, y, 120, 60), ...extra, id };
  const text = store().createElement('text', 'root', x, y, 10, 10) as TextElement;
  Object.assign(text, { id: `${id}-label`, text: id, containerId: id });
  shape.boundElements = [{ id: text.id, type: 'text' }];
  store().addElement(shape as MavisElement);
  store().addElement(text);
}
function join(from: string, to: string, says?: string, extra: Partial<LinearElement> = {}) {
  const line = { ...store().createElement('arrow', 'root', 0, 0, 0, 0), ...extra };
  store().addElement({ ...line, points: [[0, 0], [10, 10]] } as MavisElement); // prettier-ignore
  store().bindArrow(line.id, 'start', from, 4);
  store().bindArrow(line.id, 'end', to, 4);
  if (says) store().createBoundText(line.id, says);
  return line.id;
}

const nameOf = (id: string | undefined) => {
  const el = store().elements.get(id ?? '');
  if (!el || el.isDeleted) return id ? 'gone' : 'loose';
  if (el.type === 'portal') return el.label;
  if (el.type === 'frame') return `[${el.name}]`;
  const text = el.boundElements
    .map((b) => store().elements.get(b.id))
    .find((t) => t?.type === 'text');
  return (text as TextElement | undefined)?.text ?? el.type;
};
/** The connectors on a diagram, as `from > to: words`. */
const lines = (on: string) =>
  live(on)
    .filter((el): el is LinearElement => el.type === 'arrow')
    .map((c) => {
      const says = c.boundElements.map((b) => store().elements.get(b.id) as TextElement);
      const words = says.filter((t) => t && !t.isDeleted).map((t) => `: ${t.text}`);
      return `${nameOf(c.startBinding?.elementId)} > ${nameOf(c.endBinding?.elementId)}${words}`;
    })
    .sort();
const names = (on: string) =>
  live(on)
    .filter((el) => el.type !== 'arrow' && el.type !== 'text')
    .map((el) => (el.type === 'frame' ? `[${el.name}]` : nameOf(el.id)))
    .sort();
const named = (on: string, name: string) =>
  live(on).find((el) => el.type !== 'text' && el.type !== 'arrow' && nameOf(el.id) === name)!;
const key = (el: MavisElement) => componentKeyOf(el, store().elements);
const inside = (el: MavisElement) => (el as PortalElement).targetDiagramId;

let uninstall: () => void;

/** Web > Gateway > API > DB, API > Worker > DB, Gateway > Worker; Rules (Fraud) under Worker. */
beforeEach(() => {
  vi.clearAllMocks();
  const like = diagrams().values().next().value!;
  const diagram = (id: string, parent: string | null): Diagram => ({
    ...{ ...like, id, projectId: 'p1', title: id },
    ...{ parentDiagramId: parent, parentPortalId: null },
  });
  useDiagramStore.setState({
    diagrams: new Map(
      ['root', 'rules'].map((id) => [id, diagram(id, id === 'root' ? null : 'root')]),
    ),
    activeDiagramId: 'root',
    diagramPath: ['root'],
  });
  resetDiagramSync(['root', 'rules']);
  resetSaveTracking();
  for (const id of ['root', 'rules']) markDiagramLoaded(id);
  useElementsStore.setState({ elements: new Map(), clipboard: null });
  box('Web', -2000, 0);
  box('Gateway', 0, 0);
  box('API', 300, 0);
  box('Worker', 300, 200);
  box('DB', 600, 0, { type: 'cylinder' });
  store().addElement({
    ...store().createElement('portal', 'root', 600, 200, 200, 140),
    ...{ id: 'rules-card', label: 'Rules', targetDiagramId: 'rules' },
  } as PortalElement);
  join('Web', 'Gateway');
  join('Gateway', 'API', 'REST');
  join('Gateway', 'Worker');
  join('API', 'DB', 'writes');
  join('API', 'Worker');
  join('Worker', 'DB');
  join('Worker', 'rules-card');
  useElementsStore.setState({ history: [], historyIndex: -1 });
  uninstall = followMovedLevels();
});
afterEach(() => uninstall());

/** Undone, all is as it was; done again, as it is now. */
function undoneAndRedone(before: Map<string, MavisElement>) {
  const after = store().elements;
  const unlike = (a: Map<string, MavisElement>, b: Map<string, MavisElement>) =>
    [...new Set([...a.keys(), ...b.keys()])].filter((id) => {
      const [x, y] = [a.get(id), b.get(id)].map((el) => (el?.isDeleted ? undefined : el));
      return !sameElementContent(x, y);
    });
  store().undo();
  expect(unlike(before, store().elements)).toEqual([]);
  store().redo();
  expect(unlike(after, store().elements)).toEqual([]);
}

describe('a part of a diagram put in a nested one', () => {
  it('leaves a card joined to what it works with, and keeps who works with whom inside', () => {
    const before = store().elements;
    select('API', 'Worker');
    expect(canNest()).toBe(true);
    expect(nestSelection()).toBe(true);

    const card = selected();
    expect(card.type).toBe('portal');
    expect(names('root')).toEqual(['DB', 'Gateway', 'Nested diagram', 'Rules', 'Web']);
    // Once for each thing said, not once for each part
    expect(lines('root')).toEqual([
      'Gateway > Nested diagram: REST',
      'Nested diagram > DB: writes',
      'Nested diagram > Rules',
      'Web > Gateway',
    ]);
    const level = inside(card);
    expect(diagrams().get(level)).toMatchObject({
      parentDiagramId: 'root',
      parentPortalId: card.id,
    });
    expect(names(level)).toEqual(['API', 'DB', 'Gateway', 'Rules', 'Worker']);
    expect(lines(level)).toEqual([
      'API > DB: writes',
      'API > Worker',
      'Gateway > API: REST',
      'Gateway > Worker',
      'Worker > DB',
      'Worker > Rules',
    ]);
    // The same components they were
    for (const name of ['API', 'Worker', 'DB']) expect(key(named(level, name))).toBe(name);
    expect(inside(named(level, 'Rules'))).toBe('rules');
    expect(diagrams().get('rules')!.parentDiagramId).toBe('root');
    undoneAndRedone(before);
  });

  it('has what it works with near it, clear of each other, and its own where it was', () => {
    box('Far', 4000, 0);
    box('Farther', 6000, 10);
    join('API', 'Far');
    join('API', 'Farther');
    select('API', 'Worker');
    nestSelection();
    const level = inside(selected());
    expect(named(level, 'API')).toMatchObject({ x: 300, y: 0 });
    expect(named(level, 'Gateway').x).toBe(20);
    const [far, farther] = [named(level, 'Far'), named(level, 'Farther')];
    expect([far.x, farther.x]).toEqual([580, 580]);
    const all = live(level).filter((el) => el.type !== 'arrow' && el.type !== 'text');
    for (const a of all) {
      for (const b of all) {
        const apart =
          a === b ||
          a.x >= b.x + b.width ||
          b.x >= a.x + a.width ||
          a.y >= b.y + b.height ||
          b.y >= a.y + a.height;
        expect(`${nameOf(a.id)} on ${nameOf(b.id)}: ${!apart}`).toMatch(/false$/);
      }
    }
  });

  it('takes nested systems along: they’re under it now', async () => {
    select('Worker', 'rules-card');
    nestSelection();
    const level = inside(selected());
    await vi.waitFor(() => expect(diagrams().get('rules')!.parentDiagramId).toBe(level));
    expect(inside(named(level, 'Rules'))).toBe('rules');
  });

  it('has a frame’s name, and isn’t framed inside', () => {
    const frame = store().createElement('frame', 'root', 260, -40, 200, 340) as FrameElement;
    store().addElement({ ...frame, id: 'f', name: 'Core' });
    select('f');
    nestSelection();
    expect(selected()).toMatchObject({ type: 'portal', label: 'Core' });
    expect(diagrams().get(inside(selected()))!.title).toBe('Core');
    expect(names('root')).toEqual(['Core', 'DB', 'Gateway', 'Rules', 'Web']);
    expect(names(inside(selected()))).not.toContain('[Core]');
  });

  it('is what a frame’s own connectors join, once for each thing said', async () => {
    const frame = { ...store().createElement('frame', 'root', 260, -60, 200, 360), name: 'Core' };
    store().addElement(frame as FrameElement);
    join('Web', frame.id, 'signs in');
    join(frame.id, 'Gateway');
    join('API', frame.id);
    const before = store().elements;
    const were = lines('root');
    select(frame.id);
    expect(nestSelection()).toBe(true);
    const card = selected();
    expect(lines('root')).toEqual([
      ...['Core > DB: writes', 'Core > Gateway', 'Core > Rules', 'Gateway > Core: REST'],
      ...['Web > Core: signs in', 'Web > Gateway'],
    ]);
    // In there, nothing's joined to all of it
    expect(lines(inside(card))).toEqual([
      ...['API > DB: writes', 'API > Worker', 'Gateway > API: REST', 'Gateway > Worker'],
      ...['Worker > DB', 'Worker > Rules'],
    ]);
    expect(names(inside(card))).toEqual(['API', 'DB', 'Gateway', 'Rules', 'Worker']);

    expect(await unpack(card.id)).toBe(true);
    expect(lines('root')).toEqual(
      were.filter((line) => line !== 'API > [Core]').sort((a, b) => (a < b ? -1 : 1)),
    );
    store().undo();
    store().undo();
    expect(lines('root')).toEqual(were);
    expect(live('root')).toHaveLength([...before.values()].filter((el) => !el.isDeleted).length);
  });

  it('is joined straight, past nothing that went into it', () => {
    useElementsStore.setState({ elements: new Map() });
    const frame = { ...store().createElement('frame', 'root', 320, 120, 440, 150), name: 'Core' };
    store().addElement(frame as FrameElement);
    box('Client', 100, 165);
    box('A', 360, 165);
    box('B', 580, 165);
    const line = join('Client', frame.id, undefined, { routingMode: 'elbow' });
    select(frame.id);
    nestSelection();
    const card = selected();
    const { x, y, points } = store().elements.get(line) as LinearElement;
    const [dx, dy] = points[points.length - 1];
    expect(Math.abs(x + dx - card.x)).toBeLessThan(8);
    expect(y + dy).toBe(195);
  });

  it('shows a frame it works with as a box of its name, without what’s in it', async () => {
    const frame = { ...store().createElement('frame', 'root', 260, -60, 900, 700), name: 'Core' };
    store().addElement(frame as FrameElement);
    box('Client', -400, 100);
    join('Client', frame.id, 'calls');
    select('Client');
    nestSelection();
    const card = selected();
    expect(names(inside(card))).toEqual(['Client', 'Core']);
    expect(named(inside(card), 'Core')).toMatchObject({ type: 'rectangle' });
    expect(lines(inside(card))).toEqual(['Client > Core: calls']);
    expect(lines('root')).toContain(`${nameOf(card.id)} > [Core]: calls`);
    // …and out of it again it's the frame
    await unpack(card.id);
    expect(lines('root')).toContain('Client > [Core]: calls');
    expect(names('root').filter((name) => name.includes('Core'))).toEqual(['[Core]']);
  });

  it('leaves what’s locked, and there’s nothing to do for connectors alone', () => {
    store().updateElement('Worker', { isLocked: true });
    select('API', 'Worker');
    nestSelection();
    expect(names('root')).toContain('Worker');
    expect(lines('root')).toContain('Nested diagram > Worker');
    select(live('root').find((el) => el.type === 'arrow')!.id);
    expect(canNest()).toBe(false);
    expect(nestSelection()).toBe(false);
  });

  it('is where links to its shapes go', () => {
    store().updateElement('Web', { link: diagramLink('root', 'API') });
    select('API', 'Worker');
    nestSelection();
    const level = inside(selected());
    expect(store().elements.get('Web')!.link).toBe(diagramLink(level, named(level, 'API').id));
  });
});

describe('a box made a nested diagram', () => {
  it('is the same thing, with its connectors, that opens', () => {
    const before = store().elements;
    expect(openUp('API')).toBe(true);
    const card = selected() as PortalElement;
    expect(card).toMatchObject({ type: 'portal', label: 'API', componentId: 'API' });
    expect(diagrams().get(card.targetDiagramId)).toMatchObject({
      ...{ title: 'API', parentDiagramId: 'root', parentPortalId: card.id },
    });
    expect(names('root')).toEqual(['API', 'DB', 'Gateway', 'Rules', 'Web', 'Worker']);
    expect(lines('root')).toContain('Gateway > API: REST');
    expect(lines('root')).toContain('API > DB: writes');
    // In line with what it's joined to
    expect(card.y + card.height / 2).toBe(30);
    undoneAndRedone(before);
  });
});

describe('a nested system replaced with what’s in it', () => {
  it('is the diagram it was before it was put in one, in a frame with its name', async () => {
    const was = lines('root');
    select('API', 'Worker');
    nestSelection();
    const card = selected();
    store().updateElement(card.id, { label: 'Core' } as Partial<PortalElement>);
    const before = store().elements;
    expect(await unpack(card.id)).toBe(true);
    expect(names('root')).toEqual(['API', 'DB', 'Gateway', 'Rules', 'Web', 'Worker', '[Core]']);
    expect(lines('root')).toEqual(was);
    const frame = selected();
    for (const name of ['API', 'Worker']) {
      const el = named('root', name);
      expect(key(el)).toBe(name);
      expect(el.x).toBeGreaterThan(frame.x);
      expect(el.y + el.height).toBeLessThan(frame.y + frame.height);
    }
    // Where the card was, as far as there's room on its left; what's on its right makes room
    expect(frame.y + frame.height / 2).toBe(card.y + card.height / 2);
    expect(named('root', 'DB').x).toBeGreaterThan(frame.x + frame.width);
    undoneAndRedone(before);
  });

  it('has what teammates have done in it since', async () => {
    select('API', 'Worker');
    nestSelection();
    const card = selected();
    const there = live(inside(card)).map((el) => ({ ...el }));
    recordSaved(inside(card), there);
    await whenCreated(inside(card));
    const queue = { ...store().createElement('queue', inside(card), 300, 400, 120, 60), id: 'q' };
    vi.mocked(api.apiGetDiagram).mockResolvedValueOnce({
      diagram: { elements: [...there.filter((el) => nameOf(el.id) !== 'Worker'), queue] },
    } as never);
    expect(await unpack(card.id)).toBe(true);
    expect(names('root')).toContain('queue');
    expect(names('root')).not.toContain('Worker');
  });

  it('knows what it works with by itself, named or not', async () => {
    store().addElement({
      ...store().createElement('ellipse', 'root', 300, 400, 80, 80),
      id: 'dot',
    });
    join('Worker', 'dot');
    const was = lines('root');
    select('Worker');
    nestSelection();
    expect(lines(inside(selected()))).toContain('Worker > ellipse');
    await unpack(selected().id);
    expect(names('root').filter((n) => n === 'ellipse')).toHaveLength(1);
    expect(lines('root')).toEqual(was);
  });

  it('brings the systems in it up a level', async () => {
    select('Worker', 'rules-card');
    nestSelection();
    await vi.waitFor(() => expect(diagrams().get('rules')!.parentDiagramId).not.toBe('root'));
    await unpack(selected().id);
    await vi.waitFor(() => expect(diagrams().get('rules')!.parentDiagramId).toBe('root'));
  });

  it('keeps a connector its diagram says nothing of, joined to all that was in it', async () => {
    openUp('API');
    const card = selected();
    expect(await unpack(card.id)).toBe(false); // (Nothing in it)
    const at = { diagramId: inside(card) };
    box('Reads', 0, 0, at);
    store().updateElement('Reads-label', at);
    box('Writes', 0, 200, at);
    store().updateElement('Writes-label', at);
    await unpack(card.id);
    expect(lines('root')).toContain('Gateway > [API]: REST');
    expect(lines('root')).toContain('[API] > DB: writes');

    // …or to the one part there is
    openUp('Worker');
    const worker = selected();
    box('Jobs', 0, 0, { diagramId: inside(worker) });
    store().updateElement('Jobs-label', { diagramId: inside(worker) });
    await unpack(worker.id);
    expect(lines('root')).toContain('Gateway > Jobs');
    expect(lines('root')).toContain('Jobs > DB');
  });

  it('has something drawn in it again, by its name, only once', async () => {
    openUp('API');
    const card = selected();
    const draw = (id: string, name: string, y: number) => {
      box(id, 0, y, { diagramId: inside(card) });
      store().updateElement(`${id}-label`, { diagramId: inside(card), text: name });
    };
    draw('Reads', 'Reads', 0);
    draw('db-again', 'db', 200); // (What it writes to, joined to it here)
    draw('web-again', 'Web', 400); // (Not joined to it here: another, maybe)
    const line = join('Reads', 'db-again', 'replica');
    store().updateElement(line, { diagramId: inside(card) });
    const words = store().elements.get(line)!.boundElements[0].id;
    store().updateElement(words, { diagramId: inside(card) });
    await unpack(card.id);
    expect(names('root').filter((n) => /^(db|web)$/i.test(n))).toEqual(['DB', 'Web', 'Web']);
    // What’s said of it both here and there is kept, unless it’s the same
    expect(lines('root')).toContain('Reads > DB: replica');
    expect(lines('root')).toContain('[API] > DB: writes');
  });
});
