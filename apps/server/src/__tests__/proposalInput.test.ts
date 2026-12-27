import { describe, it, expect } from 'vitest';
import { buildProjectModel, indexComponents } from '@mavisdraw/llm';
import { buildProposal, type ProposalRequest } from '../services/proposalInput.js';
import { linksOn } from '../services/mapDiff.js';
import { linkResolver } from '../services/proposalLinks.js';
import { shopScene } from './fixtures/scene.js';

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
