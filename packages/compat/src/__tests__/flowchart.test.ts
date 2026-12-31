import { describe, it, expect } from 'vitest';
import { isMermaidFlowchart, parseMermaidFlowchart, type MermaidGraph } from '../mermaid';

const read = (body: string) => parseMermaidFlowchart(`flowchart LR\n${body}`);
const node = (body: string, id = 'A') => read(body).nodes.get(id)!;
const only = <T>(list: T[]): T => {
  expect(list).toHaveLength(1);
  return list[0];
};
const edge = (body: string) => only(read(body).edges);
const shapes = (g: MermaidGraph) => [...g.nodes.values()].map((n) => [n.id, n.label, n.shape]);

/** What Mermaid itself reads, checked against it (13.0): each of these is drawn there as said here. */
describe('a Mermaid flowchart', () => {
  it('names shapes in `@{ … }`, over one line or several', () => {
    expect(shapes(read('A@{ shape: cyl, label: "Orders DB" } & B@{ shape: hex } --> C'))).toEqual([
      ['A', 'Orders DB', 'cylinder'],
      ['B', 'B', 'hexagon'],
      ['C', 'C', 'rect'],
    ]);
    const docs = node('A@{\n  shape: docs\n  label: "Many } docs"\n}\nA --> B');
    expect([docs.label, docs.stencil]).toEqual(['Many } docs', 'documents']);
    expect(node('A@{ shape: h-cyl }').shape).toBe('queue');
    expect(node('A@{ shape: tri }').shape).toBe('triangle');
    // Given later, on its own; what isn't there keeps what was said
    expect(node('A[Hello]\nA@{ shape: diam }')).toMatchObject({ label: 'Hello', shape: 'diamond' });
    // One there's no shape for is a box, an icon is the library's
    expect(node('A@{ shape: nope }').shape).toBe('rect');
    expect(node('A@{ icon: "fa:user", form: "square", label: "Ann" }')).toMatchObject({
      label: 'Ann',
      icon: 'user',
    });
    // A sign has no words
    expect(node('A@{ shape: fork, label: "hi" }')).toMatchObject({ label: '', shape: 'bar' });
  });

  it('labels links in every way they’re written, with no spaces and over lines', () => {
    for (const [written, label, style] of [
      ['A--text-->B', 'text', 'solid'],
      ['A-.text.->B', 'text', 'dotted'],
      ['A==text==>B', 'text', 'thick'],
      ['A -- "a > b | c" --> B', 'a > b | c', 'solid'],
      ['A -->|"a | b"| B', 'a | b', 'solid'],
      ['A -->|a<br/>b| B', 'a\nb', 'solid'],
      ['A -. text ..-> B', 'text', 'dotted'],
      ['A -- box --> B', 'box', 'solid'],
      ['A -->\nB', null, 'solid'],
      ['A\n  -->|x| B', 'x', 'solid'],
      ['A e1@-->|x| B\ne1@{ animate: true }', 'x', 'solid'],
    ] as const) {
      expect(edge(written), written).toMatchObject({ from: 'A', to: 'B', label, style });
    }
  });

  it('ends links in arrows, dots and crosses, or places one shape by another', () => {
    const tips = (body: string) => {
      const { arrowStart, arrowEnd, tips } = edge(body);
      return tips ?? [arrowStart, arrowEnd];
    };
    expect(tips('A --o B')).toEqual(['none', 'dot']);
    expect(tips('A x--x B')).toEqual(['bar', 'bar']);
    expect(tips('A <==> B')).toEqual([true, true]);
    expect(tips('A --- B')).toEqual([false, false]);
    expect(tips('A <--o B')).toEqual(['arrow', 'dot']);
    expect(edge('A ~~~ B').layoutOnly).toBe(true);
    // A node called `x` or `o` on the next line isn't the end of a link
    expect(read('A --> B\nx --> y\no --> y').edges.map((e) => `${e.from}>${e.to}`)).toEqual([
      'A>B',
      'x>y',
      'o>y',
    ]);
  });

  it('calls things by any name Mermaid lets it', () => {
    for (const [from, to] of [
      ['my-node', 'other-node'],
      ['a.b', 'c.d'],
      ['a/b', 'c'],
      ['a:b', 'c'],
      ['a#b', 'c'],
      ['Größe', '注文'],
      ['sender', 'backend'],
      ['default1', 'end2'],
    ]) {
      expect(edge(`${from} --> ${to}`), from).toMatchObject({ from, to });
    }
  });

  it('formats words in Markdown and HTML, with characters by number and icons', () => {
    expect(node('A["`**Bold** and _it_\nline 2`"]')).toMatchObject({
      label: 'Bold and it\nline 2',
      runs: [
        { text: 'Bold', bold: true },
        { text: ' and ' },
        { text: 'it', italic: true },
        { text: '\nline 2' },
      ],
    });
    expect(node('A["<b>Bold</b><br/>x"]').runs).toEqual([
      { text: 'Bold', bold: true },
      { text: '\nx' },
    ]);
    // Only what's in backticks is Markdown, and only HTML's own tags are tags
    expect(node('A["**not bold** List<String>"]')).toMatchObject({
      label: '**not bold** List<String>',
    });
    expect(node('A["**not bold**"]').runs).toBeUndefined();
    expect(node('A["#35; #9829; #quot;q#quot; &amp;"]').label).toBe('# ♥ "q" &');
    expect(node('A[fa:fa-user User]')).toMatchObject({ label: 'User', icon: 'user' });
    expect(edge('A -->|"`calls **x**`"| B').runs).toEqual([
      { text: 'calls ' },
      { text: 'x', bold: true },
    ]);
  });

  it('colours things by classes, on their own, and links by which they are', () => {
    const g = read(`A:::hot --> B --> C
      subgraph s [S]
        D
      end
      classDef hot fill:#f9f,stroke:rgb(255, 0, 0),stroke-width:4px
      classDef default color:#333
      class B,C hot
      style C fill:none,stroke-dasharray: 5 5
      style s fill:gold
      linkStyle 0,1 stroke:teal
      linkStyle 1 color:red`);
    const hot = { fill: '#ff99ff', stroke: '#ff0000', strokeWidth: 4, color: '#333333' };
    expect(g.nodes.get('A')!.style).toEqual(hot);
    expect(g.nodes.get('B')!.style).toEqual(hot);
    expect(g.nodes.get('C')!.style).toEqual({ ...hot, fill: 'none', dashed: true });
    expect(g.nodes.get('D')!.style).toEqual({ color: '#333333' });
    expect(g.subgraphs.get('s')!.style).toEqual({ fill: '#ffd700' });
    expect(g.edges.map((e) => e.look)).toEqual([
      { stroke: '#008080' },
      { stroke: '#008080', color: '#ff0000' },
    ]);
  });

  it('keeps what a shape is when it also has a class for its colours', () => {
    const topic = node(`A[Orders]:::topic
      class A icon-radio
      classDef look1 fill:#fff
      class A look1`);
    expect(topic).toMatchObject({ className: 'topic', icon: 'radio', style: { fill: '#ffffff' } });
    expect(node('A(["x"]):::ellipse').shape).toBe('ellipse');
    expect(node('A{x}:::triangle').shape).toBe('diamond');
  });

  it('puts one subgraph in another by its name, whichever comes first', () => {
    for (const body of [
      'subgraph in\nA\nend\nsubgraph out\nin\nB\nend',
      'subgraph out\nin\nB\nend\nsubgraph in\nA\nend',
    ]) {
      const g = read(body);
      expect(g.subgraphs.get('in')!.parent).toBe('out');
      expect([...g.subgraphs.keys()]).toEqual(['out', 'in']);
      expect([...g.nodes.keys()].sort()).toEqual(['A', 'B']);
    }
    // (Never in itself, or round in a circle)
    const g = read('subgraph a\nb\nend\nsubgraph b\na\nend');
    const parents = [...g.subgraphs.values()].filter((s) => s.parent);
    expect(parents).toHaveLength(1);
  });

  it('starts with settings, comments and titles, whichever word it’s called by', () => {
    for (const start of [
      'graph LR; A-->B',
      'flowchart-elk LR\nA --> B',
      'graph >\nA --> B',
      '%%{init: {\n  "theme": "dark"\n}}%%\n%% said first\nflowchart LR\nA --> B',
      '---\ntitle: T\n---\nflowchart LR\r\nA --> B\r\n',
      'flowchart LR\naccTitle: T\naccDescr {\n many --> lines\n}\nA --> B',
    ]) {
      expect(isMermaidFlowchart(start), start).toBe(true);
      const g = parseMermaidFlowchart(start);
      expect([g.direction, ...g.nodes.keys()], start).toEqual(['LR', 'A', 'B']);
    }
    expect(isMermaidFlowchart('sequenceDiagram\nA->>B: hi')).toBe(false);
  });

  it('says which line it can’t read', () => {
    for (const [body, line] of [
      ['A --> B\nC [x] --> D', 3],
      ['A --> B\nC["x', 3],
      ['A --> B -->', 2],
      ['subgraph s\nA', 2],
      ['A -->\n\n\nB, C', 5],
    ] as const) {
      expect(() => read(body), body).toThrow(`Line ${line}:`);
    }
  });

  it('reads (or refuses) long text that’s nothing much at once', { timeout: 30_000 }, () => {
    const many = (s: string, n = 20_000) => s.repeat(n);
    for (const [name, body] of Object.entries({
      slants: many('A[/a/]\n'),
      opens: `A${many('[/')}`,
      quotes: `A["${many('a"b')}`,
      dashes: `A${many('-', 100_000)}`,
      dots: `A -${many('.', 100_000)}`,
      labels: many('A -- '),
      settings: many('%%{'),
      blank: `A${many('\n', 100_000)}`,
      data: `A@{${many('a: "')}`,
      titles: `subgraph ${many('["')}`,
      styles: `style A ${many('a:b,')}`,
      colours: `style A ${many('fill:rgb(1,')}`,
      chain: `A${many(' --> A')}`,
      tags: `A["${many('<a ')}"]`,
      nested: many('subgraph a\n', 3000),
      groups: many('subgraph a\nend\n', 10_000),
    })) {
      const from = performance.now();
      try {
        read(body);
      } catch (error) {
        expect((error as Error).message, name).toMatch(/^Line \d+:/);
      }
      expect(performance.now() - from, name).toBeLessThan(2000);
    }
  });

  describe('with a group that has no name', () => {
    const groups = (g: MermaidGraph) => [...g.subgraphs.values()].map((s) => [s.id, s.title]);
    const joins = (g: MermaidGraph) => g.edges.map((e) => `${e.from} ${e.to}`);

    it('has what’s in it where the group is, side by side as it was', () => {
      // (As Temporal's own docs put three queues above each other, left of a history)
      const g = read(`
        subgraph left["&nbsp"]
          direction TB
          subgraph ms[Mutable state]
            a
          end
          b
          ms ~~~ b
        end
        subgraph history[History]
          c
        end
        left ~~~ history
        style left fill:transparent,stroke:transparent`);
      expect(groups(g)).toEqual([
        ['ms', 'Mutable state'],
        ['history', 'History'],
      ]);
      expect(g.nodes.get('b')!.subgraph).toBeNull();
      expect(g.nodes.get('a')!.subgraph).toBe('ms');
      expect(g.subgraphs.get('ms')!.parent).toBeNull();
      // Above each other: nothing says one comes after the other across
      expect(joins(g).sort()).toEqual(['b history', 'ms history']);
    });

    it('inside another, one in the other: all of it is in the nearest that has one', () => {
      const g = read(`
        subgraph out[Outside]
          subgraph one[" "]
            subgraph two[" "]
              a --> b
            end
            c
          end
          one ~~~ d
        end`);
      expect(groups(g)).toEqual([['out', 'Outside']]);
      expect([...g.nodes.values()].map((n) => n.subgraph)).toEqual(['out', 'out', 'out', 'out']);
      expect(joins(g).sort()).toEqual(['a b', 'a d', 'b d', 'c d']);
    });

    it('stays when something’s joined to it, by what the text calls it', () => {
      const g = read(`
        subgraph workers[" "]
          a
        end
        subgraph empty[" "]
        end
        q --> workers
        empty ~~~ q`);
      expect(groups(g)).toEqual([['workers', 'workers']]);
      expect(joins(g)).toEqual(['q workers']);
    });
  });
});
