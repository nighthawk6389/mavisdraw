import { describe, it, expect } from 'vitest';
import {
  analyzeRepo,
  diffModels,
  messagingChanged,
  parseRules,
  sourcesToRead,
  withSources,
  type RepoModel,
} from '../repo';
import { channelsIn, isServiceSource, readSource } from '../repo/sources';

/** "publishes orders" for every topic or queue a file names, as the broker's code would. */
function said(
  path: string,
  text: string,
  settings: Record<string, string> = {},
  brokers = ['kafka', 'rabbitmq', 'nats', 'bullmq', 'sqs', 'sns', 'pubsub', 'servicebus'],
): string[] {
  const uses = channelsIn(
    [{ path, facts: readSource(path, text) }],
    new Map(Object.entries(settings)),
  );
  return uses
    .filter((u) => u.on.some((b) => brokers.includes(b)))
    .map((u) => `${u.on[0]}: ${u.how} ${u.name}`);
}

describe('topics and queues named in code', () => {
  it('KafkaJS and node-rdkafka', () => {
    const code = `
      await producer.send({
        topic: 'order-placed', // not 'old-orders'
        messages: [{ key: id, value: JSON.stringify({ topic: 'not-this' }) }],
      });
      await producer.sendBatch({ topicMessages: [{ topic: 'audit', messages }] });
      await consumer.subscribe({ topics: ['payment-taken', 'payment-failed'], fromBeginning: true });
      await consumer.subscribe({ topic: "refunds" });
      /* await producer.send({ topic: 'commented-out' }) */
      producer.produce('metrics', null, Buffer.from('x'));
      stream.consumer.subscribe(['raw-events']);
    `;
    expect(said('src/kafka.ts', code)).toEqual([
      'kafka: publishes order-placed',
      'kafka: publishes audit',
      'kafka: consumes payment-taken',
      'kafka: consumes payment-failed',
      'kafka: consumes refunds',
      'kafka: publishes metrics',
      'kafka: consumes raw-events',
    ]);
  });

  it('Python, with keyword and positional arguments', () => {
    const code = `
"""producer.send('from-a-docstring')"""
producer.send('orders', value=payload)  # producer.send('commented')
producer.produce(topic="invoices", value=b"x")
consumer = KafkaConsumer('orders', 'refunds', group_id='billing', bootstrap_servers=SERVERS)
consumer.subscribe(["returns"])
channel.basic_publish(exchange='', routing_key='emails', body=body)
channel.basic_publish(exchange="events", routing_key="order.created", body=body)
channel.basic_consume(queue='emails', on_message_callback=cb)
`;
    expect(said('app/messaging.py', code)).toEqual([
      'kafka: publishes orders',
      'kafka: publishes invoices',
      'kafka: consumes orders',
      'kafka: consumes refunds',
      'kafka: consumes returns',
      'rabbitmq: publishes emails',
      'rabbitmq: publishes events',
      'rabbitmq: consumes emails',
    ]);
  });

  it('Spring, in Java and Kotlin', () => {
    const code = `
      public class Orders {
        private static final String PLACED = "order-placed";
        @Value("\${app.topics.audit:audit-log}")
        private String auditTopic;

        @KafkaListener(topics = {"payment-taken", PLACED}, groupId = "orders")
        public void on(String event) {
          kafkaTemplate.send(auditTopic, event);
          producer.send(new ProducerRecord<>("shipments", key, event));
          rabbitTemplate.convertAndSend("exchange-a", "key", event);
        }
        @KafkaListener(topics = "\${app.topics.refunds}")
        public void refunds(String event) {}
        @RabbitListener(queues = "emails")
        public void mail(String m) {}
      }`;
    const settings = { APP_TOPICS_REFUNDS: 'refunds' };
    expect(said('src/main/java/Orders.java', code, settings)).toEqual([
      'kafka: consumes payment-taken',
      'kafka: consumes order-placed',
      'kafka: publishes audit-log',
      'kafka: publishes shipments',
      'rabbitmq: publishes exchange-a',
      'kafka: consumes refunds',
      'rabbitmq: consumes emails',
    ]);
    const kotlin = `
      const val ORDERS = "orders"
      @KafkaListener(topics = [ORDERS]) fun on(e: String) {}
      kafkaTemplate.send("receipts", e)`;
    expect(said('src/main/kotlin/A.kt', kotlin)).toEqual([
      'kafka: consumes orders',
      'kafka: publishes receipts',
    ]);
  });

  it('Go, C# and Rust', () => {
    const go = `
const ordersTopic = "orders"
var w = &kafka.Writer{Addr: kafka.TCP(addr), Topic: ordersTopic}
r := kafka.NewReader(kafka.ReaderConfig{
	Brokers: []string{addr},
	Topic:   "payments",
})
consumer.SubscribeTopics([]string{"refunds", "returns"}, nil)
nc.Subscribe("billing.>", handler)
err = ch.PublishWithContext(ctx, "", "emails", false, false, amqp.Publishing{Body: b})`;
    expect(said('cmd/main.go', go)).toEqual([
      'kafka: publishes orders',
      'kafka: consumes payments',
      'kafka: consumes refunds',
      'kafka: consumes returns',
      'nats: consumes billing.>',
      'rabbitmq: publishes emails',
    ]);
    const cs = `
      public static class Topics { public const string Orders = "orders"; }
      await producer.ProduceAsync(Topics.Orders, message);
      consumer.Subscribe("payments");
      await channel.BasicConsumeAsync(queue: "emails", autoAck: false, consumer: c);`;
    expect(said('Worker.cs', cs)).toEqual([
      'kafka: publishes orders',
      'kafka: consumes payments',
      'rabbitmq: consumes emails',
    ]);
    const rust = `
      let record = FutureRecord::to("orders").payload(&body);
      consumer.subscribe(&["payments"]).unwrap();`;
    expect(said('src/main.rs', rust)).toEqual([
      'kafka: publishes orders',
      'kafka: consumes payments',
    ]);
  });

  it('BullMQ, SQS, SNS, Pub/Sub and Service Bus', () => {
    const code = `
      const emails = new Queue('emails', { connection });
      new Worker<Job>('emails', async (job) => {});
      function Worker(name) {}
      await sqs.send(new SendMessageCommand({ QueueUrl: 'https://sqs.eu-west-1.amazonaws.com/123456789012/orders', MessageBody: b }));
      await sns.send(new PublishCommand({ TopicArn: process.env.ALERTS_ARN ?? 'arn:aws:sns:eu-west-1:123456789012:alerts', Message: m }));
      await pubsub.topic('signups').publishMessage({ data });
      const sender = client.createSender('invoices');
    `;
    expect(said('src/jobs.ts', code)).toEqual([
      'bullmq: publishes emails',
      'bullmq: consumes emails',
      'sqs: publishes orders',
      'sns: publishes alerts',
      'pubsub: publishes signups',
      'servicebus: publishes invoices',
    ]);
  });

  it('Pulsar and Kinesis', () => {
    const code = `
      client.createProducer({ topic: 'persistent://public/default/orders' });
      client.subscribe({ topic: 'refunds', subscription: 'billing' });
      kinesis.send(new PutRecordCommand({ StreamName: 'clicks', Data: d }));`;
    expect(said('src/a.ts', code, {}, ['pulsar', 'kinesis'])).toEqual([
      'pulsar: publishes orders',
      'pulsar: consumes refunds',
      'kinesis: publishes clicks',
    ]);
  });

  it('looks names up in constants and settings, and leaves out what it can’t tell', () => {
    const topics = readSource(
      'src/topics.ts',
      `export const TOPICS = { orderPlaced: 'order-placed', refunds: process.env.REFUNDS_TOPIC } as const;
       export enum Queue { Mail = 'mail' }
       export const SHARED_TOPIC = 'one';`,
    );
    const other = readSource('src/other.ts', `export const SHARED_TOPIC = 'two';`);
    const use = readSource(
      'src/use.ts',
      `producer.send({ topic: TOPICS.orderPlaced, messages });
       producer.send({ topic: TOPICS.refunds, messages });
       producer.send({ topic: this.config.get<string>('AUDIT_TOPIC'), messages });
       producer.send({ topic: SHARED_TOPIC, messages });
       producer.send({ topic, messages });
       producer.send({ topic: \`orders-\${region}\`, messages });
       producer.send({ topic: 'orders.' + region, messages });
       producer.send({ topic: pick('a', 'b'), messages });`,
    );
    const uses = channelsIn(
      [
        { path: 'src/topics.ts', facts: topics },
        { path: 'src/other.ts', facts: other },
        { path: 'src/use.ts', facts: use },
      ],
      new Map([
        ['REFUNDS_TOPIC', 'refunds'],
        ['AUDIT_TOPIC', 'audit'],
      ]),
    );
    expect(uses.map((u) => u.name)).toEqual(['order-placed', 'refunds', 'audit']);
  });

  it('reads code, not tests or generated files', () => {
    for (const f of ['src/a.ts', 'src/Main.java', 'cmd/x.go', 'app/worker.py'])
      expect(isServiceSource(f)).toBe(true);
    for (const f of [
      'src/a.test.ts',
      'src/__tests__/a.ts',
      'src/test/java/A.java',
      'x_test.go',
      'tests/test_a.py',
      'OrdersTest.java',
      'types.d.ts',
      'dist/x.min.js',
      'README.md',
    ])
      expect(isServiceSource(f)).toBe(false);
  });

  it('stays quick on code meant to be slow', () => {
    const n = 250_000;
    const hostile = [
      '('.repeat(n),
      'send('.repeat(n / 5),
      'producer.send({topic:'.repeat(n / 21),
      `producer.send(${'{a:'.repeat(n / 3)}`,
      '"'.repeat(n),
      '/*'.repeat(n / 2),
      'const A = '.repeat(n / 10),
      'const a: '.repeat(n / 9),
      'class A {'.repeat(n / 9),
      `${'final '.repeat(n / 6)}x`,
      ' '.repeat(n),
      `new ${' '.repeat(n)}Queue('a')`,
      '\n'.repeat(n),
      `x${'<'.repeat(n / 2)}${'>'.repeat(n / 2)}send(`,
      '@Value("a") '.repeat(n / 12),
      'a.'.repeat(n / 2),
      'enum A '.repeat(n / 7),
    ];
    // (Its own time, not what it waits for others on a busy machine)
    const spent = () => {
      const { user, system } = process.cpuUsage();
      return (user + system) / 1000;
    };
    for (const text of hostile) {
      for (const f of ['a.ts', 'A.java', 'a.go', 'a.py']) {
        const from = spent();
        channelsIn([{ path: f, facts: readSource(f, text) }], new Map());
        expect(spent() - from, `${f}: ${text.slice(0, 20)}`).toBeLessThan(1500);
      }
    }
    // (Each has its own limit; all 68 together can pass the usual 5 s on a busy machine)
  }, 60_000);
});

const pkg = (name: string, deps: Record<string, string> = {}) =>
  JSON.stringify({ name, dependencies: deps });

const SHOP: Record<string, string> = {
  'package.json': JSON.stringify({ name: 'shop', workspaces: ['services/*', 'packages/*'] }),
  'services/orders/package.json': pkg('orders', { kafkajs: '^2', '@shop/events': '*' }),
  'services/orders/src/kafka.ts': `import { TOPICS } from '@shop/events';
    producer.send({ topic: TOPICS.placed, messages });`,
  'services/billing/package.json': pkg('billing', { kafkajs: '^2' }),
  'services/billing/src/index.ts': `consumer.subscribe({ topic: 'order-placed' });`,
  'services/site/package.json': pkg('site', { react: '^19' }),
  'services/site/src/index.ts': `producer.send({ topic: 'not-a-broker-user', messages });`,
  'packages/events/package.json': pkg('@shop/events'),
  'packages/events/src/topics.ts': `export const TOPICS = { placed: 'order-placed' };`,
  'packages/events/src/index.ts': `export * from './topics';`,
};

const snapshotOf = (files: Record<string, string | undefined>) => ({
  name: 'shop',
  files: Object.keys(files),
  read: (p: string) => files[p],
});
const usesOf = (model: RepoModel, name: string) =>
  model.components
    .find((c) => c.name === name)!
    .links!.filter((l) => l.to.includes('kafka'))
    .map((l) => `${l.how} ${l.to} (${l.evidence.join('; ')})`);

describe('a repository’s map, from its code', () => {
  it('joins services by the topics their code names', () => {
    const model = analyzeRepo(snapshotOf(SHOP));
    expect(usesOf(model, 'orders')).toEqual([
      'publishes kafka/order-placed (services/orders/src/kafka.ts: producer.send)',
    ]);
    expect(usesOf(model, 'billing')).toEqual([
      'consumes kafka/order-placed (services/billing/src/index.ts: consumer.subscribe)',
    ]);
    expect(model.resources.find((r) => r.id === 'kafka/order-placed')).toMatchObject({
      detail: 'topic',
      technology: 'Kafka',
    });
    expect(model.components.some((c) => c.unread)).toBe(false);
  });

  it('reads only the code of services that use a broker, and what names their topics', async () => {
    const manifestsOnly = {
      ...snapshotOf(SHOP),
      read: (p: string) => (p.endsWith('.json') ? SHOP[p] : undefined),
    };
    const wanted = sourcesToRead(manifestsOnly);
    expect(wanted.sort()).toEqual([
      'packages/events/src/topics.ts',
      'services/billing/src/index.ts',
      'services/orders/src/kafka.ts',
    ]);
    const full = await withSources(
      manifestsOnly,
      async (paths) => new Map(paths.map((p) => [p, SHOP[p]])),
    );
    expect(analyzeRepo(full)).toEqual(analyzeRepo(snapshotOf(SHOP)));
  });

  it('reads none when the repository says so', () => {
    const files = { ...SHOP, '.mavisdraw/topology.yml': 'source: false\n' };
    expect(sourcesToRead(snapshotOf(files))).toEqual([]);
    const model = analyzeRepo(snapshotOf(files));
    expect(usesOf(model, 'orders')).toEqual([expect.stringMatching(/^uses kafka /)]);
    expect(parseRules('source: maybe').problems).toEqual(['source is either true or false']);
  });

  it('never says a topic is gone, or its broker new, because the code wasn’t read', () => {
    const before = analyzeRepo(snapshotOf(SHOP));
    const unread = analyzeRepo(snapshotOf({ ...SHOP, 'services/orders/src/kafka.ts': undefined }));
    expect(unread.components.find((c) => c.name === 'orders')!.unread).toBe(true);
    expect(diffModels(before, unread)).toEqual([]);
    // Read, and no longer there: gone
    const gone = analyzeRepo(snapshotOf({ ...SHOP, 'services/orders/src/kafka.ts': '' }));
    expect(diffModels(before, gone).map((c) => c.kind)).toContain('resource-removed');
  });

  it('shares what it can read among the services, likeliest files first', () => {
    const files: Record<string, string> = { ...SHOP };
    for (let i = 0; i < 300; i++) files[`services/orders/src/page${i}.ts`] = '';
    const wanted = sourcesToRead(snapshotOf(files));
    expect(wanted).toHaveLength(100);
    expect(wanted).toContain('services/orders/src/kafka.ts');
    expect(wanted).toContain('services/billing/src/index.ts');
    const extra = 'services/orders/src/page299.ts';
    expect(wanted).not.toContain(extra);
    expect(
      sourcesToRead({ ...snapshotOf(files), alsoRead: [extra, 'services/site/src/index.ts'] }),
    ).toEqual([...wanted, extra]);
  });

  it('knows a change to a topic from any other', () => {
    const before = `producer.send({ topic: 'orders', messages });\nconst VERSION = '1';`;
    const f = 'src/send.ts';
    expect(messagingChanged(f, before, before.replace("'1'", "'2'"))).toBe(false);
    expect(messagingChanged(f, before, before.replace('orders', 'sales'))).toBe(true);
    const named = `const SALES = 'sales';\nproducer.send({ topic: SALES, messages });`;
    expect(messagingChanged(f, named, named.replace("'sales'", "'deals'"))).toBe(true);
    expect(messagingChanged('src/topics.ts', `const A = 'a';`, `const A = 'b';`)).toBe(true);
  });
});
