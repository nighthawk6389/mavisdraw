import { beforeEach, describe, expect, it } from 'vitest';
import type { TableElement, TextElement } from '@mavisdraw/types';
import {
  cellKey,
  cellTextId,
  insertTracks,
  onCanvas,
  placedOn,
  tableLayout,
  tableWords,
  TABLE,
} from '@mavisdraw/math';
import { useElementsStore } from '../stores/elementsStore';
import { widthNeeded } from '../utils/tableFit';

const store = () => useElementsStore.getState();
const table = () => store().elements.get('t') as TableElement;
const at = (row: number, column: number) => {
  const layout = tableLayout(table());
  return { row: layout.rows[row].id, column: layout.columns[column].id };
};
const id = (row: number, column: number) => cellTextId('t', at(row, column));

beforeEach(() => {
  store().setElements([]);
  const made = store().createElement('table', 'd', 100, 50, 420, 132) as TableElement;
  store().addElement({ ...made, id: 't' });
});

describe('a table in the editor', () => {
  it('is made of as many cells as fit in what was drawn, and fills it', () => {
    const { rows, columns } = tableLayout(table());
    expect([rows.length, columns.length]).toEqual([3, 3]);
    expect(rows[0].header).toBe(true);
    expect(table()).toMatchObject({ width: 420, height: 132, strokeColor: TABLE.stroke });
    const small = store().createElement('table', 'd', 0, 0, 3, 3) as TableElement;
    expect(tableLayout(small)).toMatchObject({ width: TABLE.minColumn, height: TABLE.minRow });
  });

  it('a cell’s words are read and written as a text’s, and undone in one step', () => {
    store().updateElement(id(1, 2), {
      text: 'hello',
      strokeColor: '#e03131',
    } as Partial<TextElement>);
    expect(tableWords(table())[1]).toEqual(['', '', 'hello']);
    const text = store().getElementById(id(1, 2)) as TextElement;
    expect(text).toMatchObject({ type: 'text', text: 'hello', strokeColor: '#e03131' });
    expect(table().version).toBe(2);
    store().undo();
    expect(tableWords(table())[1]).toEqual(['', '', '']);
  });

  it('several cells change together', () => {
    store().updateElementsSilent([
      { id: id(0, 0), changes: { text: 'a' } as Partial<TextElement> },
      { id: id(0, 1), changes: { text: 'b' } as Partial<TextElement> },
      { id: 't', changes: { x: 5 } },
      { id: id(0, 0), changes: { fontSize: 20 } as Partial<TextElement> },
      { id: 'gone#r:c', changes: { text: 'x' } as Partial<TextElement> },
    ]);
    expect(tableWords(table())[0]).toEqual(['a', 'b', '']);
    expect(table().x).toBe(5);
    const { row, column } = at(0, 0);
    expect(table().cells[cellKey(row, column)]).toEqual({ text: 'a', fontSize: 20 });
  });

  it('a row grows for its words and goes back to its height after', () => {
    const long = 'many words that go on and on over several lines of a cell';
    store().updateElementSilent(id(1, 0), { text: long } as Partial<TextElement>);
    const { rows, height } = tableLayout(table());
    expect(rows[1].size).toBeGreaterThan(60);
    expect(rows[2].size).toBe(44);
    expect(table().height).toBe(height);
    // In a wider column it needs less
    store().updateElementSilent('t', { width: 2000 });
    expect(tableLayout(table()).rows[1].size).toBe(44);
    store().updateElementSilent('t', { width: 420 });
    store().updateElementSilent(id(1, 0), { text: '' } as Partial<TextElement>);
    expect(table().height).toBe(132);
  });

  it('given a size, its rows and columns share it', () => {
    store().updateElement('t', { width: 840, height: 264 });
    const { rows, columns } = tableLayout(table());
    expect(columns.map((c) => c.size)).toEqual([280, 280, 280]);
    expect(rows.map((r) => r.size)).toEqual([88, 88, 88]);
  });

  it('turned, it grows from its top left corner, and what’s in it goes along', () => {
    const angle = Math.PI / 3;
    store().updateElement('t', { angle });
    const place = placedOn(table(), { x: 10, y: 50, width: 60, height: 24 });
    const note = store().createElement('rectangle', 'd', place.x, place.y, 60, 24);
    store().addElement({ ...note, id: 'note', angle, backgroundColor: '#ffec99' });
    const corner = () => {
      const { x, y } = onCanvas(table(), { x: 0, y: 0 });
      return [x, y].map((n) => Math.round(n * 1000) / 1000);
    };
    const inCell = () => {
      const { x, y } = store().elements.get('note')!;
      const spot = placedOn(table(), { x: 10, y: 50, width: 60, height: 24 });
      return [x - spot.x, y - spot.y].map((n) => Math.round(n * 1000) / 1000 + 0);
    };
    const stays = corner();
    const long = 'many words that go on and on over several lines of a cell';
    store().updateElementSilent(id(2, 0), { text: long } as Partial<TextElement>);
    expect(table().height).toBeGreaterThan(132);
    expect(corner()).toEqual(stays);
    expect(inCell()).toEqual([0, 0]);
    // A row above it: it goes down the turned page by as much
    store().updateElement('t', insertTracks(table(), 'row', 1, ['new']));
    expect(corner()).toEqual(stays);
    const down = placedOn(table(), { x: 10, y: 50 + 44, width: 60, height: 24 });
    expect(store().elements.get('note')!.x).toBeCloseTo(down.x, 3);
    expect(store().elements.get('note')!.y).toBeCloseTo(down.y, 3);
    // Moved, it's where it's put
    store().updateElement('t', { x: 500, y: 600 });
    expect(table()).toMatchObject({ x: 500, y: 600, angle });
  });

  it('a column can be as wide as its longest line', () => {
    const column = at(0, 1).column;
    expect(widthNeeded(table(), column)).toBe(TABLE.column);
    store().updateElementSilent(id(1, 1), { text: 'x'.repeat(30) } as Partial<TextElement>);
    // (Measured roughly here: 0.6 of the font's size a letter)
    expect(widthNeeded(table(), column)).toBe(Math.ceil(30 * 16 * 0.6) + 22);
  });
});
