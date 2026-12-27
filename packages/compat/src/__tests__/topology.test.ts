import { describe, it, expect } from 'vitest';
import { analyzeRepo, isManifest, rulesProblems, type RepoModel } from '../repo/analyze';
import { describeDrift, diffModels, repoToGraph, componentKey, resourceKey } from '../repo/map';
import { matchWildcard, parseRules } from '../repo/rules';

const snapshot = (files: Record<string, string>, name = 'shop') => ({
  name,
  files: Object.keys(files),
  read: (p: string) => files[p],
});
const linksOf = (model: RepoModel, id: string) =>
  (model.components.find((c) => c.id === id)?.links ?? []).map((l) => `${l.how} ${l.to}`);

describe('topology rules', () => {
  it('match with * wildcards, case-insensitively', () => {
    expect(matchWildcard('*_REDIS_URL', 'SESSION_REDIS_URL')).toBe(true);
    expect(matchWildcard('github.com/jackc/pgx*', 'github.com/jackc/pgx/v5')).toBe(true);
    expect(matchWildcard('kafka', 'KAFKA')).toBe(true);
    expect(matchWildcard('*kafka*', 'bitnami/kafka')).toBe(true);
    expect(matchWildcard('a*b*c', 'axxbyyc')).toBe(true);
    expect(matchWildcard('a*b*c', 'axxcyyb')).toBe(false);
    expect(matchWildcard('*_TOPIC', 'TOPIC')).toBe(false);
  });

  it('a repository’s rules file is read; what doesn’t fit is skipped with a reason', () => {
    const { rules, problems } = parseRules(`
technologies:
  - id: AcmeBus
    name: AcmeBus
    kind: queue
    packages: ["@acme/bus-client"]
  - name: no id or kind
components:
  - path: ./legacy/billing/
    name: Billing (legacy)
  - path: ../outside
`);
    expect(rules.technologies).toEqual([
      expect.objectContaining({ id: 'acmebus', name: 'AcmeBus', kind: 'queue' }),
    ]);
    expect(rules.components).toEqual([{ path: 'legacy/billing', name: 'Billing (legacy)' }]);
    expect(problems).toHaveLength(2);
    expect(parseRules('technologies: [').problems[0]).toMatch(/isn't valid YAML/);
  });
});

describe('what services talk to', () => {
  // Three services in three languages, wired up in docker-compose
  const shop = snapshot({
    'docker-compose.yml': `
services:
  orders:
    build: ./services/orders
    environment:
      DATABASE_URL: postgres://app:s3cret@db:5432/orders?sslmode=disable
      REDIS_URL: redis://cache:6379
      KAFKA_BROKERS: kafka:9092
      ORDER_EVENTS_PRODUCER_TOPIC: order-placed
      PAYMENTS_URL: http://payments:8080
  payments:
    build: ./services/payments
    environment:
      - SPRING_DATASOURCE_URL=jdbc:postgresql://db:5432/orders
  billing:
    build: ./services/billing
    environment:
      KAFKA_BOOTSTRAP_SERVERS: kafka:9092
      ORDERS_CONSUMER_TOPIC: order-placed
      RABBITMQ_URL: amqp://mq:5672
      INVOICES_PUBLISH_QUEUE: invoices
  db:
    image: postgres:16
  cache:
    image: redis:7-alpine
  kafka:
    image: bitnami/kafka:3.7
  mq:
    image: rabbitmq:3-management
`,
    'services/orders/go.mod':
      'module example.com/orders\n\ngo 1.22\n\nrequire (\n\tgithub.com/segmentio/kafka-go v0.4.47\n\tgithub.com/redis/go-redis/v9 v9.5.1\n\tgithub.com/jackc/pgx/v5 v5.5.5\n)\n',
    'services/orders/main.go': 'package main',
    'services/payments/pom.xml':
      '<project><artifactId>payments</artifactId><dependencies><dependency><groupId>org.postgresql</groupId><artifactId>postgresql</artifactId></dependency><dependency><groupId>com.stripe</groupId><artifactId>stripe-java</artifactId></dependency></dependencies></project>',
    'services/payments/src/main/java/App.java': 'class App {}',
    'services/billing/requirements.txt': 'kafka-python==2.0.2\npika>=1.3\n# comment\n-r base.txt\n',
    'services/billing/app.py': 'print()',
  });
  const model = analyzeRepo(shop);

  it('finds the services whatever their language', () => {
    expect(model.components.map((c) => [c.id, c.name, c.kind])).toEqual([
      ['services/billing', 'billing', 'app'],
      ['services/orders', 'orders', 'app'],
      ['services/payments', 'payments', 'app'],
    ]);
  });

  it('names the database each opens, the cache, the topics it publishes and consumes, and the calls', () => {
    expect(linksOf(model, 'services/orders')).toEqual([
      'publishes kafka/order-placed',
      'reads-writes postgres/orders',
      'caches redis',
      'calls services/payments',
    ]);
    expect(linksOf(model, 'services/billing')).toEqual([
      'consumes kafka/order-placed',
      'publishes rabbitmq/invoices',
    ]);
    // Two services on one database: the map shows it's shared
    expect(linksOf(model, 'services/payments')).toContain('reads-writes postgres/orders');
    expect(linksOf(model, 'services/payments')).toContain('calls stripe');
    expect(model.components.find((c) => c.id === 'services/orders')?.dependsOn).toEqual([
      'services/payments',
    ]);
  });

  it('keeps the evidence, by file and setting name — never a value (connection strings hold passwords)', () => {
    const orders = model.components.find((c) => c.id === 'services/orders')!;
    const db = orders.links!.find((l) => l.to === 'postgres/orders')!;
    expect(db.evidence).toEqual(['docker-compose.yml: DATABASE_URL']);
    expect(JSON.stringify(model)).not.toContain('s3cret');
    expect(orders.links!.find((l) => l.to === 'redis')!.evidence).toContain(
      'services/orders/go.mod: github.com/redis/go-redis/v9',
    );
  });

  it('draws topics and databases with their technology; messages flow to consumers', () => {
    const { graph } = repoToGraph(model);
    expect(graph.nodes.get(resourceKey('kafka/order-placed'))?.label).toBe(
      'order-placed (Kafka topic)',
    );
    expect(graph.nodes.get(resourceKey('postgres/orders'))?.label).toBe(
      'orders (PostgreSQL database)',
    );
    expect(graph.nodes.get(resourceKey('rabbitmq/invoices'))?.label).toBe(
      'invoices (RabbitMQ queue)',
    );
    expect(graph.edges).toContainEqual(
      expect.objectContaining({
        from: componentKey('services/orders'),
        to: resourceKey('kafka/order-placed'),
        label: 'publishes',
      }),
    );
    expect(graph.edges).toContainEqual(
      expect.objectContaining({
        from: resourceKey('kafka/order-placed'),
        to: componentKey('services/billing'),
        label: 'consumed by',
      }),
    );
    expect(graph.edges).toContainEqual(
      expect.objectContaining({
        from: componentKey('services/orders'),
        to: componentKey('services/payments'),
        label: 'calls',
      }),
    );
    // The brokers and servers themselves aren't drawn when their topics and databases are
    expect(graph.nodes.has(resourceKey('kafka'))).toBe(false);
    expect(graph.nodes.has(resourceKey('postgres'))).toBe(false);
  });

  it('says in drift what changed, the way it works', () => {
    const files = Object.fromEntries(shop.files.map((f) => [f, shop.read(f)!]));
    files['docker-compose.yml'] = files['docker-compose.yml'].replace(
      '      RABBITMQ_URL',
      '      AUDIT_CONSUMER_TOPIC: payments-settled\n      RABBITMQ_URL',
    );
    const after = analyzeRepo(snapshot(files));
    expect(diffModels(model, after).map(describeDrift)).toEqual([
      'billing now consumes payments-settled (Kafka topic)',
    ]);
  });
});

describe('Kubernetes, Spring and the repository’s own technology', () => {
  it('maps an infrastructure repository from its manifests alone', () => {
    const model = analyzeRepo(
      snapshot({
        'k8s/orders.yaml': `
apiVersion: apps/v1
kind: Deployment
metadata: { name: orders }
spec:
  template:
    metadata: { labels: { app: orders } }
    spec:
      containers:
        - name: orders
          image: registry.acme.io/orders:1.4
          env:
            - { name: DATABASE_URL, value: "postgres://orders-db:5432/orders" }
          envFrom:
            - configMapRef: { name: orders-config }
---
apiVersion: v1
kind: ConfigMap
metadata: { name: orders-config }
data:
  SHIPPING_URL: http://shipping-svc:80
  KAFKA_BROKERS: kafka:9092
  ORDERS_OUT_TOPIC: orders.v1
`,
        'k8s/shipping.yaml': `
kind: Deployment
metadata: { name: shipping }
spec:
  template:
    metadata: { labels: { app: shipping } }
    spec:
      containers: [{ name: s, image: registry.acme.io/shipping:2 }]
---
kind: Service
metadata: { name: shipping-svc }
spec: { selector: { app: shipping } }
`,
        'k8s/postgres.yaml': `
kind: StatefulSet
metadata: { name: orders-db }
spec:
  template:
    spec:
      containers: [{ name: pg, image: postgres:16 }]
`,
      }),
    );
    expect(model.components.map((c) => c.name)).toEqual(['orders', 'shipping']);
    const orders = model.components.find((c) => c.name === 'orders')!;
    expect(orders.links!.map((l) => `${l.how} ${l.to}`)).toEqual([
      'calls k8s/shipping.yaml#shipping',
      'publishes kafka/orders.v1',
      'reads-writes postgres/orders',
    ]);
  });

  it('reads Spring configuration', () => {
    const model = analyzeRepo(
      snapshot({
        'billing/pom.xml':
          '<project><parent><artifactId>spring-boot-starter-parent</artifactId></parent><artifactId>billing</artifactId><dependencies><dependency><groupId>org.springframework.kafka</groupId><artifactId>spring-kafka</artifactId></dependency></dependencies></project>',
        'billing/src/main/resources/application.yml': `
spring:
  datasource:
    url: \${DB_URL:jdbc:postgresql://localhost:5432/billing}
    password: hunter2
  kafka:
    bootstrap-servers: localhost:9092
app:
  topics:
    invoices-out: invoices
`,
      }),
    );
    const billing = model.components[0];
    expect(billing.name).toBe('billing');
    expect(billing.links!.map((l) => `${l.how} ${l.to}`)).toEqual([
      'publishes kafka/invoices',
      'reads-writes postgres/billing',
    ]);
    expect(JSON.stringify(model)).not.toContain('hunter2');
  });

  it('recognises in-house technology from .mavisdraw/topology.yml', () => {
    const model = analyzeRepo(
      snapshot({
        '.mavisdraw/topology.yml': `
technologies:
  - id: acmebus
    name: AcmeBus
    kind: queue
    packages: ["@acme/bus-client"]
    env: ["ACMEBUS_URL"]
    topicEnv: ["*_ACMEBUS_TOPIC"]
components:
  - path: legacy/ledger
    name: Ledger (mainframe bridge)
    kind: app
`,
        'apps/checkout/package.json': JSON.stringify({
          name: 'checkout',
          scripts: { start: 'node .' },
          dependencies: { '@acme/bus-client': '3.1.0' },
        }),
        'apps/checkout/.env.example':
          'ACMEBUS_URL=acmebus://bus.internal\nCHECKOUT_OUT_ACMEBUS_TOPIC=checkout.completed\n',
        'legacy/ledger/README.md': '# Ledger',
      }),
    );
    expect(model.components.map((c) => c.name)).toEqual(['checkout', 'Ledger (mainframe bridge)']);
    expect(linksOf(model, 'apps/checkout')).toEqual(['publishes acmebus/checkout.completed']);
    expect(model.resources.find((r) => r.id === 'acmebus/checkout.completed')).toMatchObject({
      technology: 'AcmeBus',
      detail: 'queue',
    });
  });

  it('says what was wrong with the rules file, naming it', () => {
    expect(rulesProblems(snapshot({ 'apps/a/package.json': '{}' }))).toEqual([]);
    expect(
      rulesProblems(
        snapshot({ '.mavisdraw/topology.yml': 'technologies:\n  - id: bus\n    kind: pipe\n' }),
      ),
    ).toEqual([
      '.mavisdraw/topology.yml: technologies[0] needs an id, a name and a kind (datastore, cache, queue or external)',
    ]);
    const [broken] = rulesProblems(snapshot({ '.mavisdraw/topology.yml': 'technologies: [' }));
    expect(broken).toMatch(/^\.mavisdraw\/topology\.yml isn't valid YAML/);
  });
});

describe('what the analyzer reads', () => {
  it('build files in every ecosystem, configuration — never a real .env', () => {
    for (const path of [
      'svc/requirements.txt',
      'svc/requirements-prod.txt',
      'svc/pom.xml',
      'svc/build.gradle.kts',
      'svc/Orders.csproj',
      'svc/.env.example',
      'k8s/orders.yaml',
      'deploy/base/kustomization.yaml',
      'svc/src/main/resources/application-prod.yml',
      '.mavisdraw/topology.yml',
      'charts/x/templates/d.yaml',
    ]) {
      expect(isManifest(path), path).toBe(true);
    }
    for (const path of [
      'svc/.env',
      '.env.local',
      'svc/src/index.yaml',
      'charts/x/crds/d.yaml',
    ]) {
      expect(isManifest(path), path).toBe(false);
    }
  });

  // Pull request checks parse files from untrusted branches: this catches parsing
  // that grows faster than the input (an alias bomb, a backtracking regex on a long
  // line), which would take seconds to minutes here. It runs in ~110 ms on a
  // developer machine; the limit leaves room for a busy CI runner.
  it('stays fast on hostile input', () => {
    const t0 = performance.now();
    analyzeRepo(
      snapshot({
        'k8s/bomb.yaml': `a: &a [x, x, x, x, x, x, x, x, x]\nb: &b [*a, *a, *a, *a, *a, *a, *a, *a]\nc: &c [*b, *b, *b, *b, *b, *b, *b, *b]\nd: [*c, *c, *c, *c, *c, *c, *c, *c]\n`,
        'svc/build.gradle': `implementation "${'a'.repeat(3900)}\n`.repeat(50),
        'svc/.env.example': `X=${'y'.repeat(1900)}\n`.repeat(100),
        'docker-compose.yml': `services:\n  api:\n    environment:\n${'      K: v\n'.repeat(5000)}`,
      }),
    );
    expect(performance.now() - t0).toBeLessThan(2000);
  });
});
