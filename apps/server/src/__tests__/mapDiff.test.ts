import { describe, it, expect } from 'vitest';
import type { LinearElement, MavisDrawScene, MavisElement, TableElement } from '@mavisdraw/types';
import {
  buildProjectModel,
  deserializeScene,
  getElementLabel,
  indexComponents,
  serializeScene,
  tableLayout,
} from '@mavisdraw/llm';
import { diffMap, linksOn } from '../services/mapDiff.js';
import { buildProposal } from '../services/proposalInput.js';
import { linkResolver } from '../services/proposalLinks.js';
import { tablesOn } from '../services/proposalTables.js';
import { arrow, box, diagram, portal, shopScene } from './fixtures/scene.js';

/** A map edited as Markdown, compared with the map as it is. */

const MAP = `# Architecture: Checkout

### Elements

- [rectangle] "Web" (pattern: web-client)
- [rectangle] "Gateway" (pattern: gateway)
- [rectangle] "Orders"
- [rectangle] "Payments"
- [cylinder] "Orders DB"
- [rectangle] "Stripe" (pattern: external-system)
- [portal] "Billing" → drills into "Billing"

### Connections

- "Web" --> "Gateway"
- "Gateway" --> "Orders"
- "Gateway" --> "Payments"
- "Orders" -->[SQL] "Orders DB"
- "Payments" --> "Stripe"
- "Billing" --> "Stripe"

## Billing

### Elements

- [rectangle] "Invoicer"
- [cylinder] "Invoices"
- [rectangle] "Stripe" (pattern: external-system)

### Connections

- "Invoicer" --> "Invoices"
- "Invoicer" --> "Stripe"
`;

const scene = deserializeScene(MAP);
const idOf = (label: string) => indexComponents(scene).find((c) => c.label === label)!.elementId;
const diff = (markdown: string, renamed?: Array<{ component: string; to: string }>) =>
  diffMap(markdown, scene, scene.rootDiagramId, 'why', renamed);
/** Only what's asked for: the empty lists left out. */
const asked = (markdown: string, renamed?: Array<{ component: string; to: string }>) =>
  diff(markdown, renamed).levels.map(({ request: { description: _d, ...lists } }) =>
    Object.fromEntries(Object.entries(lists).filter(([, list]) => list.length > 0)),
  );

describe('the map as it is', () => {
  it('has nothing to propose, with one name on two levels', () => {
    expect(diff(MAP)).toEqual({ levels: [], notes: [] });
    expect(diff(serializeScene(scene, 'Checkout'))).toEqual({ levels: [], notes: [] });
  });

  it('nor with things on it that aren’t named components', () => {
    const odd = shopScene();
    const [plain] = box('nameless-1', '');
    const like = (id: string, extra: object) =>
      ({ ...plain, boundElements: [], id, ...extra }) as unknown as MavisElement;
    odd.elements.push(
      like('nameless-1', {}),
      like('note', { type: 'text', text: 'Draft, ask Ada', containerId: null }),
      like('pic-12345', { type: 'image' }),
      like('tri', { type: 'triangle', boundElements: [{ id: 'tri-t', type: 'text' }] }),
      { ...box('tri', 'Splitter')[1] },
      like('area', { type: 'frame', name: 'Ours' }),
      arrow('a9', 'web', 'nameless-1'),
      arrow('a10', 'note', 'web'),
      // Drawn round in a circle: a level that opens the one above
      portal('back', 'Shop', 'root', null, 'api-d'),
    );
    expect(diffMap(serializeScene(odd, 'Shop'), odd, 'root', 'x')).toEqual({
      levels: [],
      notes: [],
    });
    const more = serializeScene(odd, 'Shop').replace(
      '- [text] "Draft, ask Ada"',
      '- [text] "Draft, ask Ada"\n- [text] "Reviewed"',
    );
    expect(diffMap(more, odd, 'root', 'x')).toEqual({
      levels: [],
      notes: [`"Reviewed": a proposal can't add free text. Write it in the editor.`],
    });
  });
});

describe('what labels say', () => {
  const SAID = MAP.replace(
    '- [rectangle] "Orders"',
    '- [rectangle] "**Orders**"\n  - text: • takes [payments](https://acme.com/pay)\n  - text: • ships',
  ).replace('-->[SQL]', '-->[*SQL*]');
  const said = deserializeScene(SAID);
  const id = (label: string) => indexComponents(said).find((c) => c.label === label)!.elementId;
  const against = (markdown: string) => {
    const { levels, notes } = diffMap(markdown, said, said.rootDiagramId, 'why');
    expect(notes).toEqual([]);
    return levels.map(({ request: { description: _d, ...lists } }) =>
      Object.fromEntries(Object.entries(lists).filter(([, list]) => list.length > 0)),
    );
  };
  const built = (markdown: string) => {
    const [level] = diffMap(markdown, said, said.rootDiagramId, 'why').levels;
    const here = indexComponents(said).filter((c) => c.diagramId === level.diagramId);
    const result = buildProposal(level.request, here, undefined, linksOn(said, level.diagramId));
    if (!result.ok) throw new Error(result.error);
    return result.proposal;
  };

  it('is the same with its formats, or without them', () => {
    expect(against(SAID)).toEqual([]);
    expect(against(serializeScene(said))).toEqual([]);
    const plain = SAID.replace('**Orders**', 'Orders')
      .replace('[payments](https://acme.com/pay)', 'payments')
      .replace('*SQL*', 'SQL');
    expect(against(plain)).toEqual([]);
  });

  it('changes by the name, by the line and on the connection', () => {
    const edited = SAID.replace('"**Orders**"', '"*Orders*"')
      .replace('• ships', '• refunds\n  - text: • **ships**')
      .replace('[payments](https://acme.com/pay)', 'payments')
      .replace('*SQL*', 'reads, writes')
      .replace('- "Payments" --> "Stripe"', '- "Payments" -->[`charge()`] "Stripe"');
    const text = '• takes [payments](https://acme.com/pay)\n• refunds\n• **ships**';
    expect(against(edited)).toEqual([
      {
        rename: [{ component: id('Orders'), to: '*Orders*' }],
        relabel: [
          { component: id('Orders'), text },
          expect.objectContaining({ from: id('Orders'), text: 'reads, writes' }),
          expect.objectContaining({ from: id('Payments'), text: '`charge()`' }),
        ],
      },
    ]);
    const { changes, connections } = built(edited);
    expect(connections).toEqual([]);
    expect(changes).toEqual([
      {
        action: 'modify',
        elementId: id('Orders'),
        label: 'Orders',
        written: '*Orders*',
        under: text,
      },
      { action: 'modify', elementId: expect.any(String), label: 'reads, writes' },
      {
        action: 'modify',
        elementId: expect.any(String),
        label: 'charge()',
        written: '`charge()`',
      },
    ]);
  });

  it('is in a system’s name too', () => {
    const looks = SAID.replace('[portal] "Billing"', '[portal] "Billing `v2`"');
    const [level] = diffMap(looks, said, said.rootDiagramId, 'why', [
      { component: 'Billing', to: 'Billing v2' },
    ]).levels;
    expect(level.request.rename).toEqual([{ component: id('Billing'), to: 'Billing `v2`' }]);
    // Its formats alone, and those of one that's new
    const more = SAID.replace('[portal] "Billing"', '[portal] "*Billing*"').replace(
      '- [cylinder] "Orders DB"',
      '- [cylinder] "Orders DB"\n- [portal] "`Search`"',
    );
    expect(built(more).changes).toEqual([
      expect.objectContaining({ action: 'add', label: 'Search', written: '`Search`' }),
      { action: 'modify', elementId: id('Billing'), label: 'Billing', written: '*Billing*' },
    ]);
  });

  it('goes', () => {
    const edited = SAID.replace(/ {2}- text: .*\n/g, '').replace('[*SQL*]', '');
    expect(built(edited).changes).toEqual([
      { action: 'modify', elementId: id('Orders'), under: '' },
      { action: 'modify', elementId: expect.any(String), label: '' },
    ]);
  });

  it('comes with what’s new, or has a new name', () => {
    const edited = SAID.replace('"**Orders**"', '"**Sales** desk"')
      .replaceAll('"Orders"', '"Sales desk"')
      .replace(
        '- [rectangle] "Payments"',
        '- [cylinder] "`jobs`<br>(new)"\n  - text: • one a minute\n$&',
      )
      .replace('- "Web" --> "Gateway"', '$&\n- "Gateway" -->[**adds**] "jobs (new)"');
    const { levels } = diffMap(edited, said, said.rootDiagramId, 'why', [
      { component: 'Orders', to: 'Sales desk' },
    ]);
    expect(levels[0].request.rename).toEqual([{ component: id('Orders'), to: '**Sales** desk' }]);
    const { changes, connections } = built(edited);
    expect(changes).toContainEqual({
      action: 'add',
      elementType: 'cylinder',
      label: 'jobs (new)',
      written: '`jobs`<br>(new)',
      under: '• one a minute',
    });
    expect(connections).toContainEqual({
      fromLabel: 'Gateway',
      toLabel: 'jobs (new)',
      label: 'adds',
      written: '**adds**',
    });
  });

  it('how a new connection is drawn comes with it; one that’s there stays as it is', () => {
    const edited = SAID.replace(
      '- "Web" --> "Gateway"',
      '- "Web" -.-> "Gateway"\n- "Gateway" ||--o{ "Payments"\n- "Payments" --> "Web"',
    );
    const { levels, notes } = diffMap(edited, said, said.rootDiagramId, 'why');
    const { connections } = built(edited);
    expect(connections).toContainEqual({
      fromLabel: 'Gateway',
      toLabel: 'Payments',
      arrow: '||--o{',
    });
    expect(connections).toContainEqual({ fromLabel: 'Payments', toLabel: 'Web' });
    expect(levels[0].request.disconnect).toEqual([]);
    expect(notes).toEqual([
      expect.stringContaining('"Web" → "Gateway": how a connector that\'s there is drawn (`-->`)'),
    ]);
  });

  it('of two connections alike, on the one that said it', () => {
    const two = deserializeScene(
      '### Elements\n- [rectangle] "A"\n- [rectangle] "B"\n### Connections\n- "A" -->[reads] "B"\n- "A" -->[writes] "B"',
    );
    const edited = serializeScene(two).replace('[reads]', '[lists]');
    const reads = two.elements.find((el) => el.type === 'arrow')!.id;
    for (const written of [edited, edited.replace(/(- "A" .*)\n(- "A" .*)/, '$2\n$1')]) {
      const { levels } = diffMap(written, two, two.rootDiagramId, 'why');
      expect(levels[0].request.relabel).toEqual([
        expect.objectContaining({ elementId: reads, text: 'lists' }),
      ]);
    }
  });
});

describe('tables', () => {
  const OWNED = MAP.replace(
    '- [rectangle] "Orders"\n',
    `- [rectangle] "Orders"
- [table] "Service · Owner"
  | Service | Owner |
  | --- | --- |
  | Orders | Ada |
  | Payments | Grace |
- [table] "Team · Doing · Done"
  | Team | Doing | Done |
  | --- | --- | --- |
  | Core |  |  |
  - in "Core", "Doing": "Refunds", "Ledger"
- [rectangle] "Refunds" (pattern: sticky-note)
- [rectangle] "Ledger"
`,
  ).replace(
    '- "Web" --> "Gateway"\n',
    '- "Web" --> "Gateway"\n- "Orders" -->[listed] "Service · Owner" › "Orders"\n',
  );
  const owned = deserializeScene(OWNED);
  const against = (markdown: string) => diffMap(markdown, owned, owned.rootDiagramId, 'why');
  const id = (label: string) =>
    owned.elements.find((el) => el.type === 'table' && serializeName(el) === label)!.id;
  const componentId = (label: string) =>
    indexComponents(owned).find((c) => c.label === label)!.elementId;
  const serializeName = (el: MavisElement) =>
    getElementLabel(el, new Map(owned.elements.map((e) => [e.id, e])));
  const request = (markdown: string) => {
    const { levels, notes } = against(markdown);
    expect(notes).toEqual([]);
    expect(levels).toHaveLength(1);
    const { description: _d, ...lists } = levels[0].request;
    return Object.fromEntries(Object.entries(lists).filter(([, list]) => list.length > 0));
  };
  const propose = (markdown: string) => {
    const [{ request, diagramId }] = against(markdown).levels;
    return buildProposal(
      request,
      indexComponents(owned).filter((c) => c.diagramId === diagramId),
      undefined,
      linksOn(owned, diagramId),
      undefined,
      tablesOn(owned, diagramId),
    );
  };

  it('are left as they are, with what joins them and what’s in them', () => {
    expect(against(OWNED)).toEqual({ levels: [], notes: [] });
    expect(against(serializeScene(owned, 'Checkout'))).toEqual({ levels: [], notes: [] });
  });

  it('are changed to say what’s written', () => {
    const change = OWNED.replace('| Orders | Ada |', '| Orders | Grace |\n  | Search | Ada |');
    expect(request(change)).toEqual({
      tables: [{ table: id('Service · Owner'), markdown: expect.stringContaining('| Search | Ada |') }], // prettier-ignore
    });
    expect(propose(change)).toMatchObject({
      ok: true,
      proposal: {
        connections: [],
        changes: [
          {
            action: 'modify',
            elementId: id('Service · Owner'),
            table: {
              rows: { added: [expect.any(String)], removed: [] },
              said: ['new row: Search · Ada', '"Orders", "Owner": "Ada" → "Grace"'],
              total: 2,
            },
          },
        ],
      },
    });
  });

  it('look as they’re said to, where that differs', () => {
    const styled = OWNED.replace(
      '  | Payments | Grace |\n',
      '  | Payments | Grace |\n  - style: striped\n  - style row "Payments": fill: light red\n  - widths: "Owner" 240\n',
    );
    const table = owned.elements.find((el) => el.id === id('Service · Owner')) as TableElement;
    const [, owner] = tableLayout(table).columns;
    expect(propose(styled)).toMatchObject({
      ok: true,
      proposal: {
        changes: [
          {
            action: 'modify',
            elementId: table.id,
            table: {
              cells: [],
              look: { table: { striped: true }, widths: { [owner.id]: 240 } },
              said: [
                'the table: every other row shaded',
                'column "Owner" 240 wide (now 140)',
                'row "Payments": light red fill',
              ],
            },
          },
        ],
      },
    });
    // A map that says none of it leaves the looks people gave it
    const now = deserializeScene(styled);
    expect(diffMap(OWNED, now, now.rootDiagramId, 'why').levels).toEqual([]);
    const plain = styled.replace('striped', 'striped: no').replace('light red', 'none');
    const [level] = diffMap(plain, now, now.rootDiagramId, 'why').levels;
    expect(level.request.tables![0].markdown).toContain(
      '- style: striped: no\n- style row "Payments": fill: none\n- widths: "Owner" 240',
    );
  });

  it('are known when their titles change, and their connectors with them', () => {
    const renamed = OWNED.replaceAll('Service · Owner', 'Service · Team').replace(
      '| Service | Owner |',
      '| Service | Team |',
    );
    expect(request(renamed)).toEqual({
      tables: [{ table: id('Service · Owner'), markdown: expect.any(String) }],
    });
  });

  it('are added and removed, with what connects to them', () => {
    const gone = OWNED.replace(/- \[table\] "Service · Owner"\n( {2}\|.*\n)+/, '').replace(
      '- "Orders" -->[listed] "Service · Owner" › "Orders"\n',
      '',
    );
    expect(request(gone)).toEqual({ remove: [{ component: id('Service · Owner') }] });

    const more = OWNED.replace(
      '- [rectangle] "Payments"\n',
      '- [rectangle] "Payments"\n- [table] "Port"\n  | Port |\n  | --- |\n  | 8080 |\n  - in "8080", "Port": "Ledger"\n',
    )
      .replace('"Refunds", "Ledger"', '"Refunds"')
      .replace('- "Web" --> "Gateway"\n', '- "Web" --> "Gateway"\n- "Web" --> "Port" › "8080"\n');
    expect(request(more)).toEqual({
      tables: [
        { markdown: `| Port |\n| --- |\n| 8080 |\n  - in 2, 1: "${componentId('Ledger')}"` },
      ],
      connect: [{ from: 'Web', to: 'Port', toRow: '8080' }],
    });
    expect(propose(more)).toMatchObject({
      proposal: {
        changes: [
          {
            action: 'add',
            elementType: 'table',
            label: 'Port',
            table: { holds: [{ elementId: componentId('Ledger'), row: '2', column: '1' }] },
          },
        ],
        connections: [{ fromLabel: 'Web', toLabel: 'Port', toRow: '8080' }],
      },
    });
  });

  it('get shapes moved from cell to cell, put in and taken out', () => {
    const board = OWNED.replace(
      '  - in "Core", "Doing": "Refunds", "Ledger"\n- [rectangle] "Refunds" (pattern: sticky-note)\n',
      '  - in "Core", "Done": "Refunds"\n  - in "Core", "Doing": "Taxes", "Orders"\n- [rectangle] "Refunds" (pattern: sticky-note)\n- [rectangle] "Taxes"\n',
    );
    const built = propose(board);
    const change = built.ok && built.proposal.changes.find((c) => c.action === 'modify')!;
    expect(change).toMatchObject({
      elementId: id('Team · Doing · Done'),
      table: {
        holds: expect.arrayContaining([
          {
            elementId: componentId('Refunds'),
            row: expect.any(String),
            column: expect.any(String),
          },
          { elementId: componentId('Orders'), row: expect.any(String), column: expect.any(String) },
          { label: 'Taxes', row: expect.any(String), column: expect.any(String) },
        ]),
        out: [componentId('Ledger')],
        total: 4,
        said: expect.arrayContaining([
          '"Refunds" in "Core", "Done"',
          '"Taxes" in "Core", "Doing"',
          '"Ledger" out of its cells',
        ]),
      },
    });
  });

  it('are joined at another row', () => {
    const other = OWNED.replace('"Service · Owner" › "Orders"', '"Service · Owner" › "Payments"');
    const link = owned.elements.find((el) => el.type === 'arrow' && (el as LinearElement).endBinding?.elementId === id('Service · Owner'))!; // prettier-ignore
    expect(request(other)).toMatchObject({
      disconnect: [{ elementId: link.id }],
      connect: [{ from: 'Orders', to: id('Service · Owner'), toRow: 'Payments', label: 'listed' }],
    });
    expect(propose(other)).toMatchObject({
      proposal: {
        changes: [{ action: 'delete', elementId: link.id }],
        connections: [{ toId: id('Service · Owner'), toRow: 'Payments', label: 'listed' }],
      },
    });
  });

  it('point to their own rows', () => {
    const itself = '- "Service · Owner" › "Payments" --> "Service · Owner" › "Orders"\n';
    const map = OWNED.replace('- "Orders" -->[listed]', `${itself}$&`);
    const table = id('Service · Owner');
    expect(request(map)).toEqual({
      connect: [{ from: table, to: table, fromRow: 'Payments', toRow: 'Orders' }],
    });
    expect(propose(map)).toMatchObject({
      proposal: { connections: [{ fromId: table, toId: table, fromRow: 'Payments' }] },
    });
    const scene = deserializeScene(map);
    const diff = (markdown: string) => diffMap(markdown, scene, scene.rootDiagramId, 'why');
    expect(diff(map)).toEqual({ levels: [], notes: [] });
    expect(diff(OWNED).levels[0].request.disconnect).toHaveLength(1);
  });

  it('come with a new system', () => {
    const [{ request }] = diff(
      `${MAP.replace('- [rectangle] "Web"', '- [portal] "Data" → drills into "Data"\n- [rectangle] "Web"')}\n## Data\n\n### Elements\n\n- [table] "Name"\n  | Name |\n  | --- |\n  | id |\n`,
    ).levels;
    expect(request.add).toEqual([
      { name: 'Data', kind: 'system', contents: expect.stringContaining('| id |') },
    ]);
    expect(buildProposal(request, indexComponents(scene))).toMatchObject({
      ok: true,
      proposal: { changes: [{ contents: { shapes: ['Name'], total: 1 } }] },
    });
  });
});

describe('renames', () => {
  it('are told from a removal and an addition by what stays the same', () => {
    // In its place, with its connection
    expect(asked(MAP.replaceAll('"Payments"', '"Checkout API"'))).toEqual([
      { rename: [{ component: idOf('Payments'), to: 'Checkout API' }] },
    ]);
    // Moved to the end of the list: by its words and what it's connected to
    const moved = MAP.replace('- [rectangle] "Payments"\n', '')
      .replace('- [portal]', '- [rectangle] "Payment Service"\n- [portal]')
      .replaceAll('"Payments"', '"Payment Service"');
    expect(asked(moved)).toEqual([
      { rename: [{ component: idOf('Payments'), to: 'Payment Service' }] },
    ]);
    // Two at once, connected to each other
    const both = MAP.replaceAll('"Orders"', '"Order Service"').replaceAll(
      '"Orders DB"',
      '"Order Store"',
    );
    expect(asked(both)).toEqual([
      {
        rename: [
          { component: idOf('Orders'), to: 'Order Service' },
          { component: idOf('Orders DB'), to: 'Order Store' },
        ],
      },
    ]);
  });

  it('of a system are known by what’s inside it, and its level is still compared', () => {
    const edited = MAP.replaceAll('"Billing"', '"Invoicing"')
      .replace('## Billing', '## Invoicing')
      .replace('- [rectangle] "Invoicer"', '- [rectangle] "Invoicer"\n- [rectangle] "Mailer"')
      .replace('- "Billing"', '- "Invoicing"');
    expect(asked(edited)).toEqual([
      { rename: [{ component: idOf('Billing'), to: 'Invoicing' }] },
      { add: [{ name: 'Mailer', shape: 'rectangle' }] },
    ]);
  });

  it('come with their other changes, connected as they were', () => {
    const edited = MAP.replaceAll('"Payments"', '"Payment Service"')
      .replace(
        '- [rectangle] "Payment Service"',
        '- [rectangle] "Payment Service" (pattern: function)',
      )
      .replace(
        '- "Payment Service" --> "Stripe"',
        '- "Payment Service" --> "Stripe"\n- "Payment Service" --> "Orders DB"',
      );
    expect(asked(edited)).toEqual([
      {
        rename: [{ component: idOf('Payments'), to: 'Payment Service' }],
        restyle: [{ component: idOf('Payments'), shape: 'rectangle', pattern: 'function' }],
        connect: [{ from: 'Payments', to: 'Orders DB' }],
      },
    ]);
  });

  it('aren’t read into one technology replacing another, or something else entirely', () => {
    const kinds = (markdown: string) => asked(markdown).map((r) => Object.keys(r).sort());
    expect(kinds(MAP.replaceAll('"Stripe"', '"PayPal"'))).toEqual([
      expect.arrayContaining(['add', 'remove']),
      expect.arrayContaining(['add', 'remove']),
    ]);
    // Gone, and something new elsewhere with other connections
    const other = MAP.replace('- [rectangle] "Payments"\n', '')
      .replace('- "Gateway" --> "Payments"\n', '')
      .replace('- "Payments" --> "Stripe"\n', '- "Web" --> "Analytics"\n')
      .replace('- [portal]', '- [rectangle] "Analytics"\n- [portal]');
    expect(kinds(other)).toEqual([['add', 'connect', 'remove']]);
    // Two that could each be it: neither is
    const split = MAP.replace(
      '- [rectangle] "Payments"',
      '- [rectangle] "Payments In"\n- [rectangle] "Payments Out"',
    )
      .replace(
        '- "Gateway" --> "Payments"',
        '- "Gateway" --> "Payments In"\n- "Gateway" --> "Payments Out"',
      )
      .replace(
        '- "Payments" --> "Stripe"',
        '- "Payments In" --> "Stripe"\n- "Payments Out" --> "Stripe"',
      );
    expect(kinds(split)).toEqual([['add', 'connect', 'remove']]);
  });

  it('can be given, whatever they look like; an unknown one is said', () => {
    const edited = MAP.replaceAll('"Stripe"', '"PayPal"');
    const told = diff(edited, [
      { component: 'Stripe', to: 'PayPal' },
      { component: 'Nope', to: 'Nothing' },
    ]);
    expect(told.levels[0].request.rename).toEqual([{ component: idOf('Stripe'), to: 'PayPal' }]);
    expect(told.notes).toEqual([expect.stringContaining('"Nope" → "Nothing"')]);
  });
});

describe('what a component is drawn as', () => {
  it('changes with the type written', () => {
    const edited = MAP.replace('- [rectangle] "Payments"', '- [queue] "Payments"').replace(
      '- [cylinder] "Orders DB"',
      '- [rectangle] "Orders DB" (pattern: cache)',
    );
    expect(asked(edited)).toEqual([
      {
        restyle: [
          { component: idOf('Payments'), shape: 'queue', pattern: null },
          { component: idOf('Orders DB'), shape: 'rectangle', pattern: 'cache' },
        ],
      },
    ]);
  });

  it('can become a system, with what’s inside it', () => {
    const edited = MAP.replace('- [rectangle] "Orders"\n', '').replace(
      '- [portal] "Billing"',
      '- [portal] "Orders" → drills into "Orders"\n- [portal] "Billing"',
    ).concat(`
## Orders

### Elements

- [rectangle] "Orders API"
- [cylinder] "Outbox"

### Connections

- "Orders API" --> "Outbox"
`);
    const { levels, notes } = diff(edited);
    expect(notes).toEqual([]);
    const [change] = levels[0].request.restyle!;
    expect(change).toMatchObject({ component: idOf('Orders'), shape: 'system' });
    expect(change.contents).toContain('- "Orders API" --> "Outbox"');
    const built = buildProposal(
      levels[0].request,
      indexComponents(scene).filter((c) => c.diagramId === scene.rootDiagramId),
      undefined,
      linksOn(scene, scene.rootDiagramId),
    );
    expect(built).toMatchObject({
      ok: true,
      proposal: {
        changes: [
          {
            action: 'modify',
            elementId: idOf('Orders'),
            elementType: 'portal',
            contents: { shapes: ['Orders API', 'Outbox'], total: 2 },
          },
        ],
      },
    });
  });
});

describe('a new system', () => {
  it('comes with everything inside it, its own systems too', () => {
    const edited = MAP.replace(
      '- [portal] "Billing" →',
      '- [portal] "Shipping" → drills into "Shipping"\n- [portal] "Billing" →',
    ).replace('- "Billing" --> "Stripe"', '- "Billing" --> "Stripe"\n- "Orders" --> "Shipping"')
      .concat(`
## Shipping

### Elements

- [rectangle] "Labels" (pattern: function)
  - link: "Billing"
- [portal] "Carriers" → drills into "Carriers"

### Connections

- "Labels" --> "Carriers"

### Carriers

#### Elements

- [rectangle] "UPS" (pattern: external-system)
`);
    const { levels, notes } = diff(edited);
    expect(levels).toHaveLength(1);
    const { add, connect } = levels[0].request;
    expect(connect).toEqual([{ from: 'Orders', to: 'Shipping' }]);
    // Its link out of it goes to the map's own Billing
    const billing = scene.diagrams.find((d) => d.title === 'Billing')!.id;
    expect(notes).toEqual([]);
    expect(add).toEqual([
      {
        name: 'Shipping',
        kind: 'system',
        contents: expect.any(String),
        links: { '"Billing"': `diagram:${billing}` },
      },
    ]);
    const inside: MavisDrawScene = deserializeScene(add![0].contents!);
    expect(indexComponents(inside).map((c) => [c.path.length, c.label])).toEqual([
      [1, 'Labels'],
      [2, 'UPS'],
      [1, 'Carriers'],
    ]);
  });

  it('that’s on another level already keeps its own nested diagram, and that’s said', () => {
    const shop = shopScene();
    shop.diagrams.push(diagram('auth-d', 'Auth Service', 'api-d'));
    const built = buildProposal(
      {
        description: 'x',
        add: [
          {
            name: 'Auth Service',
            kind: 'system',
            contents: '### Elements\n\n- [rectangle] "Tokens"\n',
          },
        ],
      },
      indexComponents(shop).filter((c) => c.diagramId === 'root'),
      buildProjectModel(shop, { components: [], relationships: [] }),
    );
    expect(built).toMatchObject({
      ok: true,
      proposal: { changes: [{ elementType: 'portal', detailDiagramId: 'auth-d' }] },
      notes: [expect.stringContaining("wasn't proposed")],
    });
    expect(built.ok && built.proposal.changes[0]).not.toHaveProperty('contents');
  });

  it('is refused with contents that hold nothing, or on something that isn’t a system', () => {
    const add = (extra: object) =>
      buildProposal(
        { description: 'x', add: [{ name: 'Shipping', kind: 'system', ...extra }] },
        [],
      );
    expect(add({ contents: 'Labels and carriers' })).toMatchObject({
      ok: false,
      error: expect.stringContaining('its contents have no shapes'),
    });
    expect(
      add({ kind: 'component', contents: '### Elements\n\n- [rectangle] "A"\n' }),
    ).toMatchObject({ ok: false, error: expect.stringContaining('only a system has contents') });
  });
});

describe('links', () => {
  /** A map with links: from a shape to a page, to a shape; from a connector. */
  const LINKED = MAP.replace('- [rectangle] "Orders"', '$&\n  - link: https://acme.com/orders')
    .replace('- [rectangle] "Payments"', '$&\n  - link: "Billing" › "Invoices"')
    .replace('- "Payments" --> "Stripe"', '$&\n  - link: https://stripe.com/docs');
  const linked = deserializeScene(LINKED);
  const id = (label: string) => indexComponents(linked).find((c) => c.label === label)!.elementId;
  const level = (title: string) => linked.diagrams.find((d) => d.title === title)!.id;
  const links = (markdown: string, rootId = linked.rootDiagramId) => {
    const { levels, notes } = diffMap(markdown, linked, rootId, 'why');
    return { relink: levels.flatMap((l) => l.request.relink!), levels, notes };
  };
  const nothing = { relink: [], levels: [], notes: [] };

  it('that are as they were, are nothing to propose', () => {
    expect(links(LINKED)).toEqual(nothing);
    // Read under the project's name, with a link to the top level
    const up = structuredClone(linked);
    up.elements.find((e) => e.id === id('Invoicer'))!.link = `diagram:${up.rootDiagramId}`;
    const read = serializeScene(up, 'Acme shop');
    expect(read).toContain('- link: "Acme shop"');
    expect(diffMap(read, up, up.rootDiagramId, 'x')).toEqual({ levels: [], notes: [] });
  });

  it('are set, changed and removed, on shapes and connections', () => {
    const edited = LINKED.replace('https://acme.com/orders', '"Billing" › "Invoicer"')
      .replace('  - link: "Billing" › "Invoices"\n', '')
      .replace('  - link: https://stripe.com/docs\n', '')
      .replace('- "Web" --> "Gateway"', '$&\n  - link: acme.com/api')
      .replace('- [cylinder] "Invoices"', '$&\n  - link: "Checkout"');
    const { relink, notes } = links(edited);
    expect(notes).toEqual([]);
    const connector = (from: string, to: string) =>
      linksOn(linked, linked.rootDiagramId).find((l) => l.from === id(from) && l.to === id(to))!;
    expect(relink).toEqual([
      { component: id('Orders'), link: `diagram:${level('Billing')}#${id('Invoicer')}` },
      { component: id('Payments'), link: null },
      { ...connector('Web', 'Gateway'), link: 'https://acme.com/api' },
      { ...connector('Payments', 'Stripe'), link: null },
      { component: id('Invoices'), link: `diagram:${linked.rootDiagramId}` },
    ]);
  });

  it('come with what’s added, and stay on a connection given another label', () => {
    const edited = LINKED.replace(
      '- [rectangle] "Payments"',
      '- [queue] "Jobs"\n  - link: "Billing"\n$&',
    ).replace('- "Payments" --> "Stripe"', '- "Payments" -->[charges] "Stripe"');
    const { levels, notes } = links(edited);
    expect(notes).toEqual([]);
    expect(levels[0].request).toMatchObject({
      add: [{ name: 'Jobs', shape: 'queue', link: `diagram:${level('Billing')}` }],
      connect: [],
      disconnect: [],
      relabel: [{ from: id('Payments'), to: id('Stripe'), text: 'charges' }],
      relink: [],
    });
  });

  it('to a shape that’s renamed go on to it, whatever the Markdown calls it', () => {
    const renamed = LINKED.replace('- [cylinder] "Invoices"', '- [cylinder] "Bills"').replace(
      '- "Invoicer" --> "Invoices"',
      '- "Invoicer" --> "Bills"',
    );
    expect(links(renamed).relink).toEqual([]);
    expect(links(renamed.replace('› "Invoices"', '› "Bills"')).relink).toEqual([]);
  });

  /** The proposal for a level, its links read against the map. */
  const built = (markdown: string, projectName?: string) => {
    const { levels, notes } = links(markdown);
    return levels.map(({ diagramId, request }) => {
      const result = buildProposal(
        request,
        indexComponents(linked).filter((c) => c.diagramId === diagramId),
        undefined,
        linksOn(linked, diagramId),
        linkResolver(linked, diagramId, projectName),
        tablesOn(linked, diagramId),
      );
      if (!result.ok) throw new Error(result.error);
      return { ...result.proposal, notes: [...notes, ...(result.notes ?? [])] };
    });
  };

  it('to something this adds on another level go there by name, and that’s said', () => {
    const edited = LINKED.replace('https://acme.com/orders', '"Billing" › "Refunds"').replace(
      '- [rectangle] "Invoicer"',
      '$&\n- [rectangle] "Refunds"',
    );
    const [top] = built(edited);
    expect(top.changes).toEqual([
      { action: 'modify', elementId: id('Orders'), link: '"Billing" › "Refunds"' },
    ]);
    expect(top.notes).toEqual([
      expect.stringMatching(
        /^"Orders" on Checkout: its link goes to "Billing" › "Refunds", which another of these proposals adds/,
      ),
    ]);
  });

  /** A new system, with one shape on it linked. */
  const withShipping = (map: string, link: string, more = '') =>
    map
      .replace(
        '- [portal] "Billing" →',
        '- [portal] "Shipping" → drills into "Shipping inside"\n- [portal] "Billing" →',
      )
      .concat(
        `\n## Shipping inside\n\n### Elements\n\n- [rectangle] "Labels"\n  - link: ${link}\n- [rectangle] "Rates"\n${more}`,
      );
  const linksOut = (markdown: string, projectName?: string) => {
    const [top] = built(markdown, projectName);
    const change = top.changes.find((c) => c.action === 'add' && c.elementType === 'portal');
    const contents = change?.action === 'add' ? change.contents! : null!;
    return { links: contents.links, markdown: contents.markdown, notes: top.notes };
  };

  it('out of a new system go to the rest of the map, and to what comes with it', () => {
    // A shape, one that's given another name here, and this diagram itself
    const orders = `diagram:${linked.rootDiagramId}#${id('Orders')}`;
    expect(linksOut(withShipping(LINKED, '"Checkout" › "Orders"'))).toMatchObject({
      links: { '"Checkout" › "Orders"': orders },
      notes: [],
    });
    const renamed = LINKED.replaceAll('"Orders"', '"Order API"');
    const out = linksOut(withShipping(renamed, '"Checkout" › "Order API"'));
    expect(out.links).toEqual({ '"Checkout" › "Order API"': orders });
    expect(linksOut(withShipping(LINKED, '"Checkout"')).links).toEqual({
      '"Checkout"': `diagram:${linked.rootDiagramId}`,
    });

    // Something else that's new here: by its name, until it's there
    const jobs = LINKED.replace('- [rectangle] "Payments"', '- [queue] "Jobs"\n$&');
    expect(linksOut(withShipping(jobs, '"Checkout" › "Jobs"'))).toMatchObject({
      links: { '"Checkout" › "Jobs"': '"Checkout" › "Jobs"' },
      notes: [],
    });
    // …and to what's on it, from the diagram it's added to
    const [top] = built(
      withShipping(
        LINKED.replace('https://acme.com/orders', '"Shipping inside" › "Rates"').replace(
          'https://stripe.com/docs',
          '"Shipping inside"',
        ),
        'https://acme.com/labels',
      ),
    );
    expect(top.notes).toEqual([]);
    expect(top.changes.filter((c) => c.action === 'modify')).toEqual([
      { action: 'modify', elementId: id('Orders'), link: '"Shipping" › "Rates"' },
      { action: 'modify', elementId: expect.any(String), link: '"Shipping"' },
    ]);
  });

  it('out of a new system aren’t mixed up with a level of the same title inside it', () => {
    const inner = '- [portal] "Billing" → drills into "Billing"\n\n### Billing\n\n#### Elements\n\n- [rectangle] "Fees"\n'; // prettier-ignore
    // (The first section called that is the map's own)
    const markdown = withShipping(LINKED, '"Billing" › "Invoices"', inner);
    const { links: out, markdown: contents } = linksOut(markdown);
    expect(out).toEqual({
      '"Billing (2)" › "Invoices"': `diagram:${level('Billing')}#${id('Invoices')}`,
    });
    expect(contents).toContain('- link: "Billing (2)" › "Invoices"');
  });

  it('out of a new system to nothing at all are left out, and that’s said', () => {
    const { links: out, markdown, notes } = linksOut(withShipping(LINKED, '"Nowhere"'));
    expect(out).toBeUndefined();
    expect(markdown).not.toContain('link:');
    // (No diagram is called that: said for the Markdown, by its line)
    expect(notes).toEqual([]);
  });

  it('go to the top level by the project’s name too', () => {
    const read = serializeScene(linked, 'Acme shop');
    const markdown = withShipping(read, '"Acme shop" › "Orders"');
    expect(linksOut(markdown, 'Acme shop').links).toEqual({
      '"Acme shop" › "Orders"': `diagram:${linked.rootDiagramId}#${id('Orders')}`,
    });
  });

  it('out of the part of the map that was read are kept, changed and made', () => {
    const part = structuredClone(linked);
    part.elements.find((e) => e.id === id('Invoicer'))!.link =
      `diagram:${part.rootDiagramId}#${id('Orders')}`;
    const read = serializeScene(
      {
        rootDiagramId: level('Billing'),
        diagrams: part.diagrams.filter((d) => d.id === level('Billing')),
        elements: part.elements.filter((e) => e.diagramId === level('Billing')),
      },
      undefined,
      part,
    );
    expect(read).toContain('- link: "Checkout" › "Orders"');
    const billing = level('Billing');
    expect(diffMap(read, part, billing, 'x')).toEqual({ levels: [], notes: [] });
    const { levels } = diffMap(read.replace('› "Orders"', '› "Web"'), part, billing, 'x');
    expect(levels[0].request.relink).toEqual([
      { component: id('Invoicer'), link: `diagram:${part.rootDiagramId}#${id('Web')}` },
    ]);
  });
});
