import { beforeEach, describe, expect, it } from 'vitest';
import type { MavisElement, TableElement } from '@mavisdraw/types';
import { cellKey, changeCells, resizeTracks, withCellSize, tableLayout } from '@mavisdraw/math';
import { makingRoom } from '../editor/makeRoom';
import { newNote } from '../editor/notes';
import { tableOf } from '../editor/cellPaste';
import { addTrack } from '../editor/tableEdits';
import { withFittedTables } from '../stores/cellShapes';
import { useElementsStore } from '../stores/elementsStore';

/** What's around a table that grows keeps its distance. */

const store = () => useElementsStore.getState();
const get = (id: string) => store().elements.get(id)!;
const table = () => get('t') as TableElement;
const put = (id: string, x: number, y: number, more: Partial<MavisElement> = {}) =>
  store().addElement({ ...newNote('root-diagram', x, y, 60, 40), id, ...more } as MavisElement);

/** Makes its last cell this much larger. */
function grow(dw: number, dh: number) {
  const { rows, columns } = tableLayout(table());
  const [row, column] = [rows[rows.length - 1], columns[columns.length - 1]];
  const next = withCellSize(
    table(),
    { row: row.id, column: column.id },
    { width: column.size + dw, height: row.size + dh },
  );
  const { width, height } = tableLayout(next);
  const changes = { rows: next.rows, columns: next.columns, width, height };
  makingRoom('t', () => store().updateElementsSilent([{ id: 't', changes }]));
}

beforeEach(() => {
  useElementsStore.setState({ elements: new Map(), history: [], historyIndex: -1 });
  const words = [
    ['a', 'b'],
    ['c', 'd'],
  ].map((row) => row.map((text) => ({ text })));
  const made = tableOf(words, { x: 0, y: 0 });
  store().addElement({ ...made, id: 't', x: 0, y: 0, diagramId: 'root-diagram' } as MavisElement);
});

describe('a table that grows', () => {
  it('moves what it would come over, with all that’s in line with it', () => {
    const { width, height } = table();
    put('below', 10, height + 20);
    put('next', 80, height + 20);
    put('far', width + 600, height + 20);
    put('above', 10, -100);
    put('right', width + 30, 0);
    grow(0, 200);
    expect(get('below').y).toBe(height + 220);
    expect(get('next').y).toBe(height + 220);
    expect([get('far').y, get('above').y, get('right').y]).toEqual([height + 20, -100, 0]);
    expect(get('right').x).toBe(width + 30);
    grow(150, 0);
    expect(get('right').x).toBe(width + 180);
  });

  it('leaves what it doesn’t reach, and what’s in it', () => {
    const { height } = table();
    put('inside', 5, 5, { width: 20, height: 20 });
    put('below', 10, height + 300);
    grow(0, 100);
    expect(get('inside').y).toBe(5);
    expect(get('below').y).toBe(height + 300);
  });
});

describe('a table changed by hand', () => {
  const words = (row: number, column: number, text: string) => {
    const { rows, columns } = tableLayout(table());
    const change = changeCells(table(), { [cellKey(rows[row].id, columns[column].id)]: { text } });
    makingRoom('t', () => store().updateElement('t', change as Partial<MavisElement>));
  };
  const sizes = () => tableLayout(table()).columns.map((c) => c.size);
  const row = () => addTrack(table(), 'row', tableLayout(table()).rows.length);

  it('has columns as wide as the words written in them, but for an address', () => {
    const before = sizes();
    const { height } = table();
    words(1, 0, 'in_reply_to_account_id');
    expect(sizes()[0]).toBeGreaterThan(before[0] + 20);
    expect(sizes()[1]).toBe(before[1]);
    expect(table().height).toBe(height);
    const after = sizes();
    words(1, 1, 'https://github.com/mastodon/mastodon/blob/main/db/schema.rb');
    expect(sizes()).toEqual(after);
    // (One step each)
    store().undo();
    store().undo();
    expect(sizes()).toEqual(before);
  });

  it('leaves a column someone made narrower alone while other cells are written', () => {
    words(1, 0, 'in_reply_to_account_id');
    const { columns } = tableLayout(table());
    store().updateElement('t', resizeTracks(table(), 'column', [columns[0].id], 60) as object);
    words(1, 1, 'x');
    expect(sizes()[0]).toBe(60);
  });

  it('moves what’s below as rows are added, and back with one undo', () => {
    const { height } = table();
    put('below', 10, height + 20);
    row();
    const by = table().height - height;
    expect(by).toBeGreaterThan(20);
    expect(get('below').y).toBe(height + 20 + by);
    store().undo();
    expect([get('below').y, table().height]).toEqual([height + 20, height]);
  });

  it('makes the frame it’s in larger, and what’s round that moves', () => {
    const { width, height } = table();
    const frame = store().createElement(
      'frame',
      'root-diagram',
      -20,
      -20,
      width + 40,
      height + 120,
    );
    store().addElement({ ...frame, id: 'frame' } as MavisElement);
    put('in', 10, height + 20);
    put('under', 10, height + 130);
    put('beside', width + 60, 10);
    for (let i = 0; i < 4; i++) row();
    const by = table().height - height;
    expect(get('in').y).toBe(height + 20 + by);
    const bottom = get('frame').y + get('frame').height;
    expect(bottom).toBe(get('in').y + get('in').height + 20);
    expect(get('under').y).toBeGreaterThanOrEqual(bottom + 20);
    expect(get('beside')).toMatchObject({ x: width + 60, y: 10 });
    expect(get('frame').width).toBe(width + 40);
  });

  it('leaves what’s locked where it is', () => {
    const { height } = table();
    put('below', 10, height + 20, { isLocked: true });
    row();
    expect(get('below').y).toBe(height + 20);
  });
});

describe('a table read from a file', () => {
  it('makes room for its words, and so does what’s below it', () => {
    const { rows } = tableLayout(table());
    const low = Object.fromEntries(rows.map((r) => [r.id, { ...table().rows[r.id], size: 10, min: 10 }])); // prettier-ignore
    const flat = { ...table(), rows: low, height: 20 };
    put('below', 10, 30);
    put('far', 900, 30);
    const label = { ...get('below'), id: 'label', type: 'text', containerId: 'below' };
    const read = withFittedTables([flat, get('below'), label as MavisElement, get('far')]);
    const [now, below, words, far] = read;
    expect(now.height).toBeGreaterThan(50);
    expect(below.y).toBeCloseTo(30 + now.height - 20);
    expect(words.y).toBe(below.y);
    expect(far).toBe(get('far'));
  });
});
