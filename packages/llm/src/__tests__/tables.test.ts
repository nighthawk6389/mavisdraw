import { describe, expect, it } from 'vitest';
import type { LinearElement, MavisDrawScene, TableElement } from '@mavisdraw/types';
import {
  hasHeader,
  mergedCells,
  setHeader,
  shapesInCells,
  tableLayout,
  tableWords,
  textRuns,
  writtenCells,
} from '@mavisdraw/math';
import { checkMarkdown } from '../check';
import { indexComponents } from '../components';
import { deserializeScene } from '../deserialize';
import { serializeScene } from '../serialize';

const MAP = `# Architecture: Shop

### Elements

- [rectangle] "API"
- [table] "Service · Owner"
  - link: https://wiki.example/owners
  | Service | Owner |
  | --- | --- |
  | Checkout | Payments \\| Risk |
  | Search | Discovery<br>(two people) |

### Connections

- "API" -->[listed in] "Service · Owner"
`;

const tableIn = (scene: MavisDrawScene) =>
  scene.elements.find((el) => el.type === 'table') as TableElement;

describe('tables in Markdown', () => {
  it('are read with their titles, rows, link and connections', () => {
    const scene = deserializeScene(MAP);
    const table = tableIn(scene);
    expect(tableWords(table)).toEqual([
      ['Service', 'Owner'],
      ['Checkout', 'Payments | Risk'],
      ['Search', 'Discovery\n(two people)'],
    ]);
    expect([hasHeader(table, 'row'), hasHeader(table, 'column')]).toEqual([true, false]);
    expect(table.link).toBe('https://wiki.example/owners');
    const arrow = scene.elements.find((el) => el.type === 'arrow');
    expect(arrow).toMatchObject({ endBinding: { elementId: table.id } });
    // Titles look like titles
    const [title] = writtenCells(table);
    expect(textRuns(title.text)).toEqual([{ text: 'Service', bold: true }]);
    // No label of its own, and not a component of the system
    expect(scene.elements.filter((el) => el.type === 'text')).toHaveLength(2);
    expect(indexComponents(scene).map((c) => c.label)).toEqual(['API']);
  });

  it('keep their cells’ formats and their columns’ alignment', () => {
    const map = `- [table] "Service · Load"
  | Service | Load |
  | --- | ---: |
  | **Checkout** | 12 |
  | **Search** | _~~9~~_ *[8](https://acme.com/)* |
  | **Mail_out** | \`a|b\` |`.replace('a|b', 'a\\|b');
    const scene = deserializeScene(map);
    const table = tableIn(scene);
    expect(hasHeader(table, 'column')).toBe(true);
    const cells = writtenCells(table).map(({ text }) => [text.text, text.textAlign]);
    expect(cells.slice(0, 4)).toEqual([
      ['Service', 'left'],
      ['Load', 'right'],
      ['Checkout', 'left'],
      ['12', 'right'],
    ]);
    const written = serializeScene(scene);
    expect(written).toContain(map.replace('_~~9~~_', '~~_9_~~').replace('*[8](https://acme.com/)*', '[*8*](https://acme.com/)')); // prettier-ignore
    expect(serializeScene(deserializeScene(written))).toBe(written);
  });

  it('are written as they’re read', () => {
    const scene = deserializeScene(MAP);
    const written = serializeScene(scene);
    expect(written).toContain('- [table] "Service · Owner"');
    expect(written).toContain('  | Checkout | Payments \\| Risk |');
    expect(written).toContain('  | Search | Discovery<br>(two people) |');
    expect(written).toContain('- "API" -->[listed in] "Service · Owner"');
    expect(serializeScene(deserializeScene(written))).toBe(written);
  });

  it('say which cells are merged, and read them back', () => {
    const map = `# Architecture: Shop

### Elements

- [table] "Team · Q1"
  | Team | Q1 | < | < |
  | --- | --- | --- | --- |
  | ^ | Jan | Feb | Mar |
  | Search | 4 | &#60; | 6 |
`;
    const scene = deserializeScene(map);
    const table = tableIn(scene);
    expect(tableWords(table)).toEqual([
      ['Team', 'Q1', '', ''],
      ['', 'Jan', 'Feb', 'Mar'],
      ['Search', '4', '<', '6'],
    ]);
    const merged = new Set(mergedCells(table).values());
    expect(Array.from(merged, (m) => [m.rows.length, m.columns.length])).toEqual([
      [2, 1],
      [1, 3],
    ]);
    // Two rows of titles: "Team" is over both
    expect(Object.values(table.rows).filter((r) => r.header)).toHaveLength(2);
    const written = serializeScene(scene);
    expect(written).toContain('  | Team | Q1 | < | < |');
    expect(written).toContain('  | ^ | Jan | Feb | Mar |');
    expect(written).toContain('  | Search | 4 | &#60; | 6 |');
    expect(checkMarkdown(map)).toEqual([]);
  });

  it('keep which of their titles they have', () => {
    const scene = deserializeScene(MAP);
    const table = tableIn(scene);
    const as = (row: boolean, column: boolean) => {
      let next = { ...table, ...setHeader(table, 'row', row) } as TableElement;
      next = { ...next, ...setHeader(next, 'column', column) } as TableElement;
      const elements = scene.elements.map((el) => (el === table ? next : el));
      const back = tableIn(deserializeScene(serializeScene({ ...scene, elements })));
      expect(tableWords(back)).toEqual(tableWords(table));
      return [hasHeader(back, 'row'), hasHeader(back, 'column')];
    };
    expect(as(false, false)).toEqual([false, false]);
    expect(as(false, true)).toEqual([false, true]);
    expect(as(true, true)).toEqual([true, true]);
  });

  it('are read on their own too, with what’s formatted in them', () => {
    const table = tableIn(
      deserializeScene(
        '# Architecture: X\n\n| Key | Use |\n|:--|:-:|\n| `a` | **now** or [later](https://x.example) |\n',
      ),
    );
    expect(tableWords(table)).toEqual([
      ['Key', 'Use'],
      ['a', 'now or later'],
    ]);
    const runs = writtenCells(table).map(({ text }) => textRuns(text));
    expect(runs[2]).toEqual([{ text: 'a', code: true }]);
    expect(runs[3]).toEqual([
      { text: 'now', bold: true },
      { text: ' or ' },
      { text: 'later', link: 'https://x.example/' },
    ]);
  });

  it('with no rows have their name for titles, and the check says so', () => {
    const bare = '# Architecture: X\n\n### Elements\n\n- [table] "A · B"\n- [rectangle] "C"\n';
    expect(tableWords(tableIn(deserializeScene(bare)))).toEqual([
      ['A', 'B'],
      ['', ''],
    ]);
    expect(checkMarkdown(bare)).toEqual([
      { line: 5, message: expect.stringContaining('no rows') as string },
    ]);
    expect(checkMarkdown(MAP)).toEqual([]);
  });

  it('are joined at their rows and columns, by name', () => {
    const map = `# Architecture: Shop

### Elements

- [table] "Orders"
  | Orders | < |
  | --- | --- |
  | PK | id |
  | FK | customer_id |

- [table] "Customers"
  | Customers | < |
  | --- | --- |
  | PK | id |

- [rectangle] "Reports"

### Connections

- "Orders" › "customer_id" -->[belongs to] "Customers" › "id"
- "Reports" <--> "Orders"
- "Reports" --- "Customers"
`;
    expect(checkMarkdown(map)).toEqual([]);
    const scene = deserializeScene(map);
    const [orders, customers] = scene.elements.filter(
      (el) => el.type === 'table',
    ) as TableElement[];
    const row = (table: TableElement, i: number) => tableLayout(table).rows[i].id;
    const joins = scene.elements.filter(
      (el) => el.type === 'arrow' || el.type === 'line',
    ) as LinearElement[];
    expect(joins[0].startBinding?.track).toEqual({ axis: 'row', id: row(orders, 2), along: 0.5 });
    expect(joins[0].endBinding?.track).toEqual({ axis: 'row', id: row(customers, 1), along: 0.5 });
    expect(joins[1]).toMatchObject({ type: 'arrow', startArrowhead: 'arrow' });
    expect(joins[1].endBinding?.track).toBeUndefined();
    expect(joins[2]).toMatchObject({ type: 'line', endArrowhead: 'none' });
    const written = serializeScene(scene);
    expect(written).toContain('- "Orders" › "customer_id" -->[belongs to] "Customers" › "id"');
    expect(written).toContain('- "Reports" <--> "Orders"');
    expect(written).toContain('- "Reports" --- "Customers"');

    const wrong = map
      .replace('› "customer_id"', '› "client_id"')
      .replace('"Reports" ---', '"Reports" › "id" ---');
    expect(checkMarkdown(wrong).map((p) => p.message)).toEqual([
      'connection to "Orders" › "client_id": "Orders" has no row called "client_id" (joined to it as a whole)',
      'connection to "Reports" › "id": "Reports" is not a table (joined to it as a whole)',
    ]);
  });

  it('say which shapes are in their cells, and are read back with them there', () => {
    const board = `# Architecture: Sprint

### Elements

- [table] "Board"
  | Team | To do | Doing |
  | --- | --- | --- |
  | Payments |  |  |
  | Search | To do | Later |
  - in "Payments", "Doing": "Refunds", "Ledger"
  - in 3, "To do": "Index"
- [rectangle] "Refunds" (pattern: sticky-note)
- [rectangle] "Index"
- [portal] "Ledger" → drills into "Ledger"
- [rectangle] "Gateway"

### Connections

- "Gateway" --> "Refunds"
- "Refunds" --> "Index"

## Ledger

### Elements

- [rectangle] "Entries"
`;
    expect(checkMarkdown(board)).toEqual([]);
    const scene = deserializeScene(board);
    const table = tableIn(scene);
    const { rows, columns } = tableLayout(table);
    const held = shapesInCells(table, scene.elements).map(({ cell, elements: [{ type }] }) => [
      rows.findIndex((r) => r.id === cell.row),
      columns.findIndex((c) => c.id === cell.column),
      type,
    ]);
    expect(held.sort()).toEqual([
      [1, 2, 'portal'],
      [1, 2, 'rectangle'],
      [2, 1, 'rectangle'],
    ]);
    const written = serializeScene(scene);
    expect(written).toContain('  - in "Payments", "Doing": "Refunds", "Ledger"');
    expect(written).toContain('  - in "Search", "To do": "Index"');
    const again = deserializeScene(written);
    expect(shapesInCells(tableIn(again), again.elements)).toHaveLength(3);
  });

  it('are checked for the cells they say things are in', () => {
    const wrong = `# Architecture: Sprint

### Elements

- [rectangle] "Refunds"
  - in 1, 1: "Refunds"
- [table] "Board"
  | Team | Doing |
  | --- | --- |
  | Payments |  |
  - in "Billing", 3: "Refunds"
  - in 2, "Doing": "Nothing"
`;
    expect(checkMarkdown(wrong)).toEqual([
      { line: 6, message: '"in" goes under a [table] and its rows (left out)' },
      { line: 11, message: '"Board" has no row called "Billing" (what\'s in it goes beside it)' },
      { line: 11, message: '"Board" has no column 3 (what\'s in it goes beside it)' },
      {
        line: 12,
        message: '"Nothing" isn\'t defined on this level, so it\'s in no cell of "Board"',
      },
    ]);
  });
});
