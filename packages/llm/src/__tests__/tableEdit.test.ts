import type { ProposedTableEdit, TableElement } from '@mavisdraw/types';
import {
  cellKey,
  changeCells,
  fromMarkdownTable,
  hasHeader,
  insertTracks,
  mergeCells,
  moveTracks,
  removeTracks,
  setHeader,
  tableWords,
  trackOrder,
} from '@mavisdraw/math';
import { describe, expect, it } from 'vitest';
import { gridFrom, tableMarkdown } from '../tables';
import { tableEdit, withTableEdit } from '../tableEdit';

/** Changing a table to say what someone wrote, and nothing else. */

const ids = (prefix: string) => {
  let n = 0;
  return () => `${prefix}${++n}`;
};
/** Rows written `a | b`, titles first; ids r and c by their place. */
function table(...lines: string[]): TableElement {
  const rows = lines.map((line) => line.split('|').map((w) => w.trim()));
  const grid = gridFrom(rows, undefined, ids('x'));
  const name = (tracks: TableElement['rows'], as: string) =>
    new Map(trackOrder(tracks).map((id, i) => [id, `${as}${i}`]));
  const [r, c] = [name(grid.rows, 'r'), name(grid.columns, 'c')];
  const key = (k: string) => {
    const [row, column] = k.split(':');
    return `${r.get(row)}:${c.get(column)}`;
  };
  return {
    id: 't',
    type: 'table',
    x: 0,
    y: 0,
    ...grid,
    rows: Object.fromEntries(Object.entries(grid.rows).map(([id, t]) => [r.get(id)!, t])),
    columns: Object.fromEntries(Object.entries(grid.columns).map(([id, t]) => [c.get(id)!, t])),
    cells: Object.fromEntries(
      Object.entries(grid.cells).map(([k, cell]) => [
        key(k),
        cell.to ? { ...cell, to: key(cell.to) } : cell,
      ]),
    ),
  } as TableElement;
}
const OWNERS = ['Service | Owner | Load', 'Checkout | Payments | 12', 'Search | Discovery | 9', 'Mail | Growth | 3']; // prettier-ignore
const have = () => table(...OWNERS);
const editTo = (from: TableElement, ...lines: string[]) =>
  tableEdit(from, table(...lines), ids('new'));
const rowsAfter = (from: TableElement, edit: ProposedTableEdit) =>
  trackOrder(withTableEdit(from, edit).rows);

describe('a table changed to say what’s written', () => {
  it('is left alone when it says that', () => {
    expect(editTo(have(), ...OWNERS).edit).toBeNull();
    const kept = editTo(have(), ...OWNERS);
    expect(Array.from(kept.rows.values())).toEqual(['r0', 'r1', 'r2', 'r3']);
  });

  it('changes the cells that say something else', () => {
    const { edit } = editTo(have(), OWNERS[0], 'Checkout | Billing | 12', OWNERS[2], 'Mail |  | 3');
    expect(edit!.cells).toEqual([
      { row: 'r1', column: 'c1', words: 'Billing' },
      { row: 'r3', column: 'c1', words: '' },
    ]);
    expect(edit!.said).toEqual([
      '"Checkout", "Owner": "Payments" → "Billing"',
      '"Mail", "Owner": empty (it says "Growth")',
    ]);
    expect(tableWords(withTableEdit(have(), edit!))[1]).toEqual(['Checkout', 'Billing', '12']);
  });

  it('gets rows and columns where they’re written, and loses those that aren’t', () => {
    const from = have();
    from.cells['r1:c1'] = { ...from.cells['r1:c1'], backgroundColor: '#ffe3e3' };
    const { edit } = editTo(
      from,
      'Service | Tier | Owner',
      'Checkout | 1 | Payments',
      'Ledger | 1 | Finance',
      'Mail | 3 | Growth',
    );
    // (Nothing about Ledger is Search's)
    expect(edit!.rows).toEqual({
      order: ['r0', 'r1', 'new1', 'r3'],
      added: ['new1'],
      removed: ['r2'],
    });
    const after = withTableEdit(from, edit!);
    expect(tableWords(after)).toEqual([
      ['Service', 'Tier', 'Owner'],
      ['Checkout', '1', 'Payments'],
      ['Ledger', '1', 'Finance'],
      ['Mail', '3', 'Growth'],
    ]);
    // Its cells keep their look
    expect(after.cells['r1:c1'].backgroundColor).toBe('#ffe3e3');
    expect(after.cells['r0:c1'].runs).toEqual([{ text: 'Owner', bold: true }]);
    expect(edit!.said).toContain('column "Load" goes');
    expect(edit!.said).toContain('new column: Tier · 1 · 1 · 3');
  });

  it('knows a row by its name, wherever it goes', () => {
    const { edit } = editTo(have(), OWNERS[0], OWNERS[3], 'Checkout | Payments | 14', 'Queue | Core | 1', OWNERS[2]); // prettier-ignore
    expect(edit!.rows).toEqual({
      order: ['r0', 'r3', 'r1', 'new1', 'r2'],
      added: ['new1'],
      removed: [],
    });
    expect(edit!.said).toEqual([
      'new row: Queue · Core · 1',
      'its rows in another order',
      '"Checkout", "Load": "12" → "14"',
    ]);
  });

  it('leaves what someone else did since', () => {
    const { edit } = editTo(have(), OWNERS[0], OWNERS[3], OWNERS[1], 'New | x | 1');
    expect(edit!.rows).toMatchObject({ order: ['r0', 'r3', 'r1', 'new1'], removed: ['r2'] });
    let since = have();
    since = { ...since, ...insertTracks(since, 'row', 2, ['theirs']) } as TableElement;
    since = { ...since, ...changeCells(since, { 'theirs:c0': { text: 'Theirs' } }) };
    expect(rowsAfter(since, edit!)).toEqual(['r0', 'r3', 'r1', 'new1', 'theirs']);
    // …and a row they took away stays away
    const without = { ...have(), ...removeTracks(have(), 'row', ['r3']) } as TableElement;
    expect(rowsAfter(without, edit!)).toEqual(['r0', 'r1', 'new1']);
  });

  it('gets its titles, alignment and merged cells', () => {
    const plain = editTo(have(), ' | | ', ...OWNERS);
    expect(plain.edit).toMatchObject({ titles: { row: false }, cells: [] });
    const without = withTableEdit(have(), plain.edit!);
    expect(hasHeader(without, 'row')).toBe(false);
    expect(without.cells['r0:c0']).toEqual({ text: 'Service' });
    const back = tableEdit(without, have(), ids('new')).edit!;
    expect(withTableEdit(without, back).cells).toEqual(have().cells);

    const right = { ...have(), ...gridFrom(OWNERS.map((l) => l.split(' | ')), [undefined, undefined, 'right'], ids('y')) }; // prettier-ignore
    const { edit } = tableEdit(have(), right as TableElement, ids('new'));
    expect(edit).toMatchObject({ aligned: { c2: 'right' }, said: ['"Load" on the right'] });
    expect(withTableEdit(have(), edit!).cells['r2:c2'].textAlign).toBe('right');

    const merged = editTo(have(), OWNERS[0], OWNERS[1], 'Search | ^ | 9', OWNERS[3]).edit!;
    expect(merged.cells).toContainEqual({ row: 'r1', column: 'c1', to: 'r2:c1' });
    const apart = withTableEdit(have(), merged);
    expect(editTo(apart, ...OWNERS).edit!.cells).toContainEqual({ row: 'r1', column: 'c1', to: null }); // prettier-ignore
  });

  it('ends up saying it, whatever it said', () => {
    let seed = 11;
    const pick = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const word = () => ['', 'a', 'b', 'int', 'text', '**x**', 'PK', 'a \n`b`', 'Ada'][pick(9)];
    for (let i = 0; i < 400; i++) {
      const width = 1 + pick(4);
      const lines = Array.from({ length: 2 + pick(5) }, () =>
        Array.from({ length: width }, word).join(' | '),
      );
      const from = table(...lines);
      let to = from;
      const fresh = ids(`n${i}_`);
      const by = (change: object | null) => {
        if (change) to = { ...to, ...change };
      };
      for (let step = pick(5); step >= 0; step--) {
        const axis = pick(2) ? 'row' : 'column';
        const tracks = trackOrder(axis === 'row' ? to.rows : to.columns);
        const [rows, columns] = [trackOrder(to.rows), trackOrder(to.columns)];
        const [row, column] = [rows[pick(rows.length)], columns[pick(columns.length)]];
        const kind = pick(6);
        if (kind === 0) by(insertTracks(to, axis, pick(tracks.length + 1), [fresh()]));
        if (kind === 1) by(removeTracks(to, axis, [tracks[pick(tracks.length)]]));
        if (kind === 2) by(moveTracks(to, axis, [tracks[pick(tracks.length)]], pick(tracks.length))); // prettier-ignore
        if (kind === 3) by(changeCells(to, { [cellKey(row, column)]: { text: word(), runs: undefined, textAlign: pick(2) ? 'right' : undefined } })); // prettier-ignore
        if (kind === 4) by(setHeader(to, axis, pick(2) === 0));
        if (kind === 5) by(mergeCells(to, { rows: rows.slice(0, 2), columns: columns.slice(-2) }));
      }
      // As it's read from the Markdown it's written in
      const written = tableMarkdown(to);
      const { rows, aligned } = fromMarkdownTable(written)!;
      const want = { ...to, ...gridFrom(rows, aligned, ids('w')) } as TableElement;
      const { edit } = tableEdit(from, want, ids('new'));
      const after = edit ? withTableEdit(from, edit) : from;
      expect(tableMarkdown(after)).toBe(tableMarkdown(want));
      expect(tableEdit(after, want, ids('new')).edit).toBeNull();
    }
  }, 30_000);

  it('is not hurt by a proposal that makes no sense', () => {
    const odd = { rows: { order: ['a:b', 4, 'r0'], added: ['a:b', '__proto__'] }, cells: [{ row: 'zz', column: 'c0', words: 'x' }, { row: 'r1', column: 'c0', words: 5 }], aligned: { c0: 'up' }, said: [], total: 0 }; // prettier-ignore
    expect(tableWords(withTableEdit(have(), odd as unknown as ProposedTableEdit))).toEqual(
      tableWords(have()),
    );
  });
});
