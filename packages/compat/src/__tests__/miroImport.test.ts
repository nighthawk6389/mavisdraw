// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type {
  ImageElement,
  LinearElement,
  MavisElement,
  RectangleElement,
  TextElement,
} from '@mavisdraw/types';
import { exportToMiro, importFromMiro } from '../miro';
import type { MiroBoard, MiroBoardConnector, MiroBoardItem, MiroMindNode } from '../miro';

const board = (given: Partial<MiroBoard>): MiroBoard => ({
  name: 'Checkout',
  items: [],
  connectors: [],
  ...given,
});
const shape = (id: string, more: Partial<MiroBoardItem> = {}): MiroBoardItem => ({
  id,
  type: 'shape',
  data: { shape: 'rectangle', content: `<p>${id}</p>` },
  style: {
    fillColor: '#ffffff',
    fillOpacity: '1.0',
    borderColor: '#1a1a1a',
    borderOpacity: '1.0',
    borderStyle: 'normal',
    borderWidth: '2.0',
    color: '#1a1a1a',
    fontFamily: 'open_sans',
    fontSize: '14',
    textAlign: 'center',
    textAlignVertical: 'middle',
  },
  position: { x: 0, y: 0, relativeTo: 'canvas_center' },
  geometry: { width: 160, height: 80 },
  ...more,
});
const line = (from: string, to: string, more: Partial<MiroBoardConnector> = {}) =>
  ({
    id: `${from}-${to}`,
    shape: 'elbowed',
    startItem: { id: from },
    endItem: { id: to },
    style: { strokeColor: '#333333', strokeWidth: '1.0', endStrokeCap: 'stealth' },
    ...more,
  }) as MiroBoardConnector;

const read = (given: Partial<MiroBoard>) => {
  const { diagrams, elements, leftOut } = importFromMiro(board(given));
  const labels = new Map(
    elements
      .filter((el): el is TextElement => el.type === 'text' && !!el.containerId)
      .map((el) => [el.containerId!, el]),
  );
  const shapes = elements.filter((el) => !(el.type === 'text' && el.containerId));
  return { diagrams, elements, leftOut, shapes, labelOf: (el: MavisElement) => labels.get(el.id) };
};

describe('A Miro board', () => {
  it('is a diagram with its name, and its shapes where they are, from their middles', () => {
    const { diagrams, shapes, labelOf } = read({
      items: [shape('API', { position: { x: 300, y: -40 } })],
    });
    expect(diagrams).toMatchObject([{ title: 'Checkout', parentDiagramId: null }]);
    expect(shapes).toMatchObject([
      { type: 'rectangle', x: 220, y: -80, width: 160, height: 80, backgroundColor: '#ffffff' },
    ]);
    expect(labelOf(shapes[0])).toMatchObject({ text: 'API', fontSize: 14, textAlign: 'center' });
  });

  it('has each of Miro’s shapes as the one here that looks like it', () => {
    const kinds: Record<string, object> = {
      round_rectangle: { type: 'rectangle' },
      circle: { type: 'ellipse' },
      rhombus: { type: 'diamond' },
      triangle: { type: 'triangle' },
      can: { type: 'cylinder' },
      hexagon: { stencil: 'hexagon' },
      cloud: { stencil: 'cloud' },
      wedge_round_rectangle_callout: { stencil: 'speech-bubble' },
      flow_chart_predefined_process: { stencil: 'subprocess' },
      right_arrow: { stencil: 'arrow-right' },
      flow_chart_decision: { type: 'diamond' },
      flow_chart_magnetic_drum: { type: 'queue' },
      flow_chart_terminator: { stencil: 'pill' },
      flow_chart_merge: { stencil: 'outline:0,0 1,0 0.5,1' },
      // (One Miro adds later is a box)
      made_up_tomorrow: { type: 'rectangle' },
    };
    for (const [name, look] of Object.entries(kinds)) {
      const { shapes } = read({ items: [shape('a', { data: { shape: name } })] });
      expect(shapes[0], name).toMatchObject(look);
    }
    const [brace] = read({ items: [shape('a', { data: { shape: 'right_brace' } })] }).shapes;
    expect(brace.angle).toBeCloseTo(Math.PI);
  });

  it('keeps colours, lines, letters and turns; what’s see-through is paler', () => {
    const { shapes, labelOf } = read({
      items: [
        shape('a', {
          data: { shape: 'rectangle', content: '<p>Pay <strong>now</strong></p>' },
          style: {
            fillColor: '#ff0000',
            fillOpacity: '0.5',
            borderColor: '#0000ff',
            borderStyle: 'dashed',
            borderWidth: '4.0',
            color: '#00aa00',
            fontFamily: 'roboto_mono',
            fontSize: '18',
            textAlign: 'left',
            textAlignVertical: 'top',
          },
          geometry: { width: 200, height: 100, rotation: -90 },
        }),
        shape('b', { style: { borderOpacity: '0.0' }, position: { x: 900, y: 0 } }),
      ],
    });
    expect(shapes[0]).toMatchObject({
      backgroundColor: '#ff8080',
      strokeColor: '#0000ff',
      strokeStyle: 'dashed',
      strokeWidth: 4,
    });
    expect(shapes[0].angle).toBeCloseTo(-Math.PI / 2);
    expect(labelOf(shapes[0])).toMatchObject({
      text: 'Pay now',
      runs: [{ text: 'Pay ' }, { text: 'now', bold: true }],
      strokeColor: '#00aa00',
      fontFamily: 'monospace',
      fontSize: 18,
      textAlign: 'left',
      verticalAlign: 'top',
    });
    expect(shapes[1]).toMatchObject({ fillStyle: 'none', strokeWidth: 0 });
  });

  it('puts what’s in a frame where the frame is, behind it all', () => {
    const { shapes } = read({
      items: [
        shape('in', {
          parent: { id: 'f' },
          position: { x: 100, y: 60, relativeTo: 'parent_top_left' },
        }),
        {
          id: 'f',
          type: 'frame',
          data: { title: 'Payments', format: 'custom', type: 'freeform' },
          style: { fillColor: '#ffffffff' },
          position: { x: 1000, y: 1000, relativeTo: 'canvas_center' },
          geometry: { width: 600, height: 400 },
        },
      ],
    });
    expect(shapes.map((el) => el.type)).toEqual(['frame', 'rectangle']);
    expect(shapes[0]).toMatchObject({ name: 'Payments', x: 700, y: 800, fillStyle: 'none' });
    expect(shapes[1]).toMatchObject({ x: 720, y: 820 });
  });

  it('puts the larger behind the smaller, as Miro doesn’t say which is on top', () => {
    const { shapes, labelOf } = read({
      items: [
        shape('small'),
        shape('large', { geometry: { width: 900, height: 500 } }),
        shape('middling', { geometry: { width: 300, height: 200 } }),
      ],
    });
    expect(shapes.map((el) => labelOf(el)?.text)).toEqual(['large', 'middling', 'small']);
  });

  it('has sticky notes in their colours, written on as large as there’s room', () => {
    const note = (id: string, fillColor: string, content: string): MiroBoardItem => ({
      id,
      type: 'sticky_note',
      data: { content, shape: 'square' },
      style: { fillColor, textAlign: 'center', textAlignVertical: 'middle' },
      position: { x: 0, y: 0 },
      geometry: { width: 199, height: 228 },
    });
    const { shapes, labelOf } = read({
      items: [
        note('a', 'light_green', 'Ship it'),
        note('b', 'black', 'word '.repeat(60)),
        note('c', 'plaid', ''),
        note('d', 'dark_blue', 'Go'),
      ],
    });
    const [short, long, bare, blue] = shapes as RectangleElement[];
    expect(labelOf(blue)!.strokeColor).toBe('#1a1a1a');
    expect(short).toMatchObject({
      stencil: 'sticky-note',
      backgroundColor: '#d5f692',
      strokeWidth: 0,
      width: 199,
      height: 228,
    });
    expect(labelOf(short)!.fontSize).toBeGreaterThan(30);
    expect(labelOf(long)).toMatchObject({ strokeColor: '#ffffff' });
    expect(labelOf(long)!.fontSize).toBeLessThan(20);
    expect(labelOf(long)!.height).toBeLessThan(228);
    expect(bare.backgroundColor).toBe('#fff9b1');
    expect(labelOf(bare)).toBeUndefined();
  });

  it('has text as wide as its words, wrapped where it was, and on its colour', () => {
    const text = (content: string, width: number, style = {}): MiroBoardItem => ({
      id: content,
      type: 'text',
      data: { content: `<p>${content}</p>` },
      style: {
        fontSize: '20',
        textAlign: 'left',
        fillColor: '#ffffff',
        fillOpacity: '0',
        ...style,
      },
      position: { x: 500, y: 100 },
      geometry: { width },
    });
    const words = 'A long note about how orders are taken from the queue';
    const { shapes, labelOf } = read({
      items: [
        text('Orders', 400),
        text(words, 200),
        text('Hot', 120, { fillColor: '#ffe900', fillOpacity: '1' }),
      ],
    });
    const free = shapes.filter((el): el is TextElement => el.type === 'text');
    const short = free.find((el) => el.text === 'Orders')!;
    expect(short.x).toBe(300);
    expect(short.width).toBeLessThan(120);
    expect(short.autoResize).toBeUndefined();
    const long = free.find((el) => el.text === words)!;
    expect(long).toMatchObject({ width: 200, autoResize: false });
    expect(long.y + long.height / 2).toBeCloseTo(100);
    const marked = shapes.find((el) => el.type === 'rectangle')!;
    expect(marked).toMatchObject({ backgroundColor: '#ffe900', strokeWidth: 0 });
    expect(labelOf(marked)?.text).toBe('Hot');
  });

  it('has cards, pages and documents as boxes that say what they’re about', () => {
    const at = { position: { x: 0, y: 0 }, geometry: { width: 320, height: 120 } };
    const { shapes, labelOf } = read({
      items: [
        {
          id: 'card',
          type: 'card',
          data: {
            title: '<p>Fix login</p>',
            description: 'On phones',
            dueDate: '2027-03-01T00:00:00Z',
          },
          style: { cardTheme: '#ff8800' },
          ...at,
        },
        {
          id: 'app',
          type: 'app_card',
          data: { title: 'PAY-12', fields: [{ value: 'In review' }, { value: '3 points' }] },
          ...at,
        },
        {
          id: 'page',
          type: 'embed',
          data: { title: 'Runbook', url: 'https://example.com/runbook' },
          ...at,
        },
        { id: 'bad', type: 'embed', data: { url: 'javascript:alert(1)' }, ...at },
        { id: 'pdf', type: 'document', data: { title: 'Contract.pdf' }, ...at },
      ],
    });
    expect(labelOf(shapes[0])).toMatchObject({
      text: 'Fix login\nOn phones\nDue 2027-03-01',
      textAlign: 'left',
    });
    expect(labelOf(shapes[0])!.runs![0]).toMatchObject({ text: 'Fix login', bold: true });
    expect(shapes[0].strokeColor).toBe('#ff8800');
    expect(labelOf(shapes[1])?.text).toBe('PAY-12\nIn review · 3 points');
    expect(shapes[2].link).toBe('https://example.com/runbook');
    expect(labelOf(shapes[2])?.text).toBe('Runbook\nexample.com');
    expect(shapes[3].link).toBeUndefined();
    expect(shapes[4]).toMatchObject({ stencil: 'document' });
  });

  it('keeps groups, a smaller one in a larger one', () => {
    const { shapes, labelOf } = read({
      items: ['a', 'b', 'c', 'd'].map((id) => shape(id)),
      groups: [
        { id: '1', items: ['a', 'b'] },
        { id: '2', items: ['a', 'b', 'c'] },
        { id: '3', items: ['d'] },
      ],
    });
    const of = (name: string) => shapes.find((el) => labelOf(el)?.text === name)!.groupIds;
    expect(of('a')).toHaveLength(2);
    expect(of('a')[0]).toBe(of('c')[0]);
    expect(of('d')).toEqual([]);
  });
});

describe('What was sent to Miro', () => {
  it('comes back as it was', () => {
    const sent = read({
      items: [
        ...['rhombus', 'can', 'hexagon', 'cloud', 'octagon', 'right_arrow'].map((name, i) =>
          shape(name, { data: { shape: name, content: name }, position: { x: i * 300, y: 0 } }),
        ),
        {
          id: 'note',
          type: 'sticky_note',
          data: { content: 'Ask Sam' },
          style: { fillColor: 'pink' },
          position: { x: 0, y: 600 },
          geometry: { width: 200, height: 200 },
        },
      ],
    });
    const there = exportToMiro(sent.elements).items;
    const back = read({
      items: there.map((item, i) => ({ id: String(i), ...item }) as MiroBoardItem),
    });
    const looks = ({ shapes, labelOf }: typeof sent) =>
      shapes
        .map((el) => ({
          type: el.type,
          stencil: (el as RectangleElement).stencil,
          at: [el.x, el.y, el.width, el.height],
          paint: [el.backgroundColor, el.strokeColor, el.strokeWidth],
          says: labelOf(el)?.text,
        }))
        .sort((a, b) => a.at[1] - b.at[1] || a.at[0] - b.at[0]);
    const before = looks(sent);
    expect(before).toHaveLength(7);
    expect(looks(back)).toEqual(before);
  });
});

describe('Its arrows', () => {
  const two = [shape('a'), shape('b', { position: { x: 500, y: 0 } })];

  it('join what they join, at the spots they do, with the same ends and words', () => {
    const { shapes, labelOf } = read({
      items: two,
      connectors: [
        line('a', 'b', {
          startItem: { id: 'a', position: { x: '100%', y: '25%' } },
          endItem: { id: 'b', position: { x: '0%', y: '50%' } },
          captions: [{ content: '<p>places</p>', position: '30%' }],
          style: {
            strokeColor: '#ff0000',
            strokeWidth: '3.0',
            strokeStyle: 'dotted',
            startStrokeCap: 'erd_one',
            endStrokeCap: 'erd_zero_or_many',
            fontSize: '11',
            color: '#00ff00',
          },
        }),
      ],
    });
    const arrow = shapes.find((el) => el.type === 'arrow') as LinearElement;
    const [a, b] = shapes.filter((el) => el.type === 'rectangle');
    expect(arrow).toMatchObject({
      routingMode: 'elbow',
      startArrowhead: 'bar',
      endArrowhead: 'zero-or-many',
      strokeColor: '#ff0000',
      strokeStyle: 'dotted',
      strokeWidth: 3,
      labelPosition: 0.3,
      startBinding: { elementId: a.id, anchor: [1, 0.25] },
      endBinding: { elementId: b.id, anchor: [0, 0.5], fixed: true },
      x: 80,
      y: -20,
    });
    expect(arrow.points.at(-1)).toEqual([340, 20]);
    expect(labelOf(arrow)).toMatchObject({ text: 'places', fontSize: 11, strokeColor: '#00ff00' });
    expect(a.boundElements).toContainEqual({ id: arrow.id, type: 'arrow' });
  });

  it('go where they face when Miro doesn’t say where they end, or says in the middle', () => {
    const { shapes } = read({
      items: two,
      connectors: [
        line('a', 'b', {
          endItem: { id: 'b', position: { x: '50%', y: '50%' } },
          style: undefined,
        }),
      ],
    });
    const arrow = shapes.find((el) => el.type === 'arrow') as LinearElement;
    expect(arrow.startBinding!.anchor).toBeUndefined();
    expect(arrow.endBinding!.anchor).toBeUndefined();
    expect(arrow).toMatchObject({ x: 80, y: 0, startArrowhead: 'none', endArrowhead: 'triangle' });
  });

  it('say all that’s written along them, in order', () => {
    const { shapes, labelOf } = read({
      items: two,
      connectors: [
        line('a', 'b', {
          captions: [
            { content: '0..*', position: '90%' },
            { content: '1', position: '10%' },
            { content: '', position: '50%' },
          ],
        }),
      ],
    });
    const arrow = shapes.find((el) => el.type === 'arrow') as LinearElement;
    expect(labelOf(arrow)?.text).toBe('1 0..*');
    expect(arrow.labelPosition).toBeUndefined();
  });
});

describe('What can’t come along', () => {
  it('is counted by what it is', () => {
    const { shapes, leftOut } = read({
      items: [
        shape('a'),
        { id: 't', type: 'table' },
        { id: 't2', type: 'table' },
        { id: 'pic', type: 'image', geometry: { width: 10, height: 10 } },
        shape('lane', { parent: { id: 'k' }, position: { x: 5, y: 5 } }),
        { id: 'k', type: 'kanban' },
      ],
      connectors: [line('a', 't'), line('a', 'a', { endItem: undefined })],
    });
    expect(shapes).toHaveLength(1);
    expect(leftOut).toEqual({
      table: 2,
      picture: 1,
      'in-unknown': 1,
      kanban: 1,
      'unjoined-arrow': 1,
      'loose-arrow': 1,
    });
  });

  it('is no picture that was fetched', () => {
    const { shapes, leftOut } = read({
      items: [
        {
          id: 'pic',
          type: 'image',
          position: { x: 0, y: 0 },
          geometry: { width: 200, height: 100 },
        },
      ],
      pictures: new Map([['pic', 'data:image/png;base64,AAAA']]),
    });
    expect((shapes[0] as ImageElement).imageUrl).toBe('data:image/png;base64,AAAA');
    expect((shapes[0] as ImageElement).aspectRatio).toBe(2);
    expect(leftOut).toEqual({});
  });

  it('is nothing that stops the rest: a board with holes in it still comes', () => {
    const odd = [
      null,
      {},
      { id: 'x', type: 'shape' },
      { id: 'y', type: 'shape', geometry: { width: 'wide' }, position: null, data: null },
      { id: 'loop', type: 'frame', parent: { id: 'loop' } },
    ] as unknown as MiroBoardItem[];
    expect(() => read({ items: odd, connectors: [null, {}] as never })).not.toThrow();
  });
});

describe('Its mind maps', () => {
  const node = (id: string, parent?: string, more: Partial<MiroMindNode> = {}): MiroMindNode => ({
    id,
    type: 'mindmap_node',
    data: { nodeView: { data: { content: id } }, isRoot: !parent },
    ...(parent ? { parent: { id: parent } } : {}),
    ...more,
  });

  it('are laid out to either side of their root when Miro doesn’t say where they are', () => {
    const { shapes, labelOf } = read({
      items: [shape('API'), { id: 'Idea', type: 'mindmap_node' }],
      mindMap: [
        node('Idea'),
        node('Left', 'Idea', {
          data: { nodeView: { data: { content: 'Left' } }, direction: 'start' },
        }),
        node('Right', 'Idea'),
        node('Right too', 'Idea'),
        node('Further', 'Right'),
      ],
    });
    const at = (name: string) => shapes.find((el) => labelOf(el)?.text === name)!;
    expect(at('Left').x + at('Left').width).toBeLessThan(at('Idea').x);
    expect(at('Right').x).toBeGreaterThan(at('Idea').x + at('Idea').width);
    expect(at('Further').x).toBeGreaterThan(at('Right').x + at('Right').width);
    expect(at('Right too').y).toBeGreaterThan(at('Right').y + at('Right').height);
    expect(at('Idea').y).toBeGreaterThan(at('API').y + at('API').height);
    const lines = shapes.filter((el): el is LinearElement => el.type === 'arrow');
    expect(lines).toHaveLength(4);
    expect(lines.every((l) => l.endArrowhead === 'none' && l.routingMode === 'curved')).toBe(true);
  });

  it('stay where they are when it does, and one under itself does no harm', () => {
    const { shapes, labelOf } = read({
      mindMap: [
        node('a', 'b', { position: { x: 10, y: 20 } }),
        node('b', 'a', { position: { x: 300, y: 20 } }),
      ],
    });
    const a = shapes.find((el) => labelOf(el)?.text === 'a')!;
    expect(a.x + a.width / 2).toBe(10);
  });
});
