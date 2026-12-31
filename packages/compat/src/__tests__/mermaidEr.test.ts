import { describe, expect, it } from 'vitest';
import type { LinearElement, MavisElement } from '@mavisdraw/types';
import {
  exportToMermaid,
  isMermaidEr,
  isMermaidFlowchart,
  parseMermaidEr,
  parseMermaidFlowchart,
} from '../index';

const er = (...lines: string[]) => parseMermaidEr(['erDiagram', ...lines].join('\n'));
const relation = (line: string) => er(line).edges[0];
const fieldsOf = (...lines: string[]) => er('T {', ...lines, '}').nodes.get('T')!.fields;
/** What each relationship joins, `orders.customer_id > customers.id`. */
const joined = (...lines: string[]) =>
  er(...lines).edges.map(({ from, to, rows, label }) => [
    `${from}${rows ? `.${rows[0]}` : ''} > ${to}${rows ? `.${rows[1]}` : ''}`,
    label,
  ]);

describe('an entity relationship diagram', () => {
  it('is told from a flowchart, with its settings before it or in a fence', () => {
    const text = '---\ntitle: Orders\n---\n%% draft\nerDiagram\n  A ||--o{ B : has';
    expect([isMermaidEr(text), isMermaidFlowchart(text)]).toEqual([true, false]);
    expect(isMermaidEr(`Here:\n\`\`\`mermaid\n${text}\n\`\`\``)).toBe(true);
    expect(isMermaidEr('flowchart LR\n A --> B')).toBe(false);
    expect(Array.from(parseMermaidEr(text).nodes.keys())).toEqual(['A', 'B']);
    const flow = '---\nconfig:\n  look: neo\n---\nflowchart LR\n A --> B';
    expect(parseMermaidFlowchart(flow).edges).toHaveLength(1);
    expect(() => parseMermaidEr('---\nx: y\n---\nerDiagram\n A ??? B')).toThrow('Line 5');
  });

  it('reads how many of each there are, in signs or in words', () => {
    const heads = (line: string) => relation(line).heads;
    expect(heads('CUSTOMER ||--o{ ORDER : places')).toEqual(['one', 'zero-or-many']);
    expect(heads('CAR |o--|{ DRIVER : has')).toEqual(['zero-or-one', 'one-or-many']);
    expect(heads('PERSON }|..|| CAR : "drives"')).toEqual(['one-or-many', 'one']);
    expect(heads('id1||--||id2 : label')).toEqual(['one', 'one']);
    expect(heads('CAR 1 to zero or more NAMED-DRIVER : allows')).toEqual(['one', 'zero-or-many']);
    expect(heads('PERSON many(0) optionally to 0+ NAMED-DRIVER : is')).toEqual([
      'zero-or-many',
      'zero-or-many',
    ]);
    expect(heads('PERSON many(1) to only one HOUSE : in')).toEqual(['one-or-many', 'one']);
    expect(relation('A ||..o{ B : "may, or not"')).toMatchObject({
      style: 'dotted',
      label: 'may, or not',
    });
    expect(relation('A ||--o{ B : ""').label).toBeNull();
  });

  it('reads fields: types, keys and what’s said of them', () => {
    expect(
      fieldsOf(
        'string(99) firstName "Only 99 characters"',
        'uuid id PK',
        'uuid team PK, FK "Theirs"',
        'string? middle-name',
        'int *number',
        'string[] parts UK',
        'timestamp with time zone created_at',
        'decimal(10,2) price',
      ),
    ).toEqual([
      { name: 'firstName', type: 'string(99)', keys: [], comment: 'Only 99 characters' },
      { name: 'id', type: 'uuid', keys: ['PK'] },
      { name: 'team', type: 'uuid', keys: ['PK', 'FK'], comment: 'Theirs' },
      { name: 'middle-name', type: 'string?', keys: [] },
      { name: 'number', type: 'int', keys: ['PK'] },
      { name: 'parts', type: 'string[]', keys: ['UK'] },
      { name: 'created_at', type: 'timestamp with time zone', keys: [] },
      { name: 'price', type: 'decimal(10,2)', keys: [] },
    ]);
    const { nodes } = er('CAR { string make PK "By {whom}" int doors }', 'EMPTY {', '}');
    expect(nodes.get('CAR')!.fields).toEqual([
      { name: 'make', type: 'string', keys: ['PK'], comment: 'By {whom}' },
      { name: 'doors', type: 'int', keys: [] },
    ]);
    expect(nodes.get('EMPTY')!.fields).toEqual([]);
  });

  it('reads names of several words, short ids for them, classes and groups', () => {
    const graph = er(
      'direction TB',
      'p[Person] {',
      '  string name',
      '}',
      'a["Customer Account"]:::big',
      '"Line Item" }o--|| a : on',
      'p:::foo ||--o| a : has',
      'subgraph "Customer Domain"',
      '  ADDRESS',
      '  subgraph inner [Inside]',
      '    ZIP ||--o{ ADDRESS : in',
      '  end',
      'end',
      'accDescr {',
      '  who buys what',
      '}',
      'classDef big fill:#f9f',
      'style p fill:#f9f,stroke:#333',
    );
    expect(graph.direction).toBe('TB');
    expect(Array.from(graph.nodes.values(), (n) => [n.id, n.label, n.subgraph])).toEqual([
      ['p', 'Person', null],
      ['a', 'Customer Account', null],
      ['Line Item', 'Line Item', null],
      ['ADDRESS', 'ADDRESS', 'Customer_Domain'],
      ['ZIP', 'ZIP', 'inner'],
    ]);
    expect(Array.from(graph.subgraphs.values(), (s) => [s.title, s.parent])).toEqual([
      ['Customer Domain', null],
      ['Inside', 'Customer_Domain'],
    ]);
  });

  it('says which line it can’t read', () => {
    expect(() => er('A ||--o{ B : has', 'A => B')).toThrow('Line 3');
    expect(() => er('A {', ' string x')).toThrow('isn’t closed');
  });
});

describe('which fields a relationship joins', () => {
  const customers = ['customers {', 'uuid id PK', 'text email', '}'];
  const orders = ['orders {', 'uuid id PK', 'uuid customer_id FK', 'uuid courier FK', '}'];

  it('the key of the one it belongs to, whichever is written first', () => {
    expect(joined(...customers, ...orders, 'customers ||--o{ orders : places')).toEqual([
      ['customers.id > orders.customer_id', 'places'],
    ]);
    expect(joined('orders }o--|| customers : "by"', ...customers, ...orders)).toEqual([
      ['orders.customer_id > customers.id', 'by'],
    ]);
  });

  it('the field its label names, which it then needn’t say', () => {
    expect(joined(...customers, ...orders, 'orders }o--|| customers : courier')).toEqual([
      ['orders.courier > customers.id', null],
    ]);
  });

  it('several to the same one, each its own', () => {
    const address = ['ADDRESS {', 'int id PK', '}'];
    const order = ['ORDER {', 'int id PK', 'int billingAddressId', 'int shippingAddressId', '}'];
    const lines = ['ADDRESS ||--o{ ORDER : shipping', 'ADDRESS ||--o{ ORDER : "pays from"'];
    expect(joined(...address, ...order, ...lines)).toEqual([
      ['ADDRESS.id > ORDER.shippingAddressId', 'shipping'],
      ['ADDRESS.id > ORDER.billingAddressId', 'pays from'],
    ]);
  });

  it('one that belongs to another of its own kind', () => {
    const employee = ['employees {', 'int id PK', 'int manager_id FK', '}'];
    expect(joined(...employee, 'employees ||--o{ employees : manages')).toEqual([
      ['employees.id > employees.manager_id', 'manages'],
    ]);
  });

  it('the only key to another there is, when it’s for this one', () => {
    const category = ['category {', 'int id PK', 'int parent FK', '}'];
    const product = ['product {', 'int category_id', '}'];
    const lines = ['category ||--o{ product : of', 'category |o--o{ category : in'];
    expect(joined(...category, ...product, ...lines)).toEqual([
      ['category.id > product.category_id', 'of'],
      ['category.id > category.parent', 'in'],
    ]);
  });

  it('none where it isn’t clear', () => {
    const tags = ['tags {', 'int id PK', '}'];
    expect(joined(...customers, ...tags, 'customers }o--o{ tags : has')).toEqual([
      ['customers > tags', 'has'],
    ]);
    // Two keys, neither named after it
    const pairs = ['pairs {', 'int a FK', 'int b FK', '}', 'tags ||--o{ pairs : in'];
    expect(joined(...tags, ...pairs)).toEqual([['tags > pairs', 'in']]);
    expect(joined('A ||--o{ B : has')).toEqual([['A > B', 'has']]);
  });
});

describe('writing one', () => {
  const base = {
    diagramId: 'd',
    x: 0,
    y: 0,
    width: 200,
    height: 100,
    boundElements: [],
    isDeleted: false,
  };
  /** A table whose rows and columns are called by where they are. */
  const table = (id: string, rows: string[][], more: object = {}) => {
    const wide = Math.max(...rows.map((row) => row.length));
    const tracks = (count: number) =>
      Object.fromEntries(Array.from({ length: count }, (_, i) => [`${i}`, { at: i, size: 40 }]));
    return {
      ...base,
      id,
      type: 'table',
      columns: tracks(wide),
      rows: { ...tracks(rows.length), 0: { at: 0, size: 40, header: true } },
      cells: Object.fromEntries(
        rows.flatMap((row, r) => row.map((text, c) => [`${r}:${c}`, { text }])),
      ),
      ...more,
    } as unknown as MavisElement;
  };
  const connector = (
    [from, fromRow]: [string, number?],
    [to, toRow]: [string, number?],
    more: Partial<LinearElement> & { label?: string } = {},
  ) => {
    const { label, ...looks } = more;
    const id = `${from}-${to}-${fromRow}-${toRow}`;
    const end = (elementId: string, row?: number) => ({
      elementId,
      gap: 0,
      ...(row === undefined ? {} : { track: { axis: 'row', id: `${row}`, along: 0.5 } }),
    });
    const line = {
      ...base,
      id,
      type: 'arrow',
      points: [
        [0, 0],
        [10, 0],
      ],
      strokeStyle: 'solid',
      strokeWidth: 2,
      startArrowhead: 'none',
      endArrowhead: 'arrow',
      startBinding: end(from, fromRow),
      endBinding: end(to, toRow),
      ...looks,
    };
    const text = { ...base, id: `${id}-label`, type: 'text', containerId: id, text: label };
    return [line, ...(label ? [text] : [])] as unknown as MavisElement[];
  };
  const customers = table('c', [
    ['customers', '', ''],
    ['PK', 'id', 'uuid'],
    ['UK', 'email', 'text'],
  ]);
  const orders = table('o', [
    ['orders', '', '', ''],
    ['PK', 'id', 'uuid', ''],
    ['FK', 'customer_id', 'uuid', ''],
    ['FK', 'gift_for', 'uuid', 'someone "else"'],
    ['', 'total', 'numeric(10,2)', 'With tax'],
  ]);
  const written = (...elements: MavisElement[]) => exportToMermaid('d', new Map([['d', elements]]));

  it('has the tables with their keys, types and comments, and how many there are of each', () => {
    const heads = { startArrowhead: 'one', endArrowhead: 'zero-or-many' } as const;
    const text = written(customers, orders, ...connector(['c', 1], ['o', 2], heads));
    expect(text).toBe(
      [
        'erDiagram',
        '  direction LR',
        '  customers {',
        '    uuid id PK',
        '    text email UK',
        '  }',
        '  orders {',
        '    uuid id PK',
        '    uuid customer_id FK',
        `    uuid gift_for FK "someone 'else'"`,
        '    numeric(10_2) total "numeric(10,2), With tax"',
        '  }',
        '  customers ||--o{ orders : "customer_id"',
        '',
      ].join('\n'),
    );
    const { nodes } = parseMermaidEr(text);
    expect(nodes.get('orders')!.fields!.at(-1)).toEqual({
      name: 'total',
      type: 'numeric(10,2)',
      keys: [],
      comment: 'With tax',
    });
  });

  it('reads back at the same rows, whatever the labels say', () => {
    const relations = [
      ...connector(['c', 1], ['o', 2], { label: 'places' }),
      // Not the row anyone would think of: said after the label
      ...connector(['o', 3], ['c', 1], { label: 'is for' }),
      ...connector(['c', 2], ['o', 4]),
      ...connector(['o'], ['c'], { label: 'about' }),
    ];
    const text = written(customers, orders, ...relations);
    expect(text).toContain('orders }o--|| customers : "is for (gift_for)"');
    expect(text).toContain('customers }o--|| orders : "email → total"');
    const back = parseMermaidEr(text).edges.map(({ rows, label }) => [rows, label]);
    expect(back.slice(0, 3)).toEqual([
      [['id', 'customer_id'], 'places'],
      [['gift_for', 'id'], 'is for'],
      [['email', 'total'], null],
    ]);
  });

  it('is for a diagram of nothing but those', () => {
    const service = {
      ...base,
      id: 's',
      type: 'rectangle',
      roundness: 0,
    } as unknown as MavisElement;
    const plan = table('p', [
      ['Quarter', 'Goal'],
      ['Q1', 'Ship tables'],
    ]);
    expect(written(customers, orders)).toMatch(/^erDiagram/);
    expect(written(customers, service)).toMatch(/^flowchart/);
    expect(written(customers, plan)).toMatch(/^flowchart/);
    // Lists with a title are only a data model when something says so
    const lists = [table('a', [['Mon'], ['Ann']]), table('b', [['Tue'], ['Ben']])];
    expect(written(...lists, ...connector(['a'], ['b']))).toMatch(/^flowchart/);
    const many = { startArrowhead: 'one', endArrowhead: 'many' } as const;
    expect(written(...lists, ...connector(['a'], ['b'], many))).toContain('Mon ||--o{ Tue : ""');
  });

  it('names tables as Mermaid can: in quotes, two of one name apart', () => {
    const named = (id: string, name: string) => table(id, [[name], ['id']]);
    const one = { startArrowhead: 'one', endArrowhead: 'one' } as const;
    const text = written(
      named('a', 'Line Item'),
      named('b', 'Line Item'),
      named('c', 'class'),
      ...connector(['a'], ['b'], one),
      ...connector(['b'], ['c'], one),
    );
    expect(text).toContain('"Line Item_2"["Line Item"] {');
    const { nodes, edges } = parseMermaidEr(text);
    expect(Array.from(nodes.values(), (n) => n.label)).toEqual(['Line Item', 'Line Item', 'class']);
    expect(edges.map((e) => [e.from, e.to])).toEqual([
      ['Line Item', 'Line Item_2'],
      ['Line Item_2', 'class'],
    ]);
  });

  it('keeps two tables with quotes in one name apart', () => {
    const named = (id: string) => table(id, [['The "best" items'], ['id']]);
    const one = { startArrowhead: 'one', endArrowhead: 'one' } as const;
    const { nodes, edges } = parseMermaidEr(
      written(named('a'), named('b'), ...connector(['a'], ['b'], one)),
    );
    expect(nodes.size).toBe(2);
    expect(edges[0].from).not.toBe(edges[0].to);
  });
});

describe('a flowchart with tables in it', () => {
  it('says the rows a link joins in its label, and reads them back', () => {
    const label = (text: string, target = 'b["id<br>ref"]:::table') =>
      parseMermaidFlowchart(
        `flowchart LR\n a["Name | Id<br>Ann | 7"]:::table -->|"${text}"| ${target}`,
      ).edges[0];
    expect(label('Ann → ref')).toMatchObject({ label: null, rows: ['Ann', 'ref'] });
    expect(label('owns (Ann → ref)')).toMatchObject({ label: 'owns', rows: ['Ann', 'ref'] });
    expect(label('owns (Ann →)')).toMatchObject({ label: 'owns', rows: ['Ann', null] });
    // An arrow in the words is only that when no row is called so, or it's no table
    expect(label('draft → sent')).toMatchObject({ label: 'draft → sent' });
    expect(label('draft → sent').rows).toBeUndefined();
    expect(label('Ann → ref', 'b[ref]').rows).toBeUndefined();
  });
});
