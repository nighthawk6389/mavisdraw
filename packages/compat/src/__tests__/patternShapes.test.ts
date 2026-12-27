import { inflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import type { Diagram, MavisElement, RectangleElement, StencilId } from '@mavisdraw/types';
import { STENCILS } from '@mavisdraw/export/library';
import { exportToDrawio } from '../drawio/export';
import { importFromDrawio } from '../drawio/import';
import { stencilPath } from '../drawio/pattern';
import { exportToMermaid } from '../mermaid/export';
import { parseMermaidFlowchart } from '../mermaid/parse';

const diagram = { id: 'd', title: 'Shop', viewBackgroundColor: '#fff', gridSize: 20 } as Diagram;

const box = (id: string, stencil: StencilId | undefined, over: object = {}) =>
  ({
    id,
    diagramId: 'd',
    type: 'rectangle',
    x: 10,
    y: 20,
    width: 210,
    height: 90,
    strokeColor: '#1e40af',
    backgroundColor: '#dbeafe',
    fillStyle: 'solid',
    strokeWidth: 2,
    strokeStyle: 'solid',
    opacity: 100,
    roundness: 8,
    isDeleted: false,
    groupIds: [],
    boundElements: [],
    ...(stencil ? { stencil } : {}),
    ...over,
  }) as unknown as RectangleElement;

const drawio = (els: MavisElement[]) => exportToDrawio([diagram], new Map([['d', els]]));
const stylesOf = (xml: string) =>
  [...xml.matchAll(/style="([^"]*)" vertex/g)].map(([, style]) => style);
/** The outline a cell brings, as draw.io reads it. */
const outline = (style: string) =>
  decodeURIComponent(
    inflateRawSync(Buffer.from(/shape=stencil\(([^)]*)\)/.exec(style)![1], 'base64')).toString(),
  );

describe('pattern shapes in draw.io files', () => {
  it('each pattern is drawn as itself there, and read back as itself', () => {
    const xml = drawio(STENCILS.map((s) => box(s.id, s.id)));
    stylesOf(xml).forEach((style, i) => {
      const shape = new DOMParser().parseFromString(outline(style), 'text/xml');
      expect(shape.querySelector('parsererror')).toBeNull();
      expect(shape.documentElement.getAttribute('name')).toBe(STENCILS[i].id);
      expect(shape.querySelectorAll('background > path > move').length).toBeGreaterThan(0);
      for (const el of shape.querySelectorAll('path *')) {
        for (const { name, value } of el.attributes)
          expect(Number.isFinite(+value), name).toBe(true);
      }
    });
    const back = importFromDrawio(xml).elements;
    expect(back.map((el) => (el as RectangleElement).stencil)).toEqual(STENCILS.map((s) => s.id));
    expect(back[0]).toMatchObject({ x: 10, y: 20, width: 210, height: 90, roundness: 8 });
  });

  it('its name keeps clear of its drawing', () => {
    const [style] = stylesOf(drawio([box('t', 'topic')]));
    expect(style).toMatch(/spacingRight=[1-9]/);
    expect(style).toMatch(/spacingLeft=[1-9]/);
  });

  it('a see-through or unfilled one stays so', () => {
    const [faded, empty] = stylesOf(
      drawio([
        box('a', 'cache', { opacity: 40 }),
        box('b', 'cache', { opacity: 50, fillStyle: 'none', backgroundColor: 'transparent' }),
      ]),
    ).map(outline);
    expect(faded).not.toContain('fillalpha');
    expect(empty).toContain('<fillalpha alpha="0.06"/>');
  });

  it('a shape with no fill says so, or draw.io would give it its own', () => {
    const xml = drawio([box('p', undefined, { fillStyle: 'none' })]);
    expect(stylesOf(xml)[0]).toContain('fillColor=none');
    expect(importFromDrawio(xml).elements[0]).toMatchObject({
      backgroundColor: 'transparent',
      fillStyle: 'none',
    });
  });

  it('a plain box is still a plain box', () => {
    const [style] = stylesOf(drawio([box('p', undefined)]));
    expect(style).not.toContain('stencil');
    expect(style).not.toContain('mavisdraw');
  });

  it('draw.io’s own integration patterns and actor become ours', () => {
    const cell = (id: string, style: string) =>
      `<mxCell id="${id}" value="x" style="${style};html=1;" vertex="1" parent="1"><mxGeometry x="0" y="0" width="150" height="90" as="geometry"/></mxCell>`;
    const { elements } = importFromDrawio(
      `<mxfile><diagram name="P" id="p"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${[
        cell('a', 'shape=mxgraph.eip.content_based_router'),
        cell('b', 'shape=umlActor'),
        cell('c', 'shape=mxgraph.eip.messaging_gateway'),
        cell('d', 'shape=constructor'),
        cell('e', 'mavisdraw=nonsense'),
      ].join('')}</root></mxGraphModel></diagram></mxfile>`,
    );
    const shapes = elements.filter((el) => el.type === 'rectangle') as RectangleElement[];
    expect(shapes.map((el) => el.stencil)).toEqual([
      'router',
      'person',
      'gateway',
      undefined,
      undefined,
    ]);
  });

  it('reads every command a pattern is drawn with, and refuses one it can’t', () => {
    expect(stencilPath('M 1 2 L 3 4 A 5 6 0 1 0 7 8 Z')).toBe(
      '<path><move x="1" y="2"/><line x="3" y="4"/><arc rx="5" ry="6" x-axis-rotation="0" large-arc-flag="1" sweep-flag="0" x="7" y="8"/><close/></path>',
    );
    expect(() => stencilPath('M 0 0 h 5')).toThrow();
  });
});

describe('pattern shapes in Mermaid', () => {
  it('each has a shape and its class, which the parser keeps', () => {
    const text = exportToMermaid('d', new Map([['d', STENCILS.map((s) => box(s.id, s.id))]]));
    const nodes = [...parseMermaidFlowchart(text).nodes.values()];
    expect(nodes.map((n) => n.className).sort()).toEqual(STENCILS.map((s) => s.id).sort());
    // None is just a box
    expect(nodes.filter((n) => n.shape === 'rect')).toEqual([]);
  });
});
