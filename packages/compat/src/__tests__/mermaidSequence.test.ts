import { describe, expect, it } from 'vitest';
import {
  isMermaidSequence,
  MermaidParseError,
  parseMermaidSequence,
  type SequenceMessage,
} from '../index';

const read = (body: string) => parseMermaidSequence(`sequenceDiagram\n${body}`);
const messages = (body: string) =>
  read(body).steps.filter((step): step is SequenceMessage => step.type === 'message');
/** What happens, in short: `A>B hi`, `open loop`. */
const story = (body: string) =>
  read(body).steps.map((step) => {
    if (step.type === 'message') return `${step.from}>${step.to} ${step.words.text}`.trim();
    if (step.type === 'note') return `note ${step.side} ${step.of.join('+')} ${step.words.text}`;
    if (step.type === 'open')
      return `open ${step.kind} ${step.kind === 'rect' ? (step.color ?? '') : step.words.text}`.trim();
    if (step.type === 'next') return `next ${step.words.text}`.trim();
    if (step.type === 'close') return 'close';
    return `${step.type} ${step.who}`;
  });

describe('telling a Mermaid sequence diagram from others', () => {
  it('by its first word, past settings, comments and a code fence', () => {
    expect(isMermaidSequence('sequenceDiagram\n  A->>B: hi')).toBe(true);
    expect(isMermaidSequence('---\ntitle: T\n---\n%% note\nsequenceDiagram;A->>B: hi')).toBe(true);
    expect(isMermaidSequence('```mermaid\nsequenceDiagram\nA->>B: hi\n```')).toBe(true);
    expect(isMermaidSequence('flowchart LR\n sequenceDiagram --> b')).toBe(false);
    expect(isMermaidSequence('')).toBe(false);
  });
});

describe('who takes part', () => {
  it('in the order they are named, as they are called', () => {
    const { participants } = read(`
      participant W as Web app
      actor U as A <b>user</b>
      W->>DB: read
      participant DB as "Main" database
      participant say as Say as it is`);
    const who = [...participants.values()];
    expect(who.map(({ id }) => id)).toEqual(['W', 'U', 'DB', 'say']);
    expect(who.map(({ name }) => name.text)).toEqual([
      'Web app',
      'A user',
      '"Main" database',
      'Say as it is',
    ]);
    expect(who[1].kind).toBe('actor');
    expect(who[1].name.runs).toEqual([{ text: 'A ' }, { text: 'user', bold: true }]);
  });

  it('of the kind they say, in either way of writing it', () => {
    const { participants } = read(`
      participant D@{ "type": "database" } as Orders
      participant Q@{ "type" : "queue", "alias": "Jobs" }
      participant P@{ "type": "spaceship" }`);
    const who = [...participants.values()].map(({ id, kind, name }) => [id, kind, name.text]);
    expect(who).toEqual([
      ['D', 'database', 'Orders'],
      ['Q', 'queue', 'Jobs'],
      ['P', 'participant', 'P'],
    ]);
  });

  it('in groups, with a colour as it looks on paper', () => {
    const { boxes, participants } = read(`
      box rgba(0, 0, 255, 0.5) Back end
        participant A
        participant B
      end
      box Aqua Front end
        participant C
      end
      box Just a name
        participant D
      end
      box transparent Clear
        participant E
      end
      participant F`);
    expect(boxes).toEqual([
      { title: 'Back end', color: '#8080ff' },
      { title: 'Front end', color: '#00ffff' },
      { title: 'Just a name' },
      { title: 'Clear' },
    ]);
    expect([...participants.values()].map((p) => p.box)).toEqual([0, 0, 1, 2, 3, undefined]);
  });
});

describe('what passes between them', () => {
  it('with every kind of line and head', () => {
    const drawn = messages(`
      A->B: 1
      A-->B: 2
      A->>B: 3
      A-->>B: 4
      A<<->>B: 5
      A<<-->>B: 6
      A-xB: 7
      A--xB: 8
      A-)B: 9
      A--)B: 10`).map(({ dotted, heads }) => `${dotted ? 'dotted' : 'solid'} ${heads.join(' ')}`);
    expect(drawn).toEqual([
      'solid none none',
      'dotted none none',
      'solid none triangle',
      'dotted none triangle',
      'solid triangle triangle',
      'dotted triangle triangle',
      'solid none bar',
      'dotted none bar',
      'solid none arrow',
      'dotted none arrow',
    ]);
  });

  it('between names with spaces and dashes in them, said with arrows and colons in it', () => {
    expect(
      story(`
      max-x->>API-gateway: hi
      The user->>max-x: go a -> b: now
      A ->> B : spaced out
      A->>B: line one<br/>line two
      A->>B`),
    ).toEqual([
      'max-x>API-gateway hi',
      'The user>max-x go a -> b: now',
      'A>B spaced out',
      'A>B line one\nline two',
      'A>B',
    ]);
  });

  it('several on a line, but not cut in what is said', () => {
    expect(story('A->>B: one; B-->>A: two;')).toEqual(['A>B one', 'B>A two']);
    expect(story('A->>B: SELECT 1; then stop')).toEqual(['A>B SELECT 1; then stop']);
  });

  it('someone called like one of the language’s words', () => {
    expect(story('Note->>End: hi\nend->>Note: ok')).toEqual(['Note>End hi', 'end>Note ok']);
  });

  it('starting and ending being busy', () => {
    expect(story('A->>+B: go\nB-->>-A: done\nactivate A\ndeactivate A')).toEqual([
      'A>B go',
      'activate B',
      'B>A done',
      'deactivate B',
      'activate A',
      'deactivate A',
    ]);
  });

  it('numbered, from any number, by any step, on and off', () => {
    const numbers = (body: string) => messages(body).map((m) => m.number);
    expect(numbers('A->>B: a\nautonumber\nA->>B: b\nA->>B: c')).toEqual([undefined, 1, 2]);
    expect(numbers('autonumber 10 5\nA->>B: a\nA->>B: b')).toEqual([10, 15]);
    expect(numbers('autonumber 1 0.1\nA->>B: a\nA->>B: b\nA->>B: c')).toEqual([1, 1.1, 1.2]);
    expect(numbers('autonumber\nA->>B: a\nautonumber off\nA->>B: b\nautonumber\nA->>B: c')).toEqual(
      [1, undefined, 1],
    );
  });

  it('people who come and go', () => {
    const body = 'create actor C as Carl\nA->>C: hello\ndestroy C\nA-xC: bye';
    expect(story(body)).toEqual(['create C', 'A>C hello', 'destroy C', 'A>C bye']);
    expect(read(body).participants.get('C')).toMatchObject({
      kind: 'actor',
      name: { text: 'Carl' },
    });
  });
});

describe('what is around it', () => {
  it('blocks, their parts, bands and notes', () => {
    expect(
      story(`
      loop until a -> b
        A->>B: ask
      end
      alt is well
        rect rgb(200, 255, 200)
          A->>B: go
        end
      else is not
        note right of B: sad
      end
      par
        A->>B: one
      and two
        A->>B: two
      end
      critical connect
        A->>B: hi
      option timed out
        Note over A,B: log it<br>twice
      end
      Note left of A : wrap: long`),
    ).toEqual([
      'open loop until a -> b',
      'A>B ask',
      'close',
      'open alt is well',
      'open rect #c8ffc8',
      'A>B go',
      'close',
      'next is not',
      'note right B sad',
      'close',
      'open par',
      'A>B one',
      'next two',
      'A>B two',
      'close',
      'open critical connect',
      'A>B hi',
      'next timed out',
      'note over A+B log it\ntwice',
      'close',
      'note left A long',
    ]);
  });

  it('a title, in it or in the settings above it', () => {
    expect(read('title: Sign in').title).toBe('Sign in');
    expect(read('title Sign in').title).toBe('Sign in');
    const above = (title: string) =>
      parseMermaidSequence(`---\ntitle: ${title}\nconfig:\n  theme: dark\n---\nsequenceDiagram`);
    expect(above('Sign in').title).toBe('Sign in');
    expect(above('"Sign: in"').title).toBe('Sign: in');
    expect(read('A->>B: hi')).not.toHaveProperty('title');
  });

  it('comments, links and descriptions for screen readers are passed over', () => {
    expect(
      story(`
      %% a comment
      accTitle: Signing in
      accDescr {
        Someone -> signs in
      }
      links A: {"Docs": "https://example.com"}
      A->>B: hi %% said quietly`),
    ).toEqual(['A>B hi']);
  });
});

describe('what cannot be read', () => {
  const why = (body: string) => {
    try {
      read(body);
    } catch (error) {
      return error instanceof MermaidParseError ? error.message : `not ours: ${error}`;
    }
    return 'nothing';
  };

  it('says where', () => {
    expect(why('A->>B: hi\nwhat is this')).toContain('Line 3');
    expect(why('A->>B: hi\nwhat is this')).toContain('what is this');
    expect(why('A->>B: hi\nend')).toContain('"end" with nothing to end');
    expect(why('loop forever\nA->>B: hi')).toContain('"loop" isn\'t closed');
    expect(why('opt maybe\nelse not')).toContain('"else" outside');
    expect(why('note over: hm')).toContain('note over');
    expect(why('A->>: nobody')).toContain('A->>');
  });

  it('does not take long on hostile text', () => {
    const start = performance.now();
    for (const body of [
      'A'.repeat(50_000),
      `${'A->>B; '.repeat(5000)}x`,
      `participant ${' as '.repeat(5000)}`,
      `participant A@{${'"type": '.repeat(5000)}`,
      `Note over ${','.repeat(20_000)}`,
      `box rgba(${'1,'.repeat(20_000)}`,
      `${';'.repeat(50_000)}`,
    ]) {
      why(body);
    }
    expect(performance.now() - start).toBeLessThan(2000);
  });
});
