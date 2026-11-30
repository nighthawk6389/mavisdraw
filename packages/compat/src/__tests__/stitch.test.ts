import { describe, it, expect } from 'vitest';
import { analyzeRepo, type RepoModel } from '../repo/analyze';
import { describeDrift, diffModels, repoKey, repoSetToGraph } from '../repo/map';
import { isShareable, stitchRepos } from '../repo/stitch';

const pkg = (o: Record<string, unknown>) => JSON.stringify(o);
const repo = (name: string, files: Record<string, string>) =>
  analyzeRepo({
    name: name.split('/')[1],
    owner: name.split('/')[0],
    files: Object.keys(files),
    read: (p) => files[p],
  });

/** Four services in four repositories, as a small company has them. */
function org(changes: { paymentsConsumes?: boolean } = {}) {
  const orders = repo('acme/orders', {
    'package.json': pkg({ name: 'orders', scripts: { start: 'node .' } }),
    'docker-compose.yml': `
services:
  orders:
    build: .
    environment:
      DATABASE_URL: postgres://app:pw@db:5432/orders
      KAFKA_BROKERS: kafka:9092
      ORDERS_PRODUCER_TOPIC: order-placed
      PAYMENTS_URL: http://payments:8080
      LEDGER_URL: https://ledger.internal.acme.io
  db: { image: "postgres:16" }
  kafka: { image: "bitnami/kafka:3.7" }
`,
  });
  const payments = repo('acme/payments', {
    'package.json': pkg({
      name: 'payments',
      scripts: { start: 'node .' },
      dependencies: { stripe: '^14' },
    }),
    'docker-compose.yml': `
services:
  payments:
    build: .
    environment:
      DATABASE_URL: postgres://app:pw@db:5432/app
      REDIS_URL: redis://cache:6379
${changes.paymentsConsumes ? '      KAFKA_BROKERS: kafka:9092\n      ORDERS_CONSUMER_TOPIC: order-placed\n' : ''}  db: { image: "postgres:16" }
  cache: { image: "redis:7" }
`,
  });
  const billing = repo('acme/billing', {
    'package.json': pkg({
      name: '@acme/billing',
      scripts: { start: 'node .' },
      dependencies: { '@acme/ledger-client': '^3', kafkajs: '^2' },
    }),
    '.env.example': 'KAFKA_BROKERS=kafka:9092\nORDERS_CONSUMER_TOPIC=order-placed\n',
  });
  const ledger = repo('acme/ledger', {
    'package.json': pkg({
      name: 'ledger',
      private: true,
      workspaces: ['packages/*', 'services/*'],
    }),
    'packages/client/package.json': pkg({ name: '@acme/ledger-client' }),
    'services/api/package.json': pkg({ name: 'ledger-api', scripts: { start: 'node .' } }),
    'docker-compose.yml':
      'services:\n  ledger:\n    build: ./services/api\n    image: registry.acme.io/ledger\n',
  });
  return [
    { repo: 'acme/orders', model: orders },
    { repo: 'acme/payments', model: payments },
    { repo: 'acme/billing', model: billing },
    { repo: 'acme/ledger', model: ledger },
  ];
}

const linksOf = (m: RepoModel, id: string) =>
  (m.components.find((c) => c.id === id)?.links ?? []).map((l) => `${l.how} ${l.to}`);

describe('what a repository tells others about itself', () => {
  it('the packages it publishes, the hosts it answers to, the images it builds', () => {
    const ledger = org()[3].model;
    expect(ledger.provides).toEqual({
      packages: [
        { name: '@acme/ledger-client', component: 'packages/client' },
        { name: 'ledger-api', component: 'services/api' },
      ],
      hosts: [{ name: 'ledger', component: 'services/api' }],
      images: [{ name: 'registry.acme.io/ledger', component: 'services/api' }],
    });
  });

  it('the hosts and in-house libraries it uses but doesn’t explain', () => {
    const [orders, , billing] = org();
    expect(orders.model.refers?.hosts).toEqual([
      { host: 'payments', component: '.', setting: 'PAYMENTS_URL', where: 'docker-compose.yml' },
      {
        host: 'ledger.internal.acme.io',
        component: '.',
        setting: 'LEDGER_URL',
        where: 'docker-compose.yml',
      },
    ]);
    expect(billing.model.refers?.packages).toEqual([
      { name: '@acme/ledger-client', component: '.', where: 'package.json' },
    ]);
  });
});

describe('stitching repositories into one map', () => {
  it('shared topics and named databases are one thing; each service’s own stays its own', () => {
    const m = stitchRepos(org(), 'acme');
    expect(m.resources.map((r) => r.id)).toEqual([
      'acme/payments:postgres/app',
      'kafka/order-placed',
      'postgres/orders',
      'acme/payments:redis',
      'stripe',
    ]);
    expect(
      isShareable({
        id: 'x',
        name: 'app',
        kind: 'datastore',
        detail: 'database',
        technology: 'PostgreSQL',
        on: 'postgres',
      }),
    ).toBe(false);
  });

  it('calls between repositories come from hosts; libraries tie them too', () => {
    const m = stitchRepos(org(), 'acme');
    expect(linksOf(m, 'acme/orders:.')).toEqual([
      'calls acme/ledger:services/api',
      'calls acme/payments:.',
      'publishes kafka/order-placed',
      'reads-writes postgres/orders',
    ]);
    expect(linksOf(m, 'acme/billing:.')).toEqual([
      'uses acme/ledger:packages/client',
      'consumes kafka/order-placed',
    ]);
    const orders = m.components.find((c) => c.id === 'acme/orders:.')!;
    expect(orders).toMatchObject({ repo: 'acme/orders', path: '.' });
    expect(orders.dependsOn).toEqual(['acme/ledger:services/api', 'acme/payments:.']);
    expect(orders.links!.find((l) => l.to === 'acme/payments:.')!.evidence).toEqual([
      'acme/orders docker-compose.yml: PAYMENTS_URL',
    ]);
  });
});

describe('the map of several repositories', () => {
  const { graph, repos, parts, notes } = repoSetToGraph(stitchRepos(org(), 'acme'));
  /** The level a node or subgraph is on (null: the top). */
  const top = (id: string) =>
    graph.nodes.has(id) ? graph.nodes.get(id)!.subgraph : graph.subgraphs.get(id)?.parent;

  it('the top level: a level per repository, and the topics and services they share', () => {
    expect(Array.from(repos.values())).toEqual([
      'acme/orders',
      'acme/payments',
      'acme/billing',
      'acme/ledger',
    ]);
    const topLevel = [
      ...Array.from(graph.subgraphs.values())
        .filter((s) => s.parent === null)
        .map((s) => s.title),
      ...Array.from(graph.nodes.values())
        .filter((n) => n.subgraph === null)
        .map((n) => n.label),
    ];
    expect(topLevel).toEqual([
      'orders',
      'payments',
      'billing',
      'ledger',
      'order-placed (Kafka topic)',
      'Stripe',
    ]);
    const topEdges = graph.edges
      .filter((e) => top(e.from) === null && top(e.to) === null)
      .map((e) => `${e.from} -${e.label}-> ${e.to}`);
    expect(topEdges).toEqual([
      `${repoKey('acme/orders')} -calls-> ${repoKey('acme/ledger')}`,
      `${repoKey('acme/orders')} -calls-> ${repoKey('acme/payments')}`,
      `${repoKey('acme/orders')} -publishes-> shared_r_kafka_order_placed`,
      `${repoKey('acme/payments')} -calls-> shared_r_stripe`,
      `${repoKey('acme/billing')} -uses-> ${repoKey('acme/ledger')}`,
      `shared_r_kafka_order_placed -consumed by-> ${repoKey('acme/billing')}`,
    ]);
  });

  it('inside a repository: its own map, with what it shares and who it calls', () => {
    const inOrders = Array.from(graph.nodes.values())
      .filter((n) => n.subgraph === repoKey('acme/orders'))
      .map((n) => n.label)
      .sort();
    // Its database stays inside: nobody else opens it
    expect(inOrders).toEqual([
      'ledger › ledger-api',
      'order-placed (Kafka topic)',
      'orders (PostgreSQL database)',
      'payments',
    ]);
    // From its components, on its level (each component's own level has more)
    const ordersLevel = graph.edges
      .filter((e) => graph.subgraphs.get(e.from)?.parent === repoKey('acme/orders'))
      .map((e) => `${graph.nodes.get(e.to)?.label} ${e.label}`)
      .sort();
    expect(ordersLevel).toEqual([
      'ledger › ledger-api calls',
      'order-placed (Kafka topic) publishes',
      'orders (PostgreSQL database) reads/writes',
      'payments calls',
    ]);
    // The ledger repository keeps its own levels: its packages, its services
    expect(
      Array.from(graph.subgraphs.values())
        .filter((s) => s.parent === repoKey('acme/ledger'))
        .map((s) => s.title)
        .sort(),
    ).toEqual(['ledger-api', 'ledger-client']);
  });

  it('a shared topic is one thing at the top, in its repository and on its users’ levels', () => {
    const topic = Array.from(graph.nodes.values()).filter(
      (n) => n.label === 'order-placed (Kafka topic)',
    );
    // At the top, inside each repository that uses it, and on each user's own level
    expect(topic.length).toBeGreaterThan(2);
    expect(new Set(topic.map((n) => parts.get(n.id)))).toEqual(new Set(['r:kafka/order-placed']));
    // Another repository's service, stood in for, is still that service
    const ledger = Array.from(graph.nodes.values()).find((n) => n.label === 'ledger › ledger-api')!;
    expect(parts.get(ledger.id)).toMatch(/^c:/);
    expect(Array.from(notes).every((id) => graph.nodes.has(id))).toBe(true);
  });
});

describe('drift across repositories', () => {
  it('names the repository, and sees a new consumer of a shared topic', () => {
    const before = stitchRepos(org(), 'acme');
    const after = stitchRepos(org({ paymentsConsumes: true }), 'acme');
    expect(diffModels(before, after).map(describeDrift)).toEqual([
      'payments now consumes order-placed (Kafka topic)',
    ]);
    const withNew = stitchRepos(
      [
        ...org(),
        {
          repo: 'acme/search',
          model: repo('acme/search', {
            'services/indexer/package.json': pkg({ name: 'indexer', scripts: { start: 'x' } }),
          }),
        },
      ],
      'acme',
    );
    expect(diffModels(before, withNew).map(describeDrift)).toEqual([
      'New app in the code: search › indexer (acme/search: services/indexer)',
    ]);
    expect(diffModels(before, before)).toEqual([]);
  });
});
