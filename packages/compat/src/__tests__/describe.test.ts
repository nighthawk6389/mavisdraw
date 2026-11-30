import { describe, it, expect } from 'vitest';
import { apisIn, frameworkOf, isSchemaFile, tablesIn } from '../repo/describe';

describe('files that describe interfaces and tables', () => {
  it.each([
    'apps/api/openapi.yaml',
    'apps/api/openapi.json',
    'docs-api/swagger.yml',
    'apps/api/orders.openapi.yaml',
    'proto/orders/v1/orders.proto',
    'apps/api/schema.graphql',
    'apps/api/src/graph/orders.graphqls',
    'apps/api/migrations/0001_init.sql',
    'apps/api/db/migrate/20240101_orders.sql',
    'apps/api/schema.sql',
    'apps/api/prisma/schema.prisma',
    'apps/web/db/schema.rb',
  ])('reads %s', (path) => {
    expect(isSchemaFile(path)).toBe(true);
  });

  it.each([
    'apps/api/src/routes/orders.ts',
    'apps/web/src/queries/orders.graphql',
    'scripts/cleanup.sql',
    'apps/api/package.json',
    'apps/api/.env',
  ])('not %s', (path) => {
    expect(isSchemaFile(path)).toBe(false);
  });
});

describe('interfaces', () => {
  it('an OpenAPI spec: its title and operations, in YAML or JSON', () => {
    const yaml = `openapi: 3.0.0
info: { title: Orders API, version: 1.0.0 }
paths:
  /orders:
    get: { summary: list }
    post: { summary: create }
  /orders/{id}:
    get: { summary: one }
    parameters: []
  /payments:
    post: {}
`;
    expect(apisIn('apps/api/openapi.yaml', yaml)).toEqual([
      {
        kind: 'http',
        name: 'Orders API',
        operations: ['GET /orders', 'POST /orders', 'GET /orders/{id}', 'POST /payments'],
        count: 4,
        source: 'apps/api/openapi.yaml',
      },
    ]);
    const json = JSON.stringify({ swagger: '2.0', info: {}, paths: { '/health': { get: {} } } });
    expect(apisIn('swagger.json', json)[0]).toMatchObject({
      name: 'HTTP API',
      operations: ['GET /health'],
    });
    // Not a spec, or not readable
    expect(apisIn('openapi.yaml', 'name: something else')).toEqual([]);
    expect(apisIn('openapi.yaml', 'paths: [unclosed')).toEqual([]);
  });

  it('gRPC services and their calls, comments aside', () => {
    const proto = `syntax = "proto3";
// service Ignored { rpc Nope (A) returns (B); }
service OrderService {
  rpc CreateOrder (CreateOrderRequest) returns (Order);
  rpc GetOrder (GetOrderRequest) returns (Order) { option (google.api.http) = { get: "/v1/orders/{id}" }; }
  /* rpc Hidden (A) returns (B); */
}
service Health { rpc Check (A) returns (B); }`;
    expect(apisIn('proto/orders.proto', proto).map((a) => [a.name, a.operations])).toEqual([
      ['OrderService', ['CreateOrder', 'GetOrder']],
      ['Health', ['Check']],
    ]);
  });

  it('a GraphQL schema: its queries, mutations and subscriptions', () => {
    const schema = `
"""The root"""
type Query {
  orders(first: Int): [Order!]!
  order(id: ID!): Order
}
type Order { id: ID! }
extend type Query { me: User }
type Mutation {
  # a comment
  createOrder(input: OrderInput!): Order
}`;
    expect(apisIn('schema.graphql', schema)[0]).toMatchObject({
      kind: 'graphql',
      operations: ['query orders', 'query order', 'query me', 'mutation createOrder'],
      count: 4,
    });
  });

  it('keeps the first operations, and counts them all', () => {
    const paths = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`/r${i}`, { get: {} }]));
    const [api] = apisIn('openapi.json', JSON.stringify({ openapi: '3.1.0', paths }));
    expect(api.operations).toHaveLength(40);
    expect(api.count).toBe(60);
  });
});

describe('tables', () => {
  it('follows SQL migrations in order: created, dropped, renamed', () => {
    expect(
      tablesIn([
        {
          path: 'db/migrations/0002_more.sql',
          text: `CREATE TABLE IF NOT EXISTS "public"."payments" (id int);
                 DROP TABLE carts;
                 ALTER TABLE orders RENAME TO purchases;
                 -- CREATE TABLE commented_out (id int);
                 CREATE TEMPORARY TABLE scratch (id int);`,
        },
        {
          path: 'db/migrations/0001_init.sql',
          text: 'create table orders (id int);\ncreate table `carts` (id int);',
        },
        { path: 'db/migrations/0010_last.sql', text: 'CREATE TABLE [refunds] (id int);' },
      ]),
    ).toEqual(['payments', 'purchases', 'refunds']);
  });

  it('reads Prisma models (by the table they map to) and schema.rb', () => {
    expect(
      tablesIn([
        {
          path: 'prisma/schema.prisma',
          text: `model Order {\n  id Int @id\n  @@map("orders")\n}\nmodel Customer {\n  id Int @id\n}`,
        },
        { path: 'db/schema.rb', text: 'create_table "invoices", force: :cascade do |t|\nend' },
      ]),
    ).toEqual(['customer', 'invoices', 'orders']);
  });
});

describe('the framework a component is built on', () => {
  it.each([
    [['react', 'next', 'zod'], 'Next.js'],
    [['express', 'pg'], 'Express'],
    [['fastify', 'react'], 'Fastify'],
    [['react', 'vite'], 'React'],
    [['Django', 'celery'], 'Django'],
    [['github.com/labstack/echo/v4'], 'Echo'],
    [['org.springframework.boot:spring-boot-starter-web'], 'Spring Boot'],
    [['Microsoft.AspNetCore.App'], 'ASP.NET Core'],
    [['lodash'], null],
  ])('%j → %s', (deps, expected) => {
    expect(frameworkOf(deps)).toBe(expected);
  });
});
