import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  DiagramProposal,
  LinearElement,
  MavisElement,
  ProposedChange,
  ProposedTableEdit,
  TableElement,
  TextElement,
} from '@mavisdraw/types';
import {
  cellsHeld,
  deserializeScene,
  readTable,
  serializeScene,
  tableEdit,
  tableMarkdown,
} from '@mavisdraw/llm';
import {
  anchorSide,
  cellBox,
  cellKey,
  onCanvas,
  tableLayout,
  tableName,
  tableWords,
} from '@mavisdraw/math';
import { applyProposal } from '../components/agent/applyProposal';
import { computeElbowPoints } from '../components/canvas/HitTesting';
import { withFittedTables } from '../stores/cellShapes';
import { reglueArrowEndpoints } from '../stores/elementBindings';
import { useDiagramStore } from '../stores/diagramStore';
import { useElementsStore } from '../stores/elementsStore';

/** Proposals that add tables, change what's in them, and join their rows. */

vi.mock('../services/diagramSync', () => ({
  registerNewDiagram: vi.fn(),
  loadDiagramElements: vi.fn(async () => {}),
}));

const ROOT = 'root-diagram';
const MAP = `# Architecture: Shop

### Elements

- [table] "Team · Doing · Done"
  | Team | Doing | Done |
  | --- | --- | --- |
  | Core |  |  |
  | Web |  |  |
  - in "Core", "Doing": "Refunds", "Taxes"
- [rectangle] "Refunds"
- [rectangle] "Taxes"
- [rectangle] "API"

### Connections

- "API" --> "Team · Doing · Done" › "Web"
`;

const store = () => useElementsStore.getState();
const live = () => Array.from(store().elements.values()).filter((el) => !el.isDeleted);
const table = (name = 'Team · Doing · Done') =>
  live().find(
    (el) => el.type === 'table' && tableName(el as TableElement) === name,
  ) as TableElement;
const box = (label: string) => {
  const text = live().find((el) => el.type === 'text' && el.text === label && el.containerId);
  return store().elements.get((text as { containerId: string }).containerId)!;
};
/** What's in each cell, by the numbers of its row and column. */
const inCells = (of: TableElement) => {
  const { rows, columns } = tableLayout(of);
  const out: Record<string, string[]> = {};
  for (const [id, { row, column }] of cellsHeld(of, live())) {
    const key = `${rows.findIndex((r) => r.id === row)},${columns.findIndex((c) => c.id === column)}`;
    const text = live().find((el) => el.type === 'text' && el.containerId === id);
    if (text) (out[key] ??= []).push((text as { text: string }).text);
  }
  return Object.fromEntries(Object.entries(out).map(([k, names]) => [k, names.sort()]));
};
const propose = (changes: ProposedChange[], connections: DiagramProposal['connections'] = []) =>
  applyProposal({ proposalId: 'p', description: '', changes, connections, status: 'pending' });
/** What makes the board say this. */
const editTo = (markdown: string, more: Partial<ProposedTableEdit> = {}): ProposedChange => {
  const read = readTable(markdown);
  if ('error' in read) throw new Error(read.error);
  let n = 0;
  const { edit } = tableEdit(table(), read.table, () => `new${++n}`, read.looks);
  return { action: 'modify', elementId: table().id, table: { ...edit!, ...more } };
};
const inside = (outer: MavisElement, el: MavisElement) =>
  el.x >= outer.x &&
  el.y >= outer.y &&
  el.x + el.width <= outer.x + outer.width &&
  el.y + el.height <= outer.y + outer.height;

beforeEach(() => {
  const scene = deserializeScene(MAP);
  const elements = new Map(
    withFittedTables(scene.elements).map((el) => [el.id, { ...el, diagramId: ROOT }]),
  );
  // API stands to the left of the board, its arrow on its row
  const all = Array.from(elements.values());
  const label = all.find((el) => el.type === 'text' && el.text === 'API') as TextElement;
  const board = all.find((el) => el.type === 'table')!;
  for (const [id, by] of [
    [label.containerId!, 0],
    [label.id, 10],
  ] as const) {
    elements.set(id, { ...elements.get(id)!, x: board.x - 400 + by, y: board.y + by });
  }
  for (const el of scene.elements) if (el.type === 'arrow') reglueArrowEndpoints(elements, el.id);
  useElementsStore.setState({
    elements,
    history: [],
    historyIndex: -1,
  });
  const root = { ...scene.diagrams[0], id: ROOT };
  useDiagramStore.setState({
    diagrams: new Map([[ROOT, root]]),
    activeDiagramId: ROOT,
    diagramPath: [ROOT],
  });
});

describe('a table a proposal adds', () => {
  const LEGEND =
    '| Colour | Means |\n| --- | --- |\n| Red | Someone has to look at this one today |';

  it('has its rows, as wide as they need, beside what it connects to', async () => {
    const result = await propose(
      [
        {
          action: 'add',
          elementType: 'table',
          label: 'Colour · Means',
          table: { markdown: LEGEND },
        },
      ],
      [{ fromLabel: 'API', toLabel: 'Colour · Means', toRow: 'Red', label: 'uses' }],
    );
    expect(result).toMatchObject({ added: 1, connected: 1 });
    const legend = table('Colour · Means');
    expect(tableWords(legend)[1]).toEqual(['Red', 'Someone has to look at this one today']);
    const [first, second] = tableLayout(legend).columns;
    expect(second.size).toBeGreaterThan(first.size);
    // Titles look like titles, and nothing is under it
    expect(legend.cells[`${tableLayout(legend).rows[0].id}:${first.id}`].runs?.[0].bold).toBe(true);
    const hits = live().filter(
      (el) =>
        !['text', 'arrow'].includes(el.type) &&
        el.id !== legend.id &&
        el.x < legend.x + legend.width &&
        el.x + el.width > legend.x &&
        el.y < legend.y + legend.height &&
        el.y + el.height > legend.y,
    );
    expect(hits).toEqual([]);
    // Joined at the row, on the table's side
    const arrow = live().find((el) => (el as LinearElement).endBinding?.elementId === legend.id) as LinearElement; // prettier-ignore
    expect(arrow.endBinding?.track).toMatchObject({ axis: 'row' });
    const [x, y] = arrow.points[arrow.points.length - 1];
    const row = cellBox(legend, { row: arrow.endBinding!.track!.id, column: first.id })!;
    expect(arrow.y + y).toBeGreaterThan(legend.y + row.y);
    expect(arrow.y + y).toBeLessThan(legend.y + row.y + row.height);
    expect(Math.min(Math.abs(arrow.x + x - legend.x), Math.abs(arrow.x + x - legend.x - legend.width))).toBeLessThan(6); // prettier-ignore

    // One step takes it all back
    store().undo();
    expect(live().filter((el) => el.type === 'table')).toHaveLength(1);
  });

  it('gets the shapes for its cells, new ones and those that are there', async () => {
    const labelsThere = box('API').id;
    await propose([
      { action: 'add', elementType: 'rectangle', label: 'Ledger' },
      {
        action: 'add',
        elementType: 'table',
        label: 'Where',
        table: {
          markdown: '| Where |\n| --- |\n| Cloud |',
          holds: [
            { label: 'Ledger', row: '2', column: '1' },
            { elementId: labelsThere, row: '2', column: '1' },
          ],
        },
      },
    ]);
    const where = table('Where');
    expect(inCells(where)).toEqual({ '1,0': ['API', 'Ledger'] });
    expect(inside(where, box('API')) && inside(where, box('Ledger'))).toBe(true);
    const [a, b] = [box('API'), box('Ledger')];
    expect(a.y + a.height <= b.y || b.y + b.height <= a.y).toBe(true);
    // (Above the table, and their words with them)
    const word = live().find((el) => el.type === 'text' && el.containerId === b.id)!;
    expect(inside(b, word)).toBe(true);
  });

  it('and what’s new looks like the rest: its text, and connectors at right angles', async () => {
    const plain = async () => {
      await propose(
        [{ action: 'add', elementType: 'rectangle', label: 'Ledger' }],
        [{ fromLabel: 'API', toLabel: 'Ledger' }],
      );
      const arrow = live().find(
        (el) => (el as LinearElement).endBinding?.elementId === box('Ledger').id,
      ) as LinearElement;
      const word = live().find((el) => el.type === 'text' && el.text === 'Ledger') as TextElement;
      return [arrow.routingMode, word.fontSize];
    };
    const size = (live().find((el) => el.type === 'text' && el.text === 'API') as TextElement).fontSize; // prettier-ignore
    expect(await plain()).toEqual(['straight', size]);
    store().undo();
    const drawn = live().find((el) => el.type === 'arrow')!;
    store().updateElement(drawn.id, { routingMode: 'elbow' } as Partial<MavisElement>);
    expect(await plain()).toEqual(['elbow', size]);
  });

  it('looks as it’s said to, its columns as wide as their words but where that’s said', async () => {
    const markdown = `${LEGEND}\n- style: striped, fill: light yellow, size: 24\n- style row "Red": fill: red, text: #123456\n- widths: "Colour" 260`;
    const change = (markdown: string): ProposedChange => ({
      action: 'add',
      elementType: 'table',
      label: 'Colour · Means',
      table: { markdown },
    });
    await propose([change(LEGEND)]);
    const plain = tableLayout(table('Colour · Means')).columns;
    store().undo();
    await propose([change(markdown)]);
    const made = table('Colour · Means');
    expect(made).toMatchObject({ striped: true, backgroundColor: '#ffec99', fontSize: 24 });
    const { rows, columns } = tableLayout(made);
    expect(made.cells[cellKey(rows[1].id, columns[0].id)]).toMatchObject({
      text: 'Red',
      backgroundColor: '#ffc9c9',
      strokeColor: '#123456',
    });
    expect(columns[0].size).toBe(260);
    expect(columns[1].size).toBeGreaterThan(plain[1].size - 1);
    expect(plain[0].size).toBeLessThan(200);
    expect(made.width).toBe(columns[0].size + columns[1].size);
  });

  it('is left out when it can’t be read', async () => {
    const before = live().length;
    await propose([{ action: 'add', elementType: 'table', label: 'X', table: { markdown: 'no' } }]);
    expect(live()).toHaveLength(before);
  });
});

describe('a table a proposal changes', () => {
  const BOARD = '| Team | Doing | Done |\n| --- | --- | --- |\n| Core |  |  |\n| Web |  |  |';

  it('looks as it’s said to, and as people made it look meanwhile', async () => {
    const change = editTo(
      `${BOARD}\n- style: lines: rows\n- style row "Web": fill: light green\n- widths: "Team" 210\n- heights: "Web" 120`,
    );
    const { rows, columns } = tableLayout(table());
    const [core, web] = [rows[1].id, rows[2].id];
    const team = columns[0].id;
    // (Someone colours a cell and resizes a column before it's applied)
    store().updateElement(table().id, {
      cells: {
        ...table().cells,
        [cellKey(core, team)]: { text: 'Core', backgroundColor: '#a5d8ff' },
      },
      columns: {
        ...table().columns,
        [columns[2].id]: { ...table().columns[columns[2].id], size: 333 },
      },
    } as Partial<MavisElement>);
    const before = inCells(table());
    await propose([change]);
    const now = table();
    expect(now.lines).toBe('rows');
    expect(now.cells[cellKey(web, team)]).toMatchObject({
      text: 'Web',
      backgroundColor: '#b2f2bb',
    });
    expect(now.cells[cellKey(web, columns[1].id)].backgroundColor).toBe('#b2f2bb');
    expect(now.cells[cellKey(core, team)].backgroundColor).toBe('#a5d8ff');
    expect(tableLayout(now).columns.map((c) => c.size)).toEqual([210, columns[1].size, 333]);
    expect(tableLayout(now).rows[2].size).toBe(120);
    expect(inCells(now)).toEqual(before);
    // The arrow to its row is still at its middle
    const arrow = live().find((el) => el.type === 'arrow') as LinearElement;
    const y = arrow.y + arrow.points[arrow.points.length - 1][1];
    const row = tableLayout(now).rows[2];
    expect(Math.abs(y - (now.y + row.start + row.size / 2))).toBeLessThan(1);
    store().undo();
    expect(table().lines).toBeUndefined();
    expect(tableLayout(table()).columns[0].size).toBe(columns[0].size);
  });

  it('keeps what’s in its cells with their rows, and its connectors', async () => {
    await propose([editTo('| Team | Next | Doing | Done |\n| --- | --- | --- | --- |\n| Mobile |  |  |  |\n| Core |  |  |  |\n| Web |  |  |  |')]); // prettier-ignore
    expect(tableWords(table('Team · Next · Doing · Done')).map((row) => row[0])).toEqual(['Team', 'Mobile', 'Core', 'Web']); // prettier-ignore
    const now = table('Team · Next · Doing · Done');
    expect(inCells(now)).toEqual({ '2,2': ['Refunds', 'Taxes'] });
    const arrow = live().find((el) => el.type === 'arrow') as LinearElement;
    const web = tableLayout(now).rows[3];
    expect(arrow.endBinding?.track?.id).toBe(web.id);
    const y = arrow.y + arrow.points[arrow.points.length - 1][1];
    expect(Math.abs(y - (now.y + web.start + web.size / 2))).toBeLessThan(1);
    store().undo();
    expect(inCells(table())).toEqual({ '1,1': ['Refunds', 'Taxes'] });
  });

  it('gets shapes moved from cell to cell, new ones, and lets others out', async () => {
    const at = tableLayout(table());
    const to = { row: at.rows[2].id, column: at.columns[2].id };
    await propose([
      { action: 'add', elementType: 'rectangle', label: 'Audit' },
      {
        action: 'modify',
        elementId: table().id,
        table: {
          rows: { order: [], added: [], removed: [] },
          columns: { order: [], added: [], removed: [] },
          cells: [],
          holds: [
            { elementId: box('Refunds').id, ...to },
            { label: 'Audit', ...to },
          ],
          out: [box('Taxes').id],
          said: [],
          total: 3,
        },
      },
    ]);
    expect(inCells(table())).toEqual({ '2,2': ['Audit', 'Refunds'] });
    expect(box('Taxes').x).toBeGreaterThanOrEqual(table().x + table().width);
  });

  it('puts what was in a column that goes beside it, unless that goes too', async () => {
    const change = editTo('| Team | Done |\n| --- | --- |\n| Core |  |\n| Web |  |');
    await propose([change, { action: 'delete', elementId: box('Taxes').id }]);
    const now = table('Team · Done');
    expect(inCells(now)).toEqual({});
    expect(box('Refunds').x).toBeGreaterThanOrEqual(now.x + now.width);
    expect(live().some((el) => el.type === 'text' && el.text === 'Taxes')).toBe(false);
  });

  it('closes up the cards in a cell when one goes, or goes elsewhere', async () => {
    const [first, second] = [box('Refunds'), box('Taxes')].sort((a, b) => a.y - b.y);
    const name = (el: MavisElement) => (el.id === box('Refunds').id ? 'Refunds' : 'Taxes');
    const [gone, stays] = [name(first), name(second)];
    await propose([{ action: 'delete', elementId: first.id }]);
    expect(box(stays).y).toBeCloseTo(first.y);
    const word = live().find((el) => el.type === 'text' && el.containerId === second.id)!;
    expect(inside(box(stays), word)).toBe(true);
    store().undo();
    expect([box(gone).y, box(stays).y]).toEqual([first.y, second.y]);

    const { rows, columns } = tableLayout(table());
    const none = { order: [], added: [], removed: [] };
    const holds = [{ elementId: first.id, row: rows[2].id, column: columns[2].id }];
    const change = { rows: none, columns: none, cells: [], holds, said: [], total: 1 };
    await propose([{ action: 'modify', elementId: table().id, table: change }]);
    expect(inCells(table())).toEqual({ '1,1': [stays], '2,2': [gone] });
    expect(box(stays).y).toBeCloseTo(first.y);
  });

  it('gets new rows as high as plain ones, not as those with cards in', async () => {
    const plain = tableLayout(table()).rows[2].size;
    expect(tableLayout(table()).rows[1].size).toBeGreaterThan(2 * plain);
    await propose([
      editTo(
        '| Team | Doing | Done |\n| --- | --- | --- |\n| Core |  |  |\n| Ops |  |  |\n| Web |  |  |',
      ),
    ]);
    expect(tableLayout(table()).rows[2].size).toBe(plain);
  });

  it('is changed as it is by now, turned or not', async () => {
    const at = tableLayout(table());
    const change = editTo('| Team | Doing | Done |\n| --- | --- | --- |\n| Core |  | 3 |\n| Web |  |  |\n| Ops |  |  |', {
      holds: [{ elementId: box('API').id, row: 'new1', column: at.columns[1].id }],
    }); // prettier-ignore
    store().updateElement(table().id, { angle: 0.4 } as Partial<MavisElement>);
    const { rows } = table();
    const theirs = { ...rows, theirs: { at: 1.5, size: 44 } };
    store().updateElement(table().id, { rows: theirs } as Partial<MavisElement>);
    await propose([change]);
    expect(tableLayout(table()).rows.map((r) => r.id)).toEqual([at.rows[0].id, at.rows[1].id, 'theirs', at.rows[2].id, 'new1']); // prettier-ignore
    expect(inCells(table())['4,1']).toEqual(['API']);
    const cell = cellBox(table(), { row: 'new1', column: at.columns[1].id })!;
    const middle = onCanvas(table(), { x: cell.x + cell.width / 2, y: cell.y + cell.height / 2 });
    const api = box('API');
    expect(Math.hypot(api.x + api.width / 2 - middle.x, api.y + api.height / 2 - middle.y)).toBeLessThan(cell.height); // prettier-ignore
  });

  it('gets connectors from one of its rows to another', async () => {
    const [from, to] = tableWords(table()).slice(1).map((row) => row[0]); // prettier-ignore
    const { id } = table();
    const own = { fromLabel: 'x', toLabel: 'x', fromId: id, toId: id };
    expect(await propose([], [own])).toMatchObject({ connected: 0 });
    const joined = { ...own, fromRow: from, toRow: to, arrow: '||..o{' };
    expect(await propose([], [joined])).toMatchObject({ connected: 1 });
    const arrow = live().find((el) => (el as LinearElement).startBinding?.elementId === id && (el as LinearElement).endBinding?.elementId === id) as LinearElement; // prettier-ignore
    const { startBinding, endBinding } = arrow;
    expect(anchorSide(startBinding!.anchor!)).toBe(anchorSide(endBinding!.anchor!));
    expect(startBinding!.track!.id).not.toBe(endBinding!.track!.id);
    expect(arrow).toMatchObject({
      startArrowhead: 'one',
      endArrowhead: 'zero-or-many',
      strokeStyle: 'dashed',
    });
    expect(table().boundElements.filter((b) => b.id === arrow.id)).toHaveLength(1);
    // Clear of the table
    const xs = computeElbowPoints(arrow, store().elements).map(([x]) => arrow.x + x);
    const { x, width } = table();
    expect(Math.min(...xs) < x - 10 || Math.max(...xs) > x + width + 10).toBe(true);
    store().undo();
    expect(store().elements.get(arrow.id)?.isDeleted ?? true).toBe(true);
  });

  it('is found by its titles, and told all it’s to say, by the assistant in the editor', async () => {
    const markdown = tableMarkdown(table()).replace('| Web |  |  |', '| Web | 2 |  |');
    await propose([
      {
        action: 'modify',
        elementId: 'Team · Doing · Done',
        table: { markdown, holds: [{ label: 'API', row: '3', column: '3' }] },
      },
    ]);
    expect(tableWords(table())[2]).toEqual(['Web', '2', '']);
    expect(inCells(table())).toEqual({ '1,1': ['Refunds', 'Taxes'], '2,2': ['API'] });
    expect(serializeScene({ diagrams: [...useDiagramStore.getState().diagrams.values()], elements: live(), rootDiagramId: ROOT })).toContain('- in "Web", "Done": "API"'); // prettier-ignore
  });
});
