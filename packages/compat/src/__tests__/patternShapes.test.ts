import { inflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import type { Diagram, MavisElement, RectangleElement, StencilId } from '@mavisdraw/types';
import { ICONS, SHAPES, STENCILS } from '@mavisdraw/export/library';
import { exportToDrawio } from '../drawio/export';
import { importFromDrawio } from '../drawio/import';
import { stencilPath } from '../drawio/pattern';
import { exportToMermaid } from '../mermaid/export';
import { parseMermaidFlowchart } from '../mermaid/flow';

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
    angle: 0,
    roundness: 8,
    isDeleted: false,
    groupIds: [],
    boundElements: [],
    ...(stencil ? { stencil } : {}),
    ...over,
  }) as unknown as RectangleElement;

const ALL = [...STENCILS, ...SHAPES];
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
    const xml = drawio(ALL.map((s) => box(s.id, s.id)));
    stylesOf(xml).forEach((style, i) => {
      const shape = new DOMParser().parseFromString(outline(style), 'text/xml');
      expect(shape.querySelector('parsererror')).toBeNull();
      expect(shape.documentElement.getAttribute('name')).toBe(ALL[i].id);
      // (What's filled is its background; a bracket has nothing that is)
      const [behind, over] = ['background', 'foreground'].map(
        (part) => shape.querySelectorAll(`${part} > path > move`).length,
      );
      expect(ALL[i].id === 'brace' ? over : behind).toBeGreaterThan(0);
      for (const el of shape.querySelectorAll('path *')) {
        for (const { name, value } of el.attributes)
          expect(Number.isFinite(+value), name).toBe(true);
      }
    });
    const back = importFromDrawio(xml).elements;
    expect(back.map((el) => (el as RectangleElement).stencil)).toEqual(ALL.map((s) => s.id));
    expect(back[0]).toMatchObject({ x: 10, y: 20, width: 210, height: 90, roundness: 8 });
  });

  it('its name keeps clear of its drawing', () => {
    const [style] = stylesOf(drawio([box('t', 'topic')]));
    expect(style).toMatch(/spacingRight=[1-9]/);
    expect(style).toMatch(/spacingLeft=[1-9]/);
  });

  it('its name comes back in it, whatever room its drawing takes', () => {
    const named = [...ALL.map((s) => s.id), undefined].flatMap((stencil, i) => {
      const own = ALL.find((s) => s.id === stencil)?.size;
      const { width, height } = own ?? { width: 210, height: 90 };
      const shape = box(`s${i}`, stencil, { x: i * 400, width, height });
      const text = {
        ...shape,
        id: `t${i}`,
        type: 'text',
        stencil: undefined,
        containerId: shape.id,
      };
      return [shape, { ...text, text: `Name ${i}`, fontSize: 16 } as unknown as MavisElement];
    });
    const back = importFromDrawio(drawio(named)).elements;
    const texts = back.filter((el) => el.type === 'text') as Array<MavisElement & { text: string; containerId: string | null }>; // prettier-ignore
    const loose = texts.filter((el) => !el.containerId).map((el) => el.text);
    expect(loose).toEqual([]);
    expect(texts).toHaveLength(ALL.length + 1);
  });

  it('its solid mark, what’s on it and its icon come along', () => {
    const [gateway, external, own] = stylesOf(
      drawio([
        box('g', 'gateway', { strokeColor: '#7048e8' }),
        box('e', 'external-system', { strokeColor: '#868e96' }),
        box('t', 'topic', { icon: 'bell', strokeColor: '#e8590c' }),
      ]),
    ).map(outline);
    // A tile in the outline's colour, its glyph in white over it
    expect(gateway).toMatch(/<fillcolor color="#7048e8"\/>.*<strokecolor color="#ffffff"\/>/);
    // The icon it comes with, on a tile
    expect(external).toMatch(/<fillcolor color="#868e96"\/>.*<strokecolor color="#ffffff"\/>/);
    // One that was picked, in the outline's colour in the corner
    expect(own).toContain('<strokecolor color="#e8590c"/>');
  });

  it('every icon can be drawn there, where it goes', () => {
    for (const [id, icon] of Object.entries(ICONS)) {
      for (const d of icon.paths) {
        const xml = stencilPath(d, { x: 100, y: 50, size: 24 });
        const numbers = [...xml.matchAll(/ (x|y)\d?="([^"]*)"/g)];
        expect(numbers.length, id).toBeGreaterThan(0);
        for (const [, axis, value] of numbers) {
          const least = axis === 'x' ? 100 : 50;
          expect(Number(value), `${id} ${d}`).toBeGreaterThanOrEqual(least - 1);
          expect(Number(value), `${id} ${d}`).toBeLessThanOrEqual(least + 25);
        }
      }
    }
    // Relative steps, glued numbers and a curve that goes smoothly on
    expect(stencilPath('m2 2h4v-1.5.5l1-1c0-1 2-1 2 0s2 1 2 0z')).toBe(
      '<path><move x="2" y="2"/><line x="6" y="2"/><line x="6" y="0.5"/><line x="6" y="1"/>' +
        '<line x="7" y="0"/><curve x1="7" y1="-1" x2="9" y2="-1" x3="9" y3="0"/>' +
        '<curve x1="9" y1="1" x2="11" y2="1" x3="11" y3="0"/><close/></path>',
    );
  });

  it('a see-through or unfilled one stays so', () => {
    const [faded, empty] = stylesOf(
      drawio([
        box('a', 'cache', { opacity: 40 }),
        box('b', 'cache', { opacity: 50, fillStyle: 'none', backgroundColor: 'transparent' }),
      ]),
    ).map(outline);
    expect(faded).not.toContain('fillalpha');
    expect(empty).toContain('<fillalpha alpha="0.07"/>');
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

  it('draw.io’s general, flowchart and arrow shapes become ours, turned as they were', () => {
    const cell = (id: string, style: string) =>
      `<mxCell id="${id}" value="x" style="${style};html=1;" vertex="1" parent="1"><mxGeometry x="100" y="100" width="60" height="160" as="geometry"/></mxCell>`;
    const styles = {
      'shape=hexagon;perimeter=hexagonPerimeter2;fixedSize=1': 'hexagon',
      'shape=parallelogram;perimeter=parallelogramPerimeter': 'parallelogram',
      // (Its cloud says it's an ellipse too)
      'ellipse;shape=cloud': 'cloud',
      'shape=process;backgroundOutline=1': 'subprocess',
      'verticalLabelPosition=bottom;shape=mxgraph.basic.star': 'star',
      'shape=singleArrow': 'arrow-right',
      'shape=singleArrow;direction=west': 'arrow-left',
      'shape=singleArrow;direction=south': 'arrow-down',
      'shape=doubleArrow;direction=south': 'arrow-both',
      'shape=hexagon;rotation=30': 'hexagon',
    };
    const { elements } = importFromDrawio(
      `<mxfile><diagram name="P" id="p"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${Object.keys(
        styles,
      )
        .map((style, i) => cell(`c${i}`, style))
        .join('')}</root></mxGraphModel></diagram></mxfile>`,
    );
    const shapes = elements.filter((el) => el.type === 'rectangle') as RectangleElement[];
    expect(shapes.map((el) => el.stencil)).toEqual(Object.values(styles));
    expect(shapes[7]).toMatchObject({ x: 100, y: 100, width: 60, height: 160, angle: 0 });
    // Standing up: the same middle, lying as it's drawn before it's turned
    expect(shapes[8]).toMatchObject({ x: 50, y: 150, width: 160, height: 60 });
    expect(shapes[8].angle).toBeCloseTo(Math.PI / 2);
    expect(shapes[9].angle).toBeCloseTo(Math.PI / 6);
    // Its label turns with it
    const label = elements.find((el) => 'containerId' in el && el.containerId === shapes[9].id);
    expect(label?.angle).toBeCloseTo(Math.PI / 6);
  });

  it('a turned shape is turned in the file too, and comes back turned', () => {
    const xml = drawio([box('a', 'hexagon', { angle: Math.PI / 4 }), box('b', 'star')]);
    expect(stylesOf(xml)[0]).toContain('rotation=45;');
    expect(stylesOf(xml)[1]).not.toContain('rotation');
    const [a, b] = importFromDrawio(xml).elements;
    expect(a.angle).toBeCloseTo(Math.PI / 4);
    expect(b.angle).toBe(0);
  });

  it('reads every command a pattern is drawn with, and refuses one it can’t', () => {
    expect(stencilPath('M 1 2 L 3 4 A 5 6 0 1 0 7 8 Z')).toBe(
      '<path><move x="1" y="2"/><line x="3" y="4"/><arc rx="5" ry="6" x-axis-rotation="0" large-arc-flag="1" sweep-flag="0" x="7" y="8"/><close/></path>',
    );
    expect(() => stencilPath('M 0 0 T 5 5')).toThrow();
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

  it('general shapes too, as Mermaid’s own where it has them', () => {
    const text = exportToMermaid('d', new Map([['d', SHAPES.map((s) => box(s.id, s.id))]]));
    const nodes = [...parseMermaidFlowchart(text).nodes.values()];
    expect(nodes.map((n) => n.className).sort()).toEqual(SHAPES.map((s) => s.id).sort());
    const shape = (id: string) => nodes.find((n) => n.className === id)?.shape;
    expect(shape('hexagon')).toBe('hexagon');
    expect(shape('trapezoid')).toBe('trapezoid');
    expect(shape('pill')).toBe('stadium');
    expect(shape('subprocess')).toBe('subroutine');
    expect(shape('star')).toBe('rect');
  });
});
