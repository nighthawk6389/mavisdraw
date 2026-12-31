import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  Bounds,
  Diagram,
  LinearElement,
  MavisElement,
  RectangleElement,
  TextElement,
} from '@mavisdraw/types';
import type { FormattedText } from '@mavisdraw/math';
import { exportToMermaid, parseMermaidSequence } from '@mavisdraw/compat';
import { useElementsStore } from '../stores/elementsStore';
import { useDiagramStore } from '../stores/diagramStore';
import { useSelectionStore } from '../stores/selectionStore';
import { layoutSequence } from '../import/sequenceLayout';
import { buildSequence, importMermaidSequence } from '../import/sequenceImport';
import { looksLikeMermaid } from '../import/diagramAsCode';
import { wrappedTextSize } from '../utils/textLayout';

vi.mock('../services/diagramSync', () => ({ registerNewDiagram: vi.fn() }));

const read = (body: string) => parseMermaidSequence(`sequenceDiagram\n${body}`);

/** Every letter 8 wide, every line 20 high. */
const measure = ({ text }: FormattedText) => {
  const lines = text.split('\n');
  return { width: Math.max(...lines.map((line) => line.length)) * 8, height: lines.length * 20 };
};
const lay = (body: string) => layoutSequence(read(body), measure);

const middle = ({ x, width }: Bounds) => x + width / 2;
const apart = (a: Bounds, b: Bounds) =>
  a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
const holds = (a: Bounds, b: Bounds) =>
  a.x <= b.x && a.y <= b.y && a.x + a.width >= b.x + b.width && a.y + a.height >= b.y + b.height;

describe('where a sequence diagram’s parts go', () => {
  it('who takes part, side by side, as far apart as what they say needs', () => {
    const long = 'a rather long thing to say to somebody else';
    const { lines, messages } = lay(`A->>B: hi\nB->>C: ${long}\nC-->>A: ok`);
    const [a, b, c] = ['A', 'B', 'C'].map((id) => middle(lines.get(id)!));
    expect(b - a).toBeLessThan(180);
    expect(c - b).toBeGreaterThan(long.length * 8);
    expect(messages.map(({ start, end }) => [start.x, end.x])).toEqual([
      [a, b],
      [b, c],
      [c, a],
    ]);
    // Everyone's line goes down past the last of it
    const last = messages.at(-1)!.end.y;
    for (const line of lines.values()) expect(line.y + line.height).toBeGreaterThan(last);
  });

  it('what happens, one under the other, words over their lines', () => {
    const { messages, notes } = lay(
      'A->>B: one\nB->>A: two\\nlines<br>here\nNote over A,B: mind\nA->>B: three',
    );
    const words = messages.map(({ message, start, labelOffset }) => {
      const { height } = measure(message.words);
      const y = start.y + labelOffset![1];
      return { top: y - height / 2, foot: y + height / 2, line: start.y };
    });
    for (const { foot, line } of words) expect(foot).toBeLessThan(line);
    expect(words[1].top).toBeGreaterThan(words[0].line);
    expect(notes[0].box.y).toBeGreaterThan(words[1].line);
    expect(words[2].top).toBeGreaterThan(notes[0].box.y + notes[0].box.height);
  });

  it('bars where someone is busy, met at their side', () => {
    const { lines, bars, messages } = lay('A->>+B: go\nB->>B: think\nB-->>-A: done\nA->>B: more');
    expect(bars).toHaveLength(1);
    const [{ box }] = bars;
    expect(middle(box)).toBe(middle(lines.get('B')!));
    const [go, think, done, more] = messages;
    expect([box.y, box.y + box.height]).toEqual([go.end.y, done.start.y]);
    expect(go.end.x).toBe(box.x);
    expect(done.start.x).toBe(box.x);
    expect([think.start.x, think.end.x]).toEqual([box.x + box.width, box.x + box.width]);
    expect(more.end.x).toBe(middle(lines.get('B')!));
  });

  it('a bar on a bar, a little to its right; one never ended goes on to the end', () => {
    const { bars, lines } = lay('A->>+B: one\nA->>+B: two\nB-->>-A: done');
    const [outer, inner] = bars.map((bar) => bar.box);
    expect(inner.x).toBeGreaterThan(outer.x);
    expect(inner.x).toBeLessThan(outer.x + outer.width);
    expect(outer.y + outer.height).toBeGreaterThan(inner.y + inner.height);
    const line = lines.get('B')!;
    expect(outer.y + outer.height).toBeLessThanOrEqual(line.y + line.height);
  });

  it('someone made half way starts there, their box where the message comes', () => {
    const { lines, messages } = lay('A->>B: hi\ncreate participant C\nB->>C: be\nC->>A: ok');
    const c = lines.get('C')!;
    expect(c.y).toBeGreaterThan(messages[0].end.y);
    expect(messages[1].end).toEqual({ x: c.x, y: c.y + 20 });
    expect(messages[2].start.y).toBeGreaterThan(c.y + 40);
  });

  it('someone done ends there, bars and all, also with a message to themselves', () => {
    const { lines, messages, bars } = lay(
      'A->>+B: hi\ndestroy B\nA-xB: bye\nC->>D: go\ndestroy D\nD->>D: tidy\nA->>C: more',
    );
    for (const [id, last] of [
      ['B', messages[1]],
      ['D', messages[3]],
    ] as const) {
      const line = lines.get(id)!;
      expect(line.gone).toBe(true);
      expect(line.y + line.height).toBe(last.end.y);
    }
    expect(bars[0].box.y + bars[0].box.height).toBe(messages[1].end.y);
    expect(lines.get('A')!.gone).toBeUndefined();
  });

  it('a block round what’s in it, and one round that', () => {
    const { fragments, bands, messages, lines, notes } = lay(`
      A->>B: before
      loop Every minute
        alt is well
          B->>C: go
        else is not
          Note right of C: oh no
        end
      end
      rect rgb(0, 255, 0)
        A->>B: last
      end`);
    const [alt, loop] = fragments;
    expect([alt.kind, loop.kind]).toEqual(['alt', 'loop']);
    expect(holds(loop.box, alt.box)).toBe(true);
    expect(holds(alt.box, notes[0].box)).toBe(true);
    expect(loop.box.x).toBeGreaterThan(middle(lines.get('A')!));
    expect(loop.box.y).toBeGreaterThan(messages[0].end.y);
    // Each part under a dashed line, with what it's about
    expect(alt.dividers).toHaveLength(1);
    expect(alt.guards.map(({ words }) => words.text)).toEqual(['[is well]', '[is not]']);
    expect(alt.guards[1].box.y).toBeGreaterThan(alt.dividers[0]);
    expect(alt.dividers[0]).toBeGreaterThan(messages[1].end.y);
    expect(bands).toHaveLength(1);
    expect(bands[0].color).toBe('#00ff00');
    expect(bands[0].box.y).toBeGreaterThan(loop.box.y + loop.box.height);
  });

  it('what a block is about is clear of the lines when there is room', () => {
    const { fragments, lines } = lay(
      `opt so\n  A->>B: ${'words '.repeat(8)}\n  B->>C: ${'words '.repeat(8)}\nend`,
    );
    const { box } = fragments[0].guards[0];
    for (const line of lines.values()) {
      const x = middle(line);
      expect(x < box.x || x > box.x + box.width).toBe(true);
    }
  });

  it('an empty block, or nobody at all, is no trouble', () => {
    expect(lay('A->>B: hi\nloop never\nend').fragments[0].box.width).toBeGreaterThan(40);
    expect(lay('').lines.size).toBe(0);
    expect(lay('loop never\nend').fragments).toHaveLength(1);
  });

  it('groups round who’s in them, apart from each other, and the title above it all', () => {
    const { groups, lines, title } = lay(`
      title Signing in
      box Front
        participant A
        participant B
      end
      box Back
        participant C
      end
      A->>C: hi`);
    const [front, back] = groups.map((group) => group.box);
    expect(apart(front, back)).toBe(true);
    for (const id of ['A', 'B']) expect(holds(front, lines.get(id)!)).toBe(true);
    expect(holds(back, lines.get('C')!)).toBe(true);
    expect(title!.box.y + title!.box.height).toBeLessThan(front.y);
  });

  it('numbers first', () => {
    const { messages } = lay('autonumber\nA->>B: hi\nB->>A');
    expect(messages.map(({ words }) => words?.text)).toEqual(['1. hi', '2']);
  });
});

const ROOT = 'root';
beforeEach(() => {
  useElementsStore.setState({ elements: new Map(), history: [], historyIndex: -1 });
  useDiagramStore.setState({
    diagrams: new Map([[ROOT, { id: ROOT, title: 'Root', layers: [] } as unknown as Diagram]]),
    activeDiagramId: ROOT,
    diagramPath: [ROOT],
  });
});

const all = () => [...useElementsStore.getState().elements.values()].filter((el) => !el.isDeleted);
const labelOf = (el: MavisElement) =>
  all().find((t): t is TextElement => t.type === 'text' && t.containerId === el.id);
const lifeline = (name: string) =>
  all().find(
    (el): el is RectangleElement =>
      el.type === 'rectangle' && el.stencil === 'lifeline' && labelOf(el)?.text === name,
  )!;
const arrow = (says: string) =>
  all().find((el): el is LinearElement => el.type === 'arrow' && labelOf(el)?.text === says)!;
const draw = (body: string) => importMermaidSequence(read(body), { x: 300, y: 200 });

describe('what a sequence diagram is drawn as', () => {
  it('lifelines, with connectors held to them where they are', () => {
    draw('actor U as Reader\nparticipant S as Shop\nU->>S: order\nS-->>U: thanks\nS-)S: tidy up');
    const [reader, shop] = [lifeline('Reader'), lifeline('Shop')];
    expect([reader.icon, shop.icon]).toEqual(['user', undefined]);
    const order = arrow('order');
    expect(order).toMatchObject({
      routingMode: 'straight',
      strokeStyle: 'solid',
      endArrowhead: 'triangle',
      startBinding: { elementId: reader.id, fixed: true },
      endBinding: { elementId: shop.id, fixed: true },
    });
    expect(order.x).toBe(reader.x + reader.width / 2);
    expect(arrow('thanks').strokeStyle).toBe('dashed');
    // To oneself: out and back
    const tidy = arrow('tidy up');
    expect(tidy.points).toHaveLength(4);
    expect(tidy.endBinding?.elementId).toBe(shop.id);
    expect(tidy.endArrowhead).toBe('arrow');
  });

  it('a long title or condition wraps in the room it was given', () => {
    const long = 'an asset state store call with a state store that is not there for this run ';
    draw(
      `title: ${long.repeat(2)}\nloop ${long.repeat(2)}\nA->>B: hi\nend\nalt ok\nA->>B: ok\nend`,
    );
    const words = all().filter((el): el is TextElement => el.type === 'text' && !el.containerId);
    const wrapped = words.filter((el) => el.text.includes('an asset'));
    expect(wrapped).toHaveLength(2);
    for (const el of wrapped) {
      expect(el.autoResize).toBe(false);
      const drawn = wrappedTextSize(el.text, el.width, el.fontSize, el.fontFamily, el.lineHeight);
      expect(drawn.height).toBeLessThanOrEqual(el.height);
      expect(drawn.height).toBeGreaterThan(el.fontSize * el.lineHeight);
    }
    expect(words.find((el) => el.text === '[ok]')!.autoResize).toBeUndefined();
  });

  it('all of it selected, around where it was put, in one undo step', () => {
    draw('title Shop\nA->>B: hi\nNote over A: hm\nloop often\nB->>A: ok\nend');
    const drawn = all().length;
    const free = all().filter((el) => !(el.type === 'text' && el.containerId));
    expect(useSelectionStore.getState().selectedIds.size).toBe(free.length);
    const boxes = free.filter((el) => el.type !== 'arrow');
    const left = Math.min(...boxes.map((el) => el.x));
    const right = Math.max(...boxes.map((el) => el.x + el.width));
    expect(Math.abs((left + right) / 2 - 300)).toBeLessThan(2);
    expect(drawn).toBeGreaterThan(8);
    useElementsStore.getState().undo();
    expect(all()).toHaveLength(0);
    useElementsStore.getState().redo();
    expect(all()).toHaveLength(drawn);
  });

  it('a lifeline moved takes its bars, its cross and the ends of its messages along', () => {
    draw('A->>+B: go\nB->>B: think\ndestroy B\nB-->>-A: done\nA->>C: next');
    const b = lifeline('B');
    const own = all().filter((el) => el.groupIds.some((id) => b.groupIds.includes(id)));
    expect(own.map((el) => el.type).sort()).toEqual(['line', 'line', 'rectangle', 'rectangle']);
    const route = (says: string) => {
      const { x, y, points } = arrow(says);
      return points.map(([px, py]) => [Math.round(x + px), Math.round(y + py)]);
    };
    const [go, think, done] = ['go', 'think', 'done'].map(route);
    useElementsStore
      .getState()
      .updateElementsSilent(own.map((el) => ({ id: el.id, changes: { x: el.x + 50 } })));
    expect(route('go')[1]).toEqual([go[1][0] + 50, go[1][1]]);
    expect(route('done')[0]).toEqual([done[0][0] + 50, done[0][1]]);
    expect(route('done')[1][0]).toBeCloseTo(done[1][0], -1);
    // Its message to itself keeps its shape
    expect(route('think')).toEqual(think.map(([x, y]) => [x + 50, y]));
  });

  it('exports as the sequence diagram it was', () => {
    const written = `sequenceDiagram
  title Buying a book
  autonumber 10 5
  box rgb(200, 220, 240) Shop
    actor Reader
    participant Web_app as Web app
  end
  participant Orders
  participant A_1_b as A<br>1#59; #35;b
  %% Orders is a database
  Reader->>Web_app: order: 2 books
  activate Web_app
  Web_app->>Web_app: check
  loop until paid
    Web_app-xOrders: hold
    alt in stock
      Orders-->>Web_app: held
    else sold out
      Note right of Orders: sorry
      Orders--)Web_app: none
    end
  end
  Note over Reader,Orders: a while<br><br>later
  rect rgb(255, 243, 191)
    Web_app->Orders: ship
    activate Orders
    Orders<<-->>A_1_b:${' '}
    deactivate Orders
  end
  create participant Post
  Orders->>Post: hand over
  destroy Post
  Post-->>Reader: here you are
  Web_app-->>Reader: bye
  deactivate Web_app
`;
    const made = buildSequence(parseMermaidSequence(written), ROOT, { x: 0, y: 0 });
    expect(exportToMermaid(ROOT, new Map([[ROOT, made]]))).toBe(written);
  });

  it('is known for one when pasted', () => {
    expect(looksLikeMermaid('sequenceDiagram\nA->>B: hi')).toBe(true);
    expect(looksLikeMermaid('---\ntitle: T\n---\nsequenceDiagram\nA->>B: hi')).toBe(true);
    expect(looksLikeMermaid('sequenceDiagrams are nice')).toBe(false);
  });
});
