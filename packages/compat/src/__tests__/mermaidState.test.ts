import { describe, expect, it } from 'vitest';
import { isMermaidState, MermaidParseError, parseMermaid, parseMermaidState } from '../index';

const read = (body: string) => parseMermaidState(`stateDiagram-v2\n${body}`);
/** Its transitions, in short: `A>B when`. */
const moves = (body: string) =>
  read(body).edges.map(({ from, to, label }) => `${from}>${to} ${label ?? ''}`.trim());

describe('telling a Mermaid state diagram from others', () => {
  it('by its first word, past settings, comments and a code fence', () => {
    expect(isMermaidState('stateDiagram-v2\n [*] --> A')).toBe(true);
    expect(isMermaidState('stateDiagram\n [*] --> A')).toBe(true);
    expect(isMermaidState('```mermaid\n---\ntitle: T\n---\n%% hm\nstateDiagram-v2\n```')).toBe(
      true,
    );
    expect(isMermaidState('flowchart LR\n stateDiagram --> b')).toBe(false);
    expect(isMermaidState('stateDiagrams')).toBe(false);
  });

  it('and reads it wherever Mermaid is read', () => {
    const { nodes, title } = parseMermaid('---\ntitle: Orders\n---\nstateDiagram-v2\n  A --> B');
    expect([...nodes.keys()]).toEqual(['A', 'B']);
    expect(title).toBe('Orders');
  });
});

describe('states and what leads from one to the next', () => {
  it('with what makes it happen, as it is written', () => {
    expect(moves('Idle --> Busy : job: started\nBusy-->Idle\nBusy --> Busy: tick')).toEqual([
      'Idle>Busy job: started',
      'Busy>Idle',
      'Busy>Busy tick',
    ]);
    const { nodes, direction } = read('direction LR\nIdle --> Busy');
    expect(direction).toBe('LR');
    expect([...nodes.values()].map(({ label, shape }) => [label, shape])).toEqual([
      ['Idle', 'round'],
      ['Busy', 'round'],
    ]);
  });

  it('where it starts and ends are signs: one of each, however many lead there', () => {
    const { nodes, edges } = read('[*] --> A\n[*] --> B\nA --> [*]\nB --> [*]');
    const signs = [...nodes.values()].filter((n) => n.label === '');
    expect(signs.map((n) => n.shape)).toEqual(['start', 'stop']);
    expect(edges.filter((e) => e.from === signs[0].id)).toHaveLength(2);
    expect(edges.filter((e) => e.to === signs[1].id)).toHaveLength(2);
  });

  it('called what they’re said to be, in any of the ways of saying it', () => {
    const { nodes } = read(`
      state "Waiting for <b>you</b>" as W
      B : Doing it
      B : and more of it
      state C as "Called C"
      state D
      W --> B`);
    expect([...nodes.values()].map(({ id, label }) => [id, label])).toEqual([
      ['W', 'Waiting for you'],
      ['B', 'Doing it\nand more of it'],
      ['C', 'Called C'],
      ['D', 'D'],
    ]);
    expect(nodes.get('W')!.runs).toEqual([{ text: 'Waiting for ' }, { text: 'you', bold: true }]);
  });

  it('choices, forks, joins and where it left off have signs of their own', () => {
    const { nodes } = read(`
      state pick <<choice>>
      state go <<fork>>
      state meet [[join]]
      pick --> go
      go --> meet
      meet --> [H]`);
    expect([...nodes.values()].map(({ label, shape }) => [label, shape])).toEqual([
      ['', 'choice'],
      ['', 'bar'],
      ['', 'bar'],
      ['H', 'circle'],
    ]);
  });
});

describe('states in states', () => {
  it('open as diagrams of their own, with a start and an end of their own', () => {
    const { nodes, subgraphs, edges } = read(`
      [*] --> Open
      state "In progress" as Open {
        direction LR
        [*] --> Editing
        state Editing { [*] --> Typing }
        Editing --> [*]
      }
      Open --> [*]`);
    expect([...subgraphs.values()].map((s) => [s.id, s.title, s.parent, s.direction])).toEqual([
      ['Open', 'In progress', null, 'LR'],
      ['Editing', 'Editing', 'Open', null],
    ]);
    expect(nodes.has('Open')).toBe(false);
    expect(nodes.get('Typing')!.subgraph).toBe('Editing');
    const starts = [...nodes.values()].filter((n) => n.shape === 'start');
    expect(starts.map((n) => n.subgraph)).toEqual([null, 'Open', 'Editing']);
    expect(edges.at(-1)).toMatchObject({ from: 'Open' });
  });

  it('what goes on at once, each part from a start of its own', () => {
    const { nodes } = read(`
      state Keys {
        [*] --> NumOff
        --
        [*] --> CapsOff
      }`);
    const starts = [...nodes.values()].filter((n) => n.shape === 'start');
    expect(starts).toHaveLength(2);
    expect(starts.every((n) => n.subgraph === 'Keys')).toBe(true);
  });

  it('one named outside first is where it is written', () => {
    const { nodes } = read('A --> B\nstate Group {\n  B --> C\n}');
    expect(nodes.get('A')!.subgraph).toBeNull();
    expect(nodes.get('B')!.subgraph).toBe('Group');
  });
});

describe('notes and looks', () => {
  it('notes on a line, or over several, with their state', () => {
    const { nodes, subgraphs } = read(`
      A --> B
      note right of A : Mind <i>this</i>
      note left of B
        First line
        second: line
      end note
      state G { X }
      note right of G: about all of it`);
    expect(nodes.get('A')!.notes).toMatchObject([{ side: 'right', words: { text: 'Mind this' } }]);
    expect(nodes.get('B')!.notes).toMatchObject([
      { side: 'left', words: { text: 'First line\nsecond: line' } },
    ]);
    expect(subgraphs.get('G')!.notes).toHaveLength(1);
  });

  it('a note on its own is a shape like any other', () => {
    const { nodes } = read('note "Just so you know" as N\nA --> B');
    expect(nodes.get('N')).toMatchObject({ label: 'Just so you know', isNote: true });
  });

  it('colours, by class or for one state, and links', () => {
    const { nodes } = read(`
      classDef bad fill:#f00,color:white
      A --> B:::bad
      C --> A
      class C bad
      style A stroke:#00f
      click A "https://example.com/a" "Look"
      click B href "javascript:alert(1)"`);
    expect(nodes.get('B')!.style).toMatchObject({ fill: '#ff0000' });
    expect(nodes.get('C')!.style).toMatchObject({ fill: '#ff0000' });
    expect(nodes.get('A')!.style).toMatchObject({ stroke: '#0000ff' });
    expect(nodes.get('A')!.link).toBe('https://example.com/a');
    expect(nodes.get('B')!.link).toBeUndefined();
  });

  it('settings that change nothing we draw are passed over', () => {
    const { nodes, edges } = read(`
      hide empty description
      accTitle: Orders
      accDescr { Over
        several lines }
      scale 350 width
      A --> B %% and a comment`);
    expect(nodes.size).toBe(2);
    expect(edges[0].label).toBeNull();
  });
});

describe('what can’t be read', () => {
  it('says which line', () => {
    const line = (body: string) => {
      try {
        read(body);
      } catch (error) {
        expect(error).toBeInstanceOf(MermaidParseError);
        return (error as MermaidParseError).line;
      }
      return null;
    };
    expect(line('A --> B\nA --> --> C d')).toBe(3);
    expect(line('A --> B\n}')).toBe(3);
    expect(line('state G {\nA --> B')).toBe(3);
    expect(line('note right of A\nnever ends')).toBe(3);
    expect(() => parseMermaidState('flowchart LR\nA')).toThrow(/stateDiagram/);
  });
});
