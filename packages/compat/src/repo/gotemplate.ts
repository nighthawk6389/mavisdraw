/**
 * Enough of Go templates (with Helm's functions) to see what a chart
 * deploys. Runs templates it can't trust (pull requests): no code, no
 * regular expressions from the template, and a budget for all of it. What it
 * doesn't know renders as nothing.
 */
import { parse as parseYaml, stringify } from 'yaml';

/** A template that can't be rendered (or asks not to be: `fail`). */
export class TemplateError extends Error {}
/** All the work allowed is done. */
export class BudgetError extends TemplateError {}

export type Dict = Record<string, unknown>;

/** What's left to spend: evaluation steps, and characters made. */
export interface Budget {
  left: number;
}

const MAX_TEXT = 1024 * 1024;
const MAX_NESTING = 60;
const MAX_ITEMS = 2000;

export const dict = (entries: Iterable<[string, unknown]> = []): Dict => {
  // No prototype: a key named "constructor" or "__proto__" is only a key
  const d = Object.create(null) as Dict;
  for (const [k, v] of entries) d[k] = v;
  return d;
};
export const isDict = (v: unknown): v is Dict =>
  !!v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date);

/** Plain data (parsed YAML) as dicts and lists the templates can use. */
export function toData(v: unknown, budget: Budget, depth = 0): unknown {
  spend(budget, 1);
  if (depth > MAX_NESTING) return undefined;
  if (Array.isArray(v)) return v.map((x) => toData(x, budget, depth + 1));
  if (v instanceof Date) return v.toISOString();
  if (isDict(v))
    return dict(
      Object.entries(v).map(([k, x]) => [k, toData(x, budget, depth + 1)] as const) as [
        string,
        unknown,
      ][],
    );
  return v;
}

/** `over` on top of `base`: maps merged, anything else replaced; null removes. */
export function mergeData(base: unknown, over: unknown, budget: Budget, depth = 0): unknown {
  spend(budget, 1);
  if (over === undefined) return base;
  if (!isDict(base) || !isDict(over) || depth > MAX_NESTING) return over;
  const out = dict(Object.entries(base));
  for (const [k, v] of Object.entries(over)) {
    if (v === null) delete out[k];
    else out[k] = mergeData(out[k], v, budget, depth + 1);
  }
  return out;
}

function spend(budget: Budget, cost: number): void {
  budget.left -= cost;
  if (budget.left < 0) throw new BudgetError('Too much to render');
}

// ── Reading a template ────────────────────────────────────────────────

type Expr =
  | { is: 'value'; value: unknown }
  | { is: 'dot'; path: string[] }
  | { is: 'var'; name: string; path: string[] }
  | { is: 'func'; name: string }
  | { is: 'sub'; pipe: Pipe; path: string[] };
interface Pipe {
  /** `$x := …`, `$x = …`, and range's `$i, $v := …`. */
  vars: string[];
  declares: boolean;
  commands: Expr[][];
}
type Node =
  | { is: 'text'; text: string }
  | { is: 'out'; pipe: Pipe }
  | { is: 'if' | 'with' | 'range'; pipe: Pipe; then: Node[]; otherwise: Node[] }
  | { is: 'template'; name: string; pipe: Pipe | null }
  | { is: 'break' | 'continue' };

export type Defines = Map<string, Node[]>;

type Token = { text: string } | { action: string };

function tokensOf(source: string): Token[] {
  const out: Token[] = [];
  let at = 0;
  let trimNext = false;
  const text = (s: string, trimEnd: boolean) => {
    let t = s;
    if (trimNext) t = t.trimStart();
    if (trimEnd) t = t.trimEnd();
    if (t) out.push({ text: t });
  };
  while (at < source.length) {
    const open = source.indexOf('{{', at);
    if (open < 0) break;
    let i = open + 2;
    const trimBefore = source[i] === '-' && /\s/.test(source[i + 1] ?? '');
    if (trimBefore) i++;
    text(source.slice(at, open), trimBefore);
    const start = i;
    let end = -1;
    while (i < source.length) {
      const c = source[i];
      if (c === '"') {
        i++;
        while (i < source.length && source[i] !== '"') i += source[i] === '\\' ? 2 : 1;
      } else if (c === '`') {
        const close = source.indexOf('`', i + 1);
        i = close < 0 ? source.length : close;
      } else if (c === '/' && source[i + 1] === '*') {
        const close = source.indexOf('*/', i + 2);
        i = close < 0 ? source.length : close + 1;
      } else if (c === '}' && source[i + 1] === '}') {
        end = i;
        break;
      }
      i++;
    }
    if (end < 0) throw new TemplateError('An action is never closed');
    trimNext = source[end - 1] === '-' && /\s/.test(source[end - 2] ?? '');
    const action = source.slice(start, trimNext ? end - 1 : end).trim();
    if (!action.startsWith('/*')) out.push({ action });
    at = end + 2;
  }
  text(source.slice(at), false);
  return out;
}

/** Everything a file prints, and the named templates it defines (added to `defines`). */
export function parseTemplate(source: string, defines: Defines): Node[] {
  if (source.length > MAX_TEXT) throw new TemplateError('Too long');
  const tokens = tokensOf(source);
  let at = 0;
  const block = (depth: number, top = false): { nodes: Node[]; end: string } => {
    if (depth > MAX_NESTING) throw new TemplateError('Nested too deeply');
    const nodes: Node[] = [];
    while (at < tokens.length) {
      const t = tokens[at++];
      if ('text' in t) {
        nodes.push({ is: 'text', text: t.text });
        continue;
      }
      const word = /^[a-z]+(?![\w.])/.exec(t.action)?.[0] ?? '';
      const rest = t.action.slice(word.length).trim();
      if (word === 'end' || word === 'else') {
        if (top) throw new TemplateError(`Unexpected ${word}`);
        return { nodes, end: t.action };
      }
      if (word === 'if' || word === 'with' || word === 'range') {
        nodes.push(branch(word, rest, depth));
      } else if (word === 'define' || word === 'block') {
        const name = /^"([^"]*)"\s*/.exec(rest);
        if (!name) throw new TemplateError('A template without a name');
        const body = block(depth + 1);
        if (word === 'define' || !defines.has(name[1])) defines.set(name[1], body.nodes);
        if (word === 'block') {
          const pipe = parsePipe(rest.slice(name[0].length));
          nodes.push({ is: 'template', name: name[1], pipe });
        }
      } else if (word === 'template') {
        const name = /^"([^"]*)"\s*/.exec(rest);
        if (!name) throw new TemplateError('A template without a name');
        const arg = rest.slice(name[0].length);
        nodes.push({ is: 'template', name: name[1], pipe: arg ? parsePipe(arg) : null });
      } else if ((word === 'break' || word === 'continue') && !rest) {
        nodes.push({ is: word });
      } else if (t.action) {
        nodes.push({ is: 'out', pipe: parsePipe(t.action) });
      }
    }
    if (!top) throw new TemplateError('A block is never ended');
    return { nodes, end: '' };
  };
  const branch = (is: 'if' | 'with' | 'range', rest: string, depth: number): Node => {
    const node = { is, pipe: parsePipe(rest), then: [] as Node[], otherwise: [] as Node[] };
    const body = block(depth + 1);
    node.then = body.nodes;
    if (body.end.startsWith('else')) {
      const more = /^else\s+(if|with)\b\s*/.exec(body.end);
      if (more) {
        const kind = more[1] as 'if' | 'with';
        node.otherwise = [branch(kind, body.end.slice(more[0].length), depth + 1)];
      } else {
        node.otherwise = block(depth + 1).nodes;
      }
    }
    return node;
  };
  return block(0, true).nodes;
}

function parsePipe(source: string): Pipe {
  let i = 0;
  const spaces = () => {
    while (i < source.length && /\s/.test(source[i])) i++;
  };
  const ident = () => {
    const from = i;
    while (i < source.length && /\w/.test(source[i])) i++;
    return source.slice(from, i);
  };
  /** `.a.b.c` after something. */
  const fields = () => {
    const path: string[] = [];
    while (source[i] === '.' && /\w/.test(source[i + 1] ?? '')) {
      i++;
      path.push(ident());
    }
    return path;
  };
  const pipeline = (depth: number): Pipe => {
    if (depth > MAX_NESTING) throw new TemplateError('Nested too deeply');
    const pipe: Pipe = { vars: [], declares: false, commands: [] };
    spaces();
    // `$x :=`, `$i, $v :=`, `$x =`
    const assign = /^(\$\w*)(?:\s*,\s*(\$\w*))?\s*(:?=)(?!=)/.exec(source.slice(i, i + 200));
    if (assign) {
      pipe.vars = [assign[1], ...(assign[2] ? [assign[2]] : [])];
      pipe.declares = assign[3] === ':=';
      i += assign[0].length;
    }
    let command: Expr[] = [];
    for (;;) {
      spaces();
      const c = source[i];
      if (c === undefined || c === ')') {
        if (command.length) pipe.commands.push(command);
        else throw new TemplateError('An empty expression');
        return pipe;
      }
      if (c === '|') {
        i++;
        if (!command.length) throw new TemplateError('An empty expression');
        pipe.commands.push(command);
        command = [];
      } else command.push(operand(depth));
    }
  };
  const operand = (depth: number): Expr => {
    const c = source[i];
    if (c === '(') {
      i++;
      const pipe = pipeline(depth + 1);
      if (source[i] !== ')') throw new TemplateError('A parenthesis is never closed');
      i++;
      return { is: 'sub', pipe, path: fields() };
    }
    if (c === '"') {
      const from = i++;
      while (i < source.length && source[i] !== '"') i += source[i] === '\\' ? 2 : 1;
      i++;
      try {
        return { is: 'value', value: JSON.parse(source.slice(from, i)) as string };
      } catch {
        return { is: 'value', value: source.slice(from + 1, i - 1) };
      }
    }
    if (c === '`') {
      const close = source.indexOf('`', i + 1);
      if (close < 0) throw new TemplateError('A string is never closed');
      const value = source.slice(i + 1, close);
      i = close + 1;
      return { is: 'value', value };
    }
    if (c === '$') {
      i++;
      const name = `$${ident()}`;
      return { is: 'var', name, path: fields() };
    }
    if (c === '.') {
      if (/\w/.test(source[i + 1] ?? '')) return { is: 'dot', path: fields() };
      i++;
      return { is: 'dot', path: [] };
    }
    const number = /^[-+]?\d[\d_]*(\.\d+)?/.exec(source.slice(i, i + 40));
    if (number) {
      i += number[0].length;
      return { is: 'value', value: Number(number[0].replace(/_/g, '')) };
    }
    const name = ident();
    if (name === 'true' || name === 'false') return { is: 'value', value: name === 'true' };
    if (name === 'nil') return { is: 'value', value: undefined };
    if (!name) throw new TemplateError(`Unexpected ${c}`);
    return { is: 'func', name };
  };
  const pipe = pipeline(0);
  if (i < source.length) throw new TemplateError('Unexpected )');
  return pipe;
}

// ── Rendering ─────────────────────────────────────────────────────────

export const truthy = (v: unknown): boolean =>
  Array.isArray(v) ? v.length > 0 : isDict(v) ? Object.keys(v).length > 0 : !!v;

function toText(v: unknown): string {
  if (v === undefined || v === null || typeof v === 'function') return '';
  if (typeof v === 'string') return v;
  if (Array.isArray(v))
    return `[${v.map((x) => (typeof x === 'object' ? '…' : toText(x))).join(' ')}]`;
  if (isDict(v)) return `map[${Object.keys(v).sort().join(' ')}]`;
  return String(v);
}

class Scope {
  private vars = new Map<string, unknown>();
  constructor(private parent: Scope | null) {}
  get(name: string): unknown {
    return this.vars.has(name) ? this.vars.get(name) : this.parent?.get(name);
  }
  declare(name: string, value: unknown) {
    this.vars.set(name, value);
  }
  assign(name: string, value: unknown) {
    if (this.vars.has(name) || !this.parent) this.vars.set(name, value);
    else this.parent.assign(name, value);
  }
}

const BREAK = Symbol('break');
const CONTINUE = Symbol('continue');

export class Renderer {
  private depth = 0;
  constructor(
    private defines: Defines,
    private budget: Budget,
  ) {}

  render(nodes: Node[], data: unknown): string {
    const scope = new Scope(null);
    scope.declare('$', data);
    const out: string[] = [];
    this.run(nodes, data, scope, out);
    return out.join('');
  }

  private run(
    nodes: Node[],
    dot: unknown,
    scope: Scope,
    out: string[],
  ): typeof BREAK | typeof CONTINUE | void {
    const print = (s: string) => {
      spend(this.budget, s.length / 32);
      out.push(s);
    };
    for (const node of nodes) {
      spend(this.budget, 1);
      switch (node.is) {
        case 'text':
          print(node.text);
          break;
        case 'out': {
          const v = this.pipe(node.pipe, dot, scope);
          if (node.pipe.vars.length === 0) print(toText(v));
          else if (node.pipe.declares) scope.declare(node.pipe.vars[0], v);
          else scope.assign(node.pipe.vars[0], v);
          break;
        }
        case 'if':
        case 'with': {
          const inner = new Scope(scope);
          const v = this.pipe(node.pipe, dot, scope);
          if (node.pipe.vars[0]) inner.declare(node.pipe.vars[0], v);
          const yes = truthy(v);
          const stop = this.run(
            yes ? node.then : node.otherwise,
            yes && node.is === 'with' ? v : dot,
            inner,
            out,
          );
          if (stop) return stop;
          break;
        }
        case 'range': {
          const v = this.pipe(node.pipe, dot, scope);
          const items: Array<[unknown, unknown]> = Array.isArray(v)
            ? v.map((x, i) => [i, x])
            : isDict(v)
              ? Object.keys(v)
                  .sort()
                  .map((k) => [k, v[k]])
              : typeof v === 'number'
                ? Array.from({ length: Math.min(Math.max(0, v), MAX_ITEMS) }, (_, i) => [i, i])
                : [];
          if (items.length === 0) {
            const stop = this.run(node.otherwise, dot, new Scope(scope), out);
            if (stop) return stop;
          }
          for (const [key, value] of items) {
            const inner = new Scope(scope);
            const { vars } = node.pipe;
            if (vars.length === 2) inner.declare(vars[0], key);
            if (vars.length > 0) inner.declare(vars[vars.length - 1], value);
            if (this.run(node.then, value, inner, out) === BREAK) break;
          }
          break;
        }
        case 'template':
          print(this.include(node.name, node.pipe ? this.pipe(node.pipe, dot, scope) : undefined));
          break;
        case 'break':
          return BREAK;
        case 'continue':
          return CONTINUE;
      }
    }
  }

  private include(name: string, data: unknown): string {
    const nodes = this.defines.get(name);
    if (!nodes) return '';
    return this.nested(() => this.render(nodes, data));
  }

  private nested<T>(run: () => T): T {
    if (++this.depth > MAX_NESTING) throw new TemplateError('Templates include each other');
    try {
      return run();
    } finally {
      this.depth--;
    }
  }

  private pipe(pipe: Pipe, dot: unknown, scope: Scope): unknown {
    let value: unknown;
    pipe.commands.forEach((command, n) => {
      value = this.command(command, dot, scope, n === 0 ? [] : [value]);
    });
    return value;
  }

  private command(command: Expr[], dot: unknown, scope: Scope, piped: unknown[]): unknown {
    spend(this.budget, 1);
    const [first, ...rest] = command;
    if (first.is === 'func') {
      // `and` and `or` stop at the first that decides
      if (first.name === 'and' || first.name === 'or') {
        let v: unknown;
        for (const arg of rest) {
          v = this.operand(arg, dot, scope);
          if (truthy(v) === (first.name === 'or')) return v;
        }
        return piped.length ? piped[0] : v;
      }
      const args = [...rest.map((a) => this.operand(a, dot, scope)), ...piped];
      return this.call(first.name, args);
    }
    const v = this.operand(first, dot, scope);
    if (typeof v === 'function') {
      const args = [...rest.map((a) => this.operand(a, dot, scope)), ...piped];
      return (v as (...a: unknown[]) => unknown)(...args);
    }
    return v;
  }

  private operand(e: Expr, dot: unknown, scope: Scope): unknown {
    switch (e.is) {
      case 'value':
        return e.value;
      case 'dot':
        return at(dot, e.path);
      case 'var':
        return at(scope.get(e.name), e.path);
      case 'func':
        return this.call(e.name, []);
      case 'sub':
        return at(
          this.nested(() => this.pipe(e.pipe, dot, scope)),
          e.path,
        );
    }
  }

  private call(name: string, args: unknown[]): unknown {
    if (name === 'include') return this.include(toText(args[0]), args[1]);
    if (name === 'tpl') {
      const source = toText(args[0]);
      if (!source.includes('{{')) return source;
      spend(this.budget, source.length / 8);
      return this.nested(() => this.render(parseTemplate(source, this.defines), args[1]));
    }
    const fn = Object.hasOwn(FUNCTIONS, name) ? FUNCTIONS[name] : null;
    if (!fn) return undefined;
    // What a function does is at most in proportion to what it's given and makes
    spend(
      this.budget,
      args.reduce<number>((n, a) => n + sizeOf(a), 0),
    );
    const v = fn(...args);
    if (typeof v === 'string' && v.length > MAX_TEXT) throw new TemplateError('Too long');
    spend(this.budget, sizeOf(v));
    return v;
  }
}

/** Roughly how much work a value is, without looking inside. */
const sizeOf = (v: unknown): number =>
  typeof v === 'string' ? v.length / 32 : Array.isArray(v) ? v.length / 4 : 1;

function at(v: unknown, path: string[]): unknown {
  let value = v;
  for (const key of path) {
    if (!isDict(value) || !Object.hasOwn(value, key)) return undefined;
    value = value[key];
  }
  return value;
}

// ── Helm's functions (the ones that decide what's deployed) ───────────

const num = (v: unknown): number => {
  const n = typeof v === 'number' ? v : typeof v === 'boolean' ? Number(v) : parseFloat(toText(v));
  return Number.isFinite(n) ? n : 0;
};
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const map = (v: unknown): Dict => (isDict(v) ? v : dict());
const same = (a: unknown, b: unknown): boolean =>
  a === b || ((a ?? undefined) === undefined && (b ?? undefined) === undefined);
const quoted = (v: unknown) => JSON.stringify(toText(v));
const pad = (n: unknown, s: string) => {
  const by = ' '.repeat(Math.min(Math.max(0, num(n)), 200));
  const lines = s.split('\n');
  if (lines.length * by.length + s.length > MAX_TEXT) throw new TemplateError('Too long');
  return lines.map((l) => by + l).join('\n');
};
/**
 * Nested data spelled out, keys in order. Bounded: it's only as big as what
 * was given, but a part used twice, inside parts used twice, multiplies.
 */
function spelledOut(v: unknown, left = { left: 20_000 }, depth = 0): unknown {
  if (--left.left < 0 || depth > MAX_NESTING) throw new TemplateError('Too long');
  if (Array.isArray(v)) return v.map((x) => spelledOut(x, left, depth + 1));
  if (isDict(v)) {
    return dict(
      Object.keys(v)
        .sort()
        .map((k) => [k, spelledOut(v[k], left, depth + 1)]),
    );
  }
  if (typeof v === 'string' && (left.left -= v.length / 64) < 0)
    throw new TemplateError('Too long');
  return v === undefined || typeof v === 'function' ? null : v;
}
const yamlOf = (v: unknown): string =>
  stringify(spelledOut(v), { lineWidth: 0, aliasDuplicateObjects: false }).trimEnd();
const jsonOf = (v: unknown): string => JSON.stringify(spelledOut(v));
function fromYaml(v: unknown): unknown {
  try {
    const parsed: unknown = parseYaml(toText(v), {
      maxAliasCount: 20,
      prettyErrors: false,
      logLevel: 'error',
    });
    return toData(parsed, { left: 20_000 }) ?? dict();
  } catch {
    return dict();
  }
}
function copy(v: unknown): unknown {
  return toData(v, { left: 20_000 });
}
/** `a` with what only `b` has. */
function filled(a: unknown, b: unknown): unknown {
  return mergeData(copy(b), a, { left: 20_000 });
}
function printf(format: unknown, ...args: unknown[]): string {
  let n = 0;
  return toText(format).replace(
    /%[-+# 0]{0,5}\d{0,3}(?:\.(\d{1,2}))?([a-zA-Z%])/g,
    (_, p, verb) => {
      if (verb === '%') return '%';
      const v = args[n++];
      if (verb === 'q') return quoted(v);
      if (verb === 'd') return String(Math.trunc(num(v)));
      if (verb === 'f') return num(v).toFixed(p === undefined ? 6 : Number(p));
      return toText(v);
    },
  );
}
const compare = (a: unknown, b: unknown) =>
  typeof a === 'string' && typeof b === 'string' ? (a < b ? -1 : a > b ? 1 : 0) : num(a) - num(b);
/** `>=1.19-0` against a version; only the first condition is looked at. */
function semverCompare(constraint: unknown, version: unknown): boolean {
  const m = /^\s*([<>=^~!]*)\s*v?(\d+)(?:\.(\d+))?/.exec(toText(constraint));
  const v = /v?(\d+)(?:\.(\d+))?/.exec(toText(version));
  if (!m || !v) return true;
  const d = Number(v[1]) - Number(m[2]) || Number(v[2] ?? 0) - Number(m[3] ?? 0);
  if (m[1] === '<') return d < 0;
  if (m[1] === '<=') return d <= 0;
  if (m[1] === '>') return d > 0;
  if (m[1] === '!=') return d !== 0;
  return m[1] === '' || m[1] === '=' || m[1] === '~' ? d === 0 : d >= 0;
}
const until = (from: number, to: number, step: number): number[] => {
  const out: number[] = [];
  if (step === 0) return out;
  for (let i = from; step > 0 ? i < to : i > to; i += step) {
    if (out.push(i) >= MAX_ITEMS) break;
  }
  return out;
};
const kindOf = (v: unknown): string =>
  v === undefined || v === null
    ? 'invalid'
    : Array.isArray(v)
      ? 'slice'
      : isDict(v)
        ? 'map'
        : typeof v === 'boolean'
          ? 'bool'
          : typeof v === 'number'
            ? 'float64'
            : 'string';
const words = (v: unknown) =>
  toText(v)
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
const slice = (v: unknown, from: unknown, to: unknown) => {
  const s = Array.isArray(v) ? v : toText(v);
  return s.slice(num(from), to === undefined ? undefined : num(to));
};
const keep = (d: unknown, wanted: (key: string) => boolean) =>
  dict(Object.entries(map(d)).filter(([k]) => wanted(k)));
const text =
  (f: (s: string) => unknown) =>
  (v: unknown): unknown =>
    f(toText(v));
const either = (v: unknown, yes: unknown, no: unknown) => (truthy(v) ? yes : no);

const FUNCTIONS: Record<string, (...args: unknown[]) => unknown> = {
  // Text
  quote: (...v) =>
    v
      .filter((x) => (x ?? undefined) !== undefined)
      .map(quoted)
      .join(' '),
  squote: (...v) => v.map((x) => `'${toText(x)}'`).join(' '),
  toString: toText,
  print: (...v) => v.map(toText).join(''),
  println: (...v) => `${v.map(toText).join(' ')}\n`,
  printf,
  cat: (...v) => v.map(toText).join(' '),
  trim: text((s) => s.trim()),
  trimAll: (c, s) => {
    const cut = toText(c);
    let t = toText(s);
    while (t && cut.includes(t[0])) t = t.slice(1);
    while (t && cut.includes(t[t.length - 1])) t = t.slice(0, -1);
    return t;
  },
  trimSuffix: (x, s) => {
    const [cut, t] = [toText(x), toText(s)];
    return cut && t.endsWith(cut) ? t.slice(0, -cut.length) : t;
  },
  trimPrefix: (x, s) => {
    const [cut, t] = [toText(x), toText(s)];
    return cut && t.startsWith(cut) ? t.slice(cut.length) : t;
  },
  trunc: (n, s) => (num(n) < 0 ? toText(s).slice(num(n)) : toText(s).slice(0, num(n))),
  upper: text((s) => s.toUpperCase()),
  lower: text((s) => s.toLowerCase()),
  title: text((s) => s.replace(/\b[a-z]/g, (c) => c.toUpperCase())),
  nospace: text((s) => s.replace(/\s+/g, '')),
  snakecase: (v) => words(v).join('_').toLowerCase(),
  kebabcase: (v) => words(v).join('-').toLowerCase(),
  camelcase: (v) =>
    words(v)
      .map((w) => w[0].toUpperCase() + w.slice(1))
      .join(''),
  replace: (from, to, s) => {
    const [a, b, t] = [toText(from), toText(to), toText(s)];
    if (!a || t.length * Math.max(1, b.length) > MAX_TEXT * 4) return t;
    return t.split(a).join(b);
  },
  contains: (x, s) => toText(s).includes(toText(x)),
  hasPrefix: (x, s) => toText(s).startsWith(toText(x)),
  hasSuffix: (x, s) => toText(s).endsWith(toText(x)),
  substr: (from, to, s) => toText(s).slice(num(from), num(to) < 0 ? undefined : num(to)),
  indent: (n, s) => pad(n, toText(s)),
  nindent: (n, s) => `\n${pad(n, toText(s))}`,
  split: (sep, s) =>
    dict(
      toText(s)
        .split(toText(sep))
        .map((p, i) => [`_${i}`, p]),
    ),
  splitList: (sep, s) => toText(s).split(toText(sep)),
  join: (sep, v) => (Array.isArray(v) ? v.map(toText).join(toText(sep)) : toText(v)),
  // Patterns aren't run: they could be made to take forever
  regexMatch: () => false,
  regexReplaceAll: (_p, s) => toText(s),
  regexReplaceAllLiteral: (_p, s) => toText(s),
  b64enc: () => '',
  b64dec: toText,
  sha256sum: () => 'checksum',
  sha1sum: () => 'checksum',
  randAlphaNum: () => 'random',
  randAlpha: () => 'random',
  uuidv4: () => 'random',

  // Data
  toYaml: yamlOf,
  toYamlPretty: yamlOf,
  toJson: jsonOf,
  toRawJson: jsonOf,
  toPrettyJson: jsonOf,
  fromYaml,
  fromYamlArray: (v) => arr(fromYaml(v)),
  fromJson: fromYaml,
  fromJsonArray: (v) => arr(fromYaml(v)),
  dict: (...kv) => dict(until(0, kv.length, 2).map((i) => [toText(kv[i]), kv[i + 1]])),
  get: (d, k) => at(d, [toText(k)]) ?? '',
  set: (d, k, v) => {
    if (isDict(d)) d[toText(k)] = v;
    return d;
  },
  unset: (d, k) => {
    if (isDict(d)) delete d[toText(k)];
    return d;
  },
  hasKey: (d, k) => isDict(d) && Object.hasOwn(d, toText(k)),
  keys: (...ds) => ds.flatMap((d) => Object.keys(map(d))),
  values: (d) => Object.values(map(d)),
  pick: (d, ...ks) => keep(d, (k) => ks.includes(k)),
  omit: (d, ...ks) => keep(d, (k) => !ks.includes(k)),
  pluck: (k, ...ds) => ds.map((d) => at(d, [toText(k)])).filter((v) => v !== undefined),
  dig: (...args) => {
    const from = args.pop();
    const otherwise = args.pop();
    return at(from, args.map(toText)) ?? otherwise;
  },
  merge: (...ds) => ds.reduce((a, b) => filled(a, b)),
  mergeOverwrite: (...ds) => ds.reduce((a, b) => filled(b, a)),
  deepCopy: copy,
  list: (...v) => v,
  tuple: (...v) => v,
  first: (v) => arr(v)[0],
  last: (v) => arr(v).at(-1),
  rest: (v) => arr(v).slice(1),
  initial: (v) => arr(v).slice(0, -1),
  append: (v, x) => [...arr(v).slice(0, MAX_ITEMS), x],
  prepend: (v, x) => [x, ...arr(v).slice(0, MAX_ITEMS)],
  concat: (...vs) => vs.flatMap(arr).slice(0, MAX_ITEMS),
  uniq: (v) => Array.from(new Set(arr(v))),
  compact: (v) => arr(v).filter(truthy),
  reverse: (v) => arr(v).slice().reverse(),
  without: (v, ...xs) => arr(v).filter((x) => !xs.includes(x)),
  has: (x, v) => arr(v).includes(x),
  sortAlpha: (v) => arr(v).map(toText).sort(),
  slice,
  mustSlice: slice,
  index: (v, ...keys) =>
    keys.reduce<unknown>(
      (x, k) => (Array.isArray(x) ? (x as unknown[])[num(k)] : at(x, [toText(k)])),
      v,
    ),
  len: (v) => (isDict(v) ? Object.keys(v).length : Array.isArray(v) ? v.length : toText(v).length),
  until: (n) => until(0, num(n), 1),
  untilStep: (a, b, s) => until(num(a), num(b), num(s)),
  lookup: () => dict(),

  // Logic and numbers
  default: (d, v) => either(v, v, d),
  required: (_message, v) => v,
  fail: (message) => {
    throw new TemplateError(toText(message));
  },
  coalesce: (...v) => v.find(truthy),
  ternary: (yes, no, v) => either(v, yes, no),
  empty: (v) => !truthy(v),
  not: (v) => !truthy(v),
  eq: (a, ...bs) => bs.some((b) => same(a, b)),
  ne: (a, b) => !same(a, b),
  lt: (a, b) => compare(a, b) < 0,
  le: (a, b) => compare(a, b) <= 0,
  gt: (a, b) => compare(a, b) > 0,
  ge: (a, b) => compare(a, b) >= 0,
  int: (v) => Math.trunc(num(v)),
  int64: (v) => Math.trunc(num(v)),
  float64: num,
  atoi: (v) => Math.trunc(num(v)),
  add: (...v) => v.reduce<number>((a, b) => a + num(b), 0),
  add1: (v) => num(v) + 1,
  sub: (a, b) => num(a) - num(b),
  mul: (...v) => v.reduce<number>((a, b) => a * num(b), 1),
  div: (a, b) => (num(b) ? Math.trunc(num(a) / num(b)) : 0),
  mod: (a, b) => (num(b) ? num(a) % num(b) : 0),
  max: (...v) => Math.max(...v.map(num)),
  min: (...v) => Math.min(...v.map(num)),
  floor: (v) => Math.floor(num(v)),
  ceil: (v) => Math.ceil(num(v)),
  round: (v) => Math.round(num(v)),
  kindOf,
  kindIs: (k, v) => kindOf(v) === toText(k) || (k === 'int' && typeof v === 'number'),
  typeOf: kindOf,
  typeIs: (k, v) => kindOf(v) === toText(k),
  semverCompare,
  now: () => '',
  date: () => '',
};
for (const name of ['toYaml', 'toJson', 'fromYaml', 'fromJson', 'merge', 'mergeOverwrite']) {
  FUNCTIONS[`must${name[0].toUpperCase()}${name.slice(1)}`] = FUNCTIONS[name];
}
