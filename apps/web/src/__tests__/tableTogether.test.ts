import { beforeEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import type { MavisElement, TableElement } from '@mavisdraw/types';
import { cellBox, insertTracks, resizeTracks, shapesInCells, tableLayout } from '@mavisdraw/math';
import { readElement, writeElement } from '../collab/ydocElements';
import { tableOf } from '../editor/cellPaste';
import { newNote } from '../editor/notes';
import { putBackInCells } from '../stores/cellShapes';
import { useElementsStore } from '../stores/elementsStore';
import { usePermissionStore } from '../stores/permissionStore';

/** Two people changing the rows of one table at the same moment, with shapes in its cells. */

type Elements = Map<string, MavisElement>;
const store = () => useElementsStore.getState();
const open = (elements: Elements) =>
  useElementsStore.setState({ elements, history: [], historyIndex: -1 });
const tableIn = (elements: Elements) => elements.get('t') as TableElement;
const rowId = (i: number) => tableLayout(tableIn(store().elements)).rows[i].id;

/** Which row a shape is in, and how far from its cell's corner. */
function where(elements: Elements, name: string) {
  const live = Array.from(elements.values()).filter((el) => !el.isDeleted);
  const found = shapesInCells(tableIn(elements), live).find((s) =>
    s.elements.some((el) => el.id === name),
  );
  if (!found) return null;
  const { rows } = tableLayout(tableIn(elements));
  return [
    rows.findIndex((row) => row.id === found.cell.row),
    Math.round(found.x),
    Math.round(found.y),
  ];
}

/** Both of these done to what's open, by two people who hadn't seen the other's. */
function atOnce(ana: () => void, ben: () => void) {
  const start = store().elements;
  const docs = [new Y.Doc(), new Y.Doc()];
  for (const el of start.values()) writeElement(docs[0].getMap('elements'), el);
  Y.applyUpdate(docs[1], Y.encodeStateAsUpdate(docs[0]));
  const theirs = [ana, ben].map((change, i) => {
    open(start);
    change();
    const { elements } = store();
    docs[i].transact(() => {
      for (const [id, el] of elements) {
        if (el !== start.get(id)) writeElement(docs[i].getMap('elements'), el);
      }
    });
    return elements;
  });
  Y.applyUpdate(docs[1], Y.encodeStateAsUpdate(docs[0]));
  Y.applyUpdate(docs[0], Y.encodeStateAsUpdate(docs[1]));
  // What each has once the other's arrived, and what each puts right in it
  return docs.map((doc, i) => {
    const merged: Elements = new Map();
    doc.getMap('elements').forEach((value, id) => merged.set(id, readElement(value)!));
    open(merged);
    const fixes = putBackInCells(theirs[i], merged, 't');
    store().updateElementsSilent(fixes);
    return { merged, fixes, after: store().elements };
  });
}

beforeEach(() => {
  open(new Map());
  usePermissionStore.setState({ canEdit: true });
  const words = [['To do'], [''], ['']].map((row) => row.map((text) => ({ text })));
  store().addElement({ ...tableOf(words, { x: 400, y: 300 }), id: 't' });
  const table = tableIn(store().elements);
  store().updateElement(
    't',
    resizeTracks(
      table,
      'column',
      tableLayout(table).columns.map((c) => c.id),
      200,
    ),
  );
  const now = tableIn(store().elements);
  const at = cellBox(now, { row: rowId(2), column: tableLayout(now).columns[0].id })!;
  const note = newNote('root-diagram', now.x + at.x + 12, now.y + at.y + 6, 60, 28);
  store().addElement({ ...note, id: 'n' } as MavisElement);
});

const addRow = (at: number, id: string) => () =>
  store().updateElement('t', insertTracks(tableIn(store().elements), 'row', at, [id]));
const makeHigher = (row: number, size: number) => () =>
  store().updateElement('t', resizeTracks(tableIn(store().elements), 'row', [rowId(row)], size));

describe('two people change a table’s rows at once', () => {
  it('each adds a row above a note: it’s two down, in its cell as it was', () => {
    expect(where(store().elements, 'n')).toEqual([2, 12, 6]);
    const both = atOnce(addRow(1, 'ana'), addRow(2, 'ben'));
    for (const { merged, after } of both) {
      expect(tableLayout(tableIn(merged)).rows).toHaveLength(5);
      // (Only one of the two moves was kept)
      expect(where(merged, 'n')?.[0]).not.toBe(4);
      expect(where(after, 'n')).toEqual([4, 12, 6]);
    }
    expect(both[0].after.get('n')).toMatchObject({
      x: both[1].after.get('n')!.x,
      y: both[1].after.get('n')!.y,
    });
  });

  it('one adds a row, the other makes one higher', () => {
    for (const { after } of atOnce(addRow(1, 'ana'), makeHigher(1, 90))) {
      expect(where(after, 'n')).toEqual([3, 12, 6]);
    }
  });

  it('nothing is moved when the changes are below it, or it’s locked', () => {
    for (const { fixes } of atOnce(addRow(3, 'ana'), addRow(3, 'ben'))) expect(fixes).toEqual([]);
    const lock = () => store().updateElement('n', { isLocked: true });
    for (const { fixes } of atOnce(addRow(3, 'ana'), lock)) expect(fixes).toEqual([]);
  });
});
