/**
 * Starting points for a new map. Each is a Mermaid flowchart: subgraphs
 * become nested diagrams you can drill into, so a template opens as a real
 * multi-level architecture map, laid out, labelled and ready to edit. (Or
 * one of its data models, `erDiagram`: tables joined at their rows.)
 */

import type { StencilId } from '@mavisdraw/types';

/** What a node is drawn as: a pattern (a person, a topic, an outside system…), with an icon. */
export interface NodeLook {
  type?: 'rectangle' | 'cylinder' | 'queue';
  stencil?: StencilId;
  icon?: string;
}

export interface Template {
  id: string;
  name: string;
  description: string;
  /** Short labels shown on the card. */
  tags: string[];
  mermaid: string;
  /** Nodes drawn as what they are, by id (the rest keep their Mermaid shape) */
  looks?: Record<string, NodeLook>;
}

const flow = (...lines: string[]) => ['flowchart LR', ...lines].join('\n');
const model = (...lines: string[]) => ['erDiagram', ...lines].join('\n');
const pattern = (stencil: StencilId, icon?: string): NodeLook => ({
  type: 'rectangle',
  stencil,
  ...(icon ? { icon } : {}),
});
/** A plain service, told apart by its icon. */
const service = (icon: string): NodeLook => ({ type: 'rectangle', icon });
const outside = (icon: string) => pattern('external-system', icon);

export const TEMPLATES: Template[] = [
  {
    id: 'c4',
    name: 'C4: context → containers → components',
    description:
      'An online shop in the C4 style: people and outside systems around it, its containers one level in, and the API’s modules one level further.',
    tags: ['C4', '3 levels'],
    mermaid: flow(
      '  customer([Customer])',
      '  staff([Back-office staff])',
      '  subgraph shop [Online Shop]',
      '    web[Web App]',
      '    mobile[Mobile App]',
      '    subgraph api [API]',
      '      orders[Orders module] --> catalog[Catalog module]',
      '      orders --> checkout[Checkout module]',
      '    end',
      '    db[(Database)]',
      '    queue[[Message queue]]',
      '    worker[Worker]',
      '    web -->|JSON/HTTPS| api',
      '    mobile -->|JSON/HTTPS| api',
      '    api -->|SQL| db',
      '    api -->|publishes| queue',
      '    worker -->|consumes| queue',
      '  end',
      '  payments[Payment provider]',
      '  email[Email service]',
      '  customer -->|browses, buys| web',
      '  customer -->|uses| mobile',
      '  staff -->|manages orders| web',
      '  checkout -->|charges cards| payments',
      '  worker -->|sends receipts| email',
    ),
    looks: {
      orders: service('shopping-cart'),
      catalog: service('package'),
      checkout: service('credit-card'),
      customer: pattern('person'),
      staff: pattern('person'),
      web: pattern('web-client'),
      mobile: pattern('mobile-client'),
      queue: { type: 'queue' },
      worker: pattern('function'),
      payments: outside('credit-card'),
      email: outside('mail'),
    },
  },
  {
    id: 'microservices',
    name: 'Microservices',
    description:
      'A gateway in front of services that each own their data, talking over REST, gRPC and an event bus — each service drills into its own internals.',
    tags: ['Services', 'Events'],
    mermaid: flow(
      '  clients([Web & mobile clients])',
      '  gateway[API Gateway]',
      '  auth[Auth service]',
      '  subgraph orders_svc [Orders service]',
      '    orders_api[Orders API] --> orders_db[(Orders DB)]',
      '  end',
      '  subgraph catalog_svc [Catalog service]',
      '    catalog_api[Catalog API] --> catalog_db[(Catalog DB)]',
      '    catalog_api --> search[(Search index)]',
      '  end',
      '  subgraph payments_svc [Payments service]',
      '    payments_api[Payments API] --> payments_db[(Payments DB)]',
      '  end',
      '  bus[[Event bus]]',
      '  notifications[Notifications service]',
      '  clients -->|HTTPS| gateway',
      '  gateway -->|verifies tokens| auth',
      '  gateway -->|REST| orders_svc',
      '  gateway -->|REST| catalog_svc',
      '  orders_svc -->|gRPC| payments_svc',
      '  orders_svc -->|OrderPlaced| bus',
      '  bus -->|OrderPlaced| notifications',
    ),
    looks: {
      auth: service('key'),
      orders_api: service('server'),
      catalog_api: service('server'),
      payments_api: service('server'),
      clients: pattern('web-client'),
      gateway: pattern('gateway'),
      search: pattern('search-index'),
      bus: pattern('message-bus'),
      notifications: pattern('function'),
    },
  },
  {
    id: 'aws-web-app',
    name: 'AWS web application',
    description:
      'A classic three-tier app on AWS: DNS and CDN at the edge, a load-balanced service in a VPC, and a managed database with a replica.',
    tags: ['AWS', 'Three-tier'],
    mermaid: flow(
      '  users([Users])',
      '  dns[Route 53]',
      '  cdn[CloudFront]',
      '  assets[(S3: static assets)]',
      '  subgraph vpc [VPC]',
      '    alb[Application Load Balancer]',
      '    subgraph app_tier [App tier]',
      '      ecs[ECS service] --> cache[(ElastiCache Redis)]',
      '    end',
      '    subgraph data_tier [Data tier]',
      '      primary[(RDS Postgres)] -->|replicates| replica[(Read replica)]',
      '    end',
      '    alb --> app_tier',
      '    app_tier -->|SQL| data_tier',
      '  end',
      '  logs[CloudWatch]',
      '  users -->|HTTPS| dns',
      '  dns --> cdn',
      '  cdn -->|static| assets',
      '  cdn -->|dynamic| vpc',
      '  vpc -->|logs & metrics| logs',
    ),
    looks: {
      dns: service('earth'),
      cdn: service('globe'),
      alb: service('split'),
      ecs: service('container'),
      logs: service('activity'),
      users: pattern('person'),
      assets: pattern('object-store'),
      cache: pattern('cache'),
    },
  },
  {
    id: 'event-driven',
    name: 'Event-driven system',
    description:
      'Producers publish to Kafka topics, consumers react; drill into each group to see who publishes and subscribes to what, including the dead-letter topic.',
    tags: ['Kafka', 'Async'],
    mermaid: flow(
      '  subgraph producers [Producers]',
      '    checkout[Checkout]',
      '    inventory[Inventory]',
      '  end',
      '  subgraph kafka [Kafka]',
      '    orders_topic[[orders]]',
      '    stock_topic[[stock-levels]]',
      '    dlq[[dead-letter]]',
      '  end',
      '  subgraph consumers [Consumers]',
      '    fulfilment[Fulfilment]',
      '    analytics[Analytics]',
      '    notifier[Notifier]',
      '  end',
      '  checkout -->|OrderPlaced| orders_topic',
      '  inventory -->|StockChanged| stock_topic',
      '  orders_topic --> fulfilment',
      '  orders_topic --> analytics',
      '  stock_topic --> analytics',
      '  orders_topic --> notifier',
      '  notifier -->|failed deliveries| dlq',
    ),
    looks: {
      checkout: service('shopping-cart'),
      inventory: service('warehouse'),
      fulfilment: service('package'),
      analytics: service('chart-column'),
      notifier: service('bell'),
      orders_topic: pattern('event-log'),
      stock_topic: pattern('event-log'),
      dlq: pattern('dead-letter'),
    },
  },
  {
    id: 'data-pipeline',
    name: 'Data pipeline',
    description:
      'From operational sources through ingestion into a warehouse, then out to dashboards and ML — each stage drills into its tools.',
    tags: ['Analytics', 'ELT'],
    mermaid: flow(
      '  subgraph sources [Sources]',
      '    app_db[(App database)]',
      '    events[Product events]',
      '    saas[SaaS APIs]',
      '  end',
      '  subgraph ingestion [Ingestion]',
      '    cdc[CDC connector] --> lake[(Data lake)]',
      '    collector[Event collector] --> lake',
      '    elt[Scheduled ELT] --> lake',
      '  end',
      '  subgraph warehouse [Warehouse]',
      '    staging[(Staging)] -->|dbt models| marts[(Marts)]',
      '  end',
      '  bi[BI dashboards]',
      '  ml[ML features]',
      '  sources --> ingestion',
      '  ingestion --> warehouse',
      '  warehouse --> bi',
      '  warehouse --> ml',
    ),
    looks: {
      bi: service('chart-column'),
      ml: service('brain-circuit'),
      cdc: service('arrow-right-left'),
      collector: service('activity'),
      events: pattern('event-log'),
      saas: outside('globe'),
      lake: pattern('object-store'),
      elt: pattern('scheduled-job'),
      marts: pattern('warehouse'),
    },
  },
  {
    id: 'saas',
    name: 'SaaS platform',
    description:
      'A typical product: web and mobile apps, an API with its database, cache and background jobs, and the SaaS it leans on for auth, billing, email and errors.',
    tags: ['Startup', 'Overview'],
    mermaid: flow(
      '  customers([Customers])',
      '  web[Web app]',
      '  mobile[Mobile app]',
      '  subgraph platform [Platform]',
      '    api[API] --> db[(Postgres)]',
      '    api --> cache[(Redis)]',
      '    api -->|enqueues| jobs[Background jobs]',
      '    jobs --> db',
      '  end',
      '  idp[Auth0]',
      '  stripe[Stripe]',
      '  sendgrid[SendGrid]',
      '  sentry[Sentry]',
      '  customers --> web',
      '  customers --> mobile',
      '  web -->|HTTPS| platform',
      '  mobile -->|HTTPS| platform',
      '  platform -->|sign-in| idp',
      '  platform -->|billing| stripe',
      '  platform -->|email| sendgrid',
      '  platform -->|errors| sentry',
    ),
    looks: {
      api: service('server'),
      customers: pattern('person'),
      web: pattern('web-client'),
      mobile: pattern('mobile-client'),
      cache: pattern('cache'),
      jobs: pattern('function'),
      idp: outside('key'),
      stripe: outside('credit-card'),
      sendgrid: outside('mail'),
      sentry: outside('activity'),
    },
  },
  {
    id: 'data-model',
    name: 'Data model',
    description:
      'A shop’s database: customers, orders, what’s in them and the products, each a table with its keys, joined at the rows that refer to each other.',
    tags: ['Database', 'Tables'],
    mermaid: model(
      '  customers {',
      '    uuid id PK',
      '    text email UK',
      '    text name',
      '    timestamp created_at',
      '  }',
      '  addresses {',
      '    uuid id PK',
      '    uuid customer_id FK',
      '    text city',
      '    text country',
      '  }',
      '  orders {',
      '    uuid id PK',
      '    uuid customer_id FK',
      '    uuid address_id FK',
      '    text status',
      '    timestamp placed_at',
      '  }',
      '  order_items {',
      '    uuid order_id PK, FK',
      '    uuid product_id PK, FK',
      '    int quantity',
      '    numeric unit_price',
      '  }',
      '  products {',
      '    uuid id PK',
      '    uuid category_id FK',
      '    text name',
      '    numeric price',
      '  }',
      '  categories {',
      '    uuid id PK',
      '    uuid parent_id FK',
      '    text name',
      '  }',
      '  customers ||--o{ orders : places',
      '  customers ||--o{ addresses : has',
      '  addresses ||--o{ orders : "sent to"',
      '  orders ||--|{ order_items : contains',
      '  products ||--o{ order_items : in',
      '  categories |o--o{ products : groups',
      '  categories |o--o{ categories : under',
    ),
  },
];

/** The template behind "Explore a sample" for new users. */
export const SAMPLE_TEMPLATE_ID = 'c4';

export function findTemplate(id: string | null | undefined): Template | undefined {
  return TEMPLATES.find((t) => t.id === id);
}
