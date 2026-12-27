/**
 * What a repository's Terraform sets up: the functions and containers it
 * runs, the queues, topics, databases and caches it creates, and which gets
 * which (a queue's address in a function's environment, a queue that
 * triggers it). Local modules are followed; well-known ones from the
 * registry are known by what they make. State and `.tfvars` files are never
 * read, so what only they say is left out.
 */
import { dict, isDict } from './gotemplate.js';
import { HclError, parseHcl, type Block, type Body, type Expr } from './hcl.js';
import type { Workload } from './wiring.js';

export const isTerraformFile = (path: string) =>
  /\.tf$/.test(path) && !/(^|\/)\.terraform\//.test(path);

/** All the evaluating one repository gets (about a second at worst). */
const BUDGET = 1_000_000;
const MAX_INSTANCES = 50;
const MAX_MODULE_DEPTH = 6;
/** Modules applied and resources made, all instances counted. */
const MAX_MODULES = 1000;
const MAX_THINGS = 5000;
const MAX_TEXT = 4000;
const MAX_LIST = 500;
/** How deep an expression, or a chain of things named after each other, is followed. */
const MAX_DEPTH = 300;

class OutOfBudget extends Error {}

// ── Values ────────────────────────────────────────────────────────────

/** What can't be known without running it. */
const UNKNOWN = Symbol('unknown');

/** A resource (or a registry module that makes one), once for each instance. */
class Thing {
  name: string | null = null;
  constructor(
    readonly type: string,
    readonly label: string,
    readonly body: Body,
    readonly scope: Scope,
    readonly file: string,
  ) {}
}
/** An attribute of a resource that's only known once it exists: its address, its ARN. */
class Ref {
  constructor(
    readonly thing: Thing,
    readonly attribute: string | null,
  ) {}
}
/** Text with references in it. */
class Text {
  constructor(readonly parts: Array<string | Ref>) {}
}
type Declared<T> = { all: Map<string, T>; single: boolean };
/** `var`, `local`, `module`, `data`, or a resource type: something names are looked up in. */
class Namespace {
  constructor(readonly find: (name: string) => unknown) {}
}
/** Every instance of a `count` or `for_each`. */
class Instances {
  constructor(readonly all: Map<string, unknown>) {}
}

/** An expression worked out when it's asked for: everything's declared by then. */
class Lazy {
  value: unknown;
  state: 'waiting' | 'busy' | 'done' = 'waiting';
  constructor(
    readonly expr: Expr,
    readonly scope: Scope,
  ) {}
}

interface Scope {
  module: Module;
  /** `each`, `count`, and names a `for` gives. */
  names: Map<string, unknown>;
}

interface Module {
  dir: string;
  depth: number;
  variables: Map<string, Lazy>;
  locals: Map<string, Lazy>;
  things: Map<string, Declared<Thing>>;
  modules: Map<string, Declared<Module | Thing>>;
  outputs: Map<string, Expr>;
}

/** Parts of a name that say where it's deployed, not what it is. */
const PLACE =
  /^(env|environment|environment_name|env_name|app_env|stage|stage_name|tier|workspace|region|aws_region|location|account|account_id|aws_account_id|project|project_id|project_name|gcp_project|namespace|prefix|suffix|name_prefix|name_suffix|resource_prefix|resource_suffix|unique_suffix|org|organization|company|hex|result|b64_url)$/;
const HOLE = '\uFFFC';

/** What a reference ends in (`var.tags.env` → "env"), when it's spelled out. */
function lastName(e: Expr): string | null {
  return e.is === 'get' && e.key.is === 'value' && typeof e.key.value === 'string'
    ? e.key.value
    : null;
}
const isPlace = (e: Expr): boolean => PLACE.test(lastName(e) ?? '');

// ── Reading the files ─────────────────────────────────────────────────

const dirOf = (path: string) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '.');
function resolvePath(dir: string, to: string): string {
  const parts = dir === '.' ? [] : dir.split('/');
  for (const p of to.split('/')) {
    if (p === '..') parts.pop();
    else if (p && p !== '.') parts.push(p);
  }
  return parts.join('/') || '.';
}
const PRODUCTION = /^(prod|production|live)$/;
const REHEARSAL =
  /^(dev|development|stag|stage|staging|test|testing|qa|uat|sandbox|preview|preprod)$/;

/** Registry modules, as the resource they make. */
const REGISTRY: Array<[RegExp, string]> = [
  [/\/sqs\/aws/, 'aws_sqs_queue'],
  [/\/sns\/aws/, 'aws_sns_topic'],
  [/\/lambda\/aws/, 'aws_lambda_function'],
  [/\/rds-aurora\/aws/, 'aws_rds_cluster'],
  [/\/rds\/aws/, 'aws_db_instance'],
  [/\/elasticache\/aws/, 'aws_elasticache_cluster'],
  [/\/msk[\w-]*\/aws/, 'aws_msk_cluster'],
  [/\/dynamodb-table\/aws/, 'aws_dynamodb_table'],
  [/\/s3-bucket\/aws/, 'aws_s3_bucket'],
  [/\/pubsub\/google/, 'google_pubsub_topic'],
  [/\/memorystore\/google/, 'google_redis_instance'],
  [/\/sql-db\/google\/\/modules\/mysql/, 'google_sql_mysql'],
  [/\/sql-db\/google/, 'google_sql_postgresql'],
];

export interface TerraformFound {
  workloads: Workload[];
  /** Technologies it sets up (rule ids), whether or not something here uses them. */
  technologies: string[];
  /** All of it was worked through. */
  complete: boolean;
}

export function terraformWorkloads(
  files: string[],
  read: (path: string) => string | undefined,
): TerraformFound {
  const found: TerraformFound = { workloads: [], technologies: [], complete: true };
  const blocksIn = new Map<string, Array<{ block: Block; file: string }>>();
  for (const f of files) {
    const text = read(f);
    if (!text) continue;
    try {
      const { blocks } = parseHcl(text);
      const dir = dirOf(f);
      const known = blocksIn.get(dir) ?? [];
      blocksIn.set(dir, known);
      for (const block of blocks) known.push({ block, file: f });
    } catch (err) {
      if (!(err instanceof HclError)) throw err;
    }
  }
  if (blocksIn.size === 0) return found;

  // What's applied: folders no other one uses as a module, production's before its rehearsals'
  const used = new Set<string>();
  for (const [dir, blocks] of blocksIn) {
    for (const { block } of blocks) {
      const source = block.type === 'module' ? block.body.attributes.get('source') : undefined;
      if (source?.is === 'value' && /^\.\.?\//.test(String(source.value)))
        used.add(resolvePath(dir, String(source.value)));
    }
  }
  const roots = Array.from(blocksIn.keys()).filter((d) => !used.has(d));
  const nameOfDir = (d: string) => d.split('/').pop()!.toLowerCase();
  const applied = roots.filter(
    (d) =>
      !REHEARSAL.test(nameOfDir(d)) ||
      !roots.some((o) => dirOf(o) === dirOf(d) && PRODUCTION.test(nameOfDir(o))),
  );
  const reader = new Reader(blocksIn);
  for (const dir of applied) {
    try {
      reader.load(dir, new Map(), 0);
    } catch (err) {
      // Out of budget: what was found so far still counts
      if (!(err instanceof OutOfBudget)) throw err;
      found.complete = false;
    }
  }
  try {
    describe(reader, found);
  } catch (err) {
    if (!(err instanceof OutOfBudget)) throw err;
    found.complete = false;
  }
  return found;
}

class Reader {
  readonly things: Thing[] = [];
  private left = BUDGET;
  private depth = 0;
  private loaded = 0;
  /** The modules being read, one inside the other. */
  private inside: string[] = [];
  constructor(private blocksIn: Map<string, Array<{ block: Block; file: string }>>) {}

  private add(thing: Thing) {
    if (this.things.push(thing) > MAX_THINGS) throw new OutOfBudget();
  }

  load(dir: string, given: Map<string, Lazy>, depth: number): Module {
    if (++this.loaded > MAX_MODULES) throw new OutOfBudget();
    this.inside.push(dir);
    const module = this.read(dir, given, depth);
    this.inside.pop();
    return module;
  }

  private read(dir: string, given: Map<string, Lazy>, depth: number): Module {
    const module: Module = {
      dir,
      depth,
      variables: new Map(given),
      locals: new Map(),
      things: new Map(),
      modules: new Map(),
      outputs: new Map(),
    };
    const scope: Scope = { module, names: new Map() };
    const blocks = this.blocksIn.get(dir) ?? [];
    for (const { block } of blocks) {
      const { attributes } = block.body;
      const [label] = block.labels;
      if (block.type === 'variable' && label && !module.variables.has(label)) {
        const value = attributes.get('default');
        if (value) module.variables.set(label, new Lazy(value, scope));
      } else if (block.type === 'locals') {
        for (const [name, expr] of attributes) module.locals.set(name, new Lazy(expr, scope));
      } else if (block.type === 'output' && label) {
        const value = attributes.get('value');
        if (value) module.outputs.set(label, value);
      }
    }
    // Declared before anything is evaluated: they refer to each other in any order
    const things: Array<() => void> = [];
    for (const { block, file } of blocks) {
      const [type, label] = block.labels;
      if ((block.type === 'resource' || block.type === 'data') && type && label) {
        const key = `${block.type === 'data' ? 'data.' : ''}${type}.${label}`;
        const declared: Declared<Thing> = { all: new Map(), single: true };
        module.things.set(key, declared);
        const add = (name: string, inner: Scope) => {
          const thing = new Thing(
            block.type === 'data' && type !== 'archive_file' ? `data.${type}` : type,
            label,
            block.body,
            inner,
            file,
          );
          declared.all.set(name, thing);
          this.add(thing);
        };
        if (!block.body.attributes.has('for_each') && !block.body.attributes.has('count'))
          add('', scope);
        else
          things.push(() => {
            declared.single = this.instances(block.body, scope, add);
          });
      }
    }
    for (const { block, file } of blocks) {
      const [label] = block.labels;
      if (block.type !== 'module' || !label) continue;
      const declared: Declared<Module | Thing> = { all: new Map(), single: true };
      module.modules.set(label, declared);
      things.push(() => {
        const from = block.body.attributes.get('source');
        const source = from?.is === 'value' ? String(from.value) : '';
        const local = /^\.\.?\//.test(source) ? resolvePath(dir, source) : null;
        declared.single = this.instances(block.body, scope, (name, inner) => {
          // (a module can't be inside itself)
          if (local !== null && this.inside.includes(local)) return;
          if (local !== null && this.blocksIn.has(local) && depth < MAX_MODULE_DEPTH) {
            const args = new Map<string, Lazy>();
            for (const [k, v] of block.body.attributes) args.set(k, new Lazy(v, inner));
            declared.all.set(name, this.load(local, args, depth + 1));
            return;
          }
          const type = REGISTRY.find(([r]) => r.test(source))?.[1] ?? 'module';
          const thing = new Thing(type, label, block.body, inner, file);
          declared.all.set(name, thing);
          this.add(thing);
        });
      });
    }
    for (const run of things) run();
    return module;
  }

  /** Runs `make` for each instance; true when it's a single one (no count or for_each). */
  private instances(body: Body, scope: Scope, make: (name: string, inner: Scope) => void) {
    const { attributes } = body;
    const each = attributes.get('for_each');
    const count = attributes.get('count');
    const one = (name: string, names: Array<[string, unknown]>) =>
      make(name, { module: scope.module, names: new Map([...scope.names, ...names]) });
    if (each) {
      const over = this.eval(each, scope);
      const items: Array<[string, unknown]> | null = isDict(over)
        ? Object.entries(over)
        : Array.isArray(over)
          ? over.map((v) => [textOf(v), v])
          : null;
      if (!items)
        one('', [
          [
            'each',
            dict([
              ['key', UNKNOWN],
              ['value', UNKNOWN],
            ]),
          ],
        ]);
      for (const [key, value] of (items ?? []).slice(0, MAX_INSTANCES))
        one(key, [
          [
            'each',
            dict([
              ['key', key || UNKNOWN],
              ['value', value],
            ]),
          ],
        ]);
      return false;
    }
    if (count) {
      const n = this.eval(count, scope);
      const times = typeof n === 'number' ? Math.min(n, MAX_INSTANCES) : 1;
      for (let i = 0; i < times; i++) one(String(i), [['count', dict([['index', i]])]]);
      return false;
    }
    one('', []);
    return true;
  }

  private spend(cost = 1) {
    this.left -= cost;
    if (this.left < 0) throw new OutOfBudget();
  }

  eval(e: Expr, scope: Scope): unknown {
    this.spend();
    return this.deeper(() => this.evaluate(e, scope), UNKNOWN);
  }

  /** `read`, unless it's too far down already. */
  deeper<T>(read: () => T, otherwise: T): T {
    if (this.depth >= MAX_DEPTH) return otherwise;
    this.depth++;
    try {
      return read();
    } finally {
      this.depth--;
    }
  }

  private evaluate(e: Expr, scope: Scope): unknown {
    switch (e.is) {
      case 'value':
        return e.value;
      case 'template':
        return this.template(e.parts, scope);
      case 'ref':
        return this.namespace(e.root, scope);
      case 'get': {
        const from = this.eval(e.from, scope);
        const key = this.eval(e.key, scope);
        // `sizes[var.env]`: production's, or any
        if (isDict(from) && e.key.is !== 'value' && isPlace(e.key)) {
          const prod = Object.keys(from).find((k) => PRODUCTION.test(k)) ?? Object.keys(from)[0];
          return prod === undefined ? UNKNOWN : from[prod];
        }
        return this.get(from, key);
      }
      case 'splat': {
        const from = this.eval(e.from, scope);
        if (from instanceof Instances) return Array.from(from.all.values());
        return Array.isArray(from) ? from : from === null || from === UNKNOWN ? from : [from];
      }
      case 'call':
        return this.call(e.name, e.args, scope);
      case 'list':
        return e.items.slice(0, MAX_LIST).map((x) => this.eval(x, scope));
      case 'object': {
        const out = dict();
        for (const [k, v] of e.entries) {
          const key = this.eval(k, scope);
          if (typeof key === 'string' || typeof key === 'number') out[key] = this.eval(v, scope);
        }
        return out;
      }
      case 'for': {
        const over = this.eval(e.over, scope);
        const items: Array<[unknown, unknown]> = Array.isArray(over)
          ? over.map((v, i) => [e.key ? i : i, v])
          : isDict(over)
            ? Object.entries(over)
            : over instanceof Instances
              ? Array.from(over.all)
              : [];
        const list: unknown[] = [];
        const map = dict();
        for (const [key, value] of items.slice(0, MAX_LIST)) {
          const names = new Map(scope.names);
          if (e.names.length > 1) names.set(e.names[0], key);
          names.set(e.names[e.names.length - 1], value);
          const inner = { module: scope.module, names };
          if (e.when && this.eval(e.when, inner) === false) continue;
          const v = this.eval(e.value, inner);
          if (!e.key) list.push(v);
          else {
            const k = this.eval(e.key, inner);
            if (typeof k === 'string' || typeof k === 'number') map[k] = v;
          }
        }
        return e.key ? map : list;
      }
      case 'if': {
        const test = this.eval(e.test, scope);
        // Not known (or up to the environment): as if it were so
        return this.eval(test === false ? e.otherwise : e.then, scope);
      }
      case 'not': {
        const v = this.eval(e.of, scope);
        return typeof v === 'boolean' ? !v : UNKNOWN;
      }
      case 'op': {
        if (isPlace(e.left) || isPlace(e.right)) return UNKNOWN;
        const [a, b] = [this.eval(e.left, scope), this.eval(e.right, scope)];
        if (e.op === '&&')
          return a === false || b === false ? false : a === true && b === true ? true : UNKNOWN;
        if (e.op === '||')
          return a === true || b === true ? true : a === false && b === false ? false : UNKNOWN;
        const plain = (v: unknown) =>
          v === null || ['string', 'number', 'boolean'].includes(typeof v);
        if (!plain(a) || !plain(b)) return UNKNOWN;
        if (e.op === '==') return a === b;
        if (e.op === '!=') return a !== b;
        if (typeof a !== 'number' || typeof b !== 'number') return UNKNOWN;
        switch (e.op) {
          case '<':
            return a < b;
          case '>':
            return a > b;
          case '<=':
            return a <= b;
          case '>=':
            return a >= b;
          case '+':
            return a + b;
          case '-':
            return a - b;
          case '*':
            return a * b;
          case '/':
            return b ? a / b : UNKNOWN;
          default:
            return b ? a % b : UNKNOWN;
        }
      }
    }
  }

  private template(exprs: Expr[], scope: Scope): unknown {
    const parts: Array<string | Ref> = [];
    for (const e of exprs) {
      if (e.is !== 'value' && isPlace(e)) {
        parts.push(HOLE);
        continue;
      }
      const v = this.eval(e, scope);
      if (v instanceof Ref) parts.push(v.thing.type.startsWith('random_') ? HOLE : v);
      else if (v instanceof Text) parts.push(...v.parts);
      else if (typeof v === 'string') parts.push(v || HOLE);
      else if (typeof v === 'number' || typeof v === 'boolean') parts.push(String(v));
      else parts.push(HOLE);
    }
    return this.assembled(parts);
  }

  private force(lazy: Lazy | undefined): unknown {
    // (busy: it's defined by itself)
    if (!lazy || lazy.state === 'busy') return UNKNOWN;
    if (lazy.state === 'waiting') {
      lazy.state = 'busy';
      lazy.value = this.eval(lazy.expr, lazy.scope);
      lazy.state = 'done';
    }
    return lazy.value;
  }

  private namespace(root: string, scope: Scope): unknown {
    if (scope.names.has(root)) return scope.names.get(root);
    const { module } = scope;
    switch (root) {
      case 'var':
        return new Namespace((n) => this.force(module.variables.get(n)));
      case 'local':
        return new Namespace((n) => this.force(module.locals.get(n)));
      case 'path':
        return new Namespace((n) => (n === 'module' ? module.dir : UNKNOWN));
      case 'data':
        return new Namespace(
          (type) => new Namespace((n) => valueOf(module.things.get(`data.${type}.${n}`))),
        );
      case 'module':
        return new Namespace((n) => valueOf(module.modules.get(n)));
      default:
        return new Namespace((n) => valueOf(module.things.get(`${root}.${n}`)));
    }
  }

  private get(from: unknown, key: unknown): unknown {
    if (from instanceof Ref) {
      // `aws_x.y.endpoint[0].address`: still that resource's
      const more = typeof key === 'string' && from.attribute === null ? key : from.attribute;
      return new Ref(from.thing, more);
    }
    if (typeof key !== 'string' && typeof key !== 'number') return UNKNOWN;
    const name = String(key);
    if (from instanceof Namespace) return from.find(name);
    if (from instanceof Instances) return from.all.get(name) ?? UNKNOWN;
    if (from instanceof ModuleValue) {
      const output = from.module.outputs.get(name);
      return output ? this.eval(output, { module: from.module, names: new Map() }) : UNKNOWN;
    }
    if (Array.isArray(from)) return (from as unknown[])[Number(key)] ?? UNKNOWN;
    if (isDict(from)) return Object.hasOwn(from, name) ? from[name] : UNKNOWN;
    return UNKNOWN;
  }

  private call(name: string, args: Expr[], scope: Scope): unknown {
    if (name === 'contains' && args.some(isPlace)) return UNKNOWN;
    const v = args.slice(0, MAX_LIST).map((a) => this.eval(a, scope));
    this.spend(v.reduce<number>((n, x) => n + (Array.isArray(x) ? x.length / 4 : 1), 0));
    const lists = () =>
      v.flatMap((x) => (Array.isArray(x) ? (x as unknown[]) : [])).slice(0, MAX_LIST);
    const text = (f: (s: string) => string) =>
      typeof v[0] === 'string' ? f(v[0]) : (v[0] ?? UNKNOWN);
    switch (name) {
      // What a value is written as doesn't matter here: it's read as itself
      case 'jsonencode':
      case 'jsondecode':
      case 'yamlencode':
      case 'toset':
      case 'tolist':
      case 'tomap':
      case 'tostring':
      case 'tonumber':
      case 'sensitive':
      case 'nonsensitive':
      case 'one':
        return name === 'one' && Array.isArray(v[0]) ? v[0][0] : (v[0] ?? UNKNOWN);
      case 'merge':
        return dict(v.flatMap((x) => (isDict(x) ? Object.entries(x) : [])).slice(0, MAX_LIST));
      case 'concat':
        return lists();
      case 'flatten':
        return lists()
          .flatMap((x) => (Array.isArray(x) ? (x as unknown[]) : [x]))
          .slice(0, MAX_LIST);
      case 'distinct':
      case 'compact':
      case 'sort':
        return Array.from(new Set(lists())).filter((x) => x !== '' && x !== null);
      case 'keys':
        return isDict(v[0]) ? Object.keys(v[0]) : UNKNOWN;
      case 'values':
        return v[0] instanceof Instances
          ? Array.from(v[0].all.values())
          : isDict(v[0])
            ? Object.values(v[0])
            : UNKNOWN;
      case 'lookup': {
        const at = this.get(v[0], v[1]);
        return at === UNKNOWN ? (v[2] ?? UNKNOWN) : at;
      }
      case 'element':
        return Array.isArray(v[0]) && v[0].length > 0 && typeof v[1] === 'number'
          ? (v[0] as unknown[])[v[1] % v[0].length]
          : UNKNOWN;
      case 'length':
        return Array.isArray(v[0])
          ? v[0].length
          : isDict(v[0])
            ? Object.keys(v[0]).length
            : UNKNOWN;
      case 'try':
        return v.find((x) => x !== UNKNOWN) ?? UNKNOWN;
      case 'coalesce':
        return v.find((x) => x !== UNKNOWN && x !== null && x !== '') ?? UNKNOWN;
      case 'contains':
        return Array.isArray(v[0]) && v[1] !== UNKNOWN ? v[0].includes(v[1]) : UNKNOWN;
      case 'lower':
        return text((s) => s.toLowerCase());
      case 'upper':
        return text((s) => s.toUpperCase());
      case 'trimspace':
        return text((s) => s.trim());
      case 'replace':
        return text((s) =>
          typeof v[1] === 'string' && typeof v[2] === 'string' && v[1] && !v[1].startsWith('/')
            ? this.replaced(s.slice(0, MAX_TEXT), v[1], v[2])
            : s,
        );
      case 'substr':
      case 'trimsuffix':
      case 'trimprefix':
        return v[0] ?? UNKNOWN;
      case 'split':
        return typeof v[0] === 'string' && typeof v[1] === 'string' && v[0]
          ? v[1].split(v[0]).slice(0, MAX_LIST)
          : UNKNOWN;
      case 'join': {
        if (!Array.isArray(v[1]) || typeof v[0] !== 'string') return UNKNOWN;
        const sep = v[0];
        const list = args[1].is === 'list' ? args[1].items : null;
        return this.joined(
          (v[1] as unknown[]).flatMap((x, i) => {
            const part = list && isPlace(list[i]) ? UNKNOWN : x;
            return i ? [sep, part] : [part];
          }),
        );
      }
      case 'format': {
        if (typeof v[0] !== 'string') return UNKNOWN;
        let n = 0;
        const parts: unknown[] = [];
        for (const piece of v[0].split(/(%[sdvq])/).slice(0, MAX_LIST)) {
          if (!/^%[sdvq]$/.test(piece)) parts.push(piece);
          else {
            n++;
            parts.push(args[n] && !isPlace(args[n]) ? v[n] : UNKNOWN);
          }
        }
        return this.joined(parts);
      }
      default:
        return UNKNOWN;
    }
  }

  private replaced(text: string, from: string, to: string): string {
    const parts = text.split(from);
    this.spend((parts.length * to.length) / 64);
    return parts.join(to).slice(0, MAX_TEXT);
  }

  /** Parts put together as text, unless they refer to a resource. */
  private assembled(parts: Array<string | Ref>): unknown {
    let size = 0;
    for (const p of parts) size += typeof p === 'string' ? p.length : 1;
    this.spend(parts.length + size / 64);
    if (parts.length > MAX_LIST) return UNKNOWN;
    if (parts.some((p) => p instanceof Ref)) return size > MAX_TEXT ? UNKNOWN : new Text(parts);
    return filled(parts.join('').slice(0, MAX_TEXT)) || UNKNOWN;
  }

  private joined(values: unknown[]): unknown {
    const parts = values.flatMap((v): Array<string | Ref> => {
      if (v instanceof Ref) return [v];
      if (v instanceof Text) return v.parts;
      return typeof v === 'string' || typeof v === 'number' ? [String(v)] : [HOLE];
    });
    return this.assembled(parts);
  }

  // ── Looking inside a resource

  attribute(thing: Thing, name: string): unknown {
    const e = thing.body.attributes.get(name);
    return e ? this.eval(e, thing.scope) : UNKNOWN;
  }

  /** Its blocks of a type, those a `dynamic` block makes included. */
  blocks(at: { body: Body; scope: Scope }, type: string): Array<{ body: Body; scope: Scope }> {
    const out: Array<{ body: Body; scope: Scope }> = [];
    for (const b of at.body.blocks) {
      if (b.type === type) out.push({ body: b.body, scope: at.scope });
      if (b.type !== 'dynamic' || b.labels[0] !== type) continue;
      const content = b.body.blocks.find((c) => c.type === 'content');
      const over = b.body.attributes.get('for_each');
      if (!content || !over) continue;
      const items = this.eval(over, at.scope);
      const iterator = b.body.attributes.get('iterator');
      const name = iterator?.is === 'ref' ? iterator.root : type;
      const entries: Array<[unknown, unknown]> = isDict(items)
        ? Object.entries(items)
        : Array.isArray(items)
          ? items.map((v) => [v, v])
          : [];
      for (const [key, value] of entries.slice(0, MAX_LIST)) {
        this.spend();
        const names = new Map(at.scope.names);
        names.set(
          name,
          dict([
            ['key', key],
            ['value', value],
          ]),
        );
        out.push({ body: content.body, scope: { module: at.scope.module, names } });
      }
    }
    return out;
  }
  within(at: { body: Body; scope: Scope }, ...path: string[]) {
    let here = [at];
    for (const type of path) here = here.flatMap((x) => this.blocks(x, type)).slice(0, MAX_LIST);
    return here;
  }
  value(at: { body: Body; scope: Scope }, name: string): unknown {
    const e = at.body.attributes.get(name);
    return e ? this.eval(e, at.scope) : UNKNOWN;
  }
}

/** A local module's instance, for its outputs. */
class ModuleValue {
  constructor(readonly module: Module) {}
}

function valueOf(d: Declared<Thing | Module> | undefined): unknown {
  if (!d) return UNKNOWN;
  const wrap = (x: Thing | Module) => (x instanceof Thing ? new Ref(x, null) : new ModuleValue(x));
  if (d.single) {
    const [only] = d.all.values();
    return only ? wrap(only) : UNKNOWN;
  }
  return new Instances(new Map(Array.from(d.all, ([k, x]) => [k, wrap(x)])));
}

/** Text without the parts that aren't known: "shop--orders" and "-orders" tidied. */
function filled(text: string): string {
  if (!text.includes(HOLE)) return text;
  if (text.includes('://')) return text.split(HOLE).join('localhost');
  return text
    .split(HOLE)
    .map((p, i, all) => {
      const from = i > 0 ? p.replace(/^[-_.]+/, '') : p;
      return i < all.length - 1 ? from.replace(/[-_.]+$/, '') : from;
    })
    .filter(Boolean)
    .join('-');
}

const textOf = (v: unknown): string =>
  typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? String(v) : '';

// ── What the resources are ────────────────────────────────────────────

interface Store {
  technology: string;
  name?: string;
}

/** Resource types that are a technology, and where a topic's or queue's name is. */
const CHANNELS: Record<string, [technology: string, name: string]> = {
  aws_sqs_queue: ['sqs', 'name'],
  aws_sns_topic: ['sns', 'name'],
  aws_kinesis_stream: ['kinesis', 'name'],
  google_pubsub_topic: ['pubsub', 'name'],
  azurerm_servicebus_queue: ['servicebus', 'name'],
  azurerm_servicebus_topic: ['servicebus', 'name'],
  kafka_topic: ['kafka', 'name'],
  confluent_kafka_topic: ['kafka', 'topic_name'],
  aiven_kafka_topic: ['kafka', 'topic_name'],
  rabbitmq_queue: ['rabbitmq', 'name'],
  rabbitmq_exchange: ['rabbitmq', 'name'],
};
const TECHNOLOGIES: Record<string, string> = {
  aws_dynamodb_table: 'dynamodb',
  aws_s3_bucket: 's3',
  aws_msk_cluster: 'kafka',
  aws_msk_serverless_cluster: 'kafka',
  aws_docdb_cluster: 'mongodb',
  mongodbatlas_cluster: 'mongodb',
  mongodbatlas_advanced_cluster: 'mongodb',
  aws_opensearch_domain: 'elasticsearch',
  aws_elasticsearch_domain: 'elasticsearch',
  aws_keyspaces_table: 'cassandra',
  google_redis_instance: 'redis',
  azurerm_redis_cache: 'redis',
  azurerm_servicebus_namespace: 'servicebus',
  google_sql_mysql: 'mysql',
  google_sql_postgresql: 'postgres',
  azurerm_postgresql_flexible_server: 'postgres',
  azurerm_postgresql_server: 'postgres',
  azurerm_mysql_flexible_server: 'mysql',
};
/** Databases made on a server: their name, and which server. */
const DATABASES: Record<string, string> = {
  google_sql_database: 'instance',
  azurerm_postgresql_flexible_server_database: 'server_id',
  azurerm_postgresql_database: 'server_name',
  azurerm_mysql_flexible_database: 'server_name',
};

const WORKLOADS = new Set([
  'module',
  'aws_lambda_function',
  'aws_ecs_task_definition',
  'aws_apprunner_service',
  'google_cloud_run_service',
  'google_cloud_run_v2_service',
  'google_cloud_run_v2_job',
  'google_cloudfunctions_function',
  'google_cloudfunctions2_function',
  'azurerm_linux_function_app',
  'azurerm_windows_function_app',
  'azurerm_linux_web_app',
  'azurerm_windows_web_app',
  'azurerm_container_app',
  'kubernetes_deployment',
  'kubernetes_deployment_v1',
  'kubernetes_stateful_set',
  'kubernetes_stateful_set_v1',
  'kubernetes_cron_job',
  'kubernetes_cron_job_v1',
]);

/** Containers beside the one that matters. */
const SIDECAR = /(fluent|datadog|envoy|xray|otel|collector|log[-_]?router|newrelic|proxy|agent)/i;
const ENV_ARGUMENTS =
  /^(env|envs|env_vars|environment|environments?_variables|environment_vars|app_settings|variables|container_env(ironment)?|secrets?)$/;

function describe(r: Reader, found: TerraformFound): void {
  const technologies = new Set<string>();

  const nameOf = (thing: Thing): string => {
    if (thing.name !== null) return thing.name;
    // (one whose name is another's, whose name is this one's)
    thing.name = thing.label.replace(/_/g, '-');
    const at = { body: thing.body, scope: thing.scope };
    const [metadata] = r.blocks(at, 'metadata');
    const given = r.deeper(
      () =>
        [
          ...(CHANNELS[thing.type.replace(/^data\./, '')]?.slice(1) ?? []),
          'function_name',
          'family',
          'topic',
          'service_name',
          'name',
        ]
          .map((a) => r.value(at, a))
          .concat(metadata ? [r.value(metadata, 'name')] : [])
          .map((v) => written(v))
          .find((s) => s && !s.includes('://') && s !== 'this' && s !== 'main'),
      undefined,
    );
    if (given) thing.name = given;
    return thing.name;
  };
  const hostOf = (thing: Thing) =>
    nameOf(thing)
      .toLowerCase()
      .replace(/[^a-z0-9.-]+/g, '-');

  /** A value as text, with each resource it refers to as `as` says. */
  function written(v: unknown, as: (ref: Ref) => string = nameIn): string {
    if (v instanceof Ref) return as(v);
    if (v instanceof Text)
      return filled(v.parts.map((p) => (typeof p === 'string' ? p : as(p) || HOLE)).join('')).slice(
        0,
        MAX_TEXT,
      );
    return textOf(v);
  }
  function nameIn(ref: Ref): string {
    return ref.attribute === null ||
      /^(name|id|function_name|family|bucket|topic_name|repository_url|image_uri)$/.test(
        ref.attribute,
      )
      ? nameOf(ref.thing)
      : '';
  }
  const refsIn = (v: unknown): Thing[] =>
    v instanceof Ref
      ? [v.thing]
      : v instanceof Text
        ? v.parts.flatMap((p) => (p instanceof Ref ? [p.thing] : []))
        : [];

  // ── Stores: queues, topics, databases, caches
  const databasesOn = new Map<Thing, string[]>();
  for (const t of r.things) {
    const server = DATABASES[t.type];
    if (!server) continue;
    for (const on of refsIn(r.attribute(t, server)))
      databasesOn.set(on, [...(databasesOn.get(on) ?? []), nameOf(t)]);
  }
  const stores = new Map<Thing, Store | null>();
  const storeOf = (thing: Thing): Store | null => {
    const known = stores.get(thing);
    if (known !== undefined) return known;
    stores.set(thing, null);
    const store = r.deeper(() => readStore(thing), null);
    stores.set(thing, store);
    if (store) technologies.add(store.technology);
    return store;
  };
  const readStore = (thing: Thing): Store | null => {
    const type = thing.type.replace(/^data\./, '');
    const channel = CHANNELS[type];
    if (channel) return { technology: channel[0], name: nameOf(thing) };
    if (Object.hasOwn(DATABASES, type)) {
      const [server] = refsIn(r.attribute(thing, DATABASES[type]));
      const on = server && storeOf(server);
      return on ? { technology: on.technology, name: nameOf(thing) } : null;
    }
    const engine = (...names: string[]) =>
      names.map((n) => written(r.attribute(thing, n)).toLowerCase()).find(Boolean) ?? '';
    const sql = (e: string): string | null =>
      /postgres/.test(e) ? 'postgres' : /mysql|mariadb/.test(e) ? 'mysql' : null;
    const only = databasesOn.get(thing);
    switch (type) {
      case 'aws_db_instance':
      case 'aws_rds_cluster': {
        const technology = sql(engine('engine'));
        const name = written(
          r.attribute(thing, type === 'aws_db_instance' ? 'db_name' : 'database_name'),
        );
        return technology ? { technology, ...(name ? { name } : {}) } : null;
      }
      case 'google_sql_database_instance': {
        const technology = sql(engine('database_version'));
        return technology ? { technology, ...(only?.length === 1 ? { name: only[0] } : {}) } : null;
      }
      case 'aws_elasticache_cluster':
      case 'aws_elasticache_replication_group':
      case 'aws_elasticache_serverless_cache':
        return { technology: engine('engine') === 'memcached' ? 'memcached' : 'redis' };
      case 'aws_mq_broker':
        return engine('engine_type') === 'rabbitmq' ? { technology: 'rabbitmq' } : null;
      case 'google_pubsub_subscription': {
        const [topic] = refsIn(r.attribute(thing, 'topic'));
        return topic ? storeOf(topic) : null;
      }
      default:
        return Object.hasOwn(TECHNOLOGIES, type)
          ? {
              technology: TECHNOLOGIES[type],
              ...(only?.length === 1 ? { name: only[0] } : {}),
            }
          : null;
    }
  };

  // ── Workloads: what runs, with its settings
  const runs = new Map<Thing, Workload>();
  const make = (
    thing: Thing,
    image: unknown,
    settings: Array<[string, unknown]>,
    also: string[],
  ) => {
    const name = nameOf(thing);
    const label = thing.label.replace(/_/g, '-');
    const workload: Workload = {
      name: hostOf(thing),
      aliases: [],
      image: written(image) || null,
      build: null,
      env: [],
      dependsOn: [],
      file: thing.file,
      deployed: true,
      names: Array.from(
        new Set(
          [name, label, ...also]
            .filter((n) => n && !/^(this|main|default|app|service|function|lambda)$/.test(n))
            .flatMap((n) => [
              n,
              n.replace(/_/g, '-'),
              n.replace(/[-_](lambda|function|fn|service|svc|task|app)$/, ''),
            ]),
        ),
      ),
      uses: [],
    };
    for (const [setting, v] of settings.slice(0, MAX_LIST)) {
      let isStore = false;
      for (const t of refsIn(v)) {
        const store = storeOf(t);
        if (!store) continue;
        isStore = true;
        workload.uses!.push({ ...store, setting });
      }
      // Another service's address: a call to it
      const value = written(v, (ref) =>
        WORKLOADS.has(ref.thing.type)
          ? v instanceof Ref
            ? `http://${hostOf(ref.thing)}`
            : hostOf(ref.thing)
          : 'localhost',
      );
      if (!(isStore && v instanceof Ref)) workload.env.push({ name: setting, value });
    }
    // Where its code is, when it's packed from this repository
    const at = { body: thing.body, scope: thing.scope };
    for (const a of ['source_path', 'source_dir', 'filename']) {
      let from = r.value(at, a);
      const [archive] = refsIn(from);
      if (archive?.type === 'archive_file')
        from = [r.attribute(archive, 'source_dir'), r.attribute(archive, 'source_file')].find(
          (v) => v !== UNKNOWN,
        );
      const path = written(from);
      if (path.includes('/')) {
        // `${path.module}/../x` starts from the module's folder, anything else from its own
        const inRepo = path.startsWith(`${thing.scope.module.dir}/`)
          ? resolvePath('.', path)
          : resolvePath(thing.scope.module.dir, path);
        workload.source ??= inRepo;
      }
    }
    runs.set(thing, workload);
  };

  const pairs = (v: unknown): Array<[string, unknown]> => {
    if (isDict(v)) return Object.entries(v);
    if (!Array.isArray(v)) return [];
    return v.filter(isDict).flatMap((e): Array<[string, unknown]> => {
      const name = textOf(e.name);
      return name ? [[name, e.value ?? e.valueFrom ?? '']] : [];
    });
  };
  /** Task definitions are often written as JSON text: what it refers to is kept. */
  const parsed = (v: unknown): unknown => {
    if (typeof v !== 'string' && !(v instanceof Text)) return v;
    const refs: Ref[] = [];
    const text =
      typeof v === 'string'
        ? v
        : v.parts
            .map((p) => (typeof p === 'string' ? p : `${HOLE}${refs.push(p) - 1}${HOLE}`))
            .join('');
    const revive = (_k: string, x: unknown): unknown => {
      if (typeof x !== 'string') return isDict(x) ? dict(Object.entries(x)) : x;
      if (!x.includes(HOLE)) return x;
      const parts = x
        .split(HOLE)
        .map((p, i) => (i % 2 ? (refs[Number(p)] ?? '') : p))
        .filter((p) => p !== '');
      return parts.length === 1 && parts[0] instanceof Ref ? parts[0] : new Text(parts);
    };
    try {
      return JSON.parse(text, revive) as unknown;
    } catch {
      return UNKNOWN;
    }
  };

  for (const thing of r.things) {
    storeOf(thing);
    if (!WORKLOADS.has(thing.type)) continue;
    const at = { body: thing.body, scope: thing.scope };
    const { type } = thing;
    if (type === 'module') {
      // A company's own module: known by what it's given
      const settings: Array<[string, unknown]> = [];
      let image: unknown = UNKNOWN;
      for (const [name, e] of thing.body.attributes) {
        if (ENV_ARGUMENTS.test(name)) settings.push(...pairs(r.eval(e, thing.scope)));
        else if (/^(container_)?image(_uri|_url|_name)?$/.test(name))
          image = r.eval(e, thing.scope);
      }
      if (settings.length > 0 || written(image)) make(thing, image, settings, []);
    } else if (type === 'aws_ecs_task_definition') {
      const containers = parsed(r.value(at, 'container_definitions'));
      const all = (
        Array.isArray(containers) ? containers : isDict(containers) ? Object.values(containers) : []
      ).filter(isDict);
      const main = all.filter((c) => !SIDECAR.test(textOf(c.name)));
      const settings = (main.length ? main : all).flatMap((c) => [
        ...pairs(c.environment),
        ...pairs(c.secrets),
      ]);
      make(thing, main[0]?.image, settings, main.length === 1 ? [written(main[0].name)] : []);
    } else if (type.startsWith('azurerm_') && type !== 'azurerm_container_app') {
      make(thing, UNKNOWN, pairs(r.value(at, 'app_settings')), []);
    } else if (type === 'aws_lambda_function' || type.startsWith('google_cloudfunctions')) {
      const settings = [
        ...pairs(r.value(at, 'environment_variables')),
        ...[at, ...r.within(at, 'service_config')].flatMap((b) => [
          ...(b === at ? [] : pairs(r.value(b, 'environment_variables'))),
          ...r.blocks(b, 'environment').flatMap((e) => pairs(r.value(e, 'variables'))),
        ]),
      ];
      make(thing, r.value(at, 'image_uri'), settings, []);
    } else {
      // Containers, some levels down
      const paths = [
        ['template', 'containers'],
        ['template', 'template', 'containers'],
        ['template', 'spec', 'containers'],
        ['template', 'container'],
        ['spec', 'template', 'spec', 'container'],
        ['spec', 'job_template', 'spec', 'template', 'spec', 'container'],
        ['source_configuration', 'image_repository'],
      ];
      const containers = paths.flatMap((p) => r.within(at, ...p));
      const settings = containers.flatMap((c) => [
        ...r
          .blocks(c, 'env')
          .map((e): [string, unknown] => [textOf(r.value(e, 'name')), r.value(e, 'value')]),
        ...r
          .blocks(c, 'image_configuration')
          .flatMap((e) => pairs(r.value(e, 'runtime_environment_variables'))),
      ]);
      const image = containers
        .flatMap((c) => [r.value(c, 'image'), r.value(c, 'image_identifier')])
        .find((v) => v !== UNKNOWN);
      make(
        thing,
        image,
        settings.filter(([n]) => n),
        [],
      );
    }
  }

  // ── What triggers what
  const consumes = (thing: Thing | undefined, from: Thing, setting: string, name?: string) => {
    const store = storeOf(from);
    const workload = thing && runs.get(thing);
    if (!store || !workload) return;
    workload.uses!.push({ ...store, ...(name ? { name } : {}), how: 'consumes', setting });
  };
  const readers = new Map<Thing, Thing[]>();
  for (const t of r.things) {
    const setting = `${t.type}.${t.label}`;
    if (t.type === 'aws_lambda_event_source_mapping') {
      const [by] = refsIn(r.attribute(t, 'function_name'));
      const topics = r.attribute(t, 'topics');
      for (const from of refsIn(r.attribute(t, 'event_source_arn'))) {
        if (by) readers.set(from, [...(readers.get(from) ?? []), by]);
        const names = Array.isArray(topics) ? topics.map(textOf).filter(Boolean) : [];
        if (names.length > 0) for (const n of names.slice(0, 20)) consumes(by, from, setting, n);
        else if (storeOf(from)?.technology !== 'dynamodb') consumes(by, from, setting);
      }
    } else if (t.type === 'google_pubsub_subscription') {
      for (const push of r.blocks({ body: t.body, scope: t.scope }, 'push_config'))
        for (const by of refsIn(r.value(push, 'push_endpoint')))
          for (const topic of refsIn(r.attribute(t, 'topic'))) consumes(by, topic, setting);
    } else if (t.type.startsWith('google_cloudfunctions')) {
      const at = { body: t.body, scope: t.scope };
      for (const event of r.blocks(at, 'event_trigger'))
        for (const topic of [
          ...refsIn(r.value(event, 'pubsub_topic')),
          ...refsIn(r.value(event, 'resource')),
        ])
          consumes(t, topic, setting);
    }
  }
  for (const t of r.things) {
    if (t.type !== 'aws_sns_topic_subscription') continue;
    const setting = `${t.type}.${t.label}`;
    for (const topic of refsIn(r.attribute(t, 'topic_arn'))) {
      for (const to of refsIn(r.attribute(t, 'endpoint'))) {
        if (runs.has(to)) consumes(to, topic, setting);
        // By way of a queue: whoever reads the queue gets the topic's messages
        else for (const by of readers.get(to) ?? []) consumes(by, topic, setting);
      }
    }
  }
  found.workloads.push(...runs.values());
  found.technologies.push(...technologies);
}
