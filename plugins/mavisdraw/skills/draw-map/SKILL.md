---
name: draw-map
description: Draw an architecture map for MavisDraw from scratch, laid out cleanly, with the right shape for each part (a topic for Kafka, a gateway for an API gateway, a database, a cache, an outside system…), and put it in MavisDraw (a new map) or propose it as changes to the existing map for review. Use when asked to draw, create, sketch, diagram, redraw or update a system's architecture, a system design, a service map or a data flow for MavisDraw, from a description, a conversation or a codebase.
allowed-tools: Bash(node ${CLAUDE_SKILL_DIR}/scripts/build.mjs *)
---

# Draw an architecture map for MavisDraw

You write the map as MavisDraw's Markdown: what the parts are and how they connect, no positions.
The script lays it out the way MavisDraw does (in layers, right-angled connectors kept from
crossing, each part drawn as its pattern in its colours) and writes the `.mavisdraw` file. It also
reports what will read badly, so you can fix the map before anyone opens it.

How good the map looks depends far more on **what you put in it** than on the layout. Follow the
rules in step 3: they are what keeps a map from turning into spaghetti.

## 1. Find out what to draw

From the person's description, the conversation or the code (manifests, compose files, Kubernetes
manifests, env examples, the services' entry points). Note the people who use it, the parts it is
made of, what each part stores, the messages they exchange, and the outside systems they call. If
something important is unclear (does the order service call billing directly, or through a topic?),
ask rather than guess.

## 2. Pick the right shape for each part

| What it is | Write |
|---|---|
| A person: customer, operator, admin | `[rectangle] "Customer" (pattern: person)` |
| A browser app or SPA | `[rectangle] "Web App" (pattern: web-client)` |
| A mobile app | `[rectangle] "iOS App" (pattern: mobile-client)` |
| An API gateway, BFF, ingress or edge proxy | `[rectangle] "API Gateway" (pattern: gateway)` |
| A service, worker or other deployable | `[rectangle] "Orders Service"` (a `[portal]` if it gets its own level) |
| A serverless function (Lambda, Cloud Function) | `[rectangle] "Resize Image" (pattern: function)` |
| A cron or scheduled job | `[rectangle] "Nightly Billing" (pattern: scheduled-job)` |
| A Kafka, Kinesis, Pub/Sub or SNS topic; an EventBridge event | `[rectangle] "orders.created" (pattern: topic)` |
| A log kept to replay (Kafka as an event store, event sourcing) | `[rectangle] "Order Events" (pattern: event-log)` |
| A message bus or ESB carrying many kinds of message | `[rectangle] "Service Bus" (pattern: message-bus)` |
| A queue (SQS, RabbitMQ queue, Celery, BullMQ, Sidekiq) | `[queue] "Email Jobs"` |
| A dead-letter queue | `[rectangle] "Payments DLQ" (pattern: dead-letter)` |
| A database (Postgres, MySQL, MongoDB, DynamoDB, Cassandra) | `[cylinder] "Orders DB"` |
| A cache (Redis, Memcached) | `[rectangle] "Session Cache" (pattern: cache)` |
| Object or blob storage (S3, GCS, Azure Blob) | `[rectangle] "Uploads Bucket" (pattern: object-store)` |
| A search index (Elasticsearch, OpenSearch, Algolia) | `[rectangle] "Product Search" (pattern: search-index)` |
| A data warehouse (Snowflake, BigQuery, Redshift) | `[rectangle] "Analytics Warehouse" (pattern: warehouse)` |
| Someone else's system (Stripe, Twilio, Auth0, Salesforce, a partner API) | `[rectangle] "Stripe" (pattern: external-system)` |
| A decision in a flow (not in architecture maps) | `[diamond] "Paid?"` |
| Facts that aren't a flow: who owns what, ports, environments, a legend | `[table] "Service · Owner"` with a Markdown table indented under it (only when asked for, or it says something the shapes can't). Colour only what means something: `- style row "Search": fill: light red` under its rows |
| Things sorted by two questions (a board, who runs what where) | a `[table]` with the shapes in its cells: under its rows, `- in "Payments", "Doing": "Refunds"` (row, column, shapes defined on that level) |
| A database schema (an ER diagram) | a `[table] "Orders"` per entity with its fields as rows, joined at them (see "Data models" below), or to a row of its own table |
| The start or end of a flow; its documents and inputs | `[rectangle] "Start" (pattern: pill)`, `document`, `parallelogram` |
| A few words that aren't a part of it (an assumption, where traffic comes from) | `[text] "EU only for now"`: no box, and a connector can join it (sparingly) |

For detailed messaging flows there are also `router`, `splitter`, `aggregator`, `translator`,
`filter` and `message` (an enterprise integration pattern each). A `[rectangle]` can carry an icon
as well: `(icon: credit-card)`. Icon ids include `server`, `database`, `cloud`, `shield`, `lock`,
`user`, `users`, `smartphone`, `monitor`, `mail`, `zap`, `globe`, `key`, `credit-card`, `bell`,
`search`, `bot`, `shopping-cart`, `webhook`, `workflow`, `inbox`, `send`, `chart-column`,
`calendar-clock`, `fingerprint` and `cog`. Patterns already say what they are, so most don't need one.

## 3. Keep it readable

- **At most about 10 shapes per level.** The top level shows the people, the system's major parts,
  the outside systems and the stores everything shares. Put each major part's insides on its own
  level: `[portal] "Checkout" → drills into "Checkout"` with a `## Checkout` section further down.
  A deeper level can repeat a shape from the level above when the detail needs it (the gateway
  calling into this part, say). Keep names unique across the whole file.
- **Draw how requests and data flow, not every dependency.** Leave out logging, metrics, config,
  feature flags and shared libraries unless the map is about them. Don't wire an entry point or a
  framework to every module: if something touches everything, it is not worth a connector.
- **Messages go through their topic or queue:** `"Orders" --> "orders.created"` and
  `"orders.created" --> "Billing"`, never `"Orders" --> "Billing"` as well.
- **One connector per pair and direction,** with a short label (1 to 3 words: the protocol, the
  topic, the call): `-->[gRPC]`, `-->[publishes]`, `-->[SQL]`. Don't label every connector; label
  the ones where the label says something.
- **Data models say how many of each**, as Mermaid does: one customer to zero or many orders is
  `"Customers" › "id" ||--o{ "Orders" › "customer_id"`. An end is `||` (one), `o|` (zero or one),
  `o{` (zero or many) or `|{` (one or many).
- **Few databases per level.** A database shared by many services pulls lines across the whole
  map. If each service owns its tables, draw each its own `[cylinder]` beside it.
- **Flow one way.** People and clients come first, then gateways, services, messaging and stores.
  Replies don't need their own connector.

## 4. Write the Markdown

Write it to a file named after the system (`checkout.md`) where the person wants it, the
repository's `docs/` folder if there is one. The format:

```markdown
# Architecture: Checkout

### Elements

- [rectangle] "Shopper" (pattern: person)
- [rectangle] "Storefront" (pattern: web-client)
- [rectangle] "API Gateway" (pattern: gateway)
- [portal] "Orders" → drills into "Orders"
- [rectangle] "Payments"
- [rectangle] "order.placed" (pattern: topic)
- [rectangle] "Notifications"
- [cylinder] "Payments DB"
- [rectangle] "Stripe" (pattern: external-system)

### Connections

- "Shopper" --> "Storefront"
- "Storefront" -->[HTTPS] "API Gateway"
- "API Gateway" -->[REST] "Orders"
- "Orders" -->[publishes] "order.placed"
- "order.placed" --> "Payments"
- "order.placed" --> "Notifications"
- "Payments" -->[SQL] "Payments DB"
- "Payments" -->[charges] "Stripe"

## Orders

### Elements

- [rectangle] "Orders API"
- [queue] "Fulfilment Jobs"
- [rectangle] "Fulfilment Worker"
- [cylinder] "Orders DB"
- [rectangle] "Order Cache" (pattern: cache)

### Connections

- "Orders API" -->[SQL] "Orders DB"
- "Orders API" --> "Order Cache"
- "Orders API" -->[enqueues] "Fulfilment Jobs"
- "Fulfilment Jobs" --> "Fulfilment Worker"
- "Fulfilment Worker" --> "Orders DB"
```

When you know the page people need for a component (a runbook, a dashboard, its API reference), put
it on an indented line under it: `  - link: https://…`. Only addresses you were given or found in the
code: never guess one. `  - link: "Payments"` goes to another diagram of the map, and
`  - link: "Payments" › "Ledger"` to a shape on it. A connection takes one too, under its line (the API
contract it's for, say).

A box can say more under its name, one indented line each: `  - text: • takes payments` for a list
(`   • ` for an item inside another, `1. ` for a numbered one). Keep it to two or three short lines; the
name in quotes stays the name alone, and connections use that.

Names, those lines and connection labels take `**bold**`, `*italic*`, `` `code` `` and
`[links](https://…)`, and `<br>` breaks a line: `"Orders API<br>*(Java 21)*"`. (A portal's name is on
one line, with no links in it.) Use them sparingly (code for a name out of the code, say). Connections name a shape plainly, without them: `"Orders API (Java 21)"`.

The full syntax, including GitHub links on portals, is in MavisDraw's `docs/llm-markdown-syntax.md`.

## 5. Build it and read the report

```sh
node ${CLAUDE_SKILL_DIR}/scripts/build.mjs checkout.md
```

It needs Node 18 or later. It writes `checkout.mavisdraw` next to the Markdown (or wherever
`--out` says), then reports each level: shapes, connectors, the connectors that cross, hubs and
shapes nothing connects to, plus any problem in the Markdown (an unknown pattern, a name defined
twice, a connection to a name that doesn't exist: those come out wrong or are dropped).

The script lays each level out left to right (data moves across a system), unless top to bottom
crosses fewer connectors.
`--direction TB` or `--direction LR` forces one: TB for a hierarchy that reads top down, say.

Then fix the map and build it again, until:

- there are **no problems**;
- **no level has more than 2 crossings.** For each crossing, ask whether both connectors are needed
  (step 3), whether a message should go through its topic, and whether part of the level belongs on
  its own;
- no level is **crowded** (more than 12 shapes): move a group behind a portal;
- no shape is a **hub** (more than 6 connectors) unless it really is one (a gateway, a topic);
- every **unconnected** shape is meant to stand alone.

Don't change the layout by hand in the file. Change what's in the map.

## 6. Put it in MavisDraw

If the MavisDraw MCP server is connected (its tools include `list_projects`, `create_map` and
`propose_map`), put the map there; otherwise hand over the file (step 7).

First, find out whether this system has a map already: `list_projects` shows each project's name
and the repository it was made from. **Never create a second map of a system that has one**: propose
changes to it instead.

### A new map

Ask the person what to call it (and which workspace, if they have several) before creating it, then
call `create_map` with the name and the Markdown file's contents. MavisDraw lays it out the same way
the script does and creates a project the person owns. Give them the link it returns, and pass on
anything it says came out wrong.

### Changes to an existing map

1. `read_architecture` for the project (or `diagram` for one part of it). The Markdown it returns is
   the map as it is: **keep its names exactly as written**, since they are how MavisDraw knows which
   shape is which.
2. Change that Markdown into the map as it should be, following steps 2 and 3: add shapes (with
   their type and pattern) and connections, take away what's gone, give a box that is really a
   Kafka topic its `(pattern: topic)`. Leave alone what you aren't changing.
3. Save it next to the code as before and build it (step 5) to see how it will read, if you
   changed more than a few things.
4. Call `propose_map` with the project, a one or two sentence `description` of what changed and why
   (reviewers read it), and the edited Markdown (with `diagram` if you read one part). It works out
   the differences on each diagram and files one proposal per diagram that changes: shapes to add,
   remove, rename or draw as something else, connections, links, and tables (rows, columns, cells and
   the shapes in them, and how it looks: only what's different changes, so its connections and the
   colours you don't mention stay). A new `[portal]` goes in with everything in its `##` section,
   links to the rest of the map included, and a box you made a `[portal]` keeps its connections.
   **List what you renamed in `renamed`** (`[{component: "Payments", to: "Payment Service"}]`), so
   it isn't taken for a removal and an addition; without it MavisDraw works out what it can and
   says which it took for renames.
5. Tell the person what you proposed and where: proposals wait in MavisDraw (**Proposals** in the
   editor) until someone who can edit the map applies or dismisses them. Pass on its notes: a
   rename it worked out itself, or something a proposal can't change (free text), or one to
   apply before another (a link to what that one adds).

## 7. Hand it over

Tell the person where the `.mavisdraw` file is and what is on each level. In MavisDraw, **Import**
(Ctrl/⌘+O) opens it: choose the file, or paste its contents. Pasting it onto the canvas works too.
The Markdown imports as well, laid out the same way, so keep it next to the file as the version to
edit and review. Connecting MavisDraw to Claude Code (`claude mcp add --transport http mavisdraw
https://<MavisDraw API host>/api/mcp`) lets you create and update maps there directly next time.
