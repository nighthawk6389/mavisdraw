# How a repository becomes a map

**Map a repository** and **Check against the code** (and PR checks) build the same model of a
repository: its services and packages, and the databases, caches, topics, queues and outside
services each one uses, connected by what it does with them.

```
orders ──reads/writes──▶ orders (PostgreSQL database)
orders ──caches───────▶ Redis
orders ──publishes─────▶ order-placed (Kafka topic) ──consumed by──▶ billing
orders ──calls─────────▶ payments
```

Everything here is worked out from facts in the repository's files, the same way every time, so
a map can be checked against the code later and a pull request's change explained. No source code
is read.

## What is read

| Where                                                                                                                      | What it says                                                                                                                                                              |
| -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `package.json`, `requirements*.txt`, `pyproject.toml`, `go.mod`, `pom.xml`, `build.gradle(.kts)`, `Cargo.toml`, `*.csproj` | the services and packages, and the client libraries each one depends on (`kafkajs`, `github.com/jackc/pgx`, `org.springframework.kafka:spring-kafka`, `Confluent.Kafka`…) |
| `docker-compose*.yml`                                                                                                      | which services run, their images (`postgres:16`, `bitnami/kafka`), `depends_on`, and their environment                                                                    |
| Kubernetes manifests (YAML under `k8s/`, `kubernetes/`, `deploy/`, `manifests/`, `kustomize/`, `overlays/`, `base/`)       | Deployments, StatefulSets, Jobs and CronJobs, their `env` and `envFrom` ConfigMaps, and the Services that name them                                                       |
| `.env.example`, `.env.sample`, `.env.template`, `.env.dist`, `.env.defaults`                                               | settings a service expects; **never `.env` itself**, where secrets live                                                                                                   |
| Spring `application*.yml` / `application*.properties`                                                                      | `spring.datasource.url`, `spring.kafka.bootstrap-servers`… (with `${VAR:default}` defaults)                                                                               |
| `.mavisdraw/topology.yml`                                                                                                  | your own rules (below)                                                                                                                                                    |

From a service's settings:

- **A connection string** names the technology (`postgres://`, `amqp://`, `redis://`) and the
  database it opens: `postgres://db:5432/orders` is the `orders` PostgreSQL database. Two services
  opening the same database share one node.
- **A host** that is another service (`http://payments:8080`, a compose service or a Kubernetes
  Service name) is a call to it; a host that runs an image (`db` running `postgres:16`) is that
  technology.
- **A topic or queue setting** (`ORDERS_TOPIC=order-placed`, `INVOICE_QUEUE=invoices`) names a
  topic or queue. A setting with `PRODUCER`, `PUBLISH`, `OUT`, `SEND`… in its name is published
  to; `CONSUMER`, `SUBSCRIBE`, `LISTEN`, `IN`, `WORKER`… consumed. `ORDERS_CONSUMER_TOPIC` is
  consumed.
- **A library** alone (`ioredis`, with nothing more specific) says a service uses that
  technology.

The most specific thing found wins: a service that opens the `orders` database is drawn reading
and writing it, not merely "using PostgreSQL".

Setting values are only looked at for host, database and topic names. Each connection remembers
the file and setting it came from (`docker-compose.yml: DATABASE_URL`), never the value, so a
password in a connection string never reaches the map, its saved baseline or a PR comment.

## Built in

PostgreSQL, MySQL, MongoDB, SQLite, Elasticsearch, Cassandra, DynamoDB, S3 · Redis, Memcached ·
Kafka, RabbitMQ, SQS, SNS, NATS, Pulsar, BullMQ · Stripe, Anthropic, OpenAI, GitHub, SendGrid,
Twilio, Sentry, Supabase, Firebase — with their client libraries in npm, PyPI, Go, Maven, Cargo
and NuGet, their images, settings and URL schemes.

## Your own technology: `.mavisdraw/topology.yml`

Every company has its own: an in-house message bus, a platform team's database wrapper, a
service with no manifest MavisDraw reads. Describe them in `.mavisdraw/topology.yml` at the root
of the repository, in the same terms as the built-in rules:

```yaml
technologies:
  - id: acmebus # stable id; reuse a built-in id (kafka, postgres…) to replace it
    name: AcmeBus # what the map calls it
    kind: queue # datastore | cache | queue | external
    packages: # client libraries, any ecosystem; * matches anything
      - '@acme/bus-client'
      - 'com.acme.platform:bus-*'
    images: ['registry.acme.io/acmebus*']
    env: ['ACMEBUS_URL', '*_ACMEBUS_HOST']
    schemes: ['acmebus'] # acmebus://bus.internal
    topicEnv: ['*_ACMEBUS_TOPIC'] # values are topic names

  - id: ledger-db
    name: Ledger DB
    kind: datastore
    packages: ['@acme/ledger-client']

components: # services MavisDraw can't find on its own
  - path: legacy/ledger
    name: Ledger (mainframe bridge)
    kind: app # app | library

ignore: # paths left off the map
  - 'scripts/*'
  - 'tools/*'
```

With that, a service depending on `@acme/bus-client` with
`CHECKOUT_OUT_ACMEBUS_TOPIC=checkout.completed` in its `.env.example` is drawn publishing to the
`checkout.completed` AcmeBus queue.

Rules are declarations with `*` wildcards — no code and no regular expressions — because PR checks
read them from the pull request's branch. Rules that don't fit are skipped, and MavisDraw says
which (a warning when you map or check a repository). Limits: 200 technologies or components, 50
patterns each.

## What it can't see (yet)

- Topic and queue names that only appear in source code, not in settings.
- Calls through a service mesh or gateway with no host in the settings.
- Helm charts (templates aren't YAML until rendered); Terraform.

For those, teach it with `.mavisdraw/topology.yml`, or draw them on the map: drift checks only
ever propose changes for what they can see.
