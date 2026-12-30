// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type {
  FrameElement,
  LinearElement,
  MavisElement,
  RectangleElement,
  TextElement,
} from '@mavisdraw/types';
import { importFromDrawio } from '../drawio';

/**
 * Files as people draw them in draw.io, not as we write them: what a style
 * leaves out, where edges run, and where words are.
 */

let next = 0;
interface Geo {
  x?: number;
  y?: number;
  w?: number;
  h?: number;
}
const attrs = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const cell = (id: string, value: string, style: string, geo: Geo = {}, parent = '1') =>
  `<mxCell id="${id}" value="${attrs(value)}" style="${attrs(style)}" vertex="1" parent="${parent}">` +
  `<mxGeometry x="${geo.x ?? 0}" y="${geo.y ?? 0}" width="${geo.w ?? 120}" height="${geo.h ?? 60}" as="geometry"/></mxCell>`;
interface EdgeOf {
  from?: string;
  to?: string;
  value?: string;
  style?: string;
  points?: [number, number][];
  /** Its label's place, or its loose ends. */
  at?: { x?: number; y?: number; offset?: [number, number] };
  start?: [number, number];
  end?: [number, number];
}
const edge = ({ from, to, value = '', style = '', points = [], at, start, end }: EdgeOf) => {
  const point = ([x, y]: [number, number], as = '') =>
    `<mxPoint x="${x}" y="${y}"${as && ` as="${as}"`}/>`;
  return (
    `<mxCell id="e${++next}" value="${attrs(value)}" style="${attrs(style)}" edge="1" parent="1"` +
    `${from ? ` source="${from}"` : ''}${to ? ` target="${to}"` : ''}>` +
    `<mxGeometry relative="1"${at?.x !== undefined ? ` x="${at.x}"` : ''}${at?.y !== undefined ? ` y="${at.y}"` : ''} as="geometry">` +
    (start ? point(start, 'sourcePoint') : '') +
    (end ? point(end, 'targetPoint') : '') +
    (at?.offset ? point(at.offset, 'offset') : '') +
    (points.length ? `<Array as="points">${points.map((p) => point(p)).join('')}</Array>` : '') +
    `</mxGeometry></mxCell>`
  );
};
const read = (...cells: string[]) =>
  importFromDrawio(
    `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells.join('')}</root></mxGraphModel>`,
  ).elements;
const only = <T extends MavisElement>(els: MavisElement[], type: T['type']) => {
  const found = els.filter((e) => e.type === type);
  expect(found).toHaveLength(1);
  return found[0] as T;
};
const byText = (els: MavisElement[], text: string) =>
  els.find((e): e is TextElement => e.type === 'text' && e.text === text)!;
/** Where a connector goes on the page. */
const path = (el: LinearElement) => el.points.map(([x, y]) => [el.x + x, el.y + y]);

describe('how a shape looks when its style leaves things out', () => {
  it('black on white, as draw.io draws it', () => {
    const box = only<RectangleElement>(read(cell('a', '', 'rounded=0;')), 'rectangle');
    expect(box).toMatchObject({
      strokeColor: '#000000',
      strokeWidth: 1,
      backgroundColor: '#ffffff',
      fillStyle: 'solid',
      roundness: 0,
      renderMode: 'clean',
    });
  });

  it('no outline and no fill are none', () => {
    const [box] = read(cell('a', 'x', 'strokeColor=none;fillColor=#dae8fc;'));
    expect(box).toMatchObject({ strokeWidth: 0, backgroundColor: '#dae8fc' });
    const words = read(cell('b', 'Only words', 'strokeColor=none;fillColor=none;'));
    expect(words.map((e) => e.type)).toEqual(['text']);
  });

  it('fades a fill that lets the page through, and reads a colour for each theme as the light one', () => {
    const [box] = read(
      cell('a', '', 'fillColor=#ff0000;fillOpacity=50;strokeColor=light-dark(#123456, #abcdef);'),
    );
    expect(box).toMatchObject({ backgroundColor: '#ff8080', strokeColor: '#123456', opacity: 100 });
  });

  it('corners as round as they were', () => {
    const [share, exact] = read(
      cell('a', '', 'rounded=1;', { w: 120, h: 60 }),
      cell('b', '', 'rounded=1;absoluteArcSize=1;arcSize=14;', { w: 120, h: 60 }),
    ) as RectangleElement[];
    expect(share.roundness).toBe(9);
    expect(exact.roundness).toBe(7);
  });

  it('a triangle points where draw.io points it: to the right, unless it is turned', () => {
    const [right, up] = read(
      cell('a', '', 'triangle;', { w: 60, h: 80 }),
      cell('b', '', 'triangle;direction=north;', { w: 80, h: 60 }),
    );
    expect(right).toMatchObject({ type: 'rectangle', width: 60, height: 80 });
    expect((right as RectangleElement).stencil).toBe('outline:0,0 1,0.5 0,1');
    expect(up.type).toBe('triangle');
  });
});

describe('where a shape’s words are', () => {
  it('under it, when it says so', () => {
    const els = read(
      cell('a', 'Laptop', 'ellipse;verticalLabelPosition=bottom;verticalAlign=top;', {
        w: 60,
        h: 60,
      }),
    );
    const shape = only(els, 'ellipse');
    expect(shape).toMatchObject({ labelSide: 'bottom' });
    expect(byText(els, 'Laptop').containerId).toBe(shape.id);
  });

  it('a name too long for its box is a text of its own over it, in one group with it', () => {
    const els = read(
      cell('a', 'A long name that runs past its box', '', { x: 0, y: 0, w: 40, h: 20 }),
    );
    const [box, words] = [
      only(els, 'rectangle'),
      byText(els, 'A long name that runs past its box'),
    ];
    expect(words.containerId).toBeNull();
    expect(words.x + words.width / 2).toBeCloseTo(20, 0);
    expect(box.groupIds).toHaveLength(1);
    expect(words.groupIds).toEqual(box.groupIds);
  });

  it('as large as most of its HTML says', () => {
    const els = read(
      cell('a', '<font style="font-size: 20px"><b>Title</b><br>and more</font> x', 'html=1;', {
        w: 300,
        h: 100,
      }),
    );
    expect(only<TextElement>(els, 'text')).toMatchObject({
      text: 'Title\nand more x',
      fontSize: 20,
    });
  });
});

describe('where an edge runs', () => {
  const boxes = [cell('a', 'A', '', { x: 0, y: 0 }), cell('b', 'B', '', { x: 300, y: 200 })];
  const elbow = 'edgeStyle=orthogonalEdgeStyle;';
  const drawn = (of: EdgeOf) => only<LinearElement>(read(...boxes, edge(of)), 'arrow');

  it('by its bends, square to its shapes, as draw.io reads them', () => {
    const el = drawn({ from: 'a', to: 'b', style: elbow, points: [[200, 30]] });
    expect(el).toMatchObject({ routingMode: 'elbow', elbowManualRoute: true });
    expect(path(el)).toEqual([
      [120, 30],
      [200, 30],
      [200, 230],
      [300, 230],
    ]);
  });

  it('from the spots it is pinned to', () => {
    const el = drawn({
      from: 'a',
      to: 'b',
      style: `${elbow}exitX=0.25;exitY=1;entryX=0;entryY=0.25;`,
      points: [[30, 215]],
    });
    expect(path(el)).toEqual([
      [30, 60],
      [30, 215],
      [300, 215],
    ]);
    expect(el.startBinding).toMatchObject({ anchor: [0.25, 1], gap: 0 });
    expect(el.endBinding).toMatchObject({ anchor: [0, 0.25], gap: 0 });
  });

  it('its own way when nobody bent it', () => {
    const el = drawn({ from: 'a', to: 'b', style: elbow });
    expect(el.routingMode).toBe('elbow');
    expect(el.elbowManualRoute).toBeUndefined();
    expect(el.startBinding?.anchor).toBeUndefined();
  });

  it('with no shapes at its ends, between its points', () => {
    const el = drawn({ start: [500, 0], end: [600, 40], style: 'endArrow=none;' });
    expect(path(el)).toEqual([
      [500, 0],
      [600, 40],
    ]);
    expect(el).toMatchObject({ startBinding: null, endBinding: null, endArrowhead: 'none' });
  });

  it('round from a shape to itself', () => {
    const el = drawn({ from: 'a', to: 'a', style: elbow });
    expect(path(el).some(([x]) => x > 130)).toBe(true);
    expect(el.startBinding?.elementId).toBe(el.endBinding?.elementId);
  });
});

describe('things that hold others', () => {
  it('a swimlane is a frame, its header in its colour, and what is in it is where it was', () => {
    const els = read(
      cell('lane', 'Team', 'swimlane;fillColor=#dae8fc;startSize=30;', {
        x: 100,
        y: 100,
        w: 400,
        h: 300,
      }),
      cell('in', 'Box', '', { x: 20, y: 50 }, 'lane'),
    );
    const frame = only<FrameElement>(els, 'frame');
    expect(frame).toMatchObject({ x: 100, y: 100, width: 400, height: 300, name: '' });
    const [header, box] = els.filter((e) => e.type === 'rectangle');
    expect(header).toMatchObject({
      x: 100,
      y: 100,
      width: 400,
      height: 30,
      backgroundColor: '#dae8fc',
    });
    expect(byText(els, 'Team').containerId).toBe(header.id);
    expect(box).toMatchObject({ x: 120, y: 150 });
  });

  it('a group’s things move together, a group in it as one', () => {
    const els = read(
      cell('outer', '', 'group', { x: 10, y: 10, w: 300, h: 200 }),
      cell('a', 'A', '', {}, 'outer'),
      cell('inner', '', 'group', { x: 100, y: 100 }, 'outer'),
      cell('b', 'B', '', { w: 20, h: 20 }, 'inner'),
      cell('c', 'C', '', { x: 30, w: 20, h: 20 }, 'inner'),
    );
    const box = (name: string) => els.find((e) => e.id === byText(els, name).containerId)!;
    const [a, b, c] = ['A', 'B', 'C'].map(box);
    expect(els.filter((e) => e.type === 'rectangle')).toHaveLength(3);
    expect(b).toMatchObject({ x: 110, y: 110 });
    expect(a.groupIds).toHaveLength(1);
    expect(b.groupIds).toHaveLength(2);
    expect(c.groupIds).toEqual(b.groupIds);
    // (Outermost first)
    expect(b.groupIds[0]).toBe(a.groupIds[0]);
  });

  it('what is in a hidden layer stays out', () => {
    const { elements } = importFromDrawio(
      '<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="2" parent="0" visible="0"/>' +
        `${cell('a', 'Seen', '')}${cell('b', 'Not', '', {}, '2')}</root></mxGraphModel>`,
    );
    expect(elements.filter((e) => e.type === 'text').map((e) => (e as TextElement).text)).toEqual([
      'Seen',
    ]);
  });
});
