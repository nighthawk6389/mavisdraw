// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import type {
  Diagram,
  FrameElement,
  LinearElement,
  MavisElement,
  PortalElement,
} from '@mavisdraw/types';
import { exportToDrawio } from '../drawio/export';
import { importFromDrawio } from '../drawio/import';
import { exportToExcalidraw } from '../excalidraw/export';
import { importFromExcalidraw } from '../excalidraw/import';
import { exportToMermaid } from '../mermaid/export';
import { parseMermaid } from '../mermaid';
import { exportToMiro } from '../miro/export';

const el = (
  id: string,
  type: string,
  [x, y, width, height]: [number, number, number, number],
  extra: Record<string, unknown> = {},
) =>
  ({
    id,
    type,
    x,
    y,
    width,
    height,
    diagramId: 'd',
    angle: 0,
    opacity: 100,
    strokeColor: '#868e96',
    backgroundColor: 'transparent',
    fillStyle: 'none',
    strokeWidth: 1,
    strokeStyle: 'solid',
    roughness: 0,
    seed: 1,
    layerId: 'default',
    groupIds: [],
    isLocked: false,
    isDeleted: false,
    boundElements: [],
    version: 1,
    updatedAt: 1,
    ...extra,
  }) as unknown as MavisElement;

const elements = [
  el('api', 'rectangle', [140, 150, 160, 80], {
    roundness: 0,
    boundElements: [{ id: 'name', type: 'text' }],
  }),
  el('name', 'text', [150, 170, 140, 40], {
    text: 'API',
    fontSize: 16,
    fontFamily: 'sans-serif',
    textAlign: 'center',
    verticalAlign: 'middle',
    containerId: 'api',
    lineHeight: 1.25,
  }),
  el('web', 'rectangle', [700, 150, 160, 80], { roundness: 0 }),
  el('call', 'arrow', [700, 190, 0, 0], {
    points: [
      [0, 0],
      [-400, 0],
    ],
    startBinding: { elementId: 'web', gap: 5 },
    endBinding: { elementId: 'api', gap: 5 },
    startArrowhead: 'none',
    endArrowhead: 'arrow',
    routingMode: 'straight',
  }),
  el('f', 'frame', [100, 100, 400, 300], { name: 'Payments & billing' }),
];
const diagram = {
  id: 'd',
  title: 'Shop',
  viewBackgroundColor: '#ffffff',
  gridSize: 20,
  parentDiagramId: null,
  parentPortalId: null,
} as Diagram;
const frames = (els: MavisElement[]) =>
  els.filter((e): e is FrameElement => e.type === 'frame' && !e.isDeleted);
const page = (cells: string) =>
  `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells}</root></mxGraphModel>`;

describe('frames in other tools', () => {
  it('are Excalidraw frames, and what is in them says so', () => {
    const file = exportToExcalidraw(elements);
    const of = (id: string) => file.elements.find((e) => e.id === id)!;
    expect(of('f')).toMatchObject({ type: 'frame', name: 'Payments & billing', frameId: null });
    expect(of('api').frameId).toBe('f');
    expect(of('name').frameId).toBe('f');
    expect(of('web').frameId).toBeNull();
    expect(of('call').frameId).toBeNull();

    expect(frames(importFromExcalidraw(file).elements)).toEqual([
      expect.objectContaining({ name: 'Payments & billing', x: 100, y: 100, width: 400 }),
    ]);
  });

  it('are draw.io containers holding their shapes, and come back in place', () => {
    const xml = exportToDrawio([diagram], new Map([['d', elements]]));
    expect(xml).toMatch(/id="f" value="Payments &amp;amp; billing"[^>]*container=1/);
    expect(xml).toMatch(/id="api"[^>]*parent="f"/);
    expect(xml).toMatch(/id="web"[^>]*parent="1"/);

    const back = importFromDrawio(xml).elements;
    expect(frames(back)).toEqual([
      expect.objectContaining({ name: 'Payments & billing', x: 100, y: 100, height: 300 }),
    ]);
    expect(back.filter((e) => e.type === 'rectangle').map((e) => [e.x, e.y])).toEqual([
      [140, 150],
      [700, 150],
    ]);
    // Its name is its own, not a label in the middle of it
    expect(back.filter((e) => e.type === 'text')).toHaveLength(1);
  });

  it('keep the formats and the colour of their names in draw.io, as nested systems do', () => {
    const runs = [
      { text: 'Payments', color: '#e03131' },
      { text: ' & billing', italic: true },
    ];
    const portal = (id: string, more: Partial<PortalElement>) =>
      el(id, 'portal', [600, 300, 200, 120], {
        label: 'Orders v2',
        portalStyle: 'card',
        targetDiagramId: '',
        ...more,
      });
    const plain = portal('p', {});
    const light = portal('q', { runs: [{ text: 'Orders' }, { text: ' v2', bold: false }] });
    const drawn = [
      ...elements.map((e) => (e.id === 'f' ? ({ ...e, runs } as MavisElement) : e)),
      plain,
      light,
    ];
    const xml = exportToDrawio([diagram], new Map([['d', drawn]]));
    // All in bold is the cell's; some of it, the words' own
    expect(xml).toMatch(/id="p" value="Orders v2" style="[^"]*fontStyle=1/);
    expect(xml).toMatch(
      /id="q" value="&lt;b&gt;Orders&lt;\/b&gt; v2" style="(?:(?!fontStyle)[^"])*"/,
    );
    const [back] = frames(importFromDrawio(xml).elements);
    expect(back).toMatchObject({ name: 'Payments & billing', runs });
  });

  it('places what draw.io keeps in swimlanes and groups where it is on the page', () => {
    const { elements: back } = importFromDrawio(
      page(
        `<mxCell id="lane" value="Orders" style="swimlane;startSize=20;" vertex="1" parent="1"><mxGeometry x="200" y="100" width="300" height="200" as="geometry"/></mxCell>` +
          `<mxCell id="g" value="" style="group" vertex="1" parent="lane"><mxGeometry x="20" y="40" width="200" height="100" as="geometry"/></mxCell>` +
          `<mxCell id="a" value="" style="rounded=0" vertex="1" parent="g"><mxGeometry x="10" y="10" width="80" height="40" as="geometry"/></mxCell>` +
          `<mxCell id="e" style="" edge="1" parent="lane"><mxGeometry relative="1" as="geometry"><Array as="points"><mxPoint x="50" y="60"/></Array></mxGeometry></mxCell>`,
      ),
    );
    // (Its header is where a frame's name goes: above it)
    expect(frames(back)[0]).toMatchObject({ name: 'Orders', x: 200, y: 120, height: 180 });
    expect(back.filter((e) => e.type === 'rectangle')).toEqual([
      expect.objectContaining({ x: 230, y: 150 }),
    ]);
    const edge = back.find((e) => e.type === 'arrow') as LinearElement;
    const [x, y] = edge.points[1];
    expect([edge.x + x, edge.y + y]).toEqual([250, 160]);
  });

  it('are what connectors to a draw.io container join', () => {
    const { elements: back } = importFromDrawio(
      page(
        `<mxCell id="lane" value="Orders" style="swimlane" vertex="1" parent="1"><mxGeometry width="300" height="200" as="geometry"/></mxCell>` +
          `<mxCell id="e" style="" edge="1" parent="1" source="lane"><mxGeometry relative="1" as="geometry"/></mxCell>`,
      ),
    );
    const [frame] = frames(back);
    expect(frame).toMatchObject({ name: 'Orders' });
    const edge = back.find((e) => e.type === 'arrow') as LinearElement;
    expect(edge.startBinding).toMatchObject({ elementId: frame.id });
  });

  it('are Miro frames, beneath the rest', () => {
    expect(exportToMiro(elements).items[0]).toMatchObject({
      type: 'frame',
      data: { title: 'Payments & billing' },
      position: { x: 300, y: 250 },
      geometry: { width: 400, height: 300 },
    });
  });

  it('are boxes round what’s in them in a Mermaid flowchart, and read as frames', () => {
    const text = exportToMermaid('d', new Map([['d', elements]]));
    expect(text).toMatch(/subgraph (\w+) \["Payments[^\n]*\n {4}\w+\["API"\]/);
    expect(text).toMatch(/\n {2}class \w+ frame\n/);
    const { subgraphs, nodes } = parseMermaid(text);
    const [frame] = subgraphs.values();
    expect(frame).toMatchObject({ isFrame: true, parent: null });
    expect([...nodes.values()].filter((n) => n.subgraph === frame.id)).toHaveLength(1);
    // …with what's joined to all of it
    const joined = parseMermaid(`${text}\n  ${frame.id} --> ${[...nodes.keys()][0]}`);
    expect([...joined.subgraphs.values()][0].isFrame).toBe(true);
    expect(joined.edges.at(-1)!.from).toBe(frame.id);
  });

  it('are joined there as they are here, for all that’s in them', () => {
    const arrow = {
      ...(elements.find((e) => e.id === 'call') as LinearElement),
      ...{ id: 'whole', endBinding: { elementId: 'f', gap: 5 } },
      points: [[0, 0], [-200, 0]], // prettier-ignore
    } as MavisElement;
    const all = [...elements, arrow];
    const joinsOf = (els: MavisElement[]) => {
      const typeOf = (id: string | undefined) => els.find((e) => e.id === id)?.type;
      return els
        .filter((e): e is LinearElement => e.type === 'arrow')
        .map((e) => [typeOf(e.startBinding?.elementId), typeOf(e.endBinding?.elementId)]);
    };
    const joins = [
      ['rectangle', 'rectangle'],
      ['rectangle', 'frame'],
    ];
    expect(joinsOf(importFromExcalidraw(exportToExcalidraw(all)).elements)).toEqual(joins);
    const drawio = importFromDrawio(exportToDrawio([diagram], new Map([['d', all]])));
    expect(joinsOf(drawio.elements)).toEqual(joins);
    const connectors = exportToMiro(all).items.filter((item) => item.type === 'connector');
    expect(connectors).toHaveLength(2);
    expect(exportToMermaid('d', new Map([['d', all]]))).toMatch(/\n {2}\w+ --> payments_billing\n/);
  });

  it('one with nothing in it stays out of a Mermaid flowchart', () => {
    const [frame] = elements.filter((el) => el.type === 'frame');
    expect(exportToMermaid('d', new Map([['d', [frame]]]))).not.toContain('subgraph');
  });
});
