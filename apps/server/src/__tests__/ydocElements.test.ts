import { describe, it, expect } from 'vitest';
import * as Y from 'yjs';
import {
  writeElement,
  readElements,
  readLiveElements,
  seedElements,
  mergeElements,
  replaceElements,
  encodeState,
  applyState,
  patchElements,
} from '../ws/ydocElements.js';

const el = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  type: 'rectangle',
  x: 0,
  y: 0,
  version: 1,
  isDeleted: false,
  ...extra,
});

function byId(doc: Y.Doc) {
  return Object.fromEntries(readElements(doc).map((e) => [e.id, e]));
}

describe('ydoc element helpers', () => {
  it('writes only changed properties so concurrent edits merge', () => {
    // Two replicas of the same element
    const a = new Y.Doc();
    const b = new Y.Doc();
    seedElements(a, [el('s1')]);
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));

    // Alice moves it, Bob recolours it — concurrently
    writeElement(a.getMap('elements'), el('s1', { x: 100, version: 2 }));
    writeElement(b.getMap('elements'), el('s1', { strokeColor: '#f00', version: 2 }));
    Y.applyUpdate(a, Y.encodeStateAsUpdate(b));
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));

    for (const doc of [a, b]) {
      expect(byId(doc).s1.x).toBe(100);
      expect(byId(doc).s1.strokeColor).toBe('#f00');
    }
  });

  it('merge from REST only applies newer versions', () => {
    const doc = new Y.Doc();
    seedElements(doc, [el('s1', { x: 50, version: 5 })]);
    const { written, conflicts } = mergeElements(doc, [
      el('s1', { x: 1, version: 3 }), // stale client: ignored
      el('s2', { version: 1 }), // new element: added
    ]);
    expect(written).toBe(1);
    expect(conflicts).toEqual(['s1']);
    expect(byId(doc).s1.x).toBe(50);
    expect(byId(doc).s2).toBeDefined();
  });

  it('merge never removes elements a REST client did not mention', () => {
    const doc = new Y.Doc();
    seedElements(doc, [el('s1'), el('s2')]);
    mergeElements(doc, [el('s1', { version: 2 })]);
    expect(Object.keys(byId(doc)).sort()).toEqual(['s1', 's2']);
  });

  it('restore replaces contents and wins over every live version', () => {
    const doc = new Y.Doc();
    seedElements(doc, [el('s1', { x: 9, version: 7 }), el('s2', { version: 3 })]);
    replaceElements(doc, [el('s1', { x: 1, version: 2 })]);
    const now = byId(doc);
    expect(now.s1.x).toBe(1);
    expect(now.s1.version).toBe(8);
    expect(now.s2.isDeleted).toBe(true);
  });

  it('with base versions, an edit applies only if nobody changed the element since', () => {
    const doc = new Y.Doc();
    seedElements(doc, [el('a', { x: 0, version: 50 }), el('b', { x: 0, version: 4 })]);
    // A teammate dragged "a" many times (v50); this client recoloured "a" from
    // an old copy (v5) and moved "b" from the current one (v4)
    const out = mergeElements(doc, {
      elements: [el('a', { strokeColor: 'red', version: 6 }), el('b', { x: 99, version: 5 })],
      baseVersions: { a: 5, b: 4 },
    });
    expect(out.conflicts).toEqual(['a']);
    expect(byId(doc).a.strokeColor).toBeUndefined();
    expect(byId(doc).b.x).toBe(99);
  });

  it('a high edit count from a stale tab no longer wins', () => {
    const doc = new Y.Doc();
    seedElements(doc, [el('a', { x: 10, width: 300, version: 20 })]);
    const out = mergeElements(doc, {
      elements: [el('a', { x: 500, version: 80 })], // dragged a lot, from a v3 copy
      baseVersions: { a: 3 },
    });
    expect(out.conflicts).toEqual(['a']);
    expect(byId(doc).a.x).toBe(10);
    expect(byId(doc).a.width).toBe(300);
  });

  it('the same edit arriving twice (live and by saving) is no conflict', () => {
    const doc = new Y.Doc();
    const edited = {
      id: 'a',
      version: 2,
      x: 5,
      startBinding: { gap: 4, anchor: [0, 0.5], elementId: 'b' },
      updatedAt: 100,
    };
    // The live room has it already…
    seedElements(doc, [edited]);
    // …and the save, made against what was there before, has it too (a
    // stored object's properties come back in another order)
    const again = {
      ...edited,
      startBinding: { elementId: 'b', gap: 4, anchor: [0, 0.5] },
      updatedAt: 101,
    };
    const out = mergeElements(doc, { elements: [again], baseVersions: { a: 1 } });
    expect(out).toEqual({ written: 0, conflicts: [] });
    // Someone else's change that got to the same version still is one
    const theirs = mergeElements(doc, {
      elements: [{ ...again, x: 9 }],
      baseVersions: { a: 1 },
    });
    expect(theirs.conflicts).toEqual(['a']);
    expect(readElements(doc)[0].x).toBe(5);
  });

  it('a copy older than the base it claims is a conflict, not an overwrite', () => {
    // The base says "I last saw v6" but the copy is v2: the tab never took in
    // the teammate's v6 (the C1 bug); writing it would revert their work
    const doc = new Y.Doc();
    seedElements(doc, [el('a', { x: 999, version: 6 })]);
    const out = mergeElements(doc, {
      elements: [el('a', { x: 0, version: 2 })],
      baseVersions: { a: 6 },
    });
    expect(out.conflicts).toEqual(['a']);
    expect(byId(doc).a.x).toBe(999);
  });

  it('unchanged elements are skipped (no version churn)', () => {
    const doc = new Y.Doc();
    seedElements(doc, [el('a', { version: 7 })]);
    const out = mergeElements(doc, { elements: [el('a', { version: 7 })], baseVersions: { a: 7 } });
    expect(out).toEqual({ written: 0, conflicts: [] });
    expect(byId(doc).a.version).toBe(7);
  });

  it('deletes become tombstones, unless a teammate edited the element since', () => {
    const doc = new Y.Doc();
    seedElements(doc, [el('a', { version: 3 }), el('b', { version: 9 })]);
    const out = mergeElements(doc, {
      elements: [],
      deletedIds: ['a', 'b', 'never-saved'],
      baseVersions: { a: 3, b: 2 },
    });
    expect(out.conflicts).toEqual(['b']);
    expect(byId(doc).a).toMatchObject({ isDeleted: true, version: 4 });
    expect(byId(doc).b.isDeleted).toBe(false);
  });

  it('a stale save never resurrects a deleted element', () => {
    const doc = new Y.Doc();
    seedElements(doc, [el('a', { version: 3 })]);
    mergeElements(doc, { elements: [], deletedIds: ['a'], baseVersions: { a: 3 } });
    const out = mergeElements(doc, {
      elements: [el('a', { x: 1, version: 4 })],
      baseVersions: { a: 3 },
    });
    expect(out.conflicts).toEqual(['a']);
    expect(byId(doc).a.isDeleted).toBe(true);
  });

  it('live elements leave out soft-deleted ones', () => {
    const doc = new Y.Doc();
    seedElements(doc, [el('s1'), el('s2', { isDeleted: true })]);
    expect(readLiveElements(doc).map((e) => e.id)).toEqual(['s1']);
    expect(readElements(doc)).toHaveLength(2);
  });

  it('round-trips the CRDT state through base64', () => {
    const doc = new Y.Doc();
    seedElements(doc, [el('s1', { x: 42 })]);
    const copy = new Y.Doc();
    applyState(copy, encodeState(doc));
    expect(byId(copy).s1.x).toBe(42);
  });
});

describe('patchElements (server-side edits, e.g. a rename)', () => {
  it('changes only the given properties, as an edit that open tabs see', () => {
    const doc = new Y.Doc();
    seedElements(doc, [el('t1', { text: 'API', version: 4 }), el('t2', { isDeleted: true })]);
    const peer = new Y.Doc();
    Y.applyUpdate(peer, Y.encodeStateAsUpdate(doc));
    doc.on('update', (u: Uint8Array) => Y.applyUpdate(peer, u));

    const changed = patchElements(doc, [
      { id: 't1', changes: { text: 'Core API' } },
      { id: 't2', changes: { text: 'x' } }, // deleted: left alone
      { id: 'nope', changes: { text: 'x' } }, // missing: skipped
    ]);
    expect(changed).toEqual(['t1']);
    expect(byId(peer).t1).toMatchObject({ text: 'Core API', version: 5, x: 0, type: 'rectangle' });
    expect(byId(peer).t2).not.toHaveProperty('text');
  });

  it('merges a table cell by cell and row by row', () => {
    const table = (extra: Record<string, unknown> = {}) =>
      el('t', {
        type: 'table',
        rows: { r1: { at: 0, size: 40 } },
        cells: { 'r1:c1': { text: 'a' }, 'r1:c2': { text: 'b' } },
        ...extra,
      });
    const a = new Y.Doc();
    const b = new Y.Doc();
    seedElements(a, [table()]);
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    writeElement(
      a.getMap('elements'),
      table({ version: 2, cells: { 'r1:c1': { text: 'A' }, 'r1:c2': { text: 'b' } } }),
    );
    writeElement(
      b.getMap('elements'),
      table({
        version: 2,
        rows: { r1: { at: 0, size: 40 }, r2: { at: 1, size: 40 } },
        cells: { 'r1:c1': { text: 'a' } },
      }),
    );
    Y.applyUpdate(a, Y.encodeStateAsUpdate(b));
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    expect(byId(a).t).toEqual(byId(b).t);
    expect(byId(a).t).toMatchObject({ rows: { r2: { at: 1 } }, cells: { 'r1:c1': { text: 'A' } } });
    expect((byId(a).t.cells as Record<string, unknown>)['r1:c2']).toBeUndefined();
  });

  it('keeps a table whole through a save, a restore and the database', () => {
    const parts = { cells: { 'r1:c1': { text: 'a' } }, rows: { r1: { at: 0, size: 40 } } };
    const table = el('t', parts);
    const doc = new Y.Doc();
    seedElements(doc, [table]);
    expect(mergeElements(doc, [{ ...table, version: 2, cells: {} }]).written).toBe(1);
    expect(byId(doc).t.cells).toEqual({});
    replaceElements(doc, [table]);
    const copy = new Y.Doc();
    applyState(copy, encodeState(doc));
    expect(byId(copy).t).toMatchObject(parts);
  });
});
