import { describe, expect, it } from 'vitest';
import { isMermaidClass, parseMermaidClass } from '../mermaid/class';
import { generic, memberOf } from '../mermaid/classMember';

const read = (body: string) => parseMermaidClass(`classDiagram\n${body}`);
const only = (body: string) => read(body).edges[0];

describe('Mermaid class diagrams', () => {
  it('knows one from other text', () => {
    expect(isMermaidClass('%% shapes\nclassDiagram-v2\n  A <|-- B')).toBe(true);
    expect(isMermaidClass('---\ntitle: x\n---\nclassDiagram')).toBe(true);
    expect(isMermaidClass('classDiagrams are nice')).toBe(false);
    expect(isMermaidClass('flowchart LR\n  classDiagram --> B')).toBe(false);
  });

  it('reads what is in a class: attributes, then what it does', () => {
    const { nodes } = read(`
      class BankAccount {
        <<Entity>>
        +String owner
        +deposit(amount) bool
        -BigDecimal balance
        +withdraw(amount) : int
      }`);
    expect(nodes.get('BankAccount')).toMatchObject({
      label: 'BankAccount',
      parts: {
        stereotypes: ['Entity'],
        attributes: { text: '+String owner\n-BigDecimal balance' },
        methods: { text: '+deposit(amount) : bool\n+withdraw(amount) : int' },
      },
    });
  });

  it('reads members given one at a time, and on one line', () => {
    const { nodes } = read(`
      class Duck { +String beak }
      Duck : +swim()
      Duck : +quack()
      <<interface>> Duck
      class Empty`);
    expect(nodes.get('Duck')!.parts).toEqual({
      stereotypes: ['interface'],
      attributes: { text: '+String beak' },
      methods: { text: '+swim()\n+quack()' },
    });
    expect(nodes.get('Empty')!.parts).toEqual({ stereotypes: [] });
  });

  it('underlines static members, and has abstract ones in italics', () => {
    expect(memberOf('+count$')).toEqual({
      text: '+count',
      isMethod: false,
      runs: [{ text: '+count', underline: true }],
    });
    expect(memberOf('+draw(int x)* bool').runs).toEqual([
      { text: '+draw(int x) : bool', italic: true },
    ]);
    expect(memberOf('+make(string name) Shape$').runs?.[0].underline).toBe(true);
    expect(memberOf('visit(fn: () => void) bool').text).toBe('visit(fn: () => void) : bool');
  });

  it('reads types with types of their own', () => {
    expect(generic('List~int~ position')).toBe('List<int> position');
    expect(generic('Map~string, List~int~~')).toBe('Map<string, List<int>>');
    expect(generic('+get(List~K~ keys, Set~V~ more)')).toBe('+get(List<K> keys, Set<V> more)');
    expect(generic('~size')).toBe('~size');
    expect(generic('~List~int~ sizes')).toBe('~List<int> sizes');
    expect(generic('List~int~[] grid')).toBe('List<int>[] grid');
    const { nodes, edges } = read(
      'class Square~Shape~{\n int id\n}\nSquare~Shape~ <|-- Tile~A, B~',
    );
    expect(nodes.get('Square')!.label).toBe('Square<Shape>');
    expect(nodes.get('Tile')!.label).toBe('Tile<A, B>');
    expect(edges[0]).toMatchObject({ from: 'Square', to: 'Tile' });
  });

  it.each([
    ['A <|-- B', ['triangle-outline', 'none'], 'solid'],
    ['A --|> B', ['none', 'triangle-outline'], 'solid'],
    ['A *-- B', ['diamond', 'none'], 'solid'],
    ['A o-- B', ['diamond-outline', 'none'], 'solid'],
    ['A --o B', ['none', 'diamond-outline'], 'solid'],
    ['A --> B', ['none', 'arrow'], 'solid'],
    ['A..>B', ['none', 'arrow'], 'dotted'],
    ['A ..|> B', ['none', 'triangle-outline'], 'dotted'],
    ['A--B', ['none', 'none'], 'solid'],
    ['A <|--|> B', ['triangle-outline', 'triangle-outline'], 'solid'],
  ])('reads %s', (line, tips, style) => {
    expect(only(line)).toMatchObject({ from: 'A', to: 'B', tips, style, label: null });
  });

  it('says how many there are of each', () => {
    expect(only('Customer "1" --> "*" Ticket').label).toBe('1 to *');
    expect(only('Student "1" --> "1..*" Course : takes').label).toBe('1 takes 1..*');
    expect(only('Scheduler ..> "0..*" Backfiller').label).toBe('to 0..*');
    expect(only('Galaxy "1" o-- Star : contains').label).toBe('1 contains');
  });

  it('has an interface at the end of a line as words by a circle', () => {
    const { nodes, edges } = read('class Foo\nBar ()-- Foo\nFoo --() Baz\nclass Baz');
    expect(nodes.get('Bar')).toMatchObject({ shape: 'text' });
    expect(nodes.get('Bar')!.parts).toBeUndefined();
    expect(nodes.get('Baz')!.shape).toBe('rect');
    expect(edges[0].tips).toEqual(['circle', 'none']);
  });

  it('reads names of several words and labels', () => {
    const { nodes, edges } = read(
      'class Animal["Animal with a label"]\nclass `Car Class!` {\n +go()\n}\n`Car Class!` --> Animal\nfoo.bar-baz --> Animal',
    );
    expect(nodes.get('Animal')!.label).toBe('Animal with a label');
    expect(nodes.get('Car Class!')!.parts!.methods).toEqual({ text: '+go()' });
    expect(edges.map(({ from }) => from)).toEqual(['Car Class!', 'foo.bar-baz']);
  });

  it('has namespaces as nested systems', () => {
    const { nodes, subgraphs } = read(`
      Order --> Item
      namespace Shop.Orders {
        class Order {
          +place()
        }
        class Item
      }
      namespace Shop { class Cart }
      class Free`);
    expect(Array.from(subgraphs.values(), (s) => [s.id, s.title, s.parent])).toEqual([
      ['namespace Shop', 'Shop', null],
      ['namespace Shop.Orders', 'Orders', 'namespace Shop'],
    ]);
    const within = (id: string) => nodes.get(id)!.subgraph;
    expect(['Order', 'Item', 'Cart', 'Free'].map(within)).toEqual([
      'namespace Shop.Orders',
      'namespace Shop.Orders',
      'namespace Shop',
      null,
    ]);
  });

  it('reads notes, links, colours and which way it goes', () => {
    const { nodes, direction, title } = parseMermaidClass(`---
title: Animals
---
classDiagram
  direction RL
  note "From Duck till
  Zebra"
  note for Duck "can fly<br>can swim"
  class Duck:::bird
  classDef bird fill:#ff9,stroke:#333
  classDef default fill:#eee
  style Zebra fill:#000,color:#fff
  class Zebra
  cssClass "Zebra,Duck" big
  link Duck "https://example.com/duck" "A tooltip"
  click Zebra href "https://example.com/zebra" _blank
  click Duck call show() "x"
  callback Zebra "show"`);
    expect([direction, title]).toEqual(['RL', 'Animals']);
    expect(nodes.get('note 1')).toMatchObject({ label: 'From Duck till\nZebra', isNote: true });
    expect(nodes.get('Duck')).toMatchObject({
      notes: [{ words: { text: 'can fly\ncan swim' }, side: 'right' }],
      style: { fill: '#ffff99', stroke: '#333333' },
      link: 'https://example.com/duck',
    });
    expect(nodes.get('Zebra')!.style).toMatchObject({ fill: '#000000', color: '#ffffff' });
    expect(nodes.get('Zebra')!.link).toBe('https://example.com/zebra');
  });

  it('says what it can’t read, and on which line', () => {
    expect(() => read('class A {\n  +x')).toThrow('"A" isn\'t closed with "}"');
    expect(() => read('class A\n}')).toThrow('Line 3');
    expect(() => read('A ~~> B')).toThrow('Can\'t read "A ~~> B"');
  });
});
