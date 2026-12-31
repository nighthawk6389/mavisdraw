import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Diagram, LinearElement, MavisElement, TableElement } from '@mavisdraw/types';
import { isTable, tableLayout, tableWords, trackName } from '@mavisdraw/math';
import { exportToMermaid, parseMermaid } from '@mavisdraw/compat';
import { useElementsStore } from '../stores/elementsStore';
import { useDiagramStore } from '../stores/diagramStore';
import { useSelectionStore } from '../stores/selectionStore';
import { computeElbowPoints, connectorLabelPoint } from '../components/canvas/HitTesting';
import { dropFromLibrary, freeSpot, insertReadyTable } from '../editor/insertFromLibrary';
import { READY_TABLES } from '../editor/readyTables';
import { looksLikeMermaid } from '../import/diagramAsCode';
import { importMermaidGraph } from '../import/mermaidImport';
import { detectTextFormat } from '../import/importText';

vi.mock('../services/diagramSync', () => ({ registerNewDiagram: vi.fn() }));

const ROOT = 'root';
beforeEach(() => {
  useElementsStore.setState({ elements: new Map(), history: [], historyIndex: -1 });
  useDiagramStore.setState({
    diagrams: new Map([[ROOT, { id: ROOT, title: 'Root', layers: [] } as unknown as Diagram]]),
    activeDiagramId: ROOT,
    diagramPath: [ROOT],
  });
});

const all = () => Array.from(useElementsStore.getState().elements.values());
const tables = () => all().filter(isTable);
const connectors = () => all().filter((el): el is LinearElement => el.type === 'arrow');
const nameOf = (table: TableElement) => tableWords(table)[0][0];
const labelOf = (connector: MavisElement) =>
  all().find((el) => el.type === 'text' && 'containerId' in el && el.containerId === connector.id);

/** What each connector joins: `customers.id one > orders.customer_id zero-or-many`. */
const joins = () =>
  connectors().map((c) =>
    [c.startBinding!, c.endBinding!]
      .map((end, i) => {
        const table = tables().find((t) => t.id === end.elementId)!;
        const row = end.track ? `.${trackName(table, end.track)}` : '';
        return `${nameOf(table)}${row} ${i ? c.endArrowhead : c.startArrowhead}`;
      })
      .join(' > '),
  );

const MODEL = `erDiagram
  customers {
    uuid id PK
    text email UK "How they sign in"
  }
  orders {
    uuid id PK
    uuid customer_id FK
    numeric(10-2) total
  }
  categories {
    uuid id PK
    uuid parent_id FK
  }
  tags
  customers ||--o{ orders : places
  categories |o..o{ categories : "is under"
  tags }o--o{ tags : "goes with"
`;
const importModel = (text = MODEL) => importMermaidGraph(parseMermaid(text), { x: 0, y: 0 });

describe('a data model as tables', () => {
  it('is known when it’s pasted, with or without its settings', () => {
    for (const text of [
      MODEL,
      `---\ntitle: Shop\n---\n${MODEL}`,
      `\`\`\`mermaid\n${MODEL}\`\`\``,
    ]) {
      expect(looksLikeMermaid(text)).toBe(true);
      expect(detectTextFormat(text)).toBe('mermaid');
    }
    expect(looksLikeMermaid('erDiagrams are nice')).toBe(false);
  });

  it('each entity is a table: its name over its keys, fields, types and comments', async () => {
    await importModel();
    const [customers, orders, , tags] = tables();
    expect(tableWords(customers)).toEqual([
      ['customers', '', '', ''],
      ['PK', 'id', 'uuid', ''],
      ['UK', 'email', 'text', 'How they sign in'],
    ]);
    expect(tableWords(orders)[3]).toEqual(['', 'total', 'numeric(10-2)']);
    expect(tableLayout(orders).rows.map((r) => !!r.header)).toEqual([true, false, false, false]);
    expect(orders.compact).toBe(true);
    // One of which only the name is known still has room for its connectors
    expect(tableWords(tags)).toEqual([['tags']]);
    expect(tags.width).toBeGreaterThanOrEqual(120);
  });

  it('is as wide as its name, however short what’s under it is', async () => {
    const fields = '{\n    int id PK\n  }';
    await importModel(
      `erDiagram\n  link ${fields}\n  agent_execution_message_attachment_links ${fields}\n`,
    );
    const [short, long] = tables();
    // On one line: no higher than the other's
    expect(tableLayout(long).rows.map((r) => r.size)).toEqual(
      tableLayout(short).rows.map((r) => r.size),
    );
    expect(long.width).toBeGreaterThan(short.width + 60);
    // Shared by its columns, not all the last one's
    const wide = (t: typeof long) => tableLayout(t).columns.map((c) => c.size);
    wide(long).forEach((size, i) => expect(size).toBeGreaterThan(wide(short)[i]));
  });

  it('is joined at the rows, by how many there are of each', async () => {
    await importModel();
    expect(joins()).toEqual([
      'customers.id one > orders.customer_id zero-or-many',
      'categories.id zero-or-one > categories.parent_id zero-or-many',
      'tags zero-or-many > tags zero-or-many',
    ]);
    expect(connectors().map((c) => c.strokeStyle)).toEqual(['solid', 'dashed', 'solid']);
  });

  it('one that belongs to its own kind goes out and back, its label beside the table', async () => {
    await importModel();
    const elements = useElementsStore.getState().elements;
    const [, own, whole] = connectors();
    for (const connector of [own, whole]) {
      const table = elements.get(connector.startBinding!.elementId)!;
      const route = computeElbowPoints(connector, elements).map(([x, y]) => ({
        x: connector.x + x,
        y: connector.y + y,
      }));
      expect(route).toHaveLength(4);
      for (const { x, y } of route) {
        const inside =
          x > table.x + 1 &&
          x < table.x + table.width - 1 &&
          y > table.y + 1 &&
          y < table.y + table.height - 1;
        expect(inside).toBe(false);
      }
      const { width, height } = labelOf(connector)!;
      const at = connectorLabelPoint(connector, elements);
      const clear =
        Math.abs(at.x - (table.x + table.width / 2)) >= (table.width + width) / 2 ||
        Math.abs(at.y - (table.y + table.height / 2)) >= (table.height + height) / 2;
      expect(clear).toBe(true);
    }
  });

  it('is one step to undo, and goes back to Mermaid as it came', async () => {
    await importModel();
    const text = exportToMermaid(ROOT, new Map([[ROOT, all()]]));
    const [was, is] = [parseMermaid(MODEL), parseMermaid(text)];
    expect(new Map(is.nodes)).toEqual(new Map(was.nodes));
    expect(is.edges).toEqual(was.edges);
    useElementsStore.getState().undo();
    expect(all().filter((el) => !el.isDeleted)).toEqual([]);
  });
});

describe('a flowchart', () => {
  it('has a step that goes back to itself', async () => {
    await importModel('flowchart LR\n a[Poll] -->|again| a\n a --> b[Done]');
    const loop = connectors().find((c) => c.startBinding!.elementId === c.endBinding!.elementId)!;
    expect(loop.startBinding!.anchor).not.toEqual(loop.endBinding!.anchor);
    const text = exportToMermaid(ROOT, new Map([[ROOT, all()]]));
    expect(text).toContain('poll -->|"again"| poll');
  });

  it('with tables says which rows are joined, and is drawn so again', async () => {
    const text = `flowchart LR
      s[Checkout] -->|"writes (→ orders)"| t["Topic | Owner<br>orders | Ann<br>refunds | Ben"]:::table
      t -->|"refunds → Ledger"| u["Name | Kind<br>Ledger | db<br>Audit | db"]:::table
      t -->|"orders → Audit"| u`;
    await importModel(text);
    expect(connectors()).toHaveLength(3);
    const rows = () =>
      connectors().map((c) =>
        [c.startBinding!, c.endBinding!].map((end) => {
          const table = tables().find((t) => t.id === end.elementId);
          return table && end.track ? trackName(table, end.track) : null;
        }),
      );
    const drawn = rows();
    expect(drawn).toEqual([
      [null, 'orders'],
      ['refunds', 'Ledger'],
      ['orders', 'Audit'],
    ]);
    const again = exportToMermaid(ROOT, new Map([[ROOT, all()]]));
    expect(again).toContain('"writes (→ orders)"');
    useElementsStore.setState({ elements: new Map() });
    await importModel(again);
    expect(rows()).toEqual(drawn);
  });
});

describe('a database table from the library', () => {
  it('is one to fill in, picked, one step to undo', () => {
    const id = insertReadyTable(READY_TABLES[0], { x: 300, y: 200 });
    const [table] = tables();
    expect(tableWords(table).map((row) => row.join('|'))).toEqual([
      'table_name||',
      'PK|id|uuid',
      '|name|text',
      '|created_at|timestamp',
    ]);
    expect(Math.abs(table.x + table.width / 2 - 300)).toBeLessThan(2);
    expect(Array.from(useSelectionStore.getState().selectedIds)).toEqual([id]);
    useElementsStore.getState().undo();
    expect(tables().filter((t) => !t.isDeleted)).toEqual([]);
    expect(dropFromLibrary('{"kind":"table","id":"database"}', { x: 0, y: 0 })).toBe(true);
    expect(tables().filter((t) => !t.isDeleted)).toHaveLength(1);
  });

  it('a class too: its name over what it has and what it does', () => {
    expect(dropFromLibrary('{"kind":"table","id":"class"}', { x: 0, y: 0 })).toBe(true);
    expect(dropFromLibrary('{"kind":"table","id":"else"}', { x: 0, y: 0 })).toBe(false);
    const [table] = tables();
    expect(tableWords(table).map(([cell]) => cell)).toEqual([
      'ClassName',
      '- name: string',
      '+ rename(name): void',
    ]);
    // It's one Mermaid has a kind of diagram for
    const written = exportToMermaid(ROOT, new Map([[ROOT, tables()]]));
    expect(written).toMatch(/^classDiagram\n/);
  });

  it('goes to the nearest place there’s room, not the first to the right', () => {
    const start = { x: 0, y: 0 };
    expect(freeSpot(ROOT, start, 100, 100)).toEqual(start);
    const wall = useElementsStore.getState().createElement('rectangle', ROOT, 0, 0, 900, 100);
    useElementsStore.setState({ elements: new Map([[wall.id, wall]]) });
    expect(freeSpot(ROOT, start, 100, 100)).toEqual({ x: 0, y: 140 });
  });
});
