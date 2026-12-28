import { describe, it, expect } from 'vitest';
import { buildProjectModel, indexComponents, tableLayout } from '@mavisdraw/llm';
import { buildProposal, type LinkInfo, type ProposalRequest } from '../services/proposalInput.js';
import { linksOn } from '../services/mapDiff.js';
import { linkResolver } from '../services/proposalLinks.js';
import { tablesOn } from '../services/proposalTables.js';
import { shopScene, table } from './fixtures/scene.js';

const root = indexComponents(shopScene()).filter((c) => c.diagramId === 'root');

describe('buildProposal', () => {
  it('maps kinds to shapes and resolves names case-insensitively', () => {
    const result = buildProposal(
      {
        description: '  Add a cache  ',
        add: [{ name: 'Redis', kind: 'datastore' }],
        connect: [{ from: 'api', to: 'redis', label: ' reads ' }],
      },
      root,
    );
    expect(result).toEqual({
      ok: true,
      proposal: {
        description: 'Add a cache',
        // A cache, by its name: drawn as the cache pattern
        changes: [
          {
            action: 'add',
            elementType: 'rectangle',
            label: 'Redis',
            properties: { stencil: 'cache' },
          },
        ],
        connections: [{ fromLabel: 'API', toLabel: 'Redis', label: 'reads' }],
      },
    });
  });

  it('draws an external kind as an outside system, or as what its name says', () => {
    const result = buildProposal(
      {
        description: 'Billing and identity are someone else’s',
        add: [
          { name: 'Acme Billing', kind: 'external' },
          { name: 'Stripe', kind: 'external' },
        ],
      },
      root,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const [acme, stripe] = result.proposal.changes;
    expect(acme).toEqual({
      action: 'add',
      elementType: 'rectangle',
      label: 'Acme Billing',
      properties: { stencil: 'external-system' },
    });
    // Stripe is in the catalog: its own card and icon, still an outside system
    expect(stripe).toMatchObject({
      elementType: 'rectangle',
      properties: { stencil: 'external-system' },
    });
    expect((stripe as { properties?: { icon?: string } }).properties?.icon).toBeTruthy();
  });

  it('turns renames and removals into edits of the exact elements', () => {
    const result = buildProposal(
      {
        description: 'Tidy up',
        rename: [{ component: 'Orders DB', to: 'Orders (Postgres)' }],
        remove: [{ component: 'Web App' }],
      },
      root,
    );
    expect(result.ok && result.proposal.changes).toEqual([
      { action: 'modify', elementId: 'db', label: 'Orders (Postgres)' },
      { action: 'delete', elementId: 'web' },
    ]);
  });

  it('refuses to add what already exists', () => {
    const result = buildProposal({ description: 'x', add: [{ name: 'api' }] }, root);
    expect(result).toEqual({
      ok: false,
      error: '"api" is already on this diagram; connect to it instead of adding it.',
    });
  });

  it('lists the available names when one is unknown', () => {
    const result = buildProposal({ description: 'x', remove: [{ component: 'Billing' }] }, root);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('No component "Billing" to remove.');
      expect(result.error).toContain('Components in this diagram: "Web App", "API", "Orders DB".');
    }
  });

  it('needs at least one change', () => {
    expect(buildProposal({ description: 'x' }, root).ok).toBe(false);
  });

  it('rejects self-connections', () => {
    const result = buildProposal({ description: 'x', connect: [{ from: 'API', to: 'api' }] }, root);
    expect(result).toEqual({ ok: false, error: '"API" can\'t connect to itself.' });
  });

  it('without the model, does not let components from other diagrams be targeted', () => {
    const result = buildProposal(
      { description: 'x', connect: [{ from: 'API', to: 'Auth Service' }] },
      root,
    );
    expect(result.ok).toBe(false);
  });
});

describe('what labels say in a proposal', () => {
  const links = linksOn(shopScene(), 'root');
  const build = (request: Omit<ProposalRequest, 'description'>) =>
    buildProposal({ description: 'x', ...request }, root, undefined, links);
  const changesOf = (request: Omit<ProposalRequest, 'description'>) => {
    const result = build(request);
    if (!result.ok) throw new Error(result.error);
    return result.proposal.changes;
  };

  it('has formats, and lines under the name', () => {
    expect(
      changesOf({
        add: [{ name: 'Audit **log**', shape: 'rectangle', text: '• who\n• *when*\n' }],
        rename: [{ component: '**Web** App', to: 'Web `shop`' }],
        relabel: [
          { component: 'web app', text: '• browse' },
          { component: 'Orders DB', text: null },
          { from: 'Web App', to: 'API', text: '[HTTPS](https://acme.com/api)' },
        ],
      }),
    ).toEqual([
      {
        action: 'add',
        elementType: 'rectangle',
        label: 'Audit log',
        written: 'Audit **log**',
        under: '• who\n• *when*',
      },
      {
        action: 'modify',
        elementId: 'web',
        label: 'Web shop',
        written: 'Web `shop`',
        under: '• browse',
      },
      { action: 'modify', elementId: 'db', under: '' },
      {
        action: 'modify',
        elementId: 'a1',
        label: 'HTTPS',
        written: '[HTTPS](https://acme.com/api)',
      },
    ]);
  });

  it('named as it is already, is to look as it’s written', () => {
    expect(changesOf({ rename: [{ component: 'web', to: 'Web App' }] })).toEqual([
      { action: 'modify', elementId: 'web', label: 'Web App', written: 'Web App' },
    ]);
    // (Another name says nothing about formats)
    expect(changesOf({ rename: [{ component: 'web', to: 'Shop "2"' }] })).toEqual([
      { action: 'modify', elementId: 'web', label: 'Shop "2"' },
    ]);
  });

  it('has formats in a system’s name too, but no links or new lines', () => {
    expect(
      changesOf({
        add: [{ name: '*Billing* v2', kind: 'system' }],
        rename: [{ component: 'API', to: 'API `v2`' }],
      }),
    ).toMatchObject([
      { action: 'add', elementType: 'portal', label: 'Billing v2', written: '*Billing* v2' },
      { action: 'modify', elementId: 'api', label: 'API v2', written: 'API `v2`' },
    ]);
    expect(build({ rename: [{ component: 'API', to: '**API**' }] })).toMatchObject({
      ok: true,
      proposal: { changes: [{ label: 'API', written: '**API**' }] },
    });
    const linked = build({
      rename: [{ component: 'API', to: '[Public](https://acme.com)<br>*API*' }],
      add: [{ name: '[Billing](https://acme.com)', kind: 'system' }],
    });
    expect(linked).toMatchObject({
      ok: true,
      notes: [
        expect.stringContaining('"Billing" is a system, and words in a system\'s name'),
        expect.stringContaining('"API" is a system, and words in a system\'s name'),
      ],
    });
    const changes = linked.ok ? linked.proposal.changes : [];
    expect(changes).toMatchObject([
      { action: 'add', label: 'Billing' },
      { action: 'modify', label: 'Public API', written: 'Public *API*' },
    ]);
    expect(changes[0]).not.toHaveProperty('written');
  });

  it('can’t be under a system’s name, and that’s said', () => {
    expect(build({ relabel: [{ component: 'API', text: '• REST' }] })).toEqual({
      ok: false,
      error: '"API" is a system, which has no room for text under its name.',
    });
    expect(build({ add: [{ name: 'Billing', kind: 'system', text: '• x' }] })).toMatchObject({
      ok: true,
      notes: [expect.stringContaining('"Billing" is a system')],
    });
    expect(build({ relabel: [{ from: 'API', to: 'Web App', text: 'x' }] })).toMatchObject({
      error: expect.stringContaining('No connection "API" → "Web App" on this diagram to label.'),
    });
  });
});

describe('buildProposal with the architecture model', () => {
  const model = buildProjectModel(shopScene());

  it('adding a component drawn elsewhere shows the same one here, not a duplicate', () => {
    const result = buildProposal({ description: 'x', add: [{ name: 'orders' }] }, root, model);
    expect(result).toMatchObject({
      ok: true,
      proposal: {
        changes: [
          {
            action: 'add',
            elementType: 'rectangle',
            label: 'Orders',
            componentId: 'orders',
            drawnOn: 'Shop › API internals',
          },
        ],
      },
    });
  });

  it('connecting to a component on another level records the relationship', () => {
    const result = buildProposal(
      {
        description: 'x',
        add: [{ name: 'Cache' }],
        connect: [
          { from: 'Web App', to: 'Orders', label: 'places orders' },
          { from: 'Cache', to: 'orders' },
        ],
      },
      root,
      model,
    );
    expect(result.ok && result.proposal.connections).toEqual([
      {
        fromLabel: 'Web App',
        toLabel: 'Orders',
        label: 'places orders',
        fromComponentId: 'web',
        toComponentId: 'orders',
      },
      // The new shape's id is only known once it's applied
      { fromLabel: 'Cache', toLabel: 'Orders', toComponentId: 'orders' },
    ]);
  });

  it('component ids work for what is on this diagram too (drawn, not recorded)', () => {
    const result = buildProposal(
      { description: 'x', connect: [{ from: 'web', to: 'db' }] },
      root,
      model,
    );
    expect(result.ok && result.proposal.connections).toEqual([
      { fromLabel: 'Web App', toLabel: 'Orders DB' },
    ]);
  });

  it('names nothing in the whole map: says so', () => {
    const result = buildProposal(
      { description: 'x', connect: [{ from: 'API', to: 'Kafka' }] },
      root,
      model,
    );
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toContain('anywhere in the map');
  });
});

describe('how new components are drawn', () => {
  it('by name when the library knows it, else by kind', () => {
    const result = buildProposal(
      {
        description: 'Storage and messaging',
        add: [
          { name: 'Ledger store', kind: 'datastore' },
          { name: 'Kafka', kind: 'datastore' },
          { name: 'Jobs', kind: 'queue' },
          { name: 'Billing', kind: 'system' },
        ],
      },
      root,
    );
    expect(result.ok).toBe(true);
    const changes = result.ok ? result.proposal.changes : [];
    expect(
      changes.map((c) => [
        c.action === 'add' && c.label,
        c.action === 'add' && c.elementType,
        c.action === 'add' && c.properties?.stencil,
        c.action === 'add' && c.properties?.icon,
      ]),
    ).toEqual([
      ['Ledger store', 'cylinder', undefined, 'database'],
      // Kafka is an event stream, whatever kind it was said to be
      ['Kafka', 'rectangle', 'event-log', undefined],
      ['Jobs', 'queue', undefined, 'list-ordered'],
      ['Billing', 'portal', undefined, undefined],
    ]);
  });

  it('a queue named for what couldn’t be delivered as a dead-letter queue', () => {
    const result = buildProposal(
      { description: 'Retries', add: [{ name: 'orders-dlq', kind: 'queue' }] },
      root,
    );
    expect(result.ok && result.proposal.changes[0]).toMatchObject({
      elementType: 'rectangle',
      properties: { stencil: 'dead-letter' },
    });
  });

  it('a resource a pull request adds, as a map from code draws it', () => {
    const result = buildProposal(
      {
        description: 'Messaging',
        add: [
          {
            name: 'invoices (RabbitMQ topic)',
            kind: 'queue',
            resource: { name: 'invoices', kind: 'queue', technology: 'RabbitMQ', detail: 'topic' },
          },
          {
            name: 'jobs (RabbitMQ queue)',
            kind: 'queue',
            resource: { name: 'jobs', kind: 'queue', technology: 'RabbitMQ', detail: 'queue' },
          },
          {
            name: 'invoices-dlq (Amazon SQS queue)',
            kind: 'queue',
            resource: {
              name: 'invoices-dlq',
              kind: 'queue',
              technology: 'Amazon SQS',
              detail: 'queue',
            },
          },
        ],
      },
      root,
    );
    const changes = result.ok ? result.proposal.changes : [];
    expect(
      changes.map((c) => c.action === 'add' && [c.elementType, c.properties?.stencil]),
    ).toEqual([
      // A topic fans out, even on a broker drawn as a queue
      ['rectangle', 'topic'],
      ['queue', undefined],
      ['rectangle', 'dead-letter'],
    ]);
  });
});

describe('links in a proposal', () => {
  const shop = shopScene();
  const build = (request: Omit<ProposalRequest, 'description'>) =>
    buildProposal(
      { description: 'x', ...request },
      root,
      buildProjectModel(shop),
      linksOn(shop, 'root'),
      linkResolver(shop),
    );

  it('go to a page, a diagram or a shape, from shapes and connections', () => {
    expect(
      build({
        add: [{ name: 'Docs', link: 'wiki.acme.com/shop' }],
        connect: [{ from: 'Docs', to: 'Web App', link: '"API internals"' }],
        relink: [
          { component: 'web app', link: '"api internals" › "Orders"' },
          { from: 'Web App', to: 'API', link: 'https://acme.com/openapi' },
          { component: 'Orders DB', link: null },
        ],
      }),
    ).toMatchObject({
      ok: true,
      proposal: {
        changes: [
          { action: 'add', label: 'Docs', link: 'https://wiki.acme.com/shop' },
          { action: 'modify', elementId: 'web', link: 'diagram:api-d#orders' },
          { action: 'modify', elementId: 'a1', link: 'https://acme.com/openapi' },
          { action: 'modify', elementId: 'db', link: null },
        ],
        connections: [{ fromLabel: 'Docs', toLabel: 'Web App', link: 'diagram:api-d' }],
      },
    });
  });

  it('go to what the proposal itself makes, by its name until it’s there', () => {
    const inside = (link: string) =>
      `### Elements\n\n- [rectangle] "Labels"\n  - link: ${link}\n- [rectangle] "Rates"\n`;
    const result = build({
      add: [
        { name: 'Shipping', kind: 'system', contents: inside('"API internals" › "Orders"') },
        { name: 'Jobs', shape: 'queue', link: '"Shipping" › "Rates"' },
        { name: 'Returns', kind: 'system', contents: inside('"shipping" › "Labels"') },
      ],
      restyle: [{ component: 'Orders DB', shape: 'system', contents: inside('"Shop" › "Jobs"') }],
      rename: [{ component: 'Web App', to: 'Storefront' }],
      relink: [
        { component: 'API', link: '"Shop" › "Storefront"' },
        { from: 'Web App', to: 'API', link: '"Orders DB" › "Rates"' },
      ],
      connect: [{ from: 'Jobs', to: 'Shipping', link: '"Returns"' }],
    });
    expect(result).toMatchObject({
      ok: true,
      proposal: {
        changes: [
          {
            label: 'Shipping',
            contents: { links: { '"API internals" › "Orders"': 'diagram:api-d#orders' } },
          },
          { label: 'Jobs', link: '"Shipping" › "Rates"' },
          {
            label: 'Returns',
            contents: { links: { '"shipping" › "Labels"': '"shipping" › "Labels"' } },
          },
          { elementId: 'web', label: 'Storefront' },
          { elementId: 'db', contents: { links: { '"Shop" › "Jobs"': '"Shop" › "Jobs"' } } },
          // (One it gives a new name is there already)
          { elementId: 'api', link: 'diagram:root#web' },
          { elementId: 'a1', link: '"Orders DB" › "Rates"' },
        ],
        connections: [{ link: '"Returns"' }],
      },
    });
    expect(result).not.toHaveProperty('notes');
  });

  it('out of a new system to nothing there is are left out, or open the diagram, and that’s said', () => {
    const contents = `### Elements

- [rectangle] "Labels"
  - link: "Payments"
- [rectangle] "Rates"
  - link: "API internals" › "Ledger"
`;
    const result = build({ add: [{ name: 'Shipping', kind: 'system', contents }] });
    expect(result).toMatchObject({
      ok: true,
      proposal: {
        changes: [{ contents: { links: { '"API internals" › "Ledger"': 'diagram:api-d' } } }],
      },
      notes: [
        expect.stringMatching(/^A link inside "Shipping" goes to "Payments": no diagram is called/),
        expect.stringMatching(/there's no "Ledger" on "API internals", so it opens the diagram/),
      ],
    });
  });

  it('that go nowhere, or would run script, are refused with what’s wrong', () => {
    const result = build({
      relink: [
        { component: 'Web App', link: 'javascript:alert(1)' },
        { component: 'API', link: '"Payments"' },
        { component: 'Orders DB', link: '"API internals" › "Ledger"' },
        { component: 'Nope', link: null },
        { from: 'API', to: 'Web App', link: null },
      ],
    });
    expect(result.ok).toBe(false);
    const said = result.ok ? '' : result.error;
    expect(said).toContain(`"javascript:alert(1)" isn't a web address`);
    expect(said).toContain('no diagram is called "Payments" (there are "Shop", "API internals")');
    expect(said).toContain(`there's no "Ledger" on "API internals"`);
    expect(said).toContain('No component "Nope" to link.');
    expect(said).toContain('No connection "API" → "Web App" on this diagram to link.');
  });

  it('on a connection that’s only recorded are left out, and that’s said', () => {
    const result = build({ connect: [{ from: 'Web App', to: 'Orders', link: 'acme.com' }] });
    expect(result).toMatchObject({
      ok: true,
      notes: [expect.stringContaining('has no place for a link')],
    });
    expect(result.ok && result.proposal.connections[0].link).toBeUndefined();
  });
});

describe('tables in a proposal', () => {
  const OWNERS = '| Service | Owner |\n| --- | --- |\n| API | Ada |';
  const scene = shopScene();
  scene.elements.push(table('owners', OWNERS));
  const build = (request: Omit<ProposalRequest, 'description'>) =>
    buildProposal(
      { description: 'x', ...request },
      indexComponents(scene).filter((c) => c.diagramId === 'root'),
      undefined,
      linksOn(scene, 'root'),
      undefined,
      tablesOn(scene, 'root'),
    );
  const errorOf = (request: Omit<ProposalRequest, 'description'>) => {
    const result = build(request);
    return result.ok ? null : result.error;
  };

  it('are found by their titles or their id, whatever the case', () => {
    const markdown = OWNERS.replace('Ada', 'Lin');
    for (const name of ['service · owner', 'owners']) {
      const result = build({ tables: [{ table: name, markdown }] });
      expect(result.ok && result.proposal.changes).toMatchObject([
        { action: 'modify', elementId: 'owners', table: { cells: [{ words: 'Lin' }] } },
      ]);
    }
  });

  it('can be taken away and linked, but are renamed by their titles', () => {
    const gone = build({ remove: [{ component: 'Service · Owner' }] });
    expect(gone.ok && gone.proposal.changes).toEqual([{ action: 'delete', elementId: 'owners' }]);
    expect(errorOf({ rename: [{ component: 'Service · Owner', to: 'Owners' }] })).toContain(
      'Service · Owner',
    );
  });

  it('that say what they said already are nothing to propose', () => {
    expect(errorOf({ tables: [{ table: 'Service · Owner', markdown: OWNERS }] })).toContain(
      'Nothing to propose',
    );
  });

  it('say which one can’t be read', () => {
    expect(errorOf({ tables: [{ table: 'Service · Owner', markdown: 'Ada owns it' }] })).toContain(
      'The table "Service · Owner": write its rows as a Markdown table',
    );
  });

  describe('joined by their rows', () => {
    const orders = table('orders', '| orders | type |\n| --- | --- |\n| id | uuid |\n| customer_id | uuid |\n| parent_id | uuid |'); // prettier-ignore
    const [, id, customer, parent] = tableLayout(orders).rows.map((r) => r.id);
    const at = (row: string) => ({ axis: 'row' as const, id: row, along: 0.5 });
    const links: LinkInfo[] = [
      { elementId: 'l1', from: 'orders', to: 'owners', fromTrack: at(id) },
      { elementId: 'l2', from: 'orders', to: 'owners', fromTrack: at(customer) },
      { elementId: 'l3', from: 'orders', to: 'orders', fromTrack: at(customer), toTrack: at(id) },
      { elementId: 'l4', from: 'orders', to: 'orders', fromTrack: at(parent), toTrack: at(id) },
    ];
    const ask = (request: Omit<ProposalRequest, 'description'>) => {
      const tables = tablesOn({ ...scene, elements: [...scene.elements, orders] }, 'root');
      const all = { description: 'x', ...request };
      const result = buildProposal(all, [], undefined, links, () => () => ({ link: 'https://x.dev/' }), tables); // prettier-ignore
      return result.ok ? result.proposal : result.error;
    };
    const [from, to] = ['orders · type', 'orders · type'];

    it('can point to another of their own rows, but not as a whole, or to the same one', () => {
      expect(ask({ connect: [{ from, to, fromRow: 'parent_id', toRow: 'id' }] })).toMatchObject({
        connections: [{ fromId: 'orders', fromRow: 'parent_id', toId: 'orders', toRow: 'id' }],
      });
      const refused = 'can only connect to itself from one row to another';
      expect(ask({ connect: [{ from, to }] })).toContain(refused);
      expect(ask({ connect: [{ from, to, fromRow: 'id' }] })).toContain(refused);
      expect(ask({ connect: [{ from, to, fromRow: 'id', toRow: 'ID' }] })).toContain(refused);
      expect(ask({ connect: [{ from, to, fromRow: 'id', toRow: 'nope' }] })).toContain(
        'has no row or column "nope"',
      );
    });

    it('lose or link the connector at the row given, of several between them', () => {
      const other = 'Service · Owner';
      const lost = (d: { from: string; to: string; fromRow?: string; toRow?: string }) => {
        const asked = ask({ disconnect: [d] });
        if (typeof asked === 'string') return asked;
        const [change] = asked.changes;
        return change.action === 'delete' ? change.elementId : null;
      };
      expect(lost({ from, to: other })).toBe('l1');
      expect(lost({ from, to: other, fromRow: 'customer_id' })).toBe('l2');
      expect(lost({ from: other, to: from, toRow: 'customer_id' })).toBe('l2');
      expect(lost({ from, to, fromRow: 'parent_id' })).toBe('l4');
      expect(lost({ from, to: other, fromRow: 'parent_id' })).toContain(
        'No connection between "orders · type" › "parent_id" and "Service · Owner" on this diagram',
      );
      expect(
        ask({ relink: [{ from, to: other, fromRow: 'customer_id', link: 'x.dev' }] }),
      ).toMatchObject({ changes: [{ elementId: 'l2', link: 'https://x.dev/' }] });
    });
  });
});
