/** A small repository for the ferry system the pictures show, and a pull request to it. */

const node = (name: string, dependencies: Record<string, string> = {}) =>
  JSON.stringify({ name, dependencies }, null, 2);

const service = (name: string, env: string[]) =>
  `  ${name}:\n    build: ./services/${name}\n    environment:\n${env.map((e) => `      ${e}`).join('\n')}\n`;

const compose = (services: string[]) => `services:
${services.join('')}  db:
    image: postgres:16
  cache:
    image: redis:7
  kafka:
    image: bitnami/kafka:3.7
`;

const bookings = [
  'DATABASE_URL: postgres://app@db:5432/bookings',
  'REDIS_URL: redis://cache:6379',
  'KAFKA_BROKERS: kafka:9092',
  'BOOKINGS_PRODUCER_TOPIC: booking.confirmed',
  'PAYMENTS_URL: http://payments:8080',
];
const services = [
  service('gateway', ['SAILINGS_URL: http://sailings:8080', 'BOOKINGS_URL: http://bookings:8080']),
  service('sailings', ['DATABASE_URL: postgres://app@db:5432/sailings']),
  service('bookings', bookings),
  service('payments', ['PORT: 8080']),
  service('notifications', [
    'KAFKA_BROKERS: kafka:9092',
    'NOTIFICATIONS_CONSUMER_TOPIC: booking.confirmed',
  ]),
];

const go = (name: string, uses: string[] = []) =>
  `module ferries.example/${name}\n\ngo 1.23\n\nrequire (\n${uses.map((u) => `\t${u}`).join('\n')}\n)\n`;
const PGX = 'github.com/jackc/pgx/v5 v5.6.0';
const REDIS = 'github.com/redis/go-redis/v9 v9.5.1';
const KAFKA = 'github.com/segmentio/kafka-go v0.4.47';
const MAIN = 'package main\n\nfunc main() {}\n';

export const before: Record<string, string> = {
  'README.md': '# Ferry tickets\n',
  'docker-compose.yml': compose(services),
  'services/gateway/package.json': node('gateway', { fastify: '^5.0.0' }),
  'services/gateway/src/index.ts':
    "import fastify from 'fastify';\nexport const app = fastify();\n",
  'services/sailings/go.mod': go('sailings', [PGX]),
  'services/sailings/main.go': MAIN,
  'services/bookings/go.mod': go('bookings', [PGX, REDIS, KAFKA]),
  'services/bookings/main.go': MAIN,
  'services/payments/package.json': node('payments', { stripe: '^17.0.0' }),
  'services/payments/src/index.ts':
    "import Stripe from 'stripe';\nexport const card = new Stripe('');\n",
  'services/notifications/package.json': node('notifications', { kafkajs: '^2.2.4' }),
  'services/notifications/src/index.ts': 'export const send = () => {};\n',
};

/** The pull request: the crew hears when a sailing is cancelled. */
export const after: Record<string, string> = {
  ...before,
  'docker-compose.yml': compose([
    ...services,
    service('crew-alerts', [
      'KAFKA_BROKERS: kafka:9092',
      'CREW_ALERTS_CONSUMER_TOPIC: sailing.cancelled',
    ]),
  ]).replace(
    'DATABASE_URL: postgres://app@db:5432/sailings\n',
    'DATABASE_URL: postgres://app@db:5432/sailings\n      KAFKA_BROKERS: kafka:9092\n      SAILINGS_PRODUCER_TOPIC: sailing.cancelled\n',
  ),
  'services/sailings/go.mod': go('sailings', [PGX, KAFKA]),
  'services/crew-alerts/go.mod': go('crew-alerts', [KAFKA]),
  'services/crew-alerts/main.go': MAIN,
};
