import { readStyle, type MermaidStyle } from './flowStyle';

/**
 * What a diagram says of how things look, gathered until all of it has been
 * read: classes (`classDef`), who has them (`class`, `:::`), and how one
 * thing looks (`style`).
 */
export class Looks {
  private readonly shared = new Map<string, MermaidStyle>();
  private readonly own = new Map<string, MermaidStyle>();
  private readonly classes = new Map<string, string[]>();

  classesOf(id: string): string[] {
    return this.classes.get(id) ?? [];
  }

  give(id: string, names: string[]): void {
    this.classes.set(id, [...this.classesOf(id), ...names]);
  }

  /** `classDef a,b fill:#f9f`, `class A,B a`, `style A fill:#f9f`, by the word it starts with. */
  read(keyword: string, rest: string): void {
    const [, names = '', said = ''] =
      /^("[^"]*"|\S+(?:\s*,\s*\S+)*)\s*([\s\S]*)$/.exec(rest.trim()) ?? [];
    const each = names
      .replace(/"/g, '')
      .split(',')
      .map((name) => name.trim())
      .filter(Boolean);
    if (keyword === 'class' || keyword === 'cssClass') {
      for (const id of each) this.give(id, [said.replace(/;\s*$/, '').trim()]);
      return;
    }
    const into = keyword === 'style' ? this.own : this.shared;
    for (const name of each) into.set(name, { ...into.get(name), ...readStyle(said) });
  }

  /** How it looks: as all do (`default`), then its classes, then itself. */
  of(id: string, usual = true): { style?: MermaidStyle } {
    const named = [...(usual ? ['default'] : []), ...this.classesOf(id)];
    const style: MermaidStyle = Object.assign({}, ...named.map((name) => this.shared.get(name)));
    Object.assign(style, this.own.get(id));
    return Object.keys(style).length > 0 ? { style } : {};
  }
}
