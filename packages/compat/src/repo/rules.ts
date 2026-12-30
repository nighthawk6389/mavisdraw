/**
 * Topology rules: how the analyzer recognises the technologies a service
 * uses. The built-in pack knows the common databases, caches, message
 * brokers and services; a repository adds its own (in-house buses, internal
 * platforms, wrapper libraries) in `.mavisdraw/topology.yml`, in the same
 * format. Rules are declarations with `*` wildcards, never code or regular
 * expressions: pull request checks read them from untrusted branches.
 */
import { Document, isMap, isSeq, parse, parseDocument, type YAMLSeq } from 'yaml';
import type { ResourceKind } from './analyze.js';

export interface TechnologyRule {
  /** Stable id ("kafka"); a repo rule with a built-in id replaces it. */
  id: string;
  /** What the map calls it ("Kafka"). */
  name: string;
  kind: ResourceKind;
  /**
   * Libraries that mean a service uses it, in any ecosystem: npm
   * ("kafkajs"), PyPI ("kafka-python"), Go modules
   * ("github.com/segmentio/kafka-go"), Maven ("org.apache.kafka:kafka-clients"),
   * crates ("rdkafka"). `*` matches anything ("@aws-sdk/client-sqs*").
   */
  packages?: string[];
  /** Container images that run it ("bitnami/kafka", "*kafka*"). */
  images?: string[];
  /** Environment variables that point at it ("KAFKA_BROKERS", "*_REDIS_URL"). */
  env?: string[];
  /** URL schemes of its connection strings ("postgres", "amqp"). */
  schemes?: string[];
  /**
   * Environment variables whose value is the name of a topic, queue or
   * stream on it ("*_TOPIC"). A name with PUBLISH/PRODUCE/OUT in it is
   * published to; CONSUME/SUBSCRIBE/LISTEN/IN, consumed.
   */
  topicEnv?: string[];
}

/** A component the analyzer can't find on its own (no manifest it reads). */
export interface ComponentRule {
  path: string;
  name?: string;
  kind?: 'app' | 'library';
}

export interface TopologyRules {
  technologies: TechnologyRule[];
  components: ComponentRule[];
  /** Paths (with `*`) to leave out of the map. */
  ignore: string[];
  /**
   * Libraries that are the company's own ("@acme/*", "com.acme.*"): one
   * that no rule recognises is a lead for an investigation, not noise.
   */
  internal?: string[];
  /** False: read no source code, not even for the names of topics and queues. */
  source?: boolean;
}

/** Where a repository keeps its own rules. */
export const RULES_FILE = '.mavisdraw/topology.yml';
/** Where it can be. */
export const RULES_FILES = [RULES_FILE, '.mavisdraw/topology.yaml'];
export const isRulesFile = (path: string) => RULES_FILES.includes(path);

// ── Wildcards ─────────────────────────────────────────────────────────

/**
 * Whether `value` matches `pattern`, where `*` stands for any run of
 * characters (case-insensitive). Linear in the input: no regular
 * expression is built from the pattern.
 */
export function matchWildcard(pattern: string, value: string): boolean {
  const p = pattern.toLowerCase();
  const v = value.toLowerCase();
  if (!p.includes('*')) return p === v;
  const parts = p.split('*');
  const first = parts[0];
  const last = parts[parts.length - 1];
  if (!v.startsWith(first)) return false;
  if (v.length < first.length + last.length || !v.endsWith(last)) return false;
  let at = first.length;
  const end = v.length - last.length;
  for (let i = 1; i < parts.length - 1; i++) {
    const part = parts[i];
    if (!part) continue;
    const found = v.indexOf(part, at);
    if (found < 0 || found + part.length > end) return false;
    at = found + part.length;
  }
  return true;
}

const matchesAny = (patterns: string[] | undefined, value: string) =>
  !!patterns && patterns.some((p) => matchWildcard(p, value));

// ── Built-in pack ─────────────────────────────────────────────────────

const POSTGRES: TechnologyRule = {
  id: 'postgres',
  name: 'PostgreSQL',
  kind: 'datastore',
  packages: [
    'pg',
    'postgres',
    'pg-promise',
    '@neondatabase/serverless',
    '@vercel/postgres',
    'psycopg',
    'psycopg2',
    'psycopg2-binary',
    'asyncpg',
    'github.com/lib/pq',
    'github.com/jackc/pgx*',
    'org.postgresql:postgresql',
    'tokio-postgres',
    'npgsql*',
    'aspire.npgsql*',
    'postgrex',
    'psycopg-binary',
  ],
  images: [
    'postgres*',
    'postgis/postgis*',
    'pgvector/*',
    'ankane/pgvector*',
    'timescale/*',
    'bitnami/postgresql*',
  ],
  env: ['DATABASE_URL', 'POSTGRES_URL', 'PG_URL', '*_DATABASE_URL', '*_DB_URL', 'PGHOST'],
  schemes: ['postgres', 'postgresql', 'jdbc:postgresql'],
};

/** The built-in rules: common databases, caches, brokers and services. */
export const BUILTIN_RULES: TopologyRules = {
  technologies: [
    POSTGRES,
    {
      id: 'mysql',
      name: 'MySQL',
      kind: 'datastore',
      packages: [
        'mysql',
        'mysql2',
        '@planetscale/database',
        'pymysql',
        'mysqlclient',
        'mysql-connector-python',
        'github.com/go-sql-driver/mysql',
        'mysql:mysql-connector-java',
        'com.mysql:mysql-connector-j',
        'mysql_async',
        'mysqlconnector',
        'pomelo.entityframeworkcore.mysql',
        'myxql',
      ],
      images: ['mysql*', 'mariadb*', 'bitnami/mysql*'],
      env: ['MYSQL_URL', 'MYSQL_HOST'],
      schemes: ['mysql', 'mariadb', 'jdbc:mysql', 'jdbc:mariadb'],
    },
    {
      id: 'mongodb',
      name: 'MongoDB',
      kind: 'datastore',
      packages: [
        'mongodb',
        'mongoose',
        'pymongo',
        'motor',
        'go.mongodb.org/mongo-driver*',
        'org.mongodb:*',
        'org.springframework.boot:spring-boot-starter-data-mongodb*',
        'mongodb.driver',
        'mongoid',
      ],
      images: ['mongo*', 'bitnami/mongodb*'],
      env: ['MONGO_URL', 'MONGODB_URI', 'MONGO_URI', '*_MONGO_URL', '*_MONGODB_URI'],
      schemes: ['mongodb', 'mongodb+srv'],
    },
    {
      id: 'redis',
      name: 'Redis',
      kind: 'cache',
      packages: [
        'redis',
        'ioredis',
        '@upstash/redis',
        'aioredis',
        'github.com/redis/go-redis*',
        'github.com/go-redis/redis*',
        'github.com/gomodule/redigo',
        'redis.clients:jedis',
        'io.lettuce:lettuce-core',
        'org.springframework.boot:spring-boot-starter-data-redis',
        'org.redisson:redisson',
        'stackexchange.redis',
        'aspire.stackexchange.redis*',
        'microsoft.extensions.caching.stackexchangeredis',
        'django-redis',
        'predis/predis',
        'redix',
        'sidekiq',
        'resque',
      ],
      images: ['redis*', 'valkey*', 'bitnami/redis*', 'bitnami/valkey*', 'eqalpha/keydb*'],
      env: ['REDIS_URL', 'REDIS_HOST', '*_REDIS_URL', '*_REDIS_HOST', 'CACHE_URL'],
      schemes: ['redis', 'rediss'],
    },
    {
      id: 'memcached',
      name: 'Memcached',
      kind: 'cache',
      packages: ['memcached', 'memjs', 'pymemcache', 'dalli', 'github.com/bradfitz/gomemcache*'],
      images: ['memcached*'],
      env: ['MEMCACHED_URL', 'MEMCACHED_HOST', 'MEMCACHE_SERVERS'],
      schemes: ['memcached'],
    },
    {
      id: 'kafka',
      name: 'Kafka',
      kind: 'queue',
      packages: [
        'kafkajs',
        'node-rdkafka',
        '@confluentinc/kafka-javascript',
        'kafka-python',
        'confluent-kafka',
        'aiokafka',
        'github.com/segmentio/kafka-go',
        'github.com/confluentinc/confluent-kafka-go*',
        'github.com/ibm/sarama',
        'github.com/shopify/sarama',
        'github.com/twmb/franz-go*',
        'org.apache.kafka:kafka-clients',
        'org.springframework.kafka:spring-kafka',
        'rdkafka',
        'confluent.kafka',
        'aspire.confluent.kafka',
        'ruby-kafka',
        'karafka',
      ],
      images: ['*kafka*', 'redpandadata/redpanda*', 'vectorized/redpanda*'],
      env: [
        'KAFKA_BROKERS',
        'KAFKA_BROKER',
        'KAFKA_URL',
        'KAFKA_BOOTSTRAP_SERVERS',
        '*KAFKA_BOOTSTRAP_SERVERS',
        '*_KAFKA_BROKERS',
        '*_KAFKA_URL',
      ],
      schemes: ['kafka'],
      topicEnv: ['*_TOPIC', 'TOPIC_*', '*_TOPIC_NAME', 'KAFKA_TOPIC*', '*_TOPICS_*'],
    },
    {
      id: 'rabbitmq',
      name: 'RabbitMQ',
      kind: 'queue',
      packages: [
        'amqplib',
        'amqp-connection-manager',
        'pika',
        'aio-pika',
        'kombu',
        'github.com/rabbitmq/amqp091-go',
        'github.com/streadway/amqp',
        'com.rabbitmq:amqp-client',
        'org.springframework.boot:spring-boot-starter-amqp',
        'lapin',
        'rabbitmq.client',
        'aspire.rabbitmq.client*',
        'masstransit.rabbitmq',
        'bunny',
        'php-amqplib/php-amqplib',
      ],
      images: ['rabbitmq*', 'bitnami/rabbitmq*'],
      env: [
        'AMQP_URL',
        'RABBITMQ_URL',
        'RABBIT_URL',
        'CLOUDAMQP_URL',
        '*_AMQP_URL',
        '*_RABBITMQ_URL',
      ],
      schemes: ['amqp', 'amqps'],
      topicEnv: ['*_QUEUE', 'QUEUE_*', '*_QUEUE_NAME', '*_EXCHANGE', 'RABBITMQ_QUEUE*'],
    },
    {
      id: 'sqs',
      name: 'Amazon SQS',
      kind: 'queue',
      packages: [
        '@aws-sdk/client-sqs',
        'sqs-consumer',
        'software.amazon.awssdk:sqs',
        'awssdk.sqs',
        'aws-sdk-sqs',
      ],
      env: ['SQS_QUEUE_URL', '*_SQS_QUEUE_URL', '*_SQS_URL'],
      topicEnv: ['*_SQS_QUEUE', '*_SQS_QUEUE_NAME'],
    },
    {
      id: 'sns',
      name: 'Amazon SNS',
      kind: 'queue',
      packages: ['@aws-sdk/client-sns', 'software.amazon.awssdk:sns', 'aws-sdk-sns'],
      env: ['SNS_TOPIC_ARN', '*_SNS_TOPIC_ARN'],
    },
    {
      id: 'nats',
      name: 'NATS',
      kind: 'queue',
      packages: ['nats', 'nats-py', 'github.com/nats-io/nats.go', 'io.nats:jnats', 'async-nats'],
      images: ['nats*'],
      env: ['NATS_URL', '*_NATS_URL'],
      schemes: ['nats'],
      topicEnv: ['*_SUBJECT'],
    },
    {
      id: 'pulsar',
      name: 'Pulsar',
      kind: 'queue',
      packages: ['pulsar-client', 'github.com/apache/pulsar-client-go*', 'org.apache.pulsar:*'],
      images: ['apachepulsar/*'],
      env: ['PULSAR_URL', 'PULSAR_SERVICE_URL'],
      schemes: ['pulsar', 'pulsar+ssl'],
    },
    {
      id: 'kinesis',
      name: 'Amazon Kinesis',
      kind: 'queue',
      packages: ['@aws-sdk/client-kinesis', 'software.amazon.awssdk:kinesis', 'aws-kinesis-agg'],
      topicEnv: ['KINESIS_STREAM*', '*_KINESIS_STREAM', '*_KINESIS_STREAM_NAME'],
    },
    {
      id: 'pubsub',
      name: 'Google Pub/Sub',
      kind: 'queue',
      packages: [
        '@google-cloud/pubsub',
        'google-cloud-pubsub',
        'cloud.google.com/go/pubsub*',
        'com.google.cloud:google-cloud-pubsub',
        'google.cloud.pubsub.v1',
      ],
      env: ['PUBSUB_EMULATOR_HOST'],
      topicEnv: ['*_PUBSUB_TOPIC', 'PUBSUB_TOPIC*'],
    },
    {
      id: 'servicebus',
      name: 'Azure Service Bus',
      kind: 'queue',
      packages: [
        '@azure/service-bus',
        'azure-servicebus',
        'com.azure:azure-messaging-servicebus',
        'azure.messaging.servicebus',
        'aspire.azure.messaging.servicebus',
      ],
      env: ['SERVICEBUS_*', '*_SERVICEBUS_CONNECTION*', 'AZURE_SERVICE_BUS_*'],
      topicEnv: ['*_SERVICEBUS_QUEUE*', '*_SERVICEBUS_TOPIC*'],
    },
    {
      id: 'bullmq',
      name: 'BullMQ (Redis)',
      kind: 'queue',
      packages: ['bullmq', 'bull', 'bee-queue'],
      topicEnv: ['*_QUEUE', '*_QUEUE_NAME'],
    },
    {
      id: 'sqlite',
      name: 'SQLite',
      kind: 'datastore',
      packages: [
        'sqlite3',
        'better-sqlite3',
        'github.com/mattn/go-sqlite3',
        'rusqlite',
        'microsoft.entityframeworkcore.sqlite',
        'microsoft.data.sqlite*',
      ],
      schemes: ['sqlite'],
    },
    {
      id: 'elasticsearch',
      name: 'Elasticsearch',
      kind: 'datastore',
      packages: [
        '@elastic/elasticsearch',
        '@opensearch-project/opensearch',
        'elasticsearch',
        'opensearch-py',
        'github.com/elastic/go-elasticsearch*',
        'co.elastic.clients:*',
        'elastic.clients.elasticsearch',
        'org.springframework.boot:spring-boot-starter-data-elasticsearch',
        'chewy',
      ],
      images: ['elasticsearch*', 'docker.elastic.co/elasticsearch/*', 'opensearchproject/*'],
      env: ['ELASTICSEARCH_URL', 'OPENSEARCH_URL', '*_ELASTICSEARCH_URL'],
    },
    {
      id: 'cassandra',
      name: 'Cassandra',
      kind: 'datastore',
      packages: ['cassandra-driver', 'github.com/gocql/gocql', 'com.datastax.oss:*'],
      images: ['cassandra*', 'scylladb/*'],
      env: ['CASSANDRA_HOSTS', 'CASSANDRA_CONTACT_POINTS'],
    },
    {
      id: 'dynamodb',
      name: 'DynamoDB',
      kind: 'datastore',
      packages: [
        '@aws-sdk/client-dynamodb',
        '@aws-sdk/lib-dynamodb',
        'software.amazon.awssdk:dynamodb',
        'awssdk.dynamodbv2',
        'aws-sdk-dynamodb',
      ],
      env: ['DYNAMODB_*', '*_DYNAMODB_*', 'DYNAMO_TABLE*'],
    },
    {
      id: 'gcs',
      name: 'Google Cloud Storage',
      kind: 'datastore',
      packages: [
        '@google-cloud/storage',
        'google-cloud-storage',
        'cloud.google.com/go/storage',
        'com.google.cloud:google-cloud-storage',
      ],
      env: ['GCS_BUCKET*', '*_GCS_BUCKET*'],
    },
    {
      id: 's3',
      name: 'Amazon S3',
      kind: 'datastore',
      packages: [
        '@aws-sdk/client-s3',
        'software.amazon.awssdk:s3',
        'awssdk.s3',
        'aws-sdk-s3',
        'github.com/aws/aws-sdk-go-v2/service/s3',
        'minio',
      ],
      images: ['minio/*', 'bitnami/minio*'],
      env: ['S3_BUCKET*', '*_S3_BUCKET*'],
    },
    {
      id: 'sqlserver',
      name: 'SQL Server',
      kind: 'datastore',
      packages: [
        'mssql',
        'tedious',
        'pymssql',
        'github.com/microsoft/go-mssqldb',
        'github.com/denisenkom/go-mssqldb',
        'com.microsoft.sqlserver:mssql-jdbc',
        'microsoft.data.sqlclient',
        'microsoft.entityframeworkcore.sqlserver',
        'aspire.microsoft.data.sqlclient',
        'aspire.microsoft.entityframeworkcore.sqlserver',
      ],
      images: ['mcr.microsoft.com/mssql/*', 'mcr.microsoft.com/azure-sql-edge*'],
      schemes: ['sqlserver', 'mssql', 'jdbc:sqlserver'],
    },
    {
      id: 'clickhouse',
      name: 'ClickHouse',
      kind: 'datastore',
      packages: [
        '@clickhouse/client',
        'clickhouse-driver',
        'clickhouse-connect',
        'clickhouse-client',
        'github.com/clickhouse/clickhouse-go*',
        'com.clickhouse:*',
      ],
      images: [
        'clickhouse/clickhouse-server*',
        'yandex/clickhouse-server*',
        'altinity/clickhouse*',
      ],
      env: ['CLICKHOUSE_URL', 'CLICKHOUSE_HOST', '*_CLICKHOUSE_URL', '*_CLICKHOUSE_HOST'],
      schemes: ['clickhouse', 'jdbc:clickhouse'],
    },
    {
      id: 'neo4j',
      name: 'Neo4j',
      kind: 'datastore',
      packages: ['neo4j-driver', 'neo4j', 'github.com/neo4j/neo4j-go-driver*', 'org.neo4j*'],
      images: ['neo4j*'],
      env: ['NEO4J_URI', 'NEO4J_URL'],
      schemes: ['neo4j', 'bolt'],
    },
    {
      id: 'influxdb',
      name: 'InfluxDB',
      kind: 'datastore',
      packages: [
        '@influxdata/influxdb-client',
        'influxdb-client',
        'influxdb',
        'github.com/influxdata/influxdb-client-go*',
      ],
      images: ['influxdb*'],
      env: ['INFLUXDB_URL', 'INFLUX_URL'],
    },
    {
      id: 'etcd',
      name: 'etcd',
      kind: 'datastore',
      packages: ['etcd3', 'go.etcd.io/etcd/client*', 'io.etcd:jetcd-core'],
      images: ['quay.io/coreos/etcd*', 'gcr.io/etcd-development/etcd*', 'bitnami/etcd*'],
      env: ['ETCD_ENDPOINTS', 'ETCD_URL'],
    },
    {
      id: 'qdrant',
      name: 'Qdrant',
      kind: 'datastore',
      packages: ['@qdrant/js-client-rest', 'qdrant-client', 'github.com/qdrant/go-client'],
      images: ['qdrant/qdrant*'],
      env: ['QDRANT_URL', 'QDRANT_HOST'],
    },
    {
      id: 'bigquery',
      name: 'BigQuery',
      kind: 'datastore',
      packages: [
        '@google-cloud/bigquery',
        'google-cloud-bigquery',
        'cloud.google.com/go/bigquery',
        'com.google.cloud:google-cloud-bigquery',
      ],
    },
    {
      id: 'snowflake',
      name: 'Snowflake',
      kind: 'datastore',
      packages: [
        'snowflake-sdk',
        'snowflake-connector-python',
        'github.com/snowflakedb/gosnowflake',
        'net.snowflake:snowflake-jdbc',
      ],
    },
    {
      id: 'temporal',
      name: 'Temporal',
      kind: 'external',
      packages: ['@temporalio/client', '@temporalio/worker', 'temporalio', 'go.temporal.io/sdk'],
      images: ['temporalio/auto-setup*', 'temporalio/server*'],
      env: ['TEMPORAL_ADDRESS', 'TEMPORAL_HOST'],
    },
    {
      id: 'stripe',
      name: 'Stripe',
      kind: 'external',
      packages: [
        'stripe',
        'github.com/stripe/stripe-go*',
        'com.stripe:stripe-java',
        'stripe.net',
        'stripe/stripe-php',
      ],
    },
    {
      id: 'anthropic',
      name: 'Anthropic API',
      kind: 'external',
      packages: [
        '@anthropic-ai/sdk',
        '@ai-sdk/anthropic',
        'anthropic',
        'langchain-anthropic',
        '@langchain/anthropic',
        'github.com/anthropics/anthropic-sdk-go',
      ],
    },
    {
      id: 'openai',
      name: 'OpenAI API',
      kind: 'external',
      packages: [
        'openai',
        '@ai-sdk/openai',
        'langchain-openai',
        '@langchain/openai',
        'azure.ai.openai*',
        'aspire.azure.ai.openai*',
        'github.com/openai/openai-go*',
        'github.com/sashabaranov/go-openai',
        'ruby-openai',
      ],
    },
    {
      id: 'gemini',
      name: 'Google Gemini',
      kind: 'external',
      packages: [
        '@google/genai',
        '@google/generative-ai',
        '@ai-sdk/google',
        'google-genai',
        'google-generativeai',
        'langchain-google-genai',
        'google.golang.org/genai',
      ],
    },
    {
      id: 'slack',
      name: 'Slack',
      kind: 'external',
      packages: [
        '@slack/web-api',
        '@slack/bolt',
        'slack-sdk',
        'slack-bolt',
        'github.com/slack-go/slack',
      ],
    },
    {
      id: 'github',
      name: 'GitHub API',
      kind: 'external',
      packages: ['@octokit/*', 'octokit', 'pygithub'],
    },
    {
      id: 'sendgrid',
      name: 'SendGrid',
      kind: 'external',
      packages: ['@sendgrid/mail', 'sendgrid', 'sendgrid-ruby'],
    },
    { id: 'twilio', name: 'Twilio', kind: 'external', packages: ['twilio'] },
    {
      id: 'sentry',
      name: 'Sentry',
      kind: 'external',
      packages: ['@sentry/*', 'sentry-sdk', 'sentry-ruby'],
    },
    { id: 'supabase', name: 'Supabase', kind: 'external', packages: ['@supabase/supabase-js'] },
    {
      id: 'firebase',
      name: 'Firebase',
      kind: 'external',
      packages: ['firebase', 'firebase-admin'],
    },
  ],
  components: [],
  ignore: [],
};

// ── Repository rules ──────────────────────────────────────────────────

const KINDS = new Set<ResourceKind>(['datastore', 'cache', 'queue', 'external']);
/** Bounds on what a rules file can make the analyzer do. */
const MAX_RULES = 200;
const MAX_PATTERNS = 50;
const MAX_STRING = 200;

const str = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() && v.length <= MAX_STRING ? v.trim() : null;
const strings = (v: unknown): string[] | undefined => {
  if (!Array.isArray(v)) return undefined;
  const out = v.map(str).filter((s): s is string => !!s);
  return out.length ? out.slice(0, MAX_PATTERNS) : undefined;
};

/**
 * A repository's own rules, from the text of `.mavisdraw/topology.yml`.
 * Whatever doesn't fit the format is skipped (with the reason in `problems`)
 * rather than failing the analysis.
 */
export function parseRules(text: string): { rules: TopologyRules; problems: string[] } {
  const problems: string[] = [];
  const rules: TopologyRules = { technologies: [], components: [], ignore: [] };
  let doc: unknown;
  try {
    doc = parse(text, {
      maxAliasCount: 20,
      prettyErrors: false,
      logLevel: 'error',
    });
  } catch (err) {
    return { rules, problems: [`${RULES_FILE} isn't valid YAML: ${(err as Error).message}`] };
  }
  if (!doc || typeof doc !== 'object') return { rules, problems };
  const root = doc as Record<string, unknown>;

  const techs = Array.isArray(root.technologies) ? root.technologies.slice(0, MAX_RULES) : [];
  for (const [i, raw] of techs.entries()) {
    const t = (raw ?? {}) as Record<string, unknown>;
    const id = str(t.id);
    const name = str(t.name) ?? id;
    const kind = str(t.kind) as ResourceKind | null;
    if (!id || !name || !kind || !KINDS.has(kind)) {
      problems.push(
        `technologies[${i}] needs an id, a name and a kind (datastore, cache, queue or external)`,
      );
      continue;
    }
    rules.technologies.push({
      id: id.toLowerCase().replace(/[^a-z0-9_-]/g, '-'),
      name,
      kind,
      packages: strings(t.packages),
      images: strings(t.images),
      env: strings(t.env),
      schemes: strings(t.schemes),
      topicEnv: strings(t.topicEnv),
    });
  }

  const comps = Array.isArray(root.components) ? root.components.slice(0, MAX_RULES) : [];
  for (const [i, raw] of comps.entries()) {
    const c = (raw ?? {}) as Record<string, unknown>;
    const path = str(c.path)?.replace(/^\.\//, '').replace(/\/+$/, '');
    if (!path || path.split('/').some((p) => p === '..')) {
      problems.push(`components[${i}] needs a path inside the repository`);
      continue;
    }
    const kind = c.kind === 'app' || c.kind === 'library' ? c.kind : undefined;
    rules.components.push({ path, name: str(c.name) ?? undefined, kind });
  }

  rules.ignore = strings(root.ignore) ?? [];
  rules.internal = strings(root.internal) ?? [];
  if (typeof root.source === 'boolean') rules.source = root.source;
  else if (root.source !== undefined) problems.push('source is either true or false');
  return { rules, problems };
}

/** A technology rule's id from its name ("Acme Bus" → "acme-bus"). */
export const ruleId = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'technology';

const FILE_HEADER = `# How MavisDraw recognises technology this repository uses beyond its built-in
# rules (databases, caches, brokers, services). See docs/topology.md.
`;

/**
 * A repository's rules file with these technologies added (one with the
 * same id is replaced), keeping everything else in it, comments included.
 */
export function addTechnologiesToYaml(existing: string | null, add: TechnologyRule[]): string {
  const doc = existing?.trim()
    ? parseDocument(existing, { prettyErrors: false })
    : new Document({});
  if (doc.errors.length)
    throw new Error(`${RULES_FILE} isn't valid YAML: ${doc.errors[0].message}`);
  if (!isMap(doc.contents)) {
    if (doc.contents !== null && doc.contents !== undefined && existing?.trim()) {
      throw new Error(`${RULES_FILE} isn't a map of settings`);
    }
    doc.contents = doc.createNode({}) as typeof doc.contents;
  }
  const found = doc.get('technologies');
  const seq = isSeq(found) ? found : (doc.createNode([]) as YAMLSeq);
  if (!isSeq(found)) doc.set('technologies', seq);
  for (const t of add) {
    const clean: Record<string, unknown> = { id: t.id, name: t.name, kind: t.kind };
    for (const key of ['packages', 'images', 'env', 'schemes', 'topicEnv'] as const) {
      if (t[key]?.length) clean[key] = t[key];
    }
    const node = doc.createNode(clean);
    const at = seq.items.findIndex((item) => isMap(item) && item.get('id') === t.id);
    if (at >= 0) seq.items[at] = node;
    else seq.items.push(node);
  }
  const text = doc.toString({ lineWidth: 0 });
  return existing?.trim() ? text : `${FILE_HEADER}${text}`;
}

/** The built-in rules with a repository's on top (same id: the repository's wins). */
export function mergeRules(base: TopologyRules, extra: TopologyRules): TopologyRules {
  const byId = new Map(base.technologies.map((t) => [t.id, t]));
  for (const t of extra.technologies) byId.set(t.id, t);
  return {
    technologies: Array.from(byId.values()),
    components: [...base.components, ...extra.components],
    ignore: [...base.ignore, ...extra.ignore],
    internal: [...(base.internal ?? []), ...(extra.internal ?? [])],
    ...(base.source === false || extra.source === false ? { source: false } : {}),
  };
}

// ── Lookups ───────────────────────────────────────────────────────────

/** Is this library one of the company's own, by the repository's `internal` patterns? */
export const isInternalPackage = (rules: TopologyRules, name: string) =>
  matchesAny(rules.internal, name);

export const technologyForPackage = (rules: TopologyRules, name: string) =>
  rules.technologies.find((t) => matchesAny(t.packages, name)) ?? null;

export function technologyForImage(rules: TopologyRules, image: string): TechnologyRule | null {
  // "docker.io/library/postgres:16" → "postgres", "bitnami/kafka:3"
  const bare = image.replace(/[:@].*$/, '').replace(/^(docker\.io\/)?(library\/)?/, '');
  return (
    rules.technologies.find((t) => matchesAny(t.images, bare) || matchesAny(t.images, image)) ??
    null
  );
}

export const technologyForEnv = (rules: TopologyRules, name: string) =>
  rules.technologies.find((t) => matchesAny(t.env, name)) ?? null;

export function technologyForScheme(rules: TopologyRules, url: string): TechnologyRule | null {
  const m = /^([a-z][a-z0-9+.:-]{1,30}):\/\//i.exec(url);
  if (!m) return null;
  const scheme = m[1].toLowerCase();
  return rules.technologies.find((t) => t.schemes?.some((s) => s.toLowerCase() === scheme)) ?? null;
}

export const isIgnored = (rules: TopologyRules, path: string) => matchesAny(rules.ignore, path);
