import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import type { MavisElement, TableElement } from '@mavisdraw/types';
import {
  cellKey,
  changeCells,
  insertTracks,
  newGrid,
  removeTracks,
  tableLayout,
  tableWords,
} from '@mavisdraw/math';
import { readElement, writeElement } from '../collab/ydocElements';
import { applyValues, withOwnChanges } from '../stores/history';

function table(): TableElement {
  let n = 0;
  const ids = ['c1', 'c2', 'r1', 'r2'];
  return {
    id: 't',
    type: 'table',
    x: 0,
    y: 0,
    version: 1,
    updatedAt: 0,
    isDeleted: false,
    ...newGrid(
      () => ids[n++],
      { rows: 2, columns: 2 },
      {
        words: [
          ['a', 'b'],
          ['c', 'd'],
        ],
      },
    ),
  } as unknown as TableElement;
}
const after = (t: TableElement, change: object): TableElement =>
  ({ ...t, ...change, version: t.version + 1 }) as TableElement;
const write = (t: TableElement, key: string, text: string) =>
  after(t, changeCells(t, { [key]: { text } }));

/** Two people in one room, each with the table. */
function room() {
  const [ana, ben] = [new Y.Doc(), new Y.Doc()];
  const sync = () => {
    Y.applyUpdate(ben, Y.encodeStateAsUpdate(ana));
    Y.applyUpdate(ana, Y.encodeStateAsUpdate(ben));
  };
  writeElement(ana.getMap('elements'), table());
  sync();
  const read = (doc: Y.Doc) => readElement(doc.getMap('elements').get('t')) as TableElement;
  const save = (doc: Y.Doc, t: TableElement) => writeElement(doc.getMap('elements'), t);
  return { ana, ben, sync, read, save };
}

describe('two people in one table', () => {
  it('write in two cells at once, and both stay', () => {
    const { ana, ben, sync, read, save } = room();
    save(ana, write(read(ana), 'r1:c1', 'from Ana'));
    save(ben, write(read(ben), 'r2:c2', 'from Ben'));
    sync();
    for (const doc of [ana, ben]) {
      expect(tableWords(read(doc))).toEqual([
        ['from Ana', 'b'],
        ['c', 'from Ben'],
      ]);
    }
  });

  it('each add a row at once, and get both, in a table as high as all of them', () => {
    const { ana, ben, sync, read, save } = room();
    save(ana, after(read(ana), insertTracks(read(ana), 'row', 2, ['ana'])));
    save(ben, after(read(ben), insertTracks(read(ben), 'row', 2, ['ben'])));
    sync();
    const [a, b] = [read(ana), read(ben)];
    expect(tableLayout(a).rows.map((r) => r.id)).toEqual(['r1', 'r2', 'ana', 'ben']);
    expect(a.height).toBe(4 * 44);
    expect(b).toEqual(a);
  });

  it('one removes a column while the other writes in it: it’s gone for both', () => {
    const { ana, ben, sync, read, save } = room();
    save(ana, after(read(ana), removeTracks(read(ana), 'column', ['c2'])!));
    save(ben, write(read(ben), 'r1:c2', 'too late'));
    sync();
    expect(tableWords(read(ana))).toEqual([['a'], ['c']]);
    expect(read(ben)).toEqual(read(ana));
  });

  it('a change that arrives doesn’t undo one of ours still waiting to go out', () => {
    const before = table();
    const ours = write(write(before, 'r1:c1', 'ours'), 'r2:c1', '');
    const theirs = write(write(before, 'r2:c2', 'theirs'), 'r1:c2', 'theirs too');
    const both = withOwnChanges(theirs, before, ours) as TableElement;
    expect(tableWords(both)).toEqual([
      ['ours', 'theirs too'],
      ['', 'theirs'],
    ]);
    expect(both.version).toBeGreaterThan(theirs.version);
    // The same cell: theirs, which everyone else has already
    const same = withOwnChanges(write(before, 'r1:c1', 'theirs'), before, ours) as TableElement;
    expect(tableWords(same)[0][0]).toBe('theirs');
    // Nothing of ours waiting
    expect(withOwnChanges(theirs, undefined, ours)).toBe(theirs);
    expect(withOwnChanges(theirs, before, before)).toBe(theirs);
  });

  it('nor where a shape was put: that’s one person’s place, not half of each', () => {
    const shape = { id: 'b', type: 'rectangle', x: 0, y: 0, width: 9, height: 9, version: 1 };
    const el = (over: object) => ({ ...shape, ...over }) as unknown as MavisElement;
    expect(
      withOwnChanges(el({ y: 50, version: 2 }), el({}), el({ x: 50, opacity: 40, version: 2 })),
    ).toMatchObject({ x: 0, y: 50, opacity: 40 });
  });
});

describe('undoing a change to a table', () => {
  const undo = (now: TableElement, before: TableElement, mine: TableElement) => {
    const elements = new Map<string, MavisElement>([['t', now]]);
    applyValues(elements, new Map([['t', before]]), new Map([['t', mine]]));
    return elements.get('t') as TableElement;
  };

  it('takes back our cell, and leaves what someone wrote in another since', () => {
    const before = table();
    const mine = write(before, 'r1:c1', 'mine');
    const now = write(mine, 'r2:c2', 'theirs');
    expect(tableWords(undo(now, before, mine))).toEqual([
      ['a', 'b'],
      ['c', 'theirs'],
    ]);
    // Theirs in the same cell stays
    const over = write(mine, 'r1:c1', 'theirs');
    expect(tableWords(undo(over, before, mine))[0][0]).toBe('theirs');
  });

  it('takes our row away, and leaves theirs', () => {
    const before = table();
    const mine = after(before, insertTracks(before, 'row', 2, ['mine']));
    const now = after(mine, insertTracks(mine, 'row', 3, ['theirs']));
    const back = undo(now, before, mine);
    expect(tableLayout(back).rows.map((r) => r.id)).toEqual(['r1', 'r2', 'theirs']);
    expect(back.height).toBe(3 * 44);
    expect(back.cells[cellKey('r1', 'c1')].text).toBe('a');
  });
});
