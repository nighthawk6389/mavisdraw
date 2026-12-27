/**
 * Enough of HCL (Terraform's language) to read what a configuration
 * declares. Reads files it can't trust (pull requests): bounded in depth and
 * size, linear, and nothing in it runs.
 */
export class HclError extends Error {}

export type Expr =
  | { is: 'value'; value: string | number | boolean | null }
  /** A string with parts to fill in. */
  | { is: 'template'; parts: Expr[] }
  | { is: 'ref'; root: string }
  | { is: 'get'; from: Expr; key: Expr }
  /** `aws_sqs_queue.all[*]` */
  | { is: 'splat'; from: Expr }
  | { is: 'call'; name: string; args: Expr[] }
  | { is: 'list'; items: Expr[] }
  | { is: 'object'; entries: Array<[Expr, Expr]> }
  | {
      is: 'for';
      names: string[];
      over: Expr;
      key: Expr | null;
      value: Expr;
      when: Expr | null;
    }
  | { is: 'if'; test: Expr; then: Expr; otherwise: Expr }
  | { is: 'op'; op: string; left: Expr; right: Expr }
  | { is: 'not'; of: Expr };

export interface Block {
  type: string;
  labels: string[];
  body: Body;
}
export interface Body {
  attributes: Map<string, Expr>;
  blocks: Block[];
}

const MAX_DEPTH = 60;
const OPERATORS: string[][] = [
  ['||'],
  ['&&'],
  ['==', '!='],
  ['<=', '>=', '<', '>'],
  ['+', '-'],
  ['*', '/', '%'],
];
const isIdent = (c: string | undefined) => c !== undefined && /[\w-]/.test(c);
const literal = (value: string | number | boolean | null): Expr => ({ is: 'value', value });

export function parseHcl(source: string): Body {
  return new Parser(source).file();
}

class Parser {
  private i = 0;
  private depth = 0;
  /** Inside brackets, where a new line doesn't end an expression. */
  private open = 0;
  constructor(private s: string) {}

  file(): Body {
    const body = this.body(true);
    if (this.i < this.s.length) throw new HclError('Unexpected }');
    return body;
  }

  private space(lines: boolean): void {
    for (;;) {
      const c = this.s[this.i];
      if (c === ' ' || c === '\t' || c === '\r' || (lines && c === '\n')) this.i++;
      else if (c === '#' || (c === '/' && this.s[this.i + 1] === '/')) {
        const end = this.s.indexOf('\n', this.i);
        this.i = end < 0 ? this.s.length : end;
      } else if (c === '/' && this.s[this.i + 1] === '*') {
        const end = this.s.indexOf('*/', this.i + 2);
        this.i = end < 0 ? this.s.length : end + 2;
      } else return;
    }
  }
  private gap() {
    this.space(this.open > 0);
  }
  private take(text: string): boolean {
    if (!this.s.startsWith(text, this.i)) return false;
    this.i += text.length;
    return true;
  }
  private need(text: string): void {
    if (!this.take(text)) throw new HclError(`Expected ${text}`);
  }
  private ident(): string {
    const from = this.i;
    while (isIdent(this.s[this.i])) this.i++;
    return this.s.slice(from, this.i);
  }
  private deeper<T>(read: () => T): T {
    if (++this.depth > MAX_DEPTH) throw new HclError('Nested too deeply');
    const out = read();
    this.depth--;
    return out;
  }
  /** What's between brackets: new lines count as spaces there. */
  private bracketed<T>(read: () => T): T {
    this.open++;
    const out = this.deeper(read);
    this.open--;
    return out;
  }

  private body(top: boolean): Body {
    const body: Body = { attributes: new Map(), blocks: [] };
    // A block's own lines end its expressions, even in brackets
    const open = this.open;
    this.open = 0;
    for (;;) {
      this.space(true);
      if (this.i >= this.s.length) {
        if (!top) throw new HclError('A block is never closed');
        break;
      }
      if (this.s[this.i] === '}') break;
      if (this.take(',')) continue;
      const name = this.s[this.i] === '"' ? this.label() : this.ident();
      if (!name) throw new HclError(`Unexpected ${this.s[this.i]}`);
      this.space(false);
      if (this.s[this.i] === '=' && this.s[this.i + 1] !== '=') {
        this.i++;
        this.space(false);
        body.attributes.set(name, this.expr());
        continue;
      }
      const labels: string[] = [];
      while (this.s[this.i] !== '{') {
        const label = this.s[this.i] === '"' ? this.label() : this.ident();
        if (!label) throw new HclError('Expected a block');
        labels.push(label);
        this.space(false);
      }
      this.i++;
      body.blocks.push({ type: name, labels, body: this.deeper(() => this.body(false)) });
      this.need('}');
    }
    this.open = open;
    return body;
  }

  private label(): string {
    const t = this.quoted();
    return t.is === 'value' ? String(t.value) : '';
  }

  private expr(): Expr {
    return this.deeper(() => {
      const test = this.binary(0);
      this.gap();
      if (!this.take('?')) return test;
      this.space(true);
      const then = this.expr();
      this.space(true);
      this.need(':');
      this.space(true);
      return { is: 'if', test, then, otherwise: this.expr() };
    });
  }

  private binary(level: number): Expr {
    if (level === OPERATORS.length) return this.unary();
    let left = this.binary(level + 1);
    for (;;) {
      this.gap();
      const op = OPERATORS[level].find((o) => this.s.startsWith(o, this.i));
      if (!op || (op === '/' && /[/*]/.test(this.s[this.i + 1] ?? ''))) return left;
      this.i += op.length;
      this.space(true);
      left = { is: 'op', op, left, right: this.binary(level + 1) };
    }
  }

  private unary(): Expr {
    this.gap();
    if (this.s[this.i] === '!' && this.s[this.i + 1] !== '=') {
      this.i++;
      return this.deeper(() => ({ is: 'not', of: this.unary() }));
    }
    if (this.take('-')) {
      return this.deeper(() => ({
        is: 'op',
        op: '-',
        left: literal(0),
        right: this.unary(),
      }));
    }
    let e = this.primary();
    for (;;) {
      if (this.s[this.i] === '.' && this.s[this.i + 1] !== '.') {
        this.i++;
        if (this.take('*')) e = { is: 'splat', from: e };
        else {
          const key = this.ident();
          if (!key) throw new HclError('Expected a name');
          e = { is: 'get', from: e, key: literal(key) };
        }
      } else if (this.s[this.i] === '[') {
        this.i++;
        const from = e;
        e = this.bracketed((): Expr => {
          this.gap();
          if (this.take('*')) return { is: 'splat', from };
          return { is: 'get', from, key: this.expr() };
        });
        this.space(true);
        this.need(']');
      } else return e;
    }
  }

  private primary(): Expr {
    const c = this.s[this.i];
    if (c === '"') return this.quoted();
    if (c === '<' && this.s[this.i + 1] === '<') return this.heredoc();
    if (c === '(') {
      this.i++;
      const e = this.bracketed(() => {
        this.gap();
        return this.expr();
      });
      this.space(true);
      this.need(')');
      return e;
    }
    if (c === '[') {
      this.i++;
      return this.bracketed(() => this.items());
    }
    if (c === '{') {
      this.i++;
      return this.bracketed(() => this.entries());
    }
    if (/\d/.test(c ?? '')) {
      const m = /^\d+(\.\d+)?([eE][+-]?\d+)?/.exec(this.s.slice(this.i, this.i + 40))!;
      this.i += m[0].length;
      return literal(Number(m[0]));
    }
    const name = this.ident();
    if (!name) throw new HclError(`Unexpected ${c ?? 'end'}`);
    if (name === 'true' || name === 'false') return literal(name === 'true');
    if (name === 'null') return literal(null);
    if (this.s[this.i] !== '(') return { is: 'ref', root: name };
    this.i++;
    const args = this.bracketed(() => {
      const list = this.items(')');
      return list.is === 'list' ? list.items : [];
    });
    return { is: 'call', name, args };
  }

  /** `for a, b in` at the start of a bracket. */
  private loop(): { names: string[]; over: Expr } | null {
    if (!/^for\s/.test(this.s.slice(this.i, this.i + 4))) return null;
    this.i += 4;
    const names: string[] = [];
    do {
      this.gap();
      names.push(this.ident());
      this.gap();
    } while (this.take(','));
    this.need('in');
    this.gap();
    const over = this.expr();
    this.gap();
    this.need(':');
    this.gap();
    return { names, over };
  }
  private when(): Expr | null {
    this.gap();
    if (!/^if\b/.test(this.s.slice(this.i, this.i + 3))) return null;
    this.i += 2;
    this.gap();
    return this.expr();
  }

  private items(close = ']'): Expr {
    const items: Expr[] = [];
    this.gap();
    const loop = close === ']' ? this.loop() : null;
    if (loop) {
      const value = this.expr();
      const when = this.when();
      this.gap();
      this.need(']');
      return { is: 'for', ...loop, key: null, value, when };
    }
    while (!this.take(close)) {
      items.push(this.expr());
      this.gap();
      this.take('...');
      this.gap();
      if (!this.take(',') && this.s[this.i] !== close) throw new HclError(`Expected ${close}`);
      this.gap();
    }
    return { is: 'list', items };
  }

  private entries(): Expr {
    const entries: Array<[Expr, Expr]> = [];
    this.gap();
    const loop = this.loop();
    if (loop) {
      const key = this.expr();
      this.gap();
      this.need('=>');
      this.gap();
      const value = this.expr();
      this.gap();
      this.take('...');
      const when = this.when();
      this.gap();
      this.need('}');
      return { is: 'for', ...loop, key, value, when };
    }
    while (!this.take('}')) {
      let key = this.unary();
      // A bare name is that name, not what it refers to
      if (key.is === 'ref') key = literal(key.root);
      this.gap();
      if (!this.take('=') && !this.take(':')) throw new HclError('Expected =');
      this.gap();
      // A new line ends an entry
      this.open--;
      const open = this.open;
      this.open = 0;
      const value = this.expr();
      this.open = open + 1;
      this.gap();
      this.take(',');
      this.gap();
      entries.push([key, value]);
    }
    return { is: 'object', entries };
  }

  private quoted(): Expr {
    this.need('"');
    const e = this.template(() => this.s[this.i] === '"', true);
    this.need('"');
    return e;
  }

  private heredoc(): Expr {
    const m = /^<<-?([A-Za-z_]\w{0,60})[ \t\r]*\n/.exec(this.s.slice(this.i, this.i + 100));
    if (!m) throw new HclError('Expected a heredoc');
    this.i += m[0].length;
    // Ends at a line that's only its mark
    let end = this.i;
    for (;;) {
      const line = this.s.indexOf('\n', end);
      const text = this.s.slice(end, line < 0 ? undefined : line);
      if (text.trim() === m[1]) break;
      if (line < 0) throw new HclError('A heredoc never ends');
      end = line + 1;
    }
    const e = this.template(() => this.i >= end, false);
    this.i = end;
    this.space(false);
    this.need(m[1]);
    return e;
  }

  private template(done: () => boolean, escapes: boolean): Expr {
    const parts: Expr[] = [];
    let text = '';
    let from = this.i;
    const flush = () => {
      text += this.s.slice(from, this.i);
      if (text) parts.push(literal(text));
      text = '';
    };
    while (!done()) {
      const c = this.s[this.i];
      if (c === undefined || (escapes && c === '\n')) throw new HclError('A string never ends');
      if (escapes && c === '\\') {
        text += this.s.slice(from, this.i);
        const next = this.s[this.i + 1];
        text += next === 'n' ? '\n' : next === 't' ? '\t' : (next ?? '');
        this.i += 2;
        from = this.i;
      } else if ((c === '$' || c === '%') && this.s[this.i + 1] === '{') {
        // `$${` is written, not filled in
        if (this.s[this.i - 1] === c && this.i > from) {
          this.i += 2;
          continue;
        }
        flush();
        this.i += 2;
        this.take('~');
        if (c === '%') {
          // `%{ if … }`: what's between them is kept
          while (this.s[this.i] !== '}' && this.s[this.i] !== undefined) this.i++;
        } else {
          parts.push(
            this.bracketed(() => {
              this.gap();
              return this.expr();
            }),
          );
          this.space(true);
          this.take('~');
        }
        this.need('}');
        from = this.i;
      } else this.i++;
    }
    flush();
    if (parts.length === 0) return literal('');
    return parts.length === 1 && parts[0].is === 'value' ? parts[0] : { is: 'template', parts };
  }
}
