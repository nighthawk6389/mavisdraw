# Pattern shapes

A box says nothing about what it is. MavisDraw has a shape for each of the things programmers draw
when they describe how systems talk: the channels and processing steps of enterprise integration
(topics, dead-letter queues, routers, aggregators…), the kinds of data store, and what sits around a
system. Each one is drawn the same way everywhere — on the canvas, hand-drawn or clean, in light or
dark mode, in SVG exports and embeds — and means the same thing to the architecture model and to the
AI.

## Where to find them

- **Library** (▦ in the toolbar) → **Patterns**: every pattern, by group, with what it means
  on hover. Click one to add it, labelled with its name. Searching on **All** shows the patterns that
  match first ("dlq", "fan-out", "cron"); Enter adds the first thing shown.
- **Style panel → Drawn as**: turn any box, database or queue into a pattern, or back. A pattern is
  never smaller than its own size (its glyph and label both fit); it grows about its centre. Each
  switch is one undo step.
- **Cloud services** in the library are drawn as their pattern: S3 is object storage, SNS and
  Pub/Sub are topics, Kinesis and Event Hubs are event streams, Lambda is a function, Stripe is an
  outside system with a card on it. A row in the library shows the pattern it becomes.

## General shapes

For everything else there are the shapes every drawing tool has, with no meaning of their own: a
pill, parallelogram, trapezoid, hexagon, pentagon, octagon, star, cross, cloud, speech bubble,
subprocess, document, documents, manual input, step, block arrows, cube and folder. The **shapes
button** in the toolbar (`S`) opens them: pick one and draw it at any size, click for its usual size,
or drag it from the menu to where it goes. They take your current colours like a box, arrows and
clicks follow their outline, and labels sit inside it. The style panel's **Drawn as** switches
between them and the patterns, and they're offered at the end of an arrow dropped on empty canvas.

In files they're written like a pattern (`(pattern: hexagon)` in Markdown). draw.io's own general,
flowchart and arrow shapes become them on import, as do Mermaid's `([ ])`, `[[ ]]`, `{{ }}`,
`[/ /]` and `[/ \]`; Miro gets its own shape where it has one.

## The patterns

### Messaging

| Shape             | Id            | Means                                                                                                     |
| ----------------- | ------------- | --------------------------------------------------------------------------------------------------------- |
| Topic (pub-sub)   | `topic`       | Publish-subscribe channel: every subscriber gets its own copy of each message (SNS, Pub/Sub, NATS).       |
| Event stream      | `event-log`   | An ordered, retained log of events that each consumer reads at its own pace (Kafka, Kinesis, Event Hubs). |
| Dead-letter queue | `dead-letter` | Where messages go when they can't be delivered or processed, to be looked at later.                       |
| Message           | `message`     | A message, command or event, as it travels between services.                                              |
| Message bus       | `message-bus` | A shared backbone services publish to and subscribe from, so they needn't know each other.                |
| Router            | `router`      | Sends each message to one of several destinations, by what it contains.                                   |
| Splitter          | `splitter`    | Breaks one message into several, one per item.                                                            |
| Aggregator        | `aggregator`  | Collects related messages and combines them into one.                                                     |
| Translator        | `translator`  | Converts a message from one format or schema to another.                                                  |
| Filter            | `filter`      | Lets only the messages that match through.                                                                |
| Gateway           | `gateway`     | One entry point in front of other services: an API gateway, or a messaging gateway.                       |

A point-to-point **queue** (each message to one consumer) is the Queue tool (U), and a **database**
the Datastore tool (B); both are in _Drawn as_ too.

### Data

| Shape          | Id             | Means                                                                   |
| -------------- | -------------- | ----------------------------------------------------------------------- |
| Cache          | `cache`        | Fast, short-lived copies of data in memory, in front of a slower store. |
| Object storage | `object-store` | Files and blobs, kept by key in buckets.                                |
| Search index   | `search-index` | Documents indexed for full-text and faceted search.                     |
| Data warehouse | `warehouse`    | Data gathered from many sources for analytics and reporting.            |

### Systems

| Shape           | Id                | Means                                                                 |
| --------------- | ----------------- | --------------------------------------------------------------------- |
| External system | `external-system` | A system outside yours that yours depends on (a SaaS API, a partner). |
| Person          | `person`          | Someone who uses the system: a customer, an operator, an admin.       |
| Web app         | `web-client`      | An app running in the browser.                                        |
| Mobile app      | `mobile-client`   | An app on a phone or tablet.                                          |
| Function        | `function`        | Code that runs on demand, per request or event.                       |
| Scheduled job   | `scheduled-job`   | Work that runs on a schedule.                                         |

The shapes are MavisDraw's own drawings. The messaging ones follow the vocabulary of _Enterprise
Integration Patterns_ (Hohpe and Woolf) without copying its icons.

## Colour and depth

A new pattern is coloured by what it is, so a map reads at a glance:

| Tone      | Patterns                                                                                             | Outline   | Fill      |
| --------- | ---------------------------------------------------------------------------------------------------- | --------- | --------- |
| Messaging | topic, event stream, message, message bus, router, splitter, aggregator, translator, filter; a queue | `#f08c00` | `#fff4e6` |
| Data      | cache, object storage, search index, warehouse; a database                                           | `#1971c2` | `#e7f5ff` |
| Compute   | gateway, function, scheduled job; a service from the library                                         | `#2f9e44` | `#ebfbee` |
| Clients   | person, web app, mobile app                                                                          | `#7048e8` | `#f3f0ff` |
| External  | external system                                                                                      | `#868e96` | `#f8f9fa` |
| Failure   | dead-letter queue                                                                                    | `#e03131` | `#fff5f5` |
| Systems   | a nested system (Portal, O)                                                                          | `#0c8599` | `#f3fbfc` |

A shape drawn with its tool, or read from Mermaid, is coloured too, unless you've picked colours for
what you draw. Toned shapes have a finer outline (1.5) than a plain one (2), as their fill already
sets them apart. A cloud service from the library keeps its provider's colour, on a light tint of it. _Drawn as_
recolours a shape only if it was plain or wore one of these tones: colours you picked stay. Dark
mode shows each as a dark tint of the same hue.

The faces you'd see are shaded a little darker than the fill (a database's lid, a queue's or
topic's end), and what says which pattern it is stands out in solid colour: a white symbol on a
tile, a browser's title bar, an event stream's records, the tips of a topic's fan. Corners are
softly rounded, diamonds' and triangles' too.

An icon sits on a tile of the shape's colour **beside its name**. A new shape is made wide enough
for that; in one too narrow for its longest word, the icon moves up into the corner and the name
goes below it. A **nested system** is a card on top of another, with its icon, its name, an arrow
that says it opens, and what's inside it (as many as fit, then "+3 more").

## Arrows and clicks

Arrows meet a pattern where its outline is, not its bounding box: an arrow from above lands on a
person's head, one from the side on a function's hexagon, one to a topic at the tips of its fan.
The connection dots sit on the outline too (a message bus's on its bar), and a click in the empty
space beside a person's head or outside a hexagon doesn't select the shape.

## Drawn for you

- **Maps from code** ([topology.md](topology.md)): a Kafka topic is an event stream, a topic on
  RabbitMQ or NATS is a topic, a queue named like a dead-letter queue (`orders-dlq`, `orders.DLQ`,
  `dead_letter_orders`) is a dead-letter queue, Redis is a cache, S3 is object storage,
  Elasticsearch a search index, and an outside service (Stripe, an in-house API an investigation
  found) an outside system. Databases and other queues keep their own shapes.
- **Proposals** from the AI assistant, coding agents (MCP) and pull request checks use the same
  catalog: proposing "Redis" adds a cache, and a queue called `orders-dlq` a dead-letter queue. A
  pull request check draws what it found in the code exactly as a map from code would.

## What it means for the model and the AI

- **The architecture model** takes a pattern's kind from it: topics, streams, dead-letter queues and
  message buses are queues; caches, object storage, search indexes and warehouses are datastores;
  an outside system is external; a person is a person. A kind set by hand wins.
- **The AI's view of a map** ([llm-markdown-syntax.md](llm-markdown-syntax.md)) names it:
  `- [rectangle] "order-placed" (pattern: topic)`.
- **Exports**: PNG, SVG, PDF and README embeds draw the pattern, and so does a draw.io file, which
  brings the drawing along. Mermaid gets its nearest shape (a topic is slanted, a cache is a
  cylinder, a gateway a hexagon) and the pattern as a class, `orders[/"orders"/]:::topic`.
  In Excalidraw it's drawn with that app's own lines, in one group round the box its arrows join.
  Miro files get a plain box with the label (or Miro's own hexagon, star, cloud and so on).
  Imported again, draw.io, Excalidraw and Mermaid files have the same patterns. Nested systems come
  back too from two of them: Mermaid has them as subgraphs, draw.io as boxes that open their own page.
- **Imports**: draw.io's own integration patterns (router, splitter, message filter…) and its actor
  become the matching pattern, and so does any Mermaid node whose class is a pattern's name.
