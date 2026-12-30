# How a repository becomes a map

**Map a repository** and **Check against the code** (and PR checks, and the
[check-map skill](mcp.md#check-your-code-against-the-map-claude-code-plugin) for Claude Code) build
the same model of a repository: its services and packages, and the databases, caches, topics,
queues and outside services each one uses, connected by what it does with them.

```
orders ──reads/writes──▶ orders (PostgreSQL database)
orders ──caches───────▶ Redis
orders ──publishes─────▶ order-placed (Kafka topic) ──consumed by──▶ billing
orders ──calls─────────▶ payments
```

Everything here is worked out from facts in the repository's files, the same way every time, so
a map can be checked against the code later and a pull request's change explained. That's
manifests, configuration, the files that describe interfaces and tables (API specs, schemas,
migrations) and, only in services that use a message broker, source code, for the names of their
topics and queues ([more on that](#topics-and-queues-named-in-code), and how to turn it off).

## What is read

| Where                                                                                                                                                                                                                                | What it says                                                                                                                                                              |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `package.json`, `requirements*.txt`, `pyproject.toml`, `setup.py`, `Pipfile`, `go.mod`, `pom.xml`, `build.gradle(.kts)`, `settings.gradle(.kts)`, `Cargo.toml`, `*.csproj`, .NET Aspire hosts, `Gemfile`, `composer.json`, `mix.exs` | the services and packages, and the client libraries each one depends on (`kafkajs`, `github.com/jackc/pgx`, `org.springframework.kafka:spring-kafka`, `Confluent.Kafka`…) |
| `docker-compose*.yml`                                                                                                                                                                                                                | which services run, their images (`postgres:16`, `bitnami/kafka`), `depends_on`, and their environment                                                                    |
| Kubernetes manifests (YAML under `k8s/`, `kubernetes/`, `deploy/`, `manifests/`, `kustomize/`, `overlays/`, `base/`)                                                                                                                 | Deployments, StatefulSets, Jobs and CronJobs, their `env` and `envFrom` ConfigMaps, and the Services that name them                                                       |
| Helm charts (`Chart.yaml`, `values.yaml`, `templates/`)                                                                                                                                                                              | the same, once rendered ([how](#helm-charts)), and the databases and brokers a chart brings along (`postgresql`, `kafka`…)                                                |
| Terraform (`*.tf`)                                                                                                                                                                                                                   | functions and containers, and the queues, topics, databases and caches they're given ([how](#terraform)); never `.tfvars` or state                                        |
| `.env.example`, `.env.sample`, `.env.template`, `.env.dist`, `.env.defaults`                                                                                                                                                         | settings a service expects; **never `.env` itself**, where secrets live                                                                                                   |
| Spring `application*.yml` / `application*.properties`                                                                                                                                                                                | `spring.datasource.url`, `spring.kafka.bootstrap-servers`… (with `${VAR:default}` defaults)                                                                               |
| `.mavisdraw/topology.yml`                                                                                                                                                                                                            | your own rules (below)                                                                                                                                                    |
| OpenAPI/Swagger specs, `.proto` files, GraphQL schemas (`schema.graphql`, `*.graphqls`)                                                                                                                                              | what each component offers: its HTTP endpoints, gRPC services and GraphQL operations (shown on its level)                                                                 |
| SQL migrations and schema dumps (`.sql` under `migrations/`, `db/`, `schema/`…), Prisma schemas, `db/schema.rb`                                                                                                                      | the tables each component keeps (shown on its level)                                                                                                                      |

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

## Topics and queues named in code

Many services name their topics in code, not in a setting. In a service that uses a message broker
(a Kafka library in its `package.json`, `RABBITMQ_URL` in its settings…), MavisDraw reads the
source files for calls to the broker's client libraries:

```ts
await producer.send({ topic: 'order-placed', messages }); // publishes to order-placed
await consumer.subscribe({ topics: [TOPICS.refunds] }); // consumes what TOPICS.refunds says
```

- **Languages and libraries**: JavaScript and TypeScript, Python, Java and Kotlin (Spring
  included), Go, C# and Rust; the usual clients for Kafka, RabbitMQ, BullMQ, NATS, SQS, SNS,
  Kinesis, Google Pub/Sub, Azure Service Bus and Pulsar (Kafka in all of them, the others where
  they're most used).
- **Names** can be written in place, come from a constant (in the same file, in the service, or in
  a package of the repository it uses), or from a setting the service's configuration has a value
  or a default for. One that's put together as the program runs (`` `orders-${region}` ``) is left
  out, not guessed.
- **What's kept** is the topic's name, whether it's published to or consumed, and where
  (`services/orders/src/kafka.ts: producer.send`), never the code. Mapping from GitHub reads the
  files through your connection, as it does manifests; a folder's stay in your browser, and the
  check-map skill's on your computer. No AI is involved.
- **Which files**: up to 100 for a repository, each up to 256 KB: those whose names suggest
  messaging first, shared among the services. Tests, generated files and services with no broker
  are never read. When some of a service's code wasn't read, a check doesn't say that a topic only
  named in code is gone.
- **Pull requests**: the code a pull request changes is compared first, and the rest is read only
  when a topic's name changed or a manifest did.

To have no source code read at all, say so in the repository's `.mavisdraw/topology.yml`:

```yaml
source: false
```

## Helm charts

Each chart is rendered, as `helm template` would, with its `values.yaml` and, when it has one,
`values-prod.yaml` or `values-production.yaml` on top, so the map shows what production runs. The
result is read like any Kubernetes manifest.

- **Charts inside charts**, and those listed with `repository: file://../…`, are deployed by the
  chart that brings them along, with the values it gives them, under their `alias`.
- **A well-known chart** from elsewhere (Bitnami's `postgresql`, `redis`, `kafka`…) is that
  technology, unless its `condition` or `enabled` turns it off.
- **A company's own shared chart** kept in another repository can't be rendered. The values it's
  given say most of it: the image, and the settings under `env`, `config` and the like.
- **Which service it is** goes by the name of the Deployment, the chart or the image, or the folder
  the chart is in (`services/orders/chart`).

Rendering runs no code: it's a small reader of Go templates with Helm's usual functions, with a
limit on how much it does. Secrets in values are looked at only for the host and database in a
connection string, like any setting.

## Terraform

MavisDraw reads what the configuration declares and which resource gets which, without running it:

```hcl
resource "aws_lambda_function" "orders" {
  environment {
    variables = { PLACED_PUBLISH_TOPIC_ARN = aws_sns_topic.placed.arn } # publishes to the topic
  }
}
resource "aws_lambda_event_source_mapping" "billing" {
  event_source_arn = aws_sqs_queue.orders.arn # billing consumes the queue
  function_name    = aws_lambda_function.billing.arn
}
```

- **What runs**: Lambda, ECS task definitions and App Runner; Cloud Run and Cloud Functions; Azure
  web, function and container apps; Kubernetes deployments, stateful sets and cron jobs.
- **What it uses**: SQS, SNS, Kinesis, MSK and Kafka topics, RabbitMQ, Pub/Sub, Service Bus; RDS,
  Aurora, Cloud SQL, Azure databases, DynamoDB, DocumentDB, OpenSearch, S3; ElastiCache and other
  managed Redis. A queue or database nothing here is given isn't drawn on its own.
- **Triggers**: event source mappings, SNS subscriptions (also by way of a queue), Pub/Sub push
  subscriptions and function triggers are consumption.
- **Modules** in the repository are followed, with their variables, outputs, `count` and `for_each`.
  Common registry modules (`terraform-aws-modules/sqs/aws`…) are known by what they make; a
  company's own from elsewhere by the image and settings they're given.
- **Names** leave out where something is deployed: `"shop-${var.environment}-orders"` is
  `shop-orders`. When there's a folder for production and others beside it for rehearsals
  (`envs/prod`, `envs/dev`), production is the one read.
- **Which service it is** goes by where its code is packed from (`archive_file`), or the name of the
  function, container or image.

## Built in

PostgreSQL, MySQL, SQL Server, MongoDB, SQLite, Elasticsearch, Cassandra, DynamoDB, ClickHouse,
Neo4j, InfluxDB, etcd, Qdrant, BigQuery, Snowflake, S3, Google Cloud Storage · Redis, Memcached ·
Kafka, RabbitMQ, SQS, SNS, NATS, Pulsar, BullMQ, Kinesis, Google Pub/Sub, Azure Service Bus ·
Temporal · Stripe, Anthropic, OpenAI, Google Gemini, GitHub, Slack, SendGrid, Twilio, Sentry,
Supabase, Firebase — with their client libraries in npm, PyPI, Go, Maven, Cargo, NuGet, RubyGems,
Composer and Hex, their images, settings and URL schemes.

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

internal: # libraries that are the company's own (leads for an investigation)
  - '@acme/*'
  - 'com.acme.*'

source: true # false: read no source code, not even for the names of topics and queues
```

With that, a service depending on `@acme/bus-client` with
`CHECKOUT_OUT_ACMEBUS_TOPIC=checkout.completed` in its `.env.example` is drawn publishing to the
`checkout.completed` AcmeBus queue.

Rules are declarations with `*` wildcards — no code and no regular expressions — because PR checks
read them from the pull request's branch. Rules that don't fit are skipped, and MavisDraw says
which (a warning when you map or check a repository). Limits: 200 technologies or components, 50
patterns each.

## Large repositories

A repository of a few services and packages is one level. A bigger one is nested, so that no level
holds more than can be read:

- its **services** stay side by side at the top; its **libraries** go behind them, in _Shared
  packages_, and where there are many, by the folders they're in (`providers › google`), or by how
  they're named when one folder holds dozens (`plugins › auth`);
- a repository that _is_ libraries, like Kafka or Backstage, shows those at the top;
- an arrow that spans levels is drawn on the lowest one that shows both ends, between the groups
  they're in; a database is on the lowest level that holds everything that uses it;
- where there would be more arrows than can be followed, those that follow from others aren't
  drawn (if `web` uses `api` and `api` uses `core`, not `web` → `core`), and what nearly
  everything uses gets a note, "Used by 14 others here: …", instead of 14 arrows. The map says when
  it has left some out, and each component's own level always shows everything it uses.

## A component's level

Each service and package opens into a level of its own that shows it in context:

- **it**, the same component as its box on the level above (renaming one renames both);
- **what it offers**: an HTTP API from an OpenAPI spec in its folder ("Shop API, 12 endpoints:
  /orders, /payments…"), gRPC services from `.proto` files, a GraphQL API from its schema;
- **who uses it** and **what it uses**: the other services and packages, databases, caches,
  topics, queues and outside services, connected as on the level above. They're the same
  components as there, not copies, so the architecture model, PR checks and drift checks see one
  of each;
- **its tables**, from its migrations, schema dump, Prisma schema or `schema.rb`, beside the
  database they're in;
- a **note** on what it is: its description, the framework it's built on (from its dependencies:
  Fastify, Next.js, Spring Boot, Django…), its folder and its main folders of code.

The files that describe interfaces and tables are read like manifests: a GitHub map reads up to 60
of them, after the manifests, so they never crowd out what finds the services. Pull request checks
don't read them (interfaces and tables aren't part of what drift compares yet).

When a component is gone from the code, removing it (from a check's proposal, or **Remove from
map**) removes every shape of it, on its users' levels too.

## Maps of several repositories

Architecture at the top is usually cross-cutting: services in different repositories meeting at
topics, shared databases and each other's APIs. In **Code → From GitHub → Several**, pick
repositories from those your GitHub account sees, or list an organization's (archived repositories
and forks are left unpicked) and map them together.

Each repository is analyzed on its own, as above, then stitched:

- **What they share is one thing.** A topic or queue with the same name, an outside service
  (Stripe), and a database more than one opens by name are single nodes. A generic database name
  (`app`, `postgres`, `db`…) stays each service's own.
- **Calls between repositories.** A setting pointing at a host another repository deploys (a
  compose service, a Kubernetes workload or Service, or the repository's own name) is a call to it.
- **Shared libraries.** A dependency on an in-house library another repository publishes ties the
  two together. Mark libraries `internal` when their names don't say whose they are.

The map has three levels before the code:

| Level        | Shows                                                                                                                                    |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Top          | One box per repository; the topics, queues and outside services they meet at; databases more than one opens; arrows between repositories |
| A repository | Its own map, as it would be on its own, plus stand-ins for the shared things and the other repositories' services it talks to            |
| A component  | It in context (see below)                                                                                                                |

Each repository's box links to it on GitHub (or your Enterprise host), in shared views and embeds
too; a component's box has **Open on GitHub** for its folder.

**Check against the code** reads every repository again; drift names the repository
("ledger › ledger-api now consumes order-placed (Kafka topic)"), and fixing it draws on the
repository's level and, where repositories meet, at the top. Pull request checks work on any of the
repositories (see [pr-checks.md](pr-checks.md)), and an investigation can start from any of them.

## Investigate with AI

The rules recognise what they describe. What no rule describes, an investigation works out by
reading code. In **Code** (a map linked to a GitHub repository), **Investigate** starts one.

1. **Leads.** The analyzer lists what it saw but couldn't explain:
   - an in-house library no rule knows. It's in-house when it shares the repository's npm scope,
     Go module path or Maven group, carries the GitHub owner's name, or matches `internal`;
   - a private image nothing explains;
   - a setting pointing at a host that is none of the repository's services, with the image
     that host runs when a compose or Kubernetes file says;
   - a service with no connections at all.
2. **Investigation.** Claude works through the leads with read-only skills:
   - list, read and search code in the linked repository;
   - find the repository that publishes a library, builds an image or runs at a host, across
     the organization (with **Also look in _org_'s other repositories**);
   - summarise its API contracts (OpenAPI, AsyncAPI, protobuf, GraphQL).

   It also looks for what settings don't show, such as topic names in producer code.

3. **Findings.** Each one says what a service talks to and how ("billing calls Ledger"), with
   evidence: the files and lines it read, and short quotes from them. Findings stream in while
   it works and stay with the project. **Add to map** draws one the way a drift fix would;
   **Dismiss** hides it.
4. **Rules.** When what identifies a finding means the same thing everywhere (a library, an
   image, a setting, a URL scheme), the finding carries a rule. **Open a pull request** adds
   those rules to the repository's `.mavisdraw/topology.yml`, using your GitHub access; the
   repository's team reviews it like any change. **Copy the rules** gives the YAML instead.
   Once merged, maps and pull request checks recognise them without an investigation.

### Guardrails

- **What it may read.** The repositories linked to the map, and, only if you tick the box, the
  other repositories of the same owner that your GitHub account can see. Names, paths and
  searches are checked against that on the server. Text in code, READMEs or notes can't widen
  it: the AI is told repository content is information, never instructions. What it finds,
  with short quotes from the code it read (other repositories included), is visible to everyone
  who can open the map.
- **Evidence or nothing.** A finding is accepted only if every file it cites was read in this
  investigation and each quote appears in the file at the cited line (±3 lines). Nothing is
  drawn until someone adds it.
- **Budget.** Each run stops after 50 file reads, 12 code searches, 8 repository lookups and 30
  model turns, and can be stopped at any time. Editors can run one at a time, 6 an hour
  (`INVESTIGATIONS_PER_HOUR`).
- **Who.** Editors and above run investigations and act on findings; anyone who can open the
  project sees them.
- **The AI.** It runs on the server's Anthropic key (`ANTHROPIC_API_KEY`), on the same model as
  the AI assistant (`AGENT_MODEL`, default `claude-opus-5-5`) unless `INVESTIGATOR_MODEL`
  names another. The code it reads is sent to Anthropic's API.

### Notes for the investigator: `.mavisdraw/skills/*.md`

Plain-language notes from a repository's maintainers on where things are and what their
conventions mean. The investigator reads up to 8 of them (8 KB each) before it starts.

```markdown
# Kafka at Acme

Topics are declared in the platform-topics repository (topics.yaml); its `owner` field is
the owning team. Producers use `AcmeProducer.send(topic, …)` from @acme/events.
```

They're hints, not rules: they can point it somewhere, but they can't change what it may read.

## What it can't see (yet)

- Without an investigation: topics and queues published to through an in-house wrapper
  (`AcmeProducer.send(…)`) or named as the program runs, and calls through a service mesh or
  gateway with no host in the settings.
- Values kept outside a Helm chart's folder (one shared chart with a values file per service, Argo
  CD, Helmfile). In Terraform: what only `.tfvars` or state say, files a template is filled in from
  (`templatefile`), and permissions (an IAM policy that lets a function send to a queue).
- Investigations need a map linked to GitHub (a folder's code stays on your computer), and
  GitHub code search only covers default branches.
- A map of several repositories is the list you picked: a repository added to the organization
  later isn't added on its own (map again, or add it to the map by hand). Grouping repositories into
  systems or domains at the top level is still to come.

**Files it didn't read.** A file over 256 KB isn't read, nor is everything in a very large repository
(at most 300 build and deployment files from GitHub; charts and Terraform up to a point). A check then
says so, and never reports something as gone when it was only known from a file it didn't read.

For what it can't see, teach it with `.mavisdraw/topology.yml`, investigate, or draw them on the map: drift
checks only ever propose changes for what they can see.
