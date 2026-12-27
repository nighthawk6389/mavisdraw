/**
 * The topics and queues a service's code names itself: `producer.send({
 * topic: 'orders' })`, `@KafkaListener(topics = "orders")`, `new
 * Worker('emails')`. Only services that use a message broker have any of
 * their code read, and only the names are kept.
 *
 * Reads code it can't trust (pull requests), so it scans rather than parses:
 * every step is bounded and linear, and what it isn't sure of it leaves out.
 */

export type SourceLanguage = 'js' | 'python' | 'jvm' | 'go' | 'csharp' | 'rust';

const LANGUAGES: Record<string, SourceLanguage> = {
  js: 'js',
  jsx: 'js',
  mjs: 'js',
  cjs: 'js',
  ts: 'js',
  tsx: 'js',
  mts: 'js',
  cts: 'js',
  py: 'python',
  java: 'jvm',
  kt: 'jvm',
  go: 'go',
  cs: 'csharp',
  rs: 'rust',
};

/** The language of a source file (null for anything else). */
export function sourceLanguage(path: string): SourceLanguage | null {
  const base = path.split('/').pop() ?? '';
  if (/\.(d\.[cm]?ts|min\.js)$/.test(base)) return null;
  return LANGUAGES[base.slice(base.lastIndexOf('.') + 1)] ?? null;
}

/** Tests publish to topics too: not what the service does. */
const TEST_FILE =
  /(^|\/)(tests?|__tests__|__mocks__|mocks?|spec|specs|e2e|testdata|testing|androidTest)\/|(^|\/)(test_[^/]*|conftest)\.py$|[._-](test|spec|mock|stories)\.[a-z]+$|_test\.(go|py)$|(Tests?|IT|Spec)\.(java|kt|cs)$/;

/** A file of code this reads, going by its path. */
export const isServiceSource = (path: string) =>
  sourceLanguage(path) !== null && !TEST_FILE.test(path);

/** A file bigger than this was generated, or isn't worth it. */
export const MAX_SOURCE_CHARS = 256 * 1024;
/** Source files read for one repository at most (each is a GitHub call). */
export const MAX_SOURCE_FILES = 100;

/** Paths likelier to name topics come first, when there are too many to read. */
export const MESSAGING_PATH =
  /kafka|queue|topic|event|messag|producer|consumer|publish|subscri|listener|worker|job|broker|amqp|rabbit|nats|pubsub|sqs|sns|stream|processor|channel/i;

// ── What to look for ──────────────────────────────────────────────────

interface Call {
  /** Technologies (rule ids) it belongs to; only services using one are read for it. */
  on: string[];
  /** The function, constructor, annotation or (Go) struct. */
  name: string;
  langs: SourceLanguage[];
  how: 'publishes' | 'consumes';
  /** What it's called on, when the name alone says too little. */
  receiver?: RegExp;
  not?: RegExp;
  /** Named arguments, properties or fields holding the channel. */
  keys?: string[];
  /** Or its position; the next one when it's an empty string (RabbitMQ's default exchange). */
  at?: number;
  /** Every argument from `at` on is one. */
  rest?: boolean;
  /** Only after `new`. */
  isNew?: boolean;
}

const PRODUCER = /produc|kafka|writer|publish/i;
const CONSUMER = /consum|reader|kafka|subscri/i;
const NATS = /^(nc|js|conn|connection)$|nats|jetstream/i;

const CALLS: Call[] = [
  // Kafka
  {
    on: ['kafka'],
    name: 'send',
    langs: ['js'],
    how: 'publishes',
    keys: ['topic'],
    not: /messaging|fcm|firebase/i,
  },
  { on: ['kafka'], name: 'sendBatch', langs: ['js'], how: 'publishes', keys: ['topic'] },
  { on: ['kafka'], name: 'subscribe', langs: ['js'], how: 'consumes', keys: ['topic', 'topics'] },
  {
    on: ['kafka'],
    name: 'subscribe',
    langs: ['js', 'jvm', 'rust'],
    how: 'consumes',
    receiver: CONSUMER,
    at: 0,
  },
  {
    on: ['kafka'],
    name: 'subscribe',
    langs: ['python'],
    how: 'consumes',
    receiver: CONSUMER,
    keys: ['topics'],
    at: 0,
  },
  {
    on: ['kafka'],
    name: 'produce',
    langs: ['js', 'python'],
    how: 'publishes',
    receiver: PRODUCER,
    keys: ['topic'],
    at: 0,
  },
  ...['send', 'send_and_wait'].map((name): Call => ({
    on: ['kafka'],
    name,
    langs: ['python'],
    how: 'publishes',
    receiver: PRODUCER,
    keys: ['topic'],
    at: 0,
  })),
  ...['KafkaConsumer', 'AIOKafkaConsumer'].map((name): Call => ({
    on: ['kafka'],
    name,
    langs: ['python'],
    how: 'consumes',
    at: 0,
    rest: true,
  })),
  { on: ['kafka'], name: 'KafkaListener', langs: ['jvm'], how: 'consumes', keys: ['topics'] },
  {
    on: ['kafka'],
    name: 'send',
    langs: ['jvm'],
    how: 'publishes',
    receiver: /template|kafka/i,
    at: 0,
  },
  { on: ['kafka'], name: 'ProducerRecord', langs: ['jvm'], how: 'publishes', at: 0 },
  {
    on: ['kafka'],
    name: 'stream',
    langs: ['jvm'],
    how: 'consumes',
    receiver: /builder/i,
    at: 0,
  },
  ...['Message', 'Writer', 'WriterConfig'].map((name): Call => ({
    on: ['kafka'],
    name,
    langs: ['go'],
    how: 'publishes',
    receiver: /kafka/i,
    keys: ['Topic'],
  })),
  { on: ['kafka'], name: 'ProducerMessage', langs: ['go'], how: 'publishes', keys: ['Topic'] },
  {
    on: ['kafka'],
    name: 'Record',
    langs: ['go'],
    how: 'publishes',
    receiver: /kgo/,
    keys: ['Topic'],
  },
  {
    on: ['kafka'],
    name: 'ReaderConfig',
    langs: ['go'],
    how: 'consumes',
    keys: ['Topic', 'GroupTopics'],
  },
  { on: ['kafka'], name: 'SubscribeTopics', langs: ['go'], how: 'consumes', at: 0 },
  { on: ['kafka'], name: 'ConsumePartition', langs: ['go'], how: 'consumes', at: 0 },
  { on: ['kafka'], name: 'ConsumeTopics', langs: ['go'], how: 'consumes', at: 0, rest: true },
  { on: ['kafka'], name: 'ProduceAsync', langs: ['csharp'], how: 'publishes', at: 0 },
  {
    on: ['kafka'],
    name: 'Produce',
    langs: ['csharp'],
    how: 'publishes',
    receiver: PRODUCER,
    at: 0,
  },
  {
    on: ['kafka'],
    name: 'Subscribe',
    langs: ['csharp', 'go'],
    how: 'consumes',
    receiver: CONSUMER,
    at: 0,
  },
  { on: ['kafka'], name: 'to', langs: ['rust'], how: 'publishes', receiver: /Record$/, at: 0 },
  // NestJS, over whichever broker it uses
  ...['EventPattern', 'MessagePattern'].map((name): Call => ({
    on: ['kafka', 'rabbitmq', 'nats'],
    name,
    langs: ['js'],
    how: 'consumes',
    at: 0,
  })),

  // RabbitMQ: an exchange, or the queue when it's published to directly
  { on: ['rabbitmq'], name: 'sendToQueue', langs: ['js'], how: 'publishes', at: 0 },
  {
    on: ['rabbitmq'],
    name: 'publish',
    langs: ['js'],
    how: 'publishes',
    receiver: /^ch|channel|rabbit|amqp/i,
    at: 0,
  },
  {
    on: ['rabbitmq'],
    name: 'consume',
    langs: ['js'],
    how: 'consumes',
    receiver: /^ch|channel|rabbit|amqp/i,
    at: 0,
  },
  { on: ['rabbitmq'], name: 'RabbitSubscribe', langs: ['js'], how: 'consumes', keys: ['queue'] },
  {
    on: ['rabbitmq'],
    name: 'basic_publish',
    langs: ['python'],
    how: 'publishes',
    keys: ['exchange', 'routing_key'],
    at: 0,
  },
  {
    on: ['rabbitmq'],
    name: 'basic_consume',
    langs: ['python'],
    how: 'consumes',
    keys: ['queue'],
    at: 0,
  },
  {
    on: ['rabbitmq'],
    name: 'RabbitListener',
    langs: ['jvm'],
    how: 'consumes',
    keys: ['queues'],
  },
  { on: ['rabbitmq'], name: 'convertAndSend', langs: ['jvm'], how: 'publishes', at: 0 },
  { on: ['rabbitmq'], name: 'basicPublish', langs: ['jvm'], how: 'publishes', at: 0 },
  { on: ['rabbitmq'], name: 'basicConsume', langs: ['jvm'], how: 'consumes', at: 0 },
  {
    on: ['rabbitmq'],
    name: 'Publish',
    langs: ['go'],
    how: 'publishes',
    receiver: /^ch|channel|rabbit|amqp/i,
    at: 0,
  },
  { on: ['rabbitmq'], name: 'PublishWithContext', langs: ['go'], how: 'publishes', at: 1 },
  {
    on: ['rabbitmq'],
    name: 'Consume',
    langs: ['go'],
    how: 'consumes',
    receiver: /^ch|channel|rabbit|amqp/i,
    at: 0,
  },
  { on: ['rabbitmq'], name: 'ConsumeWithContext', langs: ['go'], how: 'consumes', at: 1 },
  ...['BasicPublish', 'BasicPublishAsync'].map((name): Call => ({
    on: ['rabbitmq'],
    name,
    langs: ['csharp'],
    how: 'publishes',
    keys: ['exchange', 'routingKey'],
    at: 0,
  })),
  ...['BasicConsume', 'BasicConsumeAsync'].map((name): Call => ({
    on: ['rabbitmq'],
    name,
    langs: ['csharp'],
    how: 'consumes',
    keys: ['queue'],
    at: 0,
  })),

  // BullMQ
  ...['Queue', 'Bull'].map((name): Call => ({
    on: ['bullmq'],
    name,
    langs: ['js'],
    how: 'publishes',
    at: 0,
    isNew: true,
  })),
  { on: ['bullmq'], name: 'Worker', langs: ['js'], how: 'consumes', at: 0, isNew: true },
  { on: ['bullmq'], name: 'InjectQueue', langs: ['js'], how: 'publishes', at: 0 },
  { on: ['bullmq'], name: 'Processor', langs: ['js'], how: 'consumes', keys: ['name'], at: 0 },

  // NATS
  ...['publish', 'Publish', 'request', 'Request'].map((name): Call => ({
    on: ['nats'],
    name,
    langs: ['js', 'python', 'go', 'jvm', 'rust'],
    how: 'publishes',
    receiver: NATS,
    at: 0,
  })),
  ...['subscribe', 'Subscribe', 'QueueSubscribe', 'queue_subscribe'].map((name): Call => ({
    on: ['nats'],
    name,
    langs: ['js', 'python', 'go', 'jvm', 'rust'],
    how: 'consumes',
    receiver: NATS,
    at: 0,
  })),

  // Amazon SQS, SNS and Kinesis
  ...['SendMessageCommand', 'SendMessageBatchCommand', 'send_message', 'send_message_batch'].map(
    (name): Call => ({
      on: ['sqs'],
      name,
      langs: ['js', 'python'],
      how: 'publishes',
      keys: ['QueueUrl'],
    }),
  ),
  ...['ReceiveMessageCommand', 'receive_message'].map((name): Call => ({
    on: ['sqs'],
    name,
    langs: ['js', 'python'],
    how: 'consumes',
    keys: ['QueueUrl'],
  })),
  {
    on: ['sqs'],
    name: 'create',
    langs: ['js'],
    how: 'consumes',
    receiver: /^Consumer$/,
    keys: ['queueUrl'],
  },
  { on: ['sqs'], name: 'SqsListener', langs: ['jvm'], how: 'consumes', keys: ['value'], at: 0 },
  { on: ['sns'], name: 'PublishCommand', langs: ['js'], how: 'publishes', keys: ['TopicArn'] },
  {
    on: ['sns'],
    name: 'publish',
    langs: ['python'],
    how: 'publishes',
    keys: ['TopicArn'],
  },
  ...['PutRecordCommand', 'PutRecordsCommand', 'put_record', 'put_records'].map((name): Call => ({
    on: ['kinesis'],
    name,
    langs: ['js', 'python'],
    how: 'publishes',
    keys: ['StreamName'],
  })),

  // Google Pub/Sub and Azure Service Bus
  { on: ['pubsub'], name: 'topic', langs: ['js'], how: 'publishes', at: 0 },
  { on: ['pubsub'], name: 'topic_path', langs: ['python'], how: 'publishes', at: 1 },
  { on: ['pubsub'], name: 'Topic', langs: ['go'], how: 'publishes', at: 0 },
  ...['createSender', 'CreateSender'].map((name): Call => ({
    on: ['servicebus'],
    name,
    langs: ['js', 'csharp'],
    how: 'publishes',
    at: 0,
  })),
  ...['createReceiver', 'CreateReceiver', 'CreateProcessor'].map((name): Call => ({
    on: ['servicebus'],
    name,
    langs: ['js', 'csharp'],
    how: 'consumes',
    at: 0,
  })),
  ...['get_queue_sender', 'get_topic_sender'].map((name): Call => ({
    on: ['servicebus'],
    name,
    langs: ['python'],
    how: 'publishes',
    keys: ['queue_name', 'topic_name'],
    at: 0,
  })),
  {
    on: ['servicebus'],
    name: 'get_queue_receiver',
    langs: ['python'],
    how: 'consumes',
    keys: ['queue_name'],
    at: 0,
  },

  // Pulsar
  ...['createProducer', 'ProducerOptions', 'create_producer'].map((name): Call => ({
    on: ['pulsar'],
    name,
    langs: ['js', 'python', 'go'],
    how: 'publishes',
    keys: ['topic', 'Topic'],
    ...(name === 'create_producer' ? { at: 0 } : {}),
  })),
  { on: ['pulsar'], name: 'ConsumerOptions', langs: ['go'], how: 'consumes', keys: ['Topic'] },
  { on: ['pulsar'], name: 'subscribe', langs: ['js'], how: 'consumes', keys: ['topic'] },
  {
    on: ['pulsar'],
    name: 'subscribe',
    langs: ['python'],
    how: 'consumes',
    receiver: /client|pulsar/i,
    keys: ['topic'],
    at: 0,
  },
];

/** The brokers whose topics and queues code is read for (rule ids). */
export const SOURCE_BROKERS: ReadonlySet<string> = new Set(CALLS.flatMap((c) => c.on));

const BY_NAME = new Map<string, Call[]>();
for (const c of CALLS) BY_NAME.set(c.name, [...(BY_NAME.get(c.name) ?? []), c]);

// ── Reading a file ────────────────────────────────────────────────────

/** What an argument says, before constants and settings are looked up. */
type Expr =
  | { is: string }
  /** A setting (environment variable, Spring property), and its default */
  | { setting: string; or?: string }
  /** A constant or variable: `ORDERS_TOPIC`, `Topics.Orders` */
  | { ref: string };

/** What one file says: its calls, and the names it gives to strings. */
export interface SourceFacts {
  calls: Array<{ on: string[]; how: 'publishes' | 'consumes'; names: Expr[]; at: string }>;
  /** `ORDERS_TOPIC = 'orders'`, and `Topics.Orders` for one inside `Topics`. */
  constants: Array<[name: string, value: Expr]>;
}

const MAX_CALLS = 200;
const MAX_CONSTANTS = 500;
/** Calls looked into at most, whatever comes of it. */
const MAX_LOOKED_AT = 2000;
/** An argument list longer than this isn't read. */
const MAX_ARGUMENTS = 6000;

const isWord = (c: string | undefined) => c !== undefined && /[\w$]/.test(c);

/** The text with its comments blanked out (same length, same lines). */
function withoutComments(text: string, lang: SourceLanguage): string {
  const out: string[] = [];
  const blank = (from: number, to: number) => {
    out.push(text.slice(from, to).replace(/[^\n]/g, ' '));
  };
  let i = 0;
  let kept = 0;
  const skipTo = (end: number) => {
    out.push(text.slice(kept, i));
    blank(i, end);
    i = kept = end;
  };
  const endOf = (mark: string, from: number) => {
    const at = text.indexOf(mark, from);
    return at < 0 ? text.length : at + mark.length;
  };
  while (i < text.length) {
    const c = text[i];
    const next = text[i + 1];
    if (lang === 'python') {
      if (c === '#') {
        const end = text.indexOf('\n', i);
        skipTo(end < 0 ? text.length : end);
        continue;
      }
      if ((c === '"' || c === "'") && next === c && text[i + 2] === c) {
        skipTo(endOf(c.repeat(3), i + 3));
        continue;
      }
    } else if (c === '/' && next === '/') {
      const end = text.indexOf('\n', i);
      skipTo(end < 0 ? text.length : end);
      continue;
    } else if (c === '/' && next === '*') {
      skipTo(endOf('*/', i + 2));
      continue;
    }
    if (c === '"' || c === "'" || c === '`') i = endOfString(text, i);
    else i++;
  }
  out.push(text.slice(kept));
  return out.join('');
}

/** Just past the string starting at `at` (one line, except a backtick's). */
function endOfString(text: string, at: number): number {
  const quote = text[at];
  for (let i = at + 1; i < text.length; i++) {
    const c = text[i];
    if (c === '\\') i++;
    else if (c === quote) return i + 1;
    else if (c === '\n' && quote !== '`') return i;
  }
  return text.length;
}

const CLOSES: Record<string, string> = { '(': ')', '[': ']', '{': '}' };

/** What's between the bracket at `open` and its match, split at the top level's commas. */
function insideOf(text: string, open: number): string[] | null {
  const parts: string[] = [];
  const stack = [CLOSES[text[open]]];
  let from = open + 1;
  const limit = Math.min(text.length, open + MAX_ARGUMENTS);
  for (let i = open + 1; i < limit;) {
    const c = text[i];
    if (c === '"' || c === "'" || c === '`') {
      i = endOfString(text, i);
      continue;
    }
    if (CLOSES[c]) stack.push(CLOSES[c]);
    else if (c === ')' || c === ']' || c === '}') {
      if (stack.pop() !== c) return null;
      if (stack.length === 0) {
        parts.push(text.slice(from, i));
        return parts.map((p) => p.trim()).filter((p, n) => p || n < parts.length - 1);
      }
    } else if (c === ',' && stack.length === 1) {
      parts.push(text.slice(from, i));
      from = i + 1;
    }
    i++;
  }
  return null;
}

const NAMED = /^(?:['"]?)([A-Za-z_]\w*)(?:['"]?)\s*(?::(?!:)|=(?![=>]))\s*/;

/** The value of a named argument or property, on the shallowest level that has it. */
function named(args: string[], keys: string[], depth = 0): string[] {
  const here: string[] = [];
  for (const key of keys) {
    for (const arg of args) {
      const m = NAMED.exec(arg);
      if (m?.[1] === key) here.push(arg.slice(m[0].length));
      // `{ topic, messages }`
      else if (arg === key && depth > 0) here.push(arg);
    }
    if (here.length > 0) return here;
  }
  if (depth >= 4) return [];
  const deeper: string[] = [];
  for (const arg of args) {
    const m = NAMED.exec(arg);
    // What's sent isn't where it's sent
    if (m && /^(messages|value|data|body|payload|headers|key|Value|Headers|Body)$/.test(m[1])) {
      if (m[1] !== 'messages' || !/^\[\s*\{\s*topic\b/.test(arg.slice(m[0].length))) continue;
    }
    const value = m ? arg.slice(m[0].length) : arg;
    const open = /^[&*]?[\w.]*\s*(?=[[{])/.exec(value);
    if (!open) continue;
    const inner = insideOf(value, open[0].length);
    if (inner) deeper.push(...named(inner, keys, depth + 1));
  }
  return deeper;
}

const ENV_CALL =
  /^[\w.:]*(?:getenv|Getenv|environ\.get|GetEnvironmentVariable|env::var|LookupEnv)\(\s*["'](\w{1,100})["']\s*(?:,\s*["']([^"'\n]{1,200})["']\s*)?\)/;
const ENV_READ =
  /^(?:process\.env|Bun\.env|import\.meta\.env|os\.environ)(?:\.(\w{1,100})|\[\s*["'](\w{1,100})["']\s*\])/;
const CONFIG_CALL =
  /^[\w.]{0,80}(?:config|Config|settings|Settings|env|environment)\w{0,20}\.(?:get|getOrThrow|getString|getProperty|require)(?:<\w+>)?\(\s*["']([\w.-]{1,100})["']/;
const DEFAULT = /^\s*!?\s*(?:\?\?|\|\||\?:|or\b)\s*["'`]([^"'`\n]{1,200})["'`]/;
const LIST =
  /^(?:(?:List|Set|Arrays|Collections|ImmutableList|ImmutableSet)\.(?:of|asList|singletonList|singleton)|listOf|setOf|arrayOf|mutableListOf)\s*(?=\()|^(?:&|new\s+(?:string\s*)?\[\s*\d*\s*\]\s*|new\s+List<string>\s*(?:\(\s*\))?\s*|\[\]string|vec!)?\s*(?=[[{])/;

/** What an argument names (nothing when it can't be told). */
function expressions(raw: string, lang: SourceLanguage, depth = 0): Expr[] {
  const text = raw.trim().slice(0, MAX_ARGUMENTS);
  const literal = /^(?:[bru]|@)?(["'`])/i.exec(text);
  if (literal) {
    const start = literal[0].length - 1;
    const end = endOfString(text, start);
    const after = text.slice(end).trim();
    // Not the start of something longer ("orders." + region)
    if (after && !/^(\.(to_string|to_owned|into|as_str)\(\)|as const\b|as string\b)/.test(after))
      return [];
    const value = text.slice(start + 1, end - 1);
    const property = lang === 'jvm' ? /^\\?\$\{([\w.-]+)(?::([^}]*))?\}$/.exec(value) : null;
    if (property) {
      return [{ setting: property[1], ...(property[2] ? { or: property[2] } : {}) }];
    }
    if (literal[1] === '`' && value.includes('${')) return [];
    return [{ is: value }];
  }
  const list = LIST.exec(text);
  if (list && depth < 2) {
    const inner = insideOf(text, list[0].length);
    return (inner ?? []).slice(0, 50).flatMap((v) => expressions(v, lang, depth + 1));
  }
  const env = ENV_CALL.exec(text) ?? ENV_READ.exec(text) ?? CONFIG_CALL.exec(text);
  if (env) {
    const name = env[1] ?? env[2];
    const inCall = ENV_CALL.test(text) ? env[2] : undefined;
    const or = inCall ?? DEFAULT.exec(text.slice(closeAfter(text, env[0].length)))?.[1];
    return [{ setting: name, ...(or ? { or } : {}) }];
  }
  const ref = /^&?((?:[A-Za-z_$][\w$]*)(?:(?:\.|::|\?\.)[A-Za-z_$][\w$]*){0,5})!?$/.exec(text);
  if (ref) {
    const path = ref[1]
      .replace(/\?\.|::/g, '.')
      .replace(/^(this|self)\./, '')
      .replace(/\.(value|name\(\))$/, '');
    return path ? [{ ref: path }] : [];
  }
  return [];
}

/** Past a `)` closing the call matched up to `at`, if that's what comes next. */
function closeAfter(text: string, at: number): number {
  const m = /^[^()\n]{0,200}\)/.exec(text.slice(at));
  return text[at - 1] === ')' || !m ? at : at + m[0].length;
}

const MODIFIERS =
  '(?:(?:export|public|private|protected|internal|static|final|const|let|var|val|readonly|override|String|string|pub)[ \\t]+){0,6}';
const ASSIGNED = new RegExp(
  `^[ \\t]*${MODIFIERS}([A-Za-z_$][\\w$]{0,80})(?:[ \\t]+string|[ \\t]*:[ \\t]*[\\w&'. ]{1,40})?[ \\t]*:?=[ \\t]*(\\S.{0,300})$`,
  'gm',
);
const SPRING_VALUE = new RegExp(
  `@Value\\([ \\t]*"([^"\\n]{1,200})"[ \\t]*\\)\\s{0,40}${MODIFIERS}([A-Za-z_]\\w{0,80})`,
  'g',
);
const CONTAINER =
  /\b(?:(?:enum|class|interface|object|struct|record)[ \t]+([A-Za-z_]\w{0,80})[^{;\n]{0,120}|(?:const|let|var)[ \t]+([A-Za-z_]\w{0,80})[^{;\n=]{0,80}=[ \t]*(?:Object\.freeze\()?)\{/g;
/** Containers read in one file. */
const MAX_CONTAINERS = 200;
const ENTRY = new RegExp(
  `(?:^|[,{;])[ \\t]*${MODIFIERS}['"]?([A-Za-z_]\\w{0,80})['"]?[ \\t]*(?:[:=(])[ \\t]*(["'\`][^"'\`\\n]{1,200}["'\`]|process\\.env\\b[^,;\\n]{1,200})`,
  'gm',
);

/** What a source file says about topics and queues. */
export function readSource(path: string, source: string): SourceFacts {
  const facts: SourceFacts = { calls: [], constants: [] };
  const lang = sourceLanguage(path);
  if (!lang || source.length > MAX_SOURCE_CHARS) return facts;
  const text = withoutComments(source, lang);

  // ── Names given to strings
  const constant = (name: string, value: string) => {
    if (facts.constants.length >= MAX_CONSTANTS) return;
    const [expr, ...more] = expressions(value.replace(/;\s*$/, ''), lang);
    if (expr && more.length === 0 && !('ref' in expr)) facts.constants.push([name, expr]);
  };
  for (const m of text.matchAll(ASSIGNED)) constant(m[1], m[2]);
  for (const m of text.matchAll(SPRING_VALUE)) constant(m[2], `"${m[1]}"`);
  let containers = 0;
  for (const m of text.matchAll(CONTAINER)) {
    if (facts.constants.length >= MAX_CONSTANTS || ++containers > MAX_CONTAINERS) break;
    const open = m.index + m[0].length - 1;
    for (const e of bodyOf(text, open).matchAll(ENTRY)) constant(`${m[1] ?? m[2]}.${e[1]}`, e[2]);
  }

  // ── Calls: every bracket after a name we know
  let lookedAt = 0;
  for (let i = 0; i < text.length && facts.calls.length < MAX_CALLS; i++) {
    const c = text[i];
    if (c === '"' || c === "'" || c === '`') {
      i = endOfString(text, i) - 1;
      continue;
    }
    if (c !== '(' && !(c === '{' && lang === 'go')) continue;
    const callee = calleeBefore(text, i);
    const calls = callee && BY_NAME.get(callee.name);
    if (!calls) continue;
    const fits = calls.filter(
      (call) =>
        call.langs.includes(lang) &&
        (!call.receiver || call.receiver.test(callee.receiver)) &&
        !call.not?.test(callee.receiver) &&
        (!call.isNew || callee.isNew),
    );
    if (fits.length === 0) continue;
    if (++lookedAt > MAX_LOOKED_AT) break;
    const args = insideOf(text, i);
    if (!args) continue;
    for (const call of fits) {
      const names = channelsOf(call, args, lang);
      if (names.length === 0) continue;
      const at = callee.receiver ? `${callee.receiver}.${callee.name}` : callee.name;
      facts.calls.push({ on: call.on, how: call.how, names, at });
    }
  }
  return facts;
}

/** A container's own text (bounded), from its opening brace. */
function bodyOf(text: string, open: number): string {
  let depth = 0;
  const limit = Math.min(text.length, open + 20_000);
  for (let i = open; i < limit;) {
    const c = text[i];
    if (c === '"' || c === "'" || c === '`') {
      i = endOfString(text, i);
      continue;
    }
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return text.slice(open, i);
    i++;
  }
  return '';
}

/** The arguments of a call that name its topics or queues. */
function channelsOf(call: Call, args: string[], lang: SourceLanguage): Expr[] {
  const positional = args.filter((a) => !NAMED.test(a) || /^["'`]/.test(a));
  const empty = (e: Expr) => 'is' in e && e.is === '';
  if (call.keys) {
    for (const key of call.keys) {
      const found = named(args, [key]).flatMap((v) => expressions(v, lang));
      const names = found.filter((e) => !empty(e));
      if (names.length > 0) return names;
    }
  }
  if (call.at === undefined) return [];
  if (call.rest) return positional.slice(call.at).flatMap((v) => expressions(v, lang));
  const first = expressions(positional[call.at] ?? '', lang);
  // RabbitMQ's default exchange: straight to the queue its routing key names
  if (first.length === 1 && empty(first[0])) {
    return expressions(positional[call.at + 1] ?? '', lang).filter((e) => !empty(e));
  }
  return first;
}

/** The name before a bracket, and what it's called on. */
function calleeBefore(
  text: string,
  open: number,
): { name: string; receiver: string; isNew: boolean } | null {
  let i = open - 1;
  const spaces = () => {
    const from = i;
    while (i >= 0 && from - i < 40 && /\s/.test(text[i])) i--;
  };
  const word = () => {
    const end = i + 1;
    while (i >= 0 && end - i < 100 && isWord(text[i])) i--;
    return text.slice(i + 1, end);
  };
  /** Back over a bracketed part (type arguments, a call's own arguments). */
  const over = (close: string, opener: string) => {
    if (text[i] !== close) return true;
    let depth = 0;
    const from = i;
    for (; i >= 0 && from - i < 300; i--) {
      if (text[i] === close) depth++;
      else if (text[i] === opener && --depth === 0) {
        i--;
        return true;
      }
    }
    return false;
  };
  spaces();
  if (!over('>', '<')) return null;
  const name = word();
  if (!name || !BY_NAME.has(name)) return null;
  const before = i;
  spaces();
  let receiver = '';
  if (text[i] === '.' || (text[i] === ':' && text[i - 1] === ':')) {
    i -= text[i] === ':' ? 2 : 1;
    if (text[i] === '?' || text[i] === '!') i--;
    spaces();
    if (!over(')', '(') || !over('>', '<')) return { name, receiver, isNew: false };
    receiver = word();
    return { name, receiver, isNew: false };
  }
  const keyword = i < before ? word() : '';
  // `function send(`, `def publish(`: declaring one isn't calling it
  if (/^(function|def|func|fun|fn|void|async)$/.test(keyword)) return null;
  return { name, receiver, isNew: keyword === 'new' };
}

/** A name that suggests what it holds is a topic or a queue. */
const CHANNEL_NAME = /topic|queue|stream|subject|channel|exchange|event|routing/i;

/** Does a change to a source file change which topics or queues it names? */
export function messagingChanged(path: string, before: string, after: string): boolean {
  const said = (text: string) => {
    const { calls, constants } = readSource(path, text);
    // What its own calls go by, and what sounds like another file's might
    const last = (name: string) => name.split('.').pop()!;
    const used = new Set(
      calls.flatMap((c) => c.names.flatMap((e) => ('ref' in e ? last(e.ref) : []))),
    );
    const names = constants.filter(
      ([name]) => used.has(last(name)) || CHANNEL_NAME.test(name) || CHANNEL_NAME.test(path),
    );
    return JSON.stringify([calls, names]);
  };
  return said(before) !== said(after);
}

// ── Putting files together ────────────────────────────────────────────

export interface ChannelUse {
  path: string;
  /** Technologies the call could be on (rule ids). */
  on: string[];
  how: 'publishes' | 'consumes';
  /** The topic's or queue's name. */
  name: string;
  /** The call that says so: "producer.send". */
  at: string;
}

/** A setting's name as environment variables write it (`app.topics.orders-in` → `APP_TOPICS_ORDERS_IN`). */
const settingKey = (name: string) => name.toUpperCase().replace(/[^A-Z0-9]+/g, '_');

/** `ORDERS_TOPIC`, `OrdersTopic`: a constant's name, not a passing variable's. */
const isConstantName = (name: string) =>
  /^[A-Z][A-Z0-9_]+$/.test(name) || /^[A-Z][a-z0-9]+[A-Z]\w*$/.test(name);

/** "orders", from a queue's URL, a topic's ARN or its full path. */
function shortName(value: string): string {
  if (
    /^https?:\/\/[\w.-]*(sqs|queue)[\w.-]*\//.test(value) ||
    /^(non-)?persistent:\/\//.test(value)
  )
    return value.split('/').pop() ?? '';
  if (/^arn:[\w-]+:(sqs|sns|kinesis):/.test(value)) return value.split(/[:/]/).pop() ?? '';
  const path = /^projects\/[^/]+\/topics\/([^/]+)$/.exec(value);
  return path ? path[1] : value;
}

/**
 * The topics and queues a service's files publish to and consume. A name
 * given by a constant is looked up in its own file, then among the
 * service's; one read from a setting, in the service's configuration. A
 * name that could be two things is neither.
 */
export function channelsIn(
  files: Array<{ path: string; facts: SourceFacts }>,
  settings: ReadonlyMap<string, string>,
  /** Files of the service itself (the others only give constants their values). */
  isOwn: (path: string) => boolean = () => true,
): ChannelUse[] {
  type Values = Map<string, Expr | null>;
  const put = (map: Values, name: string, value: Expr) => {
    const known = map.get(name);
    if (known === undefined) map.set(name, value);
    else if (JSON.stringify(known) !== JSON.stringify(value)) map.set(name, null);
  };
  const shared: Values = new Map();
  for (const { facts } of files) {
    for (const [name, value] of facts.constants) {
      if (name.includes('.') || isConstantName(name)) put(shared, name, value);
    }
  }
  const bySetting = new Map<string, string>();
  for (const [name, value] of settings) {
    if (!bySetting.has(settingKey(name))) bySetting.set(settingKey(name), value);
  }

  const out: ChannelUse[] = [];
  for (const { path, facts } of files) {
    if (!isOwn(path) || facts.calls.length === 0) continue;
    const local: Values = new Map();
    for (const [name, value] of facts.constants) put(local, name, value);
    const resolve = (e: Expr): string | null => {
      if ('is' in e) return e.is;
      if ('setting' in e) return bySetting.get(settingKey(e.setting)) ?? e.or ?? null;
      const last = e.ref.split('.').pop()!;
      const pair = e.ref.split('.').slice(-2).join('.');
      const found =
        local.get(e.ref) ??
        shared.get(e.ref) ??
        shared.get(pair) ??
        (isConstantName(last) || e.ref === last ? local.get(last) : undefined) ??
        (isConstantName(last) ? shared.get(last) : undefined);
      if (found) return 'ref' in found ? null : resolve(found);
      // `env.ORDERS_TOPIC`, `settings.ORDERS_TOPIC`
      return found === undefined && /^[A-Z][A-Z0-9_]+$/.test(last)
        ? (bySetting.get(settingKey(last)) ?? null)
        : null;
    };
    for (const call of facts.calls) {
      for (const e of call.names) {
        const value = resolve(e);
        const name = value === null ? '' : shortName(value.trim());
        if (name) out.push({ path, on: call.on, how: call.how, name, at: call.at });
      }
    }
  }
  return out;
}
