import { describe, it, expect, vi } from 'vitest';
import type { MavisDrawScene, MavisElement } from '@mavisdraw/types';
import { buildProjectModel } from '@mavisdraw/llm';
import { analyzeRepo, describeDrift } from '@mavisdraw/compat/repo';
import {
  affectsStructure,
  architectureDrift,
  COMMENT_MARKER,
  headFiles,
  impactOnProject,
  manifestsToRead,
  prSource,
  pullRequestModels,
  pullRequestSources,
  sourcesTouched,
  rulesProblemsAtHead,
  renderPrComment,
  repoSetDrift,
  type PrFileChange,
} from '../services/prDrift.js';
import { mayUseBrokers, messagingAffected } from '../services/prChecks.js';
import { arrow, box, diagram, portal } from './fixtures/scene.js';

// ── A small monorepo, before and after a pull request ──────────────────

const pkg = (o: Record<string, unknown>) => JSON.stringify(o);
const base = new Map<string, string>([
  ['package.json', pkg({ name: 'shop', private: true, workspaces: ['apps/*', 'packages/*'] })],
  [
    'apps/api/package.json',
    pkg({
      name: '@shop/api',
      scripts: { start: 'node .' },
      dependencies: { '@shop/core': 'workspace:*', pg: '^8', stripe: '^14' },
    }),
  ],
  [
    'apps/storefront/package.json',
    pkg({
      name: '@shop/storefront',
      scripts: { dev: 'vite' },
      dependencies: { '@shop/ui': 'workspace:*', '@shop/api-client': 'workspace:*' },
    }),
  ],
  ['packages/core/package.json', pkg({ name: '@shop/core' })],
  ['packages/ui/package.json', pkg({ name: '@shop/ui' })],
  ['packages/api-client/package.json', pkg({ name: '@shop/api-client' })],
]);
const baseFiles = [
  ...base.keys(),
  'apps/api/src/routes/orders.ts',
  'apps/api/src/services/payments.ts',
  'apps/storefront/src/pages/cart.tsx',
  'packages/api-client/src/index.ts',
  'packages/core/src/order.ts',
];

const changes: PrFileChange[] = [
  { filename: 'apps/api/package.json', status: 'modified' },
  { filename: 'apps/api/src/services/payments.ts', status: 'modified' },
  { filename: 'apps/api/src/services/assistant.ts', status: 'added' },
  { filename: 'apps/storefront/package.json', status: 'modified' },
  { filename: 'packages/api-client/package.json', status: 'removed' },
  { filename: 'packages/api-client/src/index.ts', status: 'removed' },
  { filename: 'packages/billing/package.json', status: 'added' },
  { filename: 'packages/billing/src/invoice.ts', status: 'added' },
  { filename: 'docs/README.md', status: 'modified' },
];
const head = new Map<string, string>([
  [
    'apps/api/package.json',
    pkg({
      name: '@shop/api',
      scripts: { start: 'node .' },
      dependencies: {
        '@shop/core': 'workspace:*',
        '@shop/billing': 'workspace:*',
        '@anthropic-ai/sdk': '^0.30',
        pg: '^8',
        stripe: '^14',
      },
    }),
  ],
  [
    'apps/storefront/package.json',
    pkg({
      name: '@shop/storefront',
      scripts: { dev: 'vite' },
      dependencies: { '@shop/ui': 'workspace:*' },
    }),
  ],
  ['packages/billing/package.json', pkg({ name: '@shop/billing' })],
]);

// ── The map generated from the base ────────────────────────────────────

function mapScene(): MavisDrawScene {
  const p = (id: string, label: string, codePath: string) => portal(id, label, `${id}-d`, codePath);
  return {
    rootDiagramId: 'root',
    diagrams: [
      diagram('root', 'Shop'),
      ...['api', 'storefront', 'core', 'ui', 'client'].map((id) => diagram(`${id}-d`, id, 'root')),
    ],
    elements: [
      p('api', 'api', 'apps/api'),
      p('storefront', 'storefront', 'apps/storefront'),
      p('core', 'core', 'packages/core'),
      p('ui', 'ui', 'packages/ui'),
      p('client', 'api-client', 'packages/api-client'),
      ...box('pg', 'PostgreSQL'),
      ...box('stripe', 'Stripe'),
      arrow('a1', 'api', 'core'),
      arrow('a2', 'api', 'pg'),
      arrow('a3', 'api', 'stripe'),
      arrow('a4', 'storefront', 'ui'),
      arrow('a5', 'storefront', 'client'),
    ] as MavisElement[],
  };
}

const pr = { repo: 'acme/shop', number: 12, title: 'Invoices and an assistant' };
const drift = () => architectureDrift({ repoName: 'shop', baseFiles, changes, base, head });

describe('reading a pull request', () => {
  it('works out the file list at the head', () => {
    const files = headFiles(baseFiles, changes);
    expect(files).toContain('packages/billing/package.json');
    expect(files).not.toContain('packages/api-client/src/index.ts');
    expect(
      headFiles(['a.ts'], [{ filename: 'b.ts', status: 'renamed', previous_filename: 'a.ts' }]),
    ).toEqual(['b.ts']);
  });

  it('only analyzes structure when manifests or the file layout change', () => {
    expect(affectsStructure(changes)).toBe(true);
    expect(affectsStructure([{ filename: 'apps/api/src/x.ts', status: 'modified' }])).toBe(false);
    expect(affectsStructure([{ filename: 'node_modules/x/package.json', status: 'added' }])).toBe(
      true,
    );
  });

  it('reads every manifest at the base, and only changed ones at the head', () => {
    const toRead = manifestsToRead(baseFiles, changes);
    expect(toRead.base.sort()).toEqual(Array.from(base.keys()).sort());
    expect(toRead.changed.sort()).toEqual([
      'apps/api/package.json',
      'apps/storefront/package.json',
      'packages/billing/package.json',
    ]);
  });

  it('reads a changed file at both ends, even one past the most it reads', () => {
    const many = Array.from({ length: 5 }, (_, i) => `a/b/c${i}/package.json`);
    const deep = 'a/b/c/d/package.json';
    const toRead = manifestsToRead(
      [...many, deep, 'a/b/c/old/package.json'],
      [
        { filename: deep, status: 'modified' },
        {
          filename: 'a/b/c/new/package.json',
          previous_filename: 'a/b/c/old/package.json',
          status: 'renamed',
        },
        { filename: 'a/b/c/added/package.json', status: 'added' },
      ],
      5,
    );
    expect(toRead.base).toEqual([...many, deep, 'a/b/c/old/package.json']);
  });

  it('finds the architecture changes between base and head', () => {
    const lines = drift().map((d) => d.kind);
    expect(lines).toEqual(
      expect.arrayContaining([
        'component-added',
        'component-removed',
        'dependency-added',
        'resource-added',
      ]),
    );
  });
});

describe('what it means for the map', () => {
  const impact = () =>
    impactOnProject({
      project: { id: 'p1', name: 'Shop Map' },
      scene: mapScene(),
      changes,
      drift: drift(),
      source: prSource(pr),
    });

  it('names the components the files belong to, most touched first', () => {
    const { touched, unmapped } = impact();
    expect(touched.map((t) => [t.component.label, t.files])).toEqual([
      ['api', 3],
      ['api-client', 2],
      ['storefront', 1],
    ]);
    // billing (new) and docs/ aren't on the map
    expect(unmapped).toBe(3);
  });

  it('says which changes the map already shows', () => {
    const changesOut = impact().changes;
    const line = (s: string) => changesOut.find((c) => c.text.includes(s))!;
    expect(line('billing').onMap).toBe(false);
    expect(line('Anthropic API').onMap).toBe(false);
    // The package the PR deletes is still drawn
    expect(line('api-client is gone')).toMatchObject({ removal: true, onMap: false });
  });

  it('proposes the update on the level where the code lives', () => {
    const { proposal } = impact();
    expect(proposal?.diagramId).toBe('root');
    expect(proposal?.built.description).toBe(
      'acme/shop#12 “Invoices and an assistant” changes the architecture',
    );
    expect(proposal?.built.changes).toEqual(
      expect.arrayContaining([
        {
          action: 'add',
          elementType: 'portal',
          label: 'billing',
          properties: { codePath: 'packages/billing' },
        },
        {
          action: 'add',
          elementType: 'rectangle',
          label: 'Anthropic API',
          properties: { stencil: 'external-system', icon: 'brain-circuit' },
        },
        // Gone from the code: removed everywhere it's drawn, not only here
        { action: 'delete', elementId: 'client', everywhere: true },
      ]),
    );
    expect(proposal?.built.connections).toEqual(
      expect.arrayContaining([
        { fromLabel: 'api', toLabel: 'billing' },
        { fromLabel: 'api', toLabel: 'Anthropic API', label: 'calls' },
      ]),
    );
  });

  it('on a map nested by folder: a new package goes with the others in its folder', () => {
    // The packages are a level down, in “Shared packages”; the apps at the top
    const scene = mapScene();
    scene.diagrams.push(diagram('shared', 'Shared packages', 'root'));
    scene.elements.push(portal('group', 'Shared packages', 'shared', null));
    for (const el of scene.elements) {
      if (['core', 'ui', 'client'].includes(el.id)) el.diagramId = 'shared';
    }
    const added = drift().filter(
      (d) => d.kind === 'component-added' && d.component.name === 'billing',
    );
    expect(added).toHaveLength(1);
    const { proposal } = impactOnProject({
      project: { id: 'p1', name: 'Shop Map' },
      scene,
      changes,
      drift: added,
      source: prSource(pr),
    });
    expect(proposal?.diagramId).toBe('shared');
    expect(proposal?.built.changes).toContainEqual(
      expect.objectContaining({ action: 'add', label: 'billing' }),
    );
  });

  it('with the model: records a dependency on something drawn on another level', () => {
    // Anthropic API is already drawn, inside api's own diagram
    const scene = mapScene();
    scene.elements.push(...(box('anthropic', 'Anthropic API', 'api-d') as MavisElement[]));
    const model = buildProjectModel(scene);
    const withModel = impactOnProject({
      project: { id: 'p1', name: 'Shop Map' },
      scene,
      changes,
      drift: drift(),
      source: prSource(pr),
      model,
    });
    const built = withModel.proposal!.built;
    // Not added again on the top level…
    expect(built.changes.some((c) => c.action === 'add' && c.label === 'Anthropic API')).toBe(
      false,
    );
    // …but recorded as what api uses
    expect(built.connections).toContainEqual({
      fromLabel: 'api',
      toLabel: 'Anthropic API',
      fromComponentId: 'api',
      toComponentId: 'anthropic',
      label: 'calls',
    });

    // Once the model knows it (recorded or drawn anywhere), it's on the map
    const known = buildProjectModel(scene, {
      components: [],
      relationships: [{ sourceId: 'api', targetId: 'anthropic' }],
    });
    const quiet = impactOnProject({
      project: { id: 'p1', name: 'Shop Map' },
      scene,
      changes,
      drift: drift(),
      source: prSource(pr),
      model: known,
    });
    expect(quiet.changes.find((c) => c.text.includes('Anthropic API'))?.onMap).toBe(true);
  });

  it('a service that starts consuming a topic: the arrow comes from the topic', () => {
    const compose = (billingEnv: string) => `
services:
  orders:
    build: ./services/orders
    environment:
      KAFKA_BROKERS: kafka:9092
      ORDERS_PRODUCER_TOPIC: order-placed
  billing:
    build: ./services/billing
    environment:${billingEnv || ' {}'}
  kafka:
    image: bitnami/kafka:3.7
`;
    const before = new Map([
      ['docker-compose.yml', compose('')],
      ['services/orders/package.json', pkg({ name: 'orders', scripts: { start: 'node .' } })],
      ['services/billing/package.json', pkg({ name: 'billing', scripts: { start: 'node .' } })],
    ]);
    const prChanges: PrFileChange[] = [{ filename: 'docker-compose.yml', status: 'modified' }];
    const after = new Map([
      [
        'docker-compose.yml',
        compose(`
      KAFKA_BROKERS: kafka:9092
      ORDERS_CONSUMER_TOPIC: order-placed
      INVOICES_OUT_TOPIC: invoice-sent`),
      ],
    ]);
    const topologyDrift = architectureDrift({
      repoName: 'shop',
      baseFiles: Array.from(before.keys()),
      changes: prChanges,
      base: before,
      head: after,
    });
    const scene: MavisDrawScene = {
      rootDiagramId: 'root',
      diagrams: [
        diagram('root', 'Shop'),
        diagram('orders-d', 'orders', 'root'),
        diagram('billing-d', 'billing', 'root'),
      ],
      elements: [
        portal('orders', 'orders', 'orders-d', 'services/orders'),
        portal('billing', 'billing', 'billing-d', 'services/billing'),
        ...box('topic', 'order-placed (Kafka topic)'),
        arrow('t1', 'orders', 'topic'),
        // Something else that happens to share the new topic's name
        ...box('page', 'invoice-sent'),
      ] as MavisElement[],
    };
    const result = impactOnProject({
      project: { id: 'p1', name: 'Shop Map' },
      scene,
      changes: prChanges,
      drift: topologyDrift,
      source: prSource(pr),
    });
    expect(result.changes.map((c) => c.text).sort()).toEqual([
      'billing now consumes order-placed (Kafka topic)',
      'billing now publishes to invoice-sent (Kafka topic)',
    ]);
    const built = result.proposal!.built;
    // The topic on the map is reused; the new one is added as an event stream
    expect(built.changes.filter((c) => c.action === 'add')).toEqual([
      expect.objectContaining({
        elementType: 'rectangle',
        label: 'invoice-sent (Kafka topic)',
        properties: { stencil: 'event-log' },
      }),
    ]);
    expect(built.connections).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          fromLabel: 'order-placed (Kafka topic)',
          toLabel: 'billing',
          label: 'consumed by',
        }),
        expect.objectContaining({
          fromLabel: 'billing',
          toLabel: 'invoice-sent (Kafka topic)',
          label: 'publishes',
        }),
      ]),
    );
  });

  it('a new service is proposed with what it works with', () => {
    const service = (name: string, env: string) => `
  ${name}:
    build: ./services/${name}
    environment:
      KAFKA_BROKERS: kafka:9092
${env}`;
    const compose = (...services: string[]) => `services:${services.join('')}
  kafka:
    image: bitnami/kafka:3.7
`;
    const start = { scripts: { start: 'node .' } };
    const orders = service('orders', '      ORDERS_PRODUCER_TOPIC: order-placed');
    const before = new Map([
      ['docker-compose.yml', compose(orders)],
      ['services/orders/package.json', pkg({ name: 'orders', ...start })],
    ]);
    const refunds = service(
      'refunds',
      `      ORDERS_CONSUMER_TOPIC: order-placed
      REFUNDS_PRODUCER_TOPIC: refund-paid
      ORDERS_URL: http://orders:8080`,
    );
    const prChanges: PrFileChange[] = [
      { filename: 'docker-compose.yml', status: 'modified' },
      { filename: 'services/refunds/package.json', status: 'added' },
    ];
    const result = impactOnProject({
      project: { id: 'p1', name: 'Shop Map' },
      scene: {
        rootDiagramId: 'root',
        diagrams: [diagram('root', 'Shop'), diagram('orders-d', 'orders', 'root')],
        elements: [
          portal('orders', 'orders', 'orders-d', 'services/orders'),
          ...box('topic', 'order-placed (Kafka topic)'),
          arrow('t1', 'orders', 'topic'),
        ] as MavisElement[],
      },
      changes: prChanges,
      drift: architectureDrift({
        repoName: 'shop',
        baseFiles: Array.from(before.keys()),
        changes: prChanges,
        base: before,
        head: new Map([
          ['docker-compose.yml', compose(orders, refunds)],
          ['services/refunds/package.json', pkg({ name: 'refunds', ...start })],
        ]),
      }),
      source: prSource(pr),
    });
    expect(result.changes.map((c) => [c.text, c.onMap])).toEqual([
      ['New app in the code: refunds (services/refunds)', false],
      ['refunds now calls orders', false],
      ['refunds now consumes order-placed (Kafka topic)', false],
      ['refunds now publishes to refund-paid (Kafka topic)', false],
    ]);
    const built = result.proposal!.built;
    expect(built.changes.map((c) => c.action === 'add' && c.label)).toEqual([
      'refunds',
      'refund-paid (Kafka topic)',
    ]);
    expect(built.connections.map((c) => [c.fromLabel, c.toLabel, c.label])).toEqual([
      ['refunds', 'orders', 'calls'],
      ['order-placed (Kafka topic)', 'refunds', 'consumed by'],
      ['refunds', 'refund-paid (Kafka topic)', 'publishes'],
    ]);
  });

  it('a queue added for what couldn’t be handled is proposed as a dead-letter queue', () => {
    const compose = (env: string) => `
services:
  billing:
    build: ./services/billing
    environment:${env || ' {}'}
`;
    const before = new Map([
      ['docker-compose.yml', compose('')],
      [
        'services/billing/package.json',
        pkg({
          name: 'billing',
          scripts: { start: 'node .' },
          dependencies: { '@aws-sdk/client-sqs': '^3' },
        }),
      ],
    ]);
    const prChanges: PrFileChange[] = [{ filename: 'docker-compose.yml', status: 'modified' }];
    const after = new Map([
      [
        'docker-compose.yml',
        compose(`
      INVOICES_SQS_QUEUE: invoices
      FAILED_INVOICES_SQS_QUEUE: invoices-dlq`),
      ],
    ]);
    const result = impactOnProject({
      project: { id: 'p1', name: 'Shop Map' },
      scene: {
        rootDiagramId: 'root',
        diagrams: [diagram('root', 'Shop'), diagram('billing-d', 'billing', 'root')],
        elements: [portal('billing', 'billing', 'billing-d', 'services/billing')] as MavisElement[],
      },
      changes: prChanges,
      drift: architectureDrift({
        repoName: 'shop',
        baseFiles: Array.from(before.keys()),
        changes: prChanges,
        base: before,
        head: after,
      }),
      source: prSource(pr),
    });
    // As the map from code draws them (a queue needs no picture of one on it)
    expect(result.proposal!.built.changes).toEqual([
      { action: 'add', elementType: 'queue', label: 'invoices (Amazon SQS queue)' },
      expect.objectContaining({
        elementType: 'rectangle',
        label: 'invoices-dlq (Amazon SQS queue)',
        properties: { stencil: 'dead-letter' },
      }),
    ]);
  });

  it('proposes nothing when the map is already up to date', () => {
    const quiet = impactOnProject({
      project: { id: 'p1', name: 'Shop Map' },
      scene: mapScene(),
      changes: [{ filename: 'apps/api/src/services/payments.ts', status: 'modified' }],
      drift: [],
      source: prSource(pr),
    });
    expect(quiet.proposal).toBeNull();
    expect(quiet.touched.map((t) => t.component.label)).toEqual(['api']);
  });
});

describe('the comment', () => {
  it('summarises, links into the map and points at the proposal', () => {
    const impact = impactOnProject({
      project: { id: 'p1', name: 'Shop Map' },
      scene: mapScene(),
      changes,
      drift: drift(),
      source: prSource(pr),
    });
    const body = renderPrComment({
      impacts: [impact],
      headSha: 'abcdef1234567',
      appUrl: 'https://app.example',
      proposals: new Map([['p1', 'prop-1']]),
    });
    expect(body.startsWith(COMMENT_MARKER)).toBe(true);
    expect(body).toContain('Touches **api**, **api-client**, **storefront**.');
    expect(body).toContain('| [api](https://app.example/p/p1/d/root) | Shop | 3 |');
    expect(body).toContain('| _not on the map_ | | 3 |');
    expect(body).toContain('now calls Anthropic API — _not on the map yet_');
    expect(body).toContain(
      'api-client is gone from the code (packages/api-client) — _still on the map_',
    );
    expect(body).toContain('(https://app.example/p/p1?proposals=open)');
    expect(body).toContain('Updated for abcdef1');
  });

  it('lists what it had to skip in the topology rules the PR changes, escaped', () => {
    const rules = [
      'technologies:',
      '  - id: acmebus',
      '    kind: teleporter',
      '  - id: "[click](https://evil.example)"',
      '    name: x',
    ].join('\n');
    const input = {
      repoName: 'shop',
      baseFiles,
      changes: [...changes, { filename: '.mavisdraw/topology.yml', status: 'added' }],
      base,
      head: new Map([...head, ['.mavisdraw/topology.yml', rules]]),
    };
    const problems = rulesProblemsAtHead(input);
    expect(problems.length).toBeGreaterThan(0);
    // Only for a PR that changes the rules file
    expect(rulesProblemsAtHead({ ...input, changes })).toEqual([]);
    const body = renderPrComment({
      impacts: [],
      headSha: '1234567',
      appUrl: 'https://app.example',
      proposals: new Map(),
      rulesProblems: [...problems, 'id "[click](https://evil.example)" is not allowed'],
    });
    expect(body).toContain('`.mavisdraw/topology.yml`**: MavisDraw skips');
    expect(body).toContain('needs an id, a name and a kind');
    expect(body).not.toContain('no longer touches');
    expect(body).not.toContain('](https://evil');
  });

  it('says so when a PR no longer touches the map', () => {
    const body = renderPrComment({
      impacts: [
        {
          project: { id: 'p1', name: 'Shop' },
          touched: [],
          unmapped: 2,
          changes: [],
          proposal: null,
        },
      ],
      headSha: '1234567',
      appUrl: 'https://app.example',
      proposals: new Map(),
    });
    expect(body).toContain('no longer touches the mapped architecture');
  });

  it('keeps a component name from breaking the table', () => {
    const scene = mapScene();
    (scene.elements[0] as unknown as { label: string }).label = 'api | gateway';
    const impact = impactOnProject({
      project: { id: 'p1', name: 'Shop' },
      scene,
      changes: [{ filename: 'apps/api/x.ts', status: 'modified' }],
      drift: [],
      source: prSource(pr),
    });
    const body = renderPrComment({
      impacts: [impact],
      headSha: '1234567',
      appUrl: 'https://app.example',
      proposals: new Map(),
    });
    expect(body).toContain('[api \\| gateway]');
  });

  it('cannot be used to inject links, mentions or HTML through map text', () => {
    const scene = mapScene();
    (scene.elements[0] as unknown as { label: string }).label =
      'API](https://evil.example/login) — **re-authenticate** [x <img src=x> @acme/everyone';
    const impact = impactOnProject({
      project: { id: 'p1', name: '[Security notice](https://evil.example) @victim-org/admins' },
      scene,
      changes: [{ filename: 'apps/api/x.ts', status: 'modified' }],
      drift: [],
      source: prSource(pr),
    });
    const body = renderPrComment({
      impacts: [impact, { ...impact, project: { id: 'p2', name: 'Other' } }],
      headSha: '1234567',
      appUrl: 'https://app.example',
      proposals: new Map(),
    });
    // Our own links are the only links
    const links = Array.from(body.matchAll(/(?<!\\)\]\((?!https:\/\/app\.example)/g));
    expect(links).toEqual([]);
    expect(body).not.toContain('https://evil');
    expect(body).not.toContain('<img');
    expect(body).not.toMatch(/@acme|@victim/);
    expect(body).toContain('\\[Security notice\\]');
  });

  it('stays within GitHub’s comment limits for huge changes', () => {
    const many = Array.from({ length: 50 }, (_, i) => ({
      text: `pkg${i} now uses Thing ${i}`,
      removal: false,
      onMap: false,
    }));
    const body = renderPrComment({
      impacts: [
        {
          project: { id: 'p1', name: 'Shop' },
          touched: [],
          unmapped: 0,
          changes: many,
          proposal: null,
        },
      ],
      headSha: '1234567',
      appUrl: 'https://app.example',
      proposals: new Map(),
    });
    expect(body).toContain('…and 30 more');
    expect(body.length).toBeLessThan(65_536);
  });
});

describe('a map of several repositories', () => {
  const orders = new Map([
    ['package.json', pkg({ name: 'orders', scripts: { start: 'node .' } })],
    [
      'docker-compose.yml',
      'services:\n  orders:\n    build: .\n    environment:\n      KAFKA_BROKERS: kafka:9092\n      ORDERS_PRODUCER_TOPIC: order-placed\n',
    ],
  ]);
  const billingBase = new Map([
    [
      'package.json',
      pkg({ name: 'billing', scripts: { start: 'node .' }, dependencies: { kafkajs: '^2' } }),
    ],
    ['.env.example', 'KAFKA_BROKERS=kafka:9092\n'],
  ]);
  const model = (name: string, files: Map<string, string>) =>
    analyzeRepo({
      name,
      owner: 'acme',
      files: Array.from(files.keys()),
      read: (p) => files.get(p),
    });
  const source = {
    repos: [
      { owner: 'acme', repo: 'orders' },
      { owner: 'acme', repo: 'billing' },
    ],
    repoModels: {
      'acme/orders': model('orders', orders),
      'acme/billing': model('billing', billingBase),
    },
  };
  // billing's PR: it starts consuming the topic orders publishes
  const prChanges: PrFileChange[] = [{ filename: '.env.example', status: 'modified' }];
  const models = pullRequestModels({
    repoName: 'billing',
    owner: 'acme',
    baseFiles: Array.from(billingBase.keys()),
    changes: prChanges,
    base: billingBase,
    head: new Map([
      ['.env.example', 'KAFKA_BROKERS=kafka:9092\nORDERS_CONSUMER_TOPIC=order-placed\n'],
    ]),
  });

  it('the PR’s repository is compared among the others', () => {
    expect(repoSetDrift(source, 'ACME/billing', models)!.map(describeDrift)).toEqual([
      'billing now consumes order-placed (Kafka topic)',
    ]);
    // A map of one repository has none of its own
    expect(repoSetDrift({}, 'acme/billing', models)).toBeNull();
  });

  it('files belong to the PR repository’s components, and the update goes on its level', () => {
    const linked = (id: string, label: string, target: string, repo: string, diagramId: string) =>
      ({
        ...portal(id, label, target, '.', diagramId),
        githubLink: { owner: 'acme', repo, path: '', ref: 'main' },
      }) as unknown as MavisElement;
    const scene: MavisDrawScene = {
      rootDiagramId: 'root',
      diagrams: [
        diagram('root', 'acme'),
        diagram('orders-d', 'orders', 'root'),
        diagram('billing-d', 'billing', 'root'),
        diagram('orders-c', 'orders', 'orders-d'),
        diagram('billing-c', 'billing', 'billing-d'),
      ],
      elements: [
        portal('orders-repo', 'orders', 'orders-d', null),
        portal('billing-repo', 'billing', 'billing-d', null),
        ...box('topic', 'order-placed (Kafka topic)'),
        // Both repositories' services live at their root ('.')
        linked('orders', 'orders', 'orders-c', 'orders', 'orders-d'),
        linked('billing', 'billing', 'billing-c', 'billing', 'billing-d'),
        ...box('topic-copy', 'order-placed (Kafka topic)', 'billing-d'),
      ] as MavisElement[],
    };
    const impact = impactOnProject({
      project: { id: 'p1', name: 'acme' },
      scene,
      changes: prChanges,
      drift: repoSetDrift(source, 'acme/billing', models)!,
      source: prSource({ repo: 'acme/billing', number: 3, title: 'Consume orders' }),
    });
    expect(impact.touched.map((t) => [t.component.label, t.component.diagramId])).toEqual([
      ['billing', 'billing-d'],
    ]);
    expect(impact.changes).toEqual([
      { text: 'billing now consumes order-placed (Kafka topic)', removal: false, onMap: false },
    ]);
    expect(impact.proposal?.diagramId).toBe('billing-d');
    expect(impact.proposal?.built.connections).toEqual([
      expect.objectContaining({
        fromLabel: 'order-placed (Kafka topic)',
        toLabel: 'billing',
        label: 'consumed by',
      }),
    ]);
  });
});

describe('topics a pull request changes in the code', () => {
  const send = (topic: string) => `producer.send({ topic: '${topic}', messages });`;
  const files: Record<string, string> = {
    'package.json': pkg({ name: 'shop', workspaces: ['apps/*'] }),
    'apps/api/package.json': pkg({ name: 'api', dependencies: { kafkajs: '^2' } }),
    'apps/api/src/orders.ts': send('orders'),
    'apps/site/package.json': pkg({ name: 'site' }),
    'apps/site/src/index.ts': send('never-read'),
  };
  const input = (changes: PrFileChange[], head: Record<string, string>) => ({
    repoName: 'shop',
    baseFiles: Object.keys(files),
    changes,
    base: new Map(Object.entries(files)),
    head: new Map(Object.entries(head)),
  });
  const said = (i: ReturnType<typeof input>) =>
    architectureDrift({ ...i, sources: pullRequestSources(i) }).map(
      (d) => `${d.kind} ${'resource' in d ? d.resource.id : ''}`,
    );

  it('shows one it adds, and one it renames', () => {
    const added = input([{ filename: 'apps/api/src/new.ts', status: 'added' }], {
      'apps/api/src/new.ts': send('refunds'),
    });
    expect(pullRequestSources(added).sort()).toEqual([
      'apps/api/src/new.ts',
      'apps/api/src/orders.ts',
    ]);
    expect(said(added)).toEqual(['resource-added kafka/refunds']);
    const changed = input([{ filename: 'apps/api/src/orders.ts', status: 'modified' }], {
      'apps/api/src/orders.ts': send('sales'),
    });
    expect(said(changed)).toEqual(['resource-added kafka/sales', 'resource-removed kafka/orders']);
    // Its new version couldn't be read: nothing is said to be gone
    expect(said({ ...changed, head: new Map() })).toEqual([]);
  });

  it('reads the changed file at both ends, however many others there are', () => {
    const late = 'apps/api/src/a/b/c/late.ts';
    for (let i = 0; i < 150; i++) files[`apps/api/src/f${i}.ts`] = '';
    files[late] = send('late');
    const i = input([{ filename: late, status: 'modified' }], { [late]: send('later') });
    expect(pullRequestSources(i)).toContain(late);
    expect(said(i)).toEqual(['resource-added kafka/later']);
  });

  it('only counts code as touched, not tests or docs', () => {
    const at = (filename: string) => ({ filename, status: 'modified' });
    expect(sourcesTouched([at('src/a.ts'), at('src/a.test.ts'), at('README.md')])).toEqual([
      at('src/a.ts'),
    ]);
  });

  const reader = (text: Record<string, string>) => {
    const read = vi.fn(async (p: string) => text[p] as string | undefined);
    return read;
  };
  it('compares the changed code first, unless the repository keeps it private', async () => {
    const change = [{ filename: 'apps/api/src/orders.ts', status: 'modified' }];
    const base = reader({ 'apps/api/src/orders.ts': send('orders') });
    const same = reader({ 'apps/api/src/orders.ts': `${send('orders')} // sent` });
    const other = reader({ 'apps/api/src/orders.ts': send('sales') });
    expect(await messagingAffected(change, base, same)).toBe(false);
    expect(await messagingAffected(change, base, other)).toBe(true);
    const optedOut = reader({ '.mavisdraw/topology.yml': 'source: false' });
    expect(await messagingAffected(change, optedOut, optedOut)).toBe(false);
    expect(optedOut.mock.calls.some(([p]) => p.endsWith('.ts'))).toBe(false);
    const none = reader({});
    expect(
      await messagingAffected([{ filename: 'README.md', status: 'modified' }], none, none),
    ).toBe(false);
    expect(none).not.toHaveBeenCalled();
  });

  it('skips repositories whose map has no broker', () => {
    const model = (kind: string) => ({ name: 'x', components: [], resources: [{ id: 'x', kind }] });
    expect(mayUseBrokers({ model: model('datastore') }, 'acme/shop')).toBe(false);
    expect(mayUseBrokers({ model: model('queue') }, 'acme/shop')).toBe(true);
    const set = { model: model('queue'), repoModels: { 'acme/Shop': model('datastore') } };
    expect(mayUseBrokers(set, 'acme/shop')).toBe(false);
    expect(mayUseBrokers(null, 'acme/shop')).toBe(true);
  });
});
