import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Diagram, MavisElement, PortalElement } from '@mavisdraw/types';
import { diagramLink } from '@mavisdraw/math';
import { movedKey, threadNow } from '../components/comments/movedThreads';
import { cut, duplicate, pasteInPlace } from '../editor/actions';
import { findShapeNow } from '../editor/findShape';
import { shownLink } from '../editor/links';
import { shapeNow } from '../editor/movedShapes';
import { nestSelection, openUp, unpack } from '../editor/nesting';
import * as api from '../services/api';
import { markDiagramLoaded, resetDiagramSync } from '../services/diagramSync';
import { useDiagramStore } from '../stores/diagramStore';
import { useElementsStore } from '../stores/elementsStore';
import { useSelectionStore } from '../stores/selectionStore';

vi.mock('../services/api', async (original) => ({
  ...(await original<typeof api>()),
  apiCreateDiagram: vi.fn(async () => ({})),
  apiGetDiagram: vi.fn(async () => ({ diagram: { elements: [] } })),
  apiListDiagrams: vi.fn(async () => {
    throw new Error('offline');
  }),
  apiUpdateDiagram: vi.fn(async () => ({})),
}));

/** Comments on a shape and links to it, once it has gone to another diagram. */

const store = () => useElementsStore.getState();
const diagrams = () => useDiagramStore.getState().diagrams;
const now = (id: string) => shapeNow(id, store().elements);
const select = (...ids: string[]) => useSelectionStore.getState().selectMultiple(ids);
const goTo = (id: string) => useDiagramStore.setState({ activeDiagramId: id });

function add(id: string, x: number, type: 'rectangle' | 'frame' = 'rectangle'): void {
  const size = type === 'frame' ? [400, 200] : [120, 60];
  const el = store().createElement(type, 'root', x, type === 'frame' ? -40 : 0, size[0], size[1]);
  store().addElement({ ...el, id });
}

beforeEach(() => {
  const like = diagrams().values().next().value!;
  const diagram = (id: string, parentDiagramId: string | null): Diagram => ({
    ...{ ...like, id, projectId: 'p1', title: id, parentDiagramId, parentPortalId: null },
  });
  useDiagramStore.setState({
    diagrams: new Map([
      ['root', diagram('root', null)],
      ['pay', diagram('pay', 'root')],
    ]),
    activeDiagramId: 'root',
    diagramPath: ['root'],
  });
  resetDiagramSync(['root', 'pay']);
  for (const id of ['root', 'pay']) markDiagramLoaded(id);
  useElementsStore.setState({ elements: new Map(), history: [], historyIndex: -1 });
  add('api', 0);
  add('db', 400);
});

const thread = { id: 't', diagramId: 'root', elementId: 'api' };

describe('a shape cut and pasted on another diagram', () => {
  it('is found by what it was, with its comments and links to it', () => {
    expect(movedKey([thread], store().elements)).toBe('');
    select('api');
    cut();
    // (Not anywhere yet: the comment stays where it was)
    expect(now('api')).toBeUndefined();
    expect(threadNow(thread, store().elements)).toBe(thread);
    goTo('pay');
    const [there] = pasteInPlace();
    expect(now('api')?.id).toBe(there.id);
    expect(threadNow(thread, store().elements)).toMatchObject({
      diagramId: 'pay',
      elementId: there.id,
    });
    expect(movedKey([thread], store().elements)).toBe(`t pay ${there.id}`);
    expect(shownLink(diagramLink('root', 'api'), diagrams(), store().elements)).toMatchObject({
      diagramId: 'pay',
      shapeId: there.id,
    });

    // …and on from there, and back by undo
    select(there.id);
    cut();
    goTo('root');
    const [back] = pasteInPlace();
    expect([now('api')?.id, now(there.id)?.id]).toEqual([back.id, back.id]);
    for (let i = 0; i < 4; i++) store().undo();
    expect(now('api')?.id).toBe('api');
    expect(movedKey([thread], store().elements)).toBe('');
  });

  it('isn’t what a copy is, of it or of what it was', () => {
    select('api');
    duplicate();
    const copy = Array.from(store().elements.values()).find(
      (el) => el.type === 'rectangle' && el.id !== 'api' && el.id !== 'db',
    )!;
    store().deleteElements(['api']);
    expect(copy.was).toBeUndefined();
    expect(now('api')).toBeUndefined();

    select('db');
    cut();
    goTo('pay');
    const [there] = pasteInPlace();
    select(there.id);
    duplicate();
    store().deleteElements([there.id]);
    expect(now('db')).toBeUndefined();
  });
});

describe('a part of a map given a level of its own', () => {
  it('has its comments and links with it, inside and out again', async () => {
    select('api');
    nestSelection();
    const inside = now('api')!;
    expect(inside.diagramId).not.toBe('root');
    const card = Array.from(store().elements.values()).find((el) => el.type === 'portal')!;
    await unpack(card.id);
    const out = now('api')!;
    expect(out).toMatchObject({ diagramId: 'root', isDeleted: false });
    expect(out.id).not.toBe('api');
    // (What was said of the card is about the frame it's now)
    expect(now(card.id)?.type).toBe('frame');
    store().undo();
    expect(now('api')).toBe(store().elements.get(inside.id));
    store().undo();
    expect(now('api')?.id).toBe('api');
  });

  it('is what the frame or the box it was made from was', () => {
    openUp('db');
    expect(now('db')).toMatchObject({ type: 'portal', diagramId: 'root' });
    add('team', -20, 'frame');
    select('team');
    nestSelection();
    expect(now('team')).toMatchObject({ type: 'portal' } as Partial<PortalElement>);
    expect(now('api')?.diagramId).toBe((now('team') as PortalElement).targetDiagramId);
  });
});

it('is looked for on levels that haven’t been opened', async () => {
  resetDiagramSync(['root', 'pay']);
  markDiagramLoaded('root');
  const moved = { ...store().elements.get('api')!, id: 'new', diagramId: 'pay', was: ['api'] };
  store().discardElements(['api']);
  vi.mocked(api.apiGetDiagram).mockResolvedValueOnce({
    diagram: { elements: [moved], updatedAt: '2026-01-01T00:00:00.000Z' },
  } as never);
  expect((await findShapeNow('root', 'api'))?.id).toBe('new');
  expect(await findShapeNow('root', 'never-was')).toBeUndefined();
  expect((store().elements.get('new') as MavisElement).was).toEqual(['api']);
});
