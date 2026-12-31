import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Diagram, MavisElement } from '@mavisdraw/types';

/**
 * Keeping the editor's diagram hierarchy and contents in step with the
 * server: nested diagrams are created once (parents first), contents are
 * loaded once without clobbering newer local edits, and diagrams teammates
 * add show up without disturbing ones already open. The API is mocked.
 */

vi.mock('../api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api')>();
  return {
    ...actual,
    apiCreateDiagram: vi.fn(async () => ({ diagram: {} })),
    apiGetDiagram: vi.fn(),
    apiListDiagrams: vi.fn(),
  };
});

const api = await import('../api');
const sync = await import('../diagramSync');
const { useElementsStore } = await import('../../stores/elementsStore');
const { useDiagramStore } = await import('../../stores/diagramStore');
const { recordSavedMeta, resetSaveTracking, savedVersions } = await import('../saveTracker');

const createDiagram = vi.mocked(api.apiCreateDiagram);
const getDiagram = vi.mocked(api.apiGetDiagram);
const listDiagrams = vi.mocked(api.apiListDiagrams);

function diagram(id: string, parentDiagramId: string | null = null, title = id): Diagram {
  return {
    id,
    projectId: 'p1',
    parentDiagramId,
    parentPortalId: null,
    title,
    viewBackgroundColor: '#ffffff',
    gridEnabled: true,
    gridSize: 20,
    renderMode: 'clean',
    layers: [],
    createdBy: 'u1',
    createdAt: 1,
    updatedAt: 1,
  };
}

/** The server's shape of a diagram (dates as strings). */
const serverDiagram = (d: Diagram, elements: MavisElement[] = []) =>
  ({
    ...d,
    elements,
    createdAt: new Date(d.createdAt).toISOString(),
    updatedAt: new Date(d.updatedAt).toISOString(),
  }) as never;

function box(id: string, version: number, x = 0, diagramId = 'root'): MavisElement {
  return {
    id,
    type: 'rectangle',
    diagramId,
    x,
    y: 0,
    width: 10,
    height: 10,
    version,
    isDeleted: false,
  } as MavisElement;
}

/** A promise you settle by hand. */
function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  sync.resetDiagramSync(['root']);
  resetSaveTracking();
  useDiagramStore.setState({
    diagrams: new Map([['root', diagram('root')]]),
    activeDiagramId: 'root',
  });
  useElementsStore.setState({ elements: new Map(), history: [], historyIndex: -1 });
});

describe('creating nested diagrams on the server', () => {
  it('creates missing ancestors first, each once, even when asked concurrently', async () => {
    const a = diagram('a', 'root');
    const b = diagram('b', 'a');
    useDiagramStore.setState((s) => ({ diagrams: new Map(s.diagrams).set('a', a).set('b', b) }));

    await Promise.all([sync.ensureDiagramOnServer(b), sync.ensureDiagramOnServer(b)]);
    expect(createDiagram.mock.calls.map(([input]) => input.id)).toEqual(['a', 'b']);
    expect(createDiagram).toHaveBeenCalledWith({
      id: 'b',
      projectId: 'p1',
      parentDiagramId: 'a',
      parentPortalId: null,
      title: 'b',
    });
    // Known now: no more requests
    await sync.ensureDiagramOnServer(b);
    expect(createDiagram).toHaveBeenCalledTimes(2);
  });

  it('a failed create is retried the next time', async () => {
    const a = diagram('a', 'root');
    createDiagram.mockRejectedValueOnce(new Error('offline'));
    await expect(sync.ensureDiagramOnServer(a)).rejects.toThrow('offline');
    await sync.ensureDiagramOnServer(a);
    expect(createDiagram).toHaveBeenCalledTimes(2);
  });

  it('its contents wait for a level that is still being created', async () => {
    let created = () => {};
    createDiagram.mockImplementationOnce(
      () => new Promise<never>((done) => (created = () => done(undefined as never))),
    );
    sync.registerNewDiagram(diagram('a', 'root'));
    let waited = false;
    const wait = sync.whenCreated('a')!.then(() => (waited = true));
    await new Promise((r) => setTimeout(r, 5));
    expect(waited).toBe(false);
    created();
    await wait;
    // Nothing to wait for: one there already, or whose create failed
    expect(sync.whenCreated('a')).toBeNull();
    expect(sync.whenCreated('root')).toBeNull();
    createDiagram.mockRejectedValueOnce(new Error('offline'));
    sync.registerNewDiagram(diagram('b', 'root'));
    await sync.whenCreated('b');
  });

  it('a diagram drawn in the editor is created right away, and needs no load', async () => {
    const a = diagram('a', 'root');
    sync.registerNewDiagram(a);
    expect(sync.isDiagramLoaded('a')).toBe(true);
    await vi.waitFor(() => expect(createDiagram).toHaveBeenCalledTimes(1));
    // Its (empty) contents count as saved
    expect(savedVersions('a')?.size).toBe(0);
  });
});

describe('loading contents', () => {
  it('loads once, keeps newer local edits, and records what the server has', async () => {
    useElementsStore.setState({
      elements: new Map([
        ['mine', box('mine', 5, 99)],
        ['stale', box('stale', 1, 0)],
      ]),
    });
    const undoSteps = useElementsStore.getState().history.length;
    const pending = deferred<{ diagram: never }>();
    getDiagram.mockReturnValueOnce(pending.promise);

    const first = sync.loadDiagramElements('root');
    const second = sync.loadDiagramElements('root');
    pending.resolve({
      diagram: serverDiagram(diagram('root'), [
        box('mine', 3, 1),
        box('stale', 2, 50),
        box('new', 1),
      ]),
    });
    await Promise.all([first, second]);

    expect(getDiagram).toHaveBeenCalledTimes(1);
    const els = useElementsStore.getState().elements;
    expect(els.get('mine')).toMatchObject({ version: 5, x: 99 }); // local edit is newer
    expect(els.get('stale')).toMatchObject({ version: 2, x: 50 });
    expect(els.get('new')).toBeTruthy();
    expect(Object.fromEntries(savedVersions('root')!)).toEqual({ mine: 3, stale: 2, new: 1 });
    // Loading isn't an edit: nothing to undo
    expect(useElementsStore.getState().history).toHaveLength(undoSteps);

    await sync.loadDiagramElements('root');
    expect(getDiagram).toHaveBeenCalledTimes(1);
  });

  it('a diagram the server has never seen counts as loaded (and empty)', async () => {
    getDiagram.mockRejectedValueOnce(new api.ApiError('Diagram not found', 404));
    await sync.loadDiagramElements('fresh');
    expect(sync.isDiagramLoaded('fresh')).toBe(true);
  });

  it('a load begun for a project since left (or opened again) changes nothing', async () => {
    const pending = deferred<{ diagram: never }>();
    getDiagram.mockReturnValueOnce(pending.promise);
    const late = sync.loadDiagramElements('root');
    sync.resetDiagramSync(['root']);
    pending.resolve({ diagram: serverDiagram(diagram('root'), [box('late', 1)]) });
    await late;
    expect(useElementsStore.getState().elements.has('late')).toBe(false);
    // Not taken for loaded: it loads when it's next asked for
    expect(sync.isDiagramLoaded('root')).toBe(false);
    getDiagram.mockResolvedValueOnce({ diagram: serverDiagram(diagram('root'), [box('x', 1)]) });
    await sync.loadDiagramElements('root');
    expect(useElementsStore.getState().elements.has('x')).toBe(true);
  });

  it('any other failure is reported and the load can be retried', async () => {
    getDiagram.mockRejectedValueOnce(new api.ApiError('Access denied', 403));
    await expect(sync.loadDiagramElements('root')).rejects.toMatchObject({ statusCode: 403 });
    expect(sync.isDiagramLoaded('root')).toBe(false);

    getDiagram.mockResolvedValueOnce({ diagram: serverDiagram(diagram('root'), [box('x', 1)]) });
    await sync.loadDiagramElements('root');
    expect(useElementsStore.getState().elements.has('x')).toBe(true);
  });
});

describe('levels teammates change while they aren’t open here', () => {
  const at = (n: number) => new Date(n).toISOString();
  /** The server's level "a", as it was at a time. */
  const serve = (time: number, ...elements: MavisElement[]) =>
    getDiagram.mockResolvedValueOnce({
      diagram: serverDiagram({ ...diagram('a', 'root'), updatedAt: time }, elements),
    });
  const here = () =>
    Array.from(useElementsStore.getState().elements.values())
      .filter((el) => el.diagramId === 'a' && !el.isDeleted)
      .map((el) => `${el.id}@${el.x}`)
      .sort();
  const edit = (...els: MavisElement[]) =>
    useElementsStore.setState((s) => ({
      elements: new Map([...s.elements, ...els.map((el) => [el.id, el] as const)]),
    }));
  const inA = (id: string, version: number, x = 0) => box(id, version, x, 'a');
  const changed = (id: string, updatedAt: string, ...opens: string[]) =>
    sync.levelChanged({ id, updatedAt, opens });

  beforeEach(async () => {
    const a = diagram('a', 'root');
    useDiagramStore.setState((s) => ({ diagrams: new Map(s.diagrams).set('a', a) }));
    serve(100, inA('kept', 1), inA('moved', 1), inA('gone', 1));
    await sync.catchUp('a');
    expect(here()).toEqual(['gone@0', 'kept@0', 'moved@0']);
    getDiagram.mockClear();
  });

  it('are taken again once, when the server says so, and not otherwise', async () => {
    await sync.catchUp('a');
    // (What this tab has already, by the server's clock)
    expect(changed('a', at(100))).toBe(false);
    expect(changed('never-opened', at(200))).toBe(false);
    expect(sync.isUpToDate('a')).toBe(true);
    await sync.catchUp('a');
    expect(getDiagram).not.toHaveBeenCalled();

    expect(changed('a', at(200))).toBe(true);
    expect(sync.isUpToDate('a')).toBe(false);
    serve(200, inA('kept', 1), inA('moved', 2, 50), inA('new', 1, 9));
    await Promise.all([sync.catchUp('a'), sync.catchUp('a', { always: true })]);
    expect(here()).toEqual(['kept@0', 'moved@50', 'new@9']);
    expect(sync.isUpToDate('a')).toBe(true);
    expect(getDiagram).toHaveBeenCalledTimes(1);
    // …and that's saved, by definition; it isn't a step to undo
    expect(Object.fromEntries(savedVersions('a')!)).toEqual({ kept: 1, moved: 2, new: 1 });
    expect(useElementsStore.getState().history).toEqual([]);
  });

  it('keep what was edited here and isn’t saved yet, for the save to compare', async () => {
    edit(inA('moved', 2, 7), { ...inA('kept', 2), isDeleted: true }, inA('mine', 1, 3));
    serve(200, inA('kept', 3, 1), inA('moved', 5, 50), inA('gone', 1));
    await sync.catchUp('a', { always: true });
    expect(here()).toEqual(['gone@0', 'mine@3', 'moved@7']);
    // Checked against what each edit was based on
    expect(Object.fromEntries(savedVersions('a')!)).toEqual({ kept: 1, moved: 1, gone: 1 });
  });

  it('are left as they are if the server can’t be asked, and asked for again later', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    changed('a', at(200));
    getDiagram.mockRejectedValueOnce(new Error('offline'));
    await sync.catchUp('a');
    expect(here()).toHaveLength(3);
    expect(sync.isUpToDate('a')).toBe(false);
    serve(200);
    await sync.catchUp('a');
    expect(here()).toEqual([]);
  });

  it('are the live room’s business once they’re open', async () => {
    changed('a', at(200));
    let answer = () => {};
    getDiagram.mockImplementationOnce(
      () =>
        new Promise((done) => {
          answer = () => done({ diagram: serverDiagram(diagram('a', 'root'), []) });
        }),
    );
    const asked = sync.catchUp('a');
    useDiagramStore.setState({ activeDiagramId: 'a' });
    answer();
    await asked;
    expect(here()).toHaveLength(3);
    await sync.catchUp('a', { always: true });
    expect(getDiagram).toHaveBeenCalledTimes(1);
  });

  it('all come at once for what reads the whole map: new ones, changed ones, no others', async () => {
    const list = (id: string, time: number, isLive?: boolean) => ({
      ...(serverDiagram({ ...diagram(id, 'root'), updatedAt: time }) as object),
      ...(isLive ? { isLive } : {}),
    });
    const ask = async (...levels: object[]) => {
      getDiagram.mockClear();
      listDiagrams.mockResolvedValueOnce({ diagrams: levels as never });
      getDiagram.mockImplementation(async (id) => ({
        diagram: serverDiagram({ ...diagram(id, 'root'), updatedAt: 300 }, [
          box(`in-${id}`, 1, 0, id),
        ]),
      }));
      await sync.catchUpLevels();
      return getDiagram.mock.calls.map(([id]) => id).sort();
    };
    // (The one that's open is live)
    sync.markDiagramLoaded('root', at(1));
    expect(await ask(list('root', 1), list('a', 100), list('b', 100))).toEqual(['b']);
    expect(useElementsStore.getState().elements.has('in-b')).toBe(true);
    expect(await ask(list('root', 1), list('a', 200), list('b', 300))).toEqual(['a']);
    expect(await ask(list('root', 1), list('a', 300), list('b', 300))).toEqual([]);
    // What's drawn there may not be stored yet
    expect(await ask(list('root', 1, true), list('a', 300), list('b', 300, true))).toEqual(['b']);

    // One that has never been here must be: a file without it would have a hole
    getDiagram.mockRejectedValue(new Error('offline'));
    listDiagrams.mockResolvedValueOnce({
      diagrams: [list('root', 1), list('a', 300), list('b', 300), list('c', 1)] as never,
    });
    await expect(sync.catchUpLevels()).rejects.toThrow('offline');
  });

  it('above the one that’s open are taken again when a system came or went there', async () => {
    const card = (id: string, target: string) =>
      ({ ...inA(id, 1), type: 'portal', targetDiagramId: target }) as MavisElement;
    serve(200, inA('kept', 1), card('to-b', 'b'), card('to-c', 'c'));
    await sync.catchUp('a', { always: true });
    useDiagramStore.setState((s) => ({
      diagrams: new Map(s.diagrams).set('b', diagram('b', 'a')),
      activeDiagramId: 'b',
    }));
    getDiagram.mockClear();
    // Something else drawn there: that can wait until it's needed
    changed('a', at(300), 'c', 'b');
    expect(getDiagram).not.toHaveBeenCalled();
    serve(400, inA('kept', 1), card('to-c', 'c'));
    changed('a', at(400), 'c');
    await vi.waitFor(() => expect(here()).toEqual(['kept@0', 'to-c@0']));
    // …and back, by undo, however soon
    serve(500, inA('kept', 1), card('to-b', 'b'), card('to-c', 'c'));
    changed('a', at(500), 'b', 'c');
    await vi.waitFor(() => expect(here()).toEqual(['kept@0', 'to-b@0', 'to-c@0']));

    // Opened by a link, what's above it hasn't been passed on the way
    getDiagram.mockReset();
    getDiagram.mockImplementation(async (id) => ({ diagram: serverDiagram(diagram(id)) }));
    await sync.catchUpAbove();
    expect(getDiagram.mock.calls).toEqual([['root']]);
  });
});

describe('diagrams teammates added', () => {
  it('appear, without replacing diagrams already open; concurrent refreshes share a request', async () => {
    // Renamed locally, not saved yet
    recordSavedMeta(diagram('root'));
    useDiagramStore.setState({
      diagrams: new Map([
        ['root', { ...diagram('root', null, 'My local title'), updatedAt: Date.now() }],
      ]),
    });
    const pending = deferred<{ diagrams: never[] }>();
    listDiagrams.mockReturnValueOnce(pending.promise as never);

    const one = sync.refreshDiagramList('p1');
    const two = sync.refreshDiagramList('p1');
    pending.resolve({
      diagrams: [
        serverDiagram(diagram('root', null, 'Server title')),
        serverDiagram(diagram('theirs', 'root', 'Payments')),
      ],
    });
    await Promise.all([one, two]);

    expect(listDiagrams).toHaveBeenCalledTimes(1);
    const diagrams = useDiagramStore.getState().diagrams;
    expect(diagrams.get('root')?.title).toBe('My local title');
    expect(diagrams.get('theirs')).toMatchObject({ title: 'Payments', parentDiagramId: 'root' });
    // It exists on the server: saving into it never tries to create it
    await sync.ensureDiagramOnServer(diagrams.get('theirs')!);
    expect(createDiagram).not.toHaveBeenCalled();
  });

  it('take the names teammates gave them, and go when they delete them', async () => {
    const mine = [diagram('root'), diagram('a', 'root', 'Old name'), diagram('b', 'root', 'Gone')];
    // Drawn here a moment ago: the server hasn't heard of it, which isn't deleted
    mine.push(diagram('new', 'root', 'Just drawn'));
    useDiagramStore.setState({ diagrams: new Map(mine.map((d) => [d.id, d])) });
    sync.resetDiagramSync(['root', 'a', 'b']);
    for (const d of mine) recordSavedMeta(d);
    listDiagrams.mockResolvedValueOnce({
      diagrams: [serverDiagram(diagram('root')), serverDiagram(diagram('a', 'root', 'New name'))],
    } as never);
    await sync.refreshDiagramList('p1');
    const { diagrams } = useDiagramStore.getState();
    expect([...diagrams.keys()]).toEqual(['root', 'a', 'new']);
    expect(diagrams.get('a')?.title).toBe('New name');
  });

  it('what this tab has done since the list was asked for isn’t undone by it', async () => {
    const mine = [diagram('root'), diagram('a', 'root', 'Old'), diagram('b', 'root', 'Moved')];
    useDiagramStore.setState({ diagrams: new Map(mine.map((d) => [d.id, d])) });
    sync.resetDiagramSync(mine.map((d) => d.id));
    for (const d of mine) recordSavedMeta(d);
    // The answer, as things were when it was asked for…
    const pending = deferred<{ diagrams: never[] }>();
    listDiagrams.mockReturnValueOnce(pending.promise as never);
    const asked = sync.refreshDiagramList('p1');
    // …and before it's here, one is drawn, one renamed and one moved, all saved
    const drawn = diagram('new', 'root', 'Just drawn');
    const renamed = { ...diagram('a', 'root', 'New'), updatedAt: Date.now() };
    const place = { parentDiagramId: 'a', parentPortalId: null };
    useDiagramStore.setState((s) => ({
      diagrams: new Map(s.diagrams)
        .set('new', drawn)
        .set('a', renamed)
        .set('b', { ...mine[2], ...place }),
    }));
    await sync.ensureDiagramOnServer(drawn);
    recordSavedMeta(renamed);
    sync.noteTold('a');
    await sync.saveMoves(new Map([['b', place]]));
    pending.resolve({ diagrams: mine.map((d) => serverDiagram(d)) });
    await asked;
    const { diagrams } = useDiagramStore.getState();
    expect(diagrams.has('new')).toBe(true);
    expect(diagrams.get('a')?.title).toBe('New');
    expect(diagrams.get('b')?.parentDiagramId).toBe('a');

    // The next answer has them; what it says is so
    const later = [drawn, { ...renamed, title: 'Newer' }, { ...mine[2], ...place }, mine[0]];
    listDiagrams.mockResolvedValueOnce({ diagrams: later.map((d) => serverDiagram(d)) } as never);
    await sync.refreshDiagramList('p1');
    expect(useDiagramStore.getState().diagrams.get('a')?.title).toBe('Newer');
  });

  it('a level someone is in stays under them when a teammate deletes it', async () => {
    const mine = [diagram('root'), diagram('a', 'root', 'Payments')];
    useDiagramStore.setState({
      diagrams: new Map(mine.map((d) => [d.id, d])),
      activeDiagramId: 'a',
      diagramPath: ['root', 'a'],
    });
    sync.resetDiagramSync(['root', 'a']);
    listDiagrams.mockResolvedValueOnce({ diagrams: [serverDiagram(diagram('root'))] } as never);
    await sync.refreshDiagramList('p1');
    expect(useDiagramStore.getState().diagrams.has('a')).toBe(true);
  });

  it('a failed refresh leaves things as they were', async () => {
    listDiagrams.mockRejectedValueOnce(new Error('offline'));
    await sync.refreshDiagramList('p1');
    expect([...useDiagramStore.getState().diagrams.keys()]).toEqual(['root']);
  });

  it('going to a diagram nobody has heard of fails cleanly', async () => {
    listDiagrams.mockResolvedValueOnce({ diagrams: [serverDiagram(diagram('root'))] } as never);
    expect(await sync.goToDiagram('deleted-long-ago')).toBe(false);
    expect(useDiagramStore.getState().activeDiagramId).toBe('root');
  });
});
