import { describe, expect, it } from 'vitest';
import type { MavisElement, TableElement } from '@mavisdraw/types';
import {
  movedWithCells,
  roomNeeded,
  settledIn,
  shapesInCells,
  shapesInTracks,
  sitsInCell,
  withCellShapes,
  withCellSize,
} from '../cellContents';
import { changeCells } from '../tableChanges';
import { tableLayout } from '../tableLayout';

/** Two columns of 100, three rows of 40, at (100, 100). */
const table = {
  id: 't',
  type: 'table',
  diagramId: 'd',
  x: 100,
  y: 100,
  width: 200,
  height: 120,
  angle: 0,
  groupIds: [],
  fontSize: 16,
  columns: { a: { at: 0, size: 100 }, b: { at: 1, size: 100 } },
  rows: { x: { at: 0, size: 40 }, y: { at: 1, size: 40 }, z: { at: 2, size: 40 } },
  cells: {},
} as unknown as TableElement;

const shape = (id: string, x: number, y: number, more: object = {}) =>
  ({
    id,
    type: 'rectangle',
    diagramId: 'd',
    x,
    y,
    width: 40,
    height: 20,
    angle: 0,
    groupIds: [],
    fillStyle: 'solid',
    backgroundColor: '#fff3bf',
    ...more,
  }) as unknown as MavisElement;

describe('shapes in a table’s cells', () => {
  it('are in the cell their middle is in, a group as one', () => {
    const elements = [
      shape('under', 110, 110),
      table,
      shape('note', 210, 150),
      shape('one', 110, 185, { groupIds: ['g'] }),
      shape('two', 155, 185, { groupIds: ['g'] }),
      shape('beside', 320, 150),
    ];
    const held = shapesInCells(table, elements);
    expect(held.map(({ cell, elements: of }) => [cell, of.map((el) => el.id)])).toEqual([
      [{ row: 'y', column: 'b' }, ['note']],
      [{ row: 'z', column: 'a' }, ['one', 'two']],
    ]);
    expect(held[0]).toMatchObject({ x: 10, y: 10, width: 40, height: 20 });

    const all = new Map(elements.map((el) => [el.id, el]));
    expect(withCellShapes(all, ['t']).sort()).toEqual(['note', 'one', 't', 'two']);
    expect(shapesInTracks(table, elements, 'row', ['y']).map((el) => el.id)).toEqual(['note']);
    expect(shapesInTracks(table, elements, 'column', ['a'])).toHaveLength(2);
  });

  it('stay with one that’s merged with others until all of it goes', () => {
    const merged = { ...table, ...changeCells(table, { 'y:a': { to: 'z:a' } }) } as TableElement;
    const elements = [merged, shape('note', 120, 180)];
    expect(shapesInCells(merged, elements)[0].cell).toEqual({ row: 'y', column: 'a' });
    expect(shapesInTracks(merged, elements, 'row', ['y'])).toEqual([]);
    expect(shapesInTracks(merged, elements, 'row', ['y', 'z'])).toHaveLength(1);
  });

  it('go where their cell goes, as far from its corner as they were', () => {
    const note = shape('note', 210, 190);
    const held = shapesInCells(table, [table, note]);
    const after = {
      ...table,
      rows: { ...table.rows, y: { at: 1, size: 90 } },
      columns: { a: { at: 2, size: 100 }, b: { at: 1, size: 100 } },
      height: 170,
    } as TableElement;
    expect(movedWithCells(table, after, held).get('note')).toEqual({ dx: -100, dy: 50 });
    expect(movedWithCells(table, table, held).size).toBe(0);
    // (Its row's gone: it stays where it was)
    const { z: _z, ...rows } = table.rows;
    expect(movedWithCells(table, { ...table, rows, height: 80 }, held).size).toBe(0);
  });

  it('get a cell large enough for them, and are kept inside its lines', () => {
    const note = shape('note', 180, 130, { width: 160, height: 70 });
    const settled = settledIn(table, [note])!;
    const { rows, columns } = tableLayout(settled.table);
    expect(columns.map((c) => c.size)).toEqual([100, 176]);
    expect(rows.map((r) => r.size)).toEqual([40, 86, 40]);
    expect([180 + settled.dx, 130 + settled.dy]).toEqual([208, 148]);
    // …and it's not made smaller than that again
    const at = { ...note, x: 208, y: 148 } as MavisElement;
    const held = shapesInCells(settled.table, [settled.table, at]);
    expect(roomNeeded(settled.table, held).get('y:b')).toEqual({ width: 168, height: 78 });
  });

  it('are over the table when they’re drawn round more than one cell', () => {
    const ring = { fillStyle: 'none', backgroundColor: 'transparent' };
    const round = shape('ring', 90, 130, { width: 220, height: 60, ...ring });
    expect(sitsInCell(table, [round])).toBe(false);
    expect(sitsInCell(table, [shape('ring', 110, 144, ring)])).toBe(true);
    expect(sitsInCell(table, [shape('card', 90, 130, { width: 220, height: 60 })])).toBe(true);
  });
});

describe('making a cell large enough', () => {
  it('gives its row and column what it lacks, and never takes any', () => {
    const cell = { row: 'y', column: 'b' };
    const grown = withCellSize(table, cell, { width: 150, height: 20 });
    expect(tableLayout(grown).columns.map((c) => c.size)).toEqual([100, 150]);
    expect(grown).toMatchObject({ width: 250, height: 120 });
    expect(withCellSize(table, cell, { width: 10, height: 10 })).toBe(table);
  });

  it('gives a merged one’s last row what the whole lacks', () => {
    const merged = { ...table, ...changeCells(table, { 'x:a': { to: 'y:a' } }) } as TableElement;
    const grown = withCellSize(merged, { row: 'x', column: 'a' }, { width: 100, height: 100 });
    expect(tableLayout(grown).rows.map((r) => r.size)).toEqual([40, 60, 40]);
  });
});
