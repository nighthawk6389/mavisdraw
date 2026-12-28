import { describe, expect, it } from 'vitest';
import type { MavisElement, TableElement } from '@mavisdraw/types';
import { movedWithCells, settledIn, shapesInCells } from '../cellContents';
import { contentsOf } from '../contents';
import { insertTracks } from '../tableChanges';
import { cellText } from '../tableCells';
import { tableLayout } from '../tableLayout';
import { fromCorner, heldAt, onCanvas, placedOn } from '../turned';

const TURN = Math.PI / 6;

/** Two columns of 100, three rows of 40, at (100, 100), turned by 30°. */
const table = {
  id: 't',
  type: 'table',
  diagramId: 'd',
  x: 100,
  y: 100,
  width: 200,
  height: 120,
  angle: TURN,
  groupIds: [],
  fontSize: 16,
  columns: { a: { at: 0, size: 100 }, b: { at: 1, size: 100 } },
  rows: { x: { at: 0, size: 40 }, y: { at: 1, size: 40 }, z: { at: 2, size: 40 } },
  cells: { 'y:b': { text: 'Refunds' } },
} as unknown as TableElement;

/** A shape turned with the table, on its page at (x, y). */
const shape = (id: string, x: number, y: number, more: object = {}) => {
  const size = { width: 40, height: 20, ...more };
  return {
    id,
    type: 'rectangle',
    diagramId: 'd',
    ...placedOn(table, { x, y, ...size }),
    angle: TURN,
    groupIds: [],
    fillStyle: 'solid',
    backgroundColor: '#fff3bf',
    ...more,
  } as unknown as MavisElement;
};

const near = (p: { x: number; y: number }, [x, y]: [number, number]) => {
  expect(p.x).toBeCloseTo(x, 6);
  expect(p.y).toBeCloseTo(y, 6);
};

describe('a turned shape’s page', () => {
  it('has a spot where the canvas has it, turned back', () => {
    // Its middle is where it always was
    near(onCanvas(table, { x: 100, y: 60 }), [200, 160]);
    near(fromCorner(table, { x: 200, y: 160 }), [100, 60]);
    near(fromCorner(table, onCanvas(table, { x: 12, y: 34 })), [12, 34]);
    near(onCanvas({ ...table, angle: 0 }, { x: 12, y: 34 }), [112, 134]);
  });

  it('keeps one spot in place at another size', () => {
    const size = { width: 260, height: 200 };
    for (const [across, down] of [
      [0, 0],
      [1, 0],
      [0.5, 1],
    ] as const) {
      const grown = { ...table, ...size, ...heldAt(table, size, [across, down]) };
      const was = onCanvas(table, { x: 200 * across, y: 120 * down });
      near(onCanvas(grown, { x: 260 * across, y: 200 * down }), [was.x, was.y]);
    }
  });
});

describe('a turned table', () => {
  it('has a cell’s words turned with it, where they’re drawn', () => {
    const words = cellText(table, { row: 'y', column: 'b' })!;
    expect(words.angle).toBe(TURN);
    const middle = { x: words.x + words.width / 2, y: words.y + words.height / 2 };
    near(fromCorner(table, middle), [150, 60]);
  });

  it('holds what’s over its cells, and as large as it is on its page', () => {
    const elements = [table, shape('note', 110, 50), shape('beside', 230, 50)];
    // Under the box it had upright, but beside it as it is
    const corner = { ...shape('corner', 0, 0), x: 255, y: 102, angle: 0 };
    expect(contentsOf(table, [...elements, corner]).map((el) => el.id)).toEqual(['note']);
    const [{ cell, x, y, width, height }] = shapesInCells(table, elements);
    expect(cell).toEqual({ row: 'y', column: 'b' });
    expect([x, y, width, height].map(Math.round)).toEqual([10, 10, 40, 20]);
  });

  it('takes what’s in them along as rows come in above', () => {
    const elements = [table, shape('note', 110, 50)];
    const added = { ...table, ...insertTracks(table, 'row', 0, ['new']) } as TableElement;
    const { width, height } = tableLayout(added);
    const after = { ...added, width, height, ...heldAt(table, { width, height }) };
    const { dx, dy } = movedWithCells(table, after, shapesInCells(table, elements)).get('note')!;
    // Down the page by the new row: to the left of straight down
    const down = height - 120;
    expect(dx).toBeCloseTo(-Math.sin(TURN) * down, 6);
    expect(dy).toBeCloseTo(Math.cos(TURN) * down, 6);
  });

  it('grows a cell for what’s put in it, and has it inside', () => {
    const wide = shape('wide', 105, 44, { width: 130, height: 30 });
    const fit = settledIn(table, [wide])!;
    const { width, height } = tableLayout(fit.table);
    const grown = { ...fit.table, width, height, ...heldAt(table, { width, height }) };
    const moved = { ...wide, x: wide.x + fit.dx, y: wide.y + fit.dy } as MavisElement;
    const [held] = shapesInCells(grown, [grown, moved]);
    expect(held.cell).toEqual({ row: 'y', column: 'b' });
    expect(Math.round(held.x)).toBeGreaterThanOrEqual(5);
    expect(settledIn(grown, [moved])).toBeNull();
  });

  it('measures an upright shape by the room it takes on the page', () => {
    const upright = { ...shape('note', 110, 50), angle: 0 } as MavisElement;
    const [{ width, height }] = shapesInCells(table, [table, upright]);
    expect(width).toBeCloseTo(40 * Math.cos(TURN) + 20 * Math.sin(TURN), 6);
    expect(height).toBeCloseTo(40 * Math.sin(TURN) + 20 * Math.cos(TURN), 6);
  });
});
