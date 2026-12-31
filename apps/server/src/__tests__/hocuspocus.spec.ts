import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as Y from 'yjs';
import type { Hocuspocus } from '@hocuspocus/server';
import type { Document } from '@hocuspocus/server';
import {
  applyAccessChange,
  createHocuspocusServer,
  disconnectUser,
  loadedRoom,
  persistOpenDocuments,
  reapplyProjectAccess,
} from '../ws/hocuspocus.js';
import { levelChanged } from '../ws/levelChanged.js';
import { seedElements } from '../ws/ydocElements.js';
import { getDiagramWithState, updateDiagram } from '../services/diagramService.js';

vi.mock('../services/diagramService.js', () => ({
  getDiagram: vi.fn(),
  getDiagramMeta: vi.fn(),
  getDiagramWithState: vi.fn(),
  updateDiagram: vi.fn(async () => undefined),
  checkProjectAccess: vi.fn(),
}));

describe('createHocuspocusServer', () => {
  it('should create a Hocuspocus server instance', () => {
    const server = createHocuspocusServer();
    expect(server).toBeDefined();
    expect(typeof server.handleConnection).toBe('function');
  });

  it('should configure debounce settings', () => {
    const server = createHocuspocusServer();
    // The server should be created without errors
    expect(server).toBeTruthy();
  });
});

describe('what’s on a diagram changed', () => {
  const card = (targetDiagramId: string, isDeleted = false) => ({
    ...{ type: 'portal', targetDiagramId, isDeleted },
  });
  const diagram = {
    ...{ id: 'd1', projectId: 'p1', updatedAt: new Date(1000) },
    elements: [{ type: 'text' }, card('a'), card('b', true), card('a'), card('c')],
  };
  const room = (...projects: string[]) => ({
    connections: new Map(
      projects.map((projectId, i) => [i, { connection: { context: { user: { projectId } } } }]),
    ),
    broadcastStateless: vi.fn(),
  });

  it('is told once in each of the project’s open rooms, and to nobody else', () => {
    const [two, other, empty] = [room('p1', 'p1'), room('p2'), room()];
    const documents = new Map(Object.entries({ two, other, empty }));
    levelChanged({ documents } as never, diagram);
    expect(two.broadcastStateless.mock.calls.map(([m]) => JSON.parse(m))).toEqual([
      // With the levels it opens: whoever is in one that isn't among them is off the map
      {
        type: 'mavisdraw:level',
        id: 'd1',
        updatedAt: '1970-01-01T00:00:01.000Z',
        opens: ['a', 'c'],
      },
    ]);
    expect(other.broadcastStateless).not.toHaveBeenCalled();
    expect(empty.broadcastStateless).not.toHaveBeenCalled();
  });

  it('is told when its room has been stored', async () => {
    vi.mocked(getDiagramWithState).mockResolvedValue({ elements: [] } as never);
    vi.mocked(updateDiagram).mockResolvedValue(diagram as never);
    const server = createHocuspocusServer();
    server.configuration.debounce = 0;
    const somebody = await server.openDirectConnection('diagram:d1');
    const above = room('p1');
    server.documents.set('diagram:above', above as never);
    await somebody.transact((doc) => seedElements(doc, [{ id: 'box' }]));
    await vi.waitFor(() => expect(above.broadcastStateless).toHaveBeenCalledTimes(1));
    server.documents.delete('diagram:above');
    await somebody.disconnect();
  });
});

describe('persistOpenDocuments (graceful shutdown)', () => {
  beforeEach(() => vi.mocked(updateDiagram).mockClear());

  function openDoc(loading = false) {
    const doc = new Y.Doc() as Y.Doc & { isLoading: boolean };
    doc.isLoading = loading;
    return doc;
  }

  it('writes every loaded live document, skipping deleted elements', async () => {
    const a = openDoc();
    seedElements(a, [
      { id: 'kept', version: 1, isDeleted: false },
      { id: 'gone', version: 2, isDeleted: true },
    ]);
    const stillLoading = openDoc(true);
    const documents = new Map<string, unknown>([
      ['diagram:d1', a],
      ['diagram:d2', stillLoading],
    ]);

    await persistOpenDocuments({ documents } as unknown as Pick<Hocuspocus, 'documents'>);

    expect(updateDiagram).toHaveBeenCalledTimes(1);
    const [id, data] = vi.mocked(updateDiagram).mock.calls[0];
    expect(id).toBe('d1');
    expect((data.elements as { id: string }[]).map((e) => e.id)).toEqual(['kept']);
    expect(typeof data.yjsState).toBe('string');
  });

  it('one failing write does not stop the others', async () => {
    vi.mocked(updateDiagram).mockRejectedValueOnce(new Error('db down'));
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const documents = new Map<string, unknown>([
      ['diagram:d1', openDoc()],
      ['diagram:d2', openDoc()],
    ]);
    await expect(
      persistOpenDocuments({ documents } as unknown as Pick<Hocuspocus, 'documents'>),
    ).resolves.toBeUndefined();
    expect(updateDiagram).toHaveBeenCalledTimes(2);
    errors.mockRestore();
  });
});

describe('reading a live room', () => {
  it('only once it has loaded: until then it is empty, and the stored row is what it holds', () => {
    const loading = Object.assign(new Y.Doc(), { isLoading: true }) as unknown as Document;
    const loaded = Object.assign(new Y.Doc(), { isLoading: false }) as unknown as Document;
    const documents = new Map([
      ['diagram:a', loading],
      ['diagram:b', loaded],
    ]);
    expect(loadedRoom(documents, 'a')).toBeUndefined();
    expect(loadedRoom(documents, 'b')).toBe(loaded);
    expect(loadedRoom(documents, 'c')).toBeUndefined();
  });
});

describe('applyAccessChange (permissions change while connected)', () => {
  function room(users: Array<{ id: string; projectId: string }>) {
    const doc = new Y.Doc() as Y.Doc & { connections: Map<unknown, { connection: unknown }> };
    doc.connections = new Map();
    const conns = users.map((user) => {
      const connection = {
        context: { user },
        readOnly: false,
        close: vi.fn(),
        webSocket: { close: vi.fn() },
      };
      doc.connections.set(connection, { connection });
      return connection;
    });
    return { doc, conns };
  }

  it('disconnects a removed member and tells the room', () => {
    const { doc, conns } = room([
      { id: 'bob', projectId: 'p1' },
      { id: 'alice', projectId: 'p1' },
    ]);
    const server = { documents: new Map([['diagram:d1', doc]]) } as unknown as Pick<
      Hocuspocus,
      'documents'
    >;
    expect(applyAccessChange(server, 'p1', 'bob', null)).toBe(1);
    expect(conns[0].webSocket.close).toHaveBeenCalledWith(4403, 'Access revoked');
    expect(conns[1].webSocket.close).not.toHaveBeenCalled();
    expect(doc.getMap('signals').get('permissions')).toBe(1);
  });

  it('an account taken back has every socket closed, in every project', () => {
    const { doc, conns } = room([
      { id: 'squatter', projectId: 'p1' },
      { id: 'squatter', projectId: 'p2' },
      { id: 'someone', projectId: 'p1' },
    ]);
    const server = { documents: new Map([['diagram:d1', doc]]) } as unknown as Pick<
      Hocuspocus,
      'documents'
    >;
    expect(disconnectUser(server, 'squatter')).toBe(2);
    expect(conns[0].webSocket.close).toHaveBeenCalledWith(4403, 'Signed out');
    expect(conns[1].webSocket.close).toHaveBeenCalledWith(4403, 'Signed out');
    expect(conns[2].webSocket.close).not.toHaveBeenCalled();
  });

  it('makes a downgraded member read-only, and leaves other projects alone', () => {
    const { doc, conns } = room([
      { id: 'bob', projectId: 'p1' },
      { id: 'bob', projectId: 'p2' },
    ]);
    const server = { documents: new Map([['diagram:d1', doc]]) } as unknown as Pick<
      Hocuspocus,
      'documents'
    >;
    applyAccessChange(server, 'p1', 'bob', 'viewer');
    expect(conns[0].readOnly).toBe(true);
    expect(conns[1].readOnly).toBe(false);
    applyAccessChange(server, 'p1', 'bob', 'editor');
    expect(conns[0].readOnly).toBe(false);
  });

  it('a project leaving a workspace or going private re-checks everyone connected', async () => {
    const { doc, conns } = room([
      { id: 'owner', projectId: 'p1' },
      { id: 'teammate', projectId: 'p1' }, // had edit access through the workspace
      { id: 'passerby', projectId: 'p1' }, // was viewing it because it was public
      { id: 'teammate', projectId: 'p2' },
    ]);
    const server = { documents: new Map([['diagram:d1', doc]]) } as unknown as Pick<
      Hocuspocus,
      'documents'
    >;
    const accessOf = vi.fn(async (_p: string, userId: string) =>
      userId === 'owner' ? ('owner' as const) : null,
    );
    await reapplyProjectAccess(server, 'p1', accessOf);
    expect(accessOf.mock.calls.map((c) => c[1]).sort()).toEqual(['owner', 'passerby', 'teammate']);
    expect(conns[0].webSocket.close).not.toHaveBeenCalled();
    expect(conns[1].webSocket.close).toHaveBeenCalledWith(4403, 'Access revoked');
    expect(conns[2].webSocket.close).toHaveBeenCalledWith(4403, 'Access revoked');
    // The same person in another project's room is untouched
    expect(conns[3].webSocket.close).not.toHaveBeenCalled();
  });
});

describe('leaving a room and coming back', () => {
  const NAME = 'diagram:d1';
  const stored = { yjsState: null, elements: [], viewBackgroundColor: '#fff' };
  const settled = () => new Promise((resolve) => setTimeout(resolve, 5));

  /** Saves that finish when told to, in the order they were started. */
  function slowSaves() {
    const finish: (() => void)[] = [];
    vi.mocked(updateDiagram).mockImplementation(
      () => new Promise((resolve) => finish.push(() => resolve(undefined as never))),
    );
    return finish;
  }

  beforeEach(() => {
    vi.mocked(updateDiagram).mockReset();
    vi.mocked(getDiagramWithState).mockReset();
    vi.mocked(getDiagramWithState).mockResolvedValue(stored as never);
  });

  it('a room closed twice doesn’t take the one opened after it with it', async () => {
    vi.mocked(updateDiagram).mockResolvedValue(undefined as never);
    const server = createHocuspocusServer();
    await server.openDirectConnection(NAME);
    const old = server.documents.get(NAME)!;
    old.removeDirectConnection();
    await server.unloadDocument(old);
    expect(server.documents.has(NAME)).toBe(false);

    // Someone's back, in a fresh room, when a save of the old one is done
    await server.openDirectConnection(NAME);
    const fresh = server.documents.get(NAME)!;
    expect(fresh).not.toBe(old);
    await server.unloadDocument(old);

    // The next person joins the same room, not a third one
    expect(server.documents.get(NAME)).toBe(fresh);
    await server.openDirectConnection(NAME);
    expect(server.documents.get(NAME)).toBe(fresh);
    expect(fresh.getConnectionsCount()).toBe(2);
  });

  it('two people leaving at once, and back while it’s still being saved, meet again', async () => {
    const saves = slowSaves();
    const server = createHocuspocusServer();
    const olivia = await server.openDirectConnection(NAME);
    const eddie = await server.openDirectConnection(NAME);
    const old = server.documents.get(NAME)!;
    void olivia.disconnect();
    void eddie.disconnect();
    await settled();
    // (What the second of two sockets closing at once does)
    await server.unloadDocument(old);

    const back = server.openDirectConnection(NAME);
    await settled();
    // The room is read only once what was in the old one is saved
    expect(getDiagramWithState).toHaveBeenCalledTimes(1);
    while (saves.length > 0) {
      saves.shift()!();
      await settled();
    }
    await back;
    const fresh = server.documents.get(NAME)!;
    expect(fresh).toBeDefined();
    await server.openDirectConnection(NAME);
    expect(server.documents.get(NAME)).toBe(fresh);
    expect(fresh.getConnectionsCount()).toBe(2);
  });
});
