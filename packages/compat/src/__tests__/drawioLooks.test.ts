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

  it('its own way when nobody bent it, by the sides draw.io takes', () => {
    // Room across and down: out of the side, in at the top
    const el = drawn({ from: 'a', to: 'b', style: elbow });
    expect(el.routingMode).toBe('elbow');
    expect(el.elbowManualRoute).toBeUndefined();
    expect(el.startBinding?.anchor).toEqual([1, 0.5]);
    expect(el.endBinding?.anchor).toEqual([0.5, 0]);
    // Level: the sides that face each other, which are ours too, so nothing holds it there
    const level = only<LinearElement>(
      read(
        cell('a', 'A', ''),
        cell('b', 'B', '', { x: 300, y: 20 }),
        edge({ from: 'a', to: 'b', style: elbow }),
      ),
      'arrow',
    );
    expect(level.startBinding?.anchor).toBeUndefined();
    expect(level.endBinding?.anchor).toBeUndefined();
  });

  it('a curve nobody bent, by those sides too', () => {
    const el = drawn({ from: 'a', to: 'b', style: `${elbow}curved=1;` });
    expect(el.routingMode).toBe('curved');
    expect(el.startBinding?.anchor).toEqual([1, 0.5]);
    expect(el.endBinding?.anchor).toEqual([0.5, 0]);
  });

  it('level to a loose end that is all but level', () => {
    const el = drawn({ from: 'a', end: [300, 30.4], style: `${elbow}exitX=1;exitY=0.5;` });
    expect(el.endBinding).toBeNull();
    expect(path(el).map(([, y]) => y)).toEqual([30, 30]);
  });

  it('nowhere, for one with no words between two things that touch', () => {
    const line = 'line;strokeColor=#000000;perimeter=lifelinePerimeter;size=40;';
    // A bar on the line down from its own box
    const els = read(
      cell('life', 'Browser', `shape=umlLifeline;${line}`, { w: 100, h: 300 }),
      cell('bar', '', 'perimeter=orthogonalPerimeter;', { x: 45, y: 80, w: 10, h: 60 }, 'life'),
      edge({ from: 'life', to: 'bar' }),
    );
    expect(els.filter((e) => e.type === 'arrow')).toEqual([]);
  });

  it('to a lifeline and a bar on one at its own height', () => {
    const els = read(
      cell('life', 'Browser', 'shape=umlLifeline;perimeter=lifelinePerimeter;size=40;', {
        w: 100,
        h: 300,
      }),
      cell('bar', '', 'perimeter=orthogonalPerimeter;', { x: 295, y: 80, w: 10, h: 100 }),
      edge({ from: 'life', to: 'bar', points: [[200, 120]] }),
    );
    const el = only<LinearElement>(els, 'arrow');
    const way = path(el);
    expect(way[0]).toEqual([50, 120]);
    expect(way[way.length - 1]).toEqual([295, 120]);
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

describe('words on an edge', () => {
  const boxes = [cell('a', 'A', '', { x: 0, y: 0 }), cell('b', 'B', '', { x: 400, y: 0 })];
  const said = (style: string, of: EdgeOf = {}) => {
    const els = read(
      ...boxes,
      edge({ from: 'a', to: 'b', value: 'calls the service', style, ...of }),
    );
    const el = only<LinearElement>(els, 'arrow');
    return { el, text: byText(els, 'calls the service') };
  };

  it('on it, with nothing to say how far off', () => {
    const { el, text } = said('');
    expect(el.labelOffset).toBeUndefined();
    expect(text.containerId).toBe(el.id);
  });

  it('above it or under it, as they were aligned', () => {
    // (Their foot on the line, a little space under them)
    const { el, text } = said('verticalAlign=bottom;');
    expect(el.labelOffset?.[0]).toBe(0);
    expect(el.labelOffset?.[1]).toBeCloseTo(-(text.height / 2 + 2), 0);
    expect(said('verticalAlign=top;').el.labelOffset?.[1]).toBeCloseTo(text.height / 2 + 2, 0);
  });

  it('where they were dragged to', () => {
    const { el } = said('', { at: { offset: [30, -40] } });
    expect(el.labelOffset).toEqual([0, -40]);
    expect(el.labelPosition).toBeCloseTo(0.5 + 30 / 280, 2);
  });

  it('clear of an upright line they are beside', () => {
    const els = read(
      cell('a', 'A', '', { w: 100, h: 40 }),
      cell('b', 'B', '', { y: 200, w: 100, h: 40 }),
      edge({ from: 'a', to: 'b', value: 'depends on', at: { offset: [28, 0] } }),
    );
    const { labelOffset } = only<LinearElement>(els, 'arrow');
    const half = byText(els, 'depends on').width / 2;
    expect(half).toBeGreaterThan(26);
    expect(labelOffset![0]).toBeCloseTo(half + 3, 0);
  });

  it('on a short line while there is some of that to see', () => {
    const short = (gap: number) => {
      const els = read(
        cell('a', 'A', ''),
        cell('b', 'B', '', { x: 120 + gap }),
        edge({ from: 'a', to: 'b', value: 'Call' }),
      );
      return only<LinearElement>(els, 'arrow').labelOffset;
    };
    expect(short(60)).toEqual([0, 0]);
    expect(short(30)).toBeUndefined();
    expect(short(300)).toBeUndefined();
  });
});

describe('the words in shapes', () => {
  const fontSizes = (els: MavisElement[]) =>
    els.flatMap((e) => (e.type === 'text' ? [e.fontSize] : []));

  it('are one size in boxes drawn alike', () => {
    const els = read(
      cell('a', 'app', 'rounded=0;whiteSpace=wrap;', { w: 90, h: 30 }),
      cell('b', 'scaffolder two', 'rounded=0;whiteSpace=wrap;', { x: 200, w: 90, h: 30 }),
      cell('c', 'app', 'rounded=1;whiteSpace=wrap;', { x: 400, w: 90, h: 30 }),
    );
    const [a, b, other] = fontSizes(els);
    expect(a).toBeLessThan(12);
    expect(b).toBe(a);
    expect(other).toBe(12);
  });

  it('are smaller rather than on more lines than they were', () => {
    const els = read(cell('a', 'Permission Framework', 'whiteSpace=wrap;', { w: 135, h: 60 }));
    expect(byText(els, 'Permission Framework').fontSize).toBeLessThan(12);
  });

  it('keep the font of a name from code among others', () => {
    const name = '<font face="Courier New">api:core.fetch</font>';
    const els = read(cell('a', `Fetch Utility API<br>${name}`, '', { w: 200, h: 60 }));
    const text = byText(els, 'Fetch Utility API\napi:core.fetch');
    expect(text.fontFamily).toBe('sans-serif');
    expect(text.runs?.find((r) => r.code)?.text).toBe('api:core.fetch');
    // All of it in that font: that's its font, and no name stands out
    const whole = only<TextElement>(read(cell('a', name, 'text;', { w: 200, h: 60 })), 'text');
    expect(whole.fontFamily).toBe('monospace');
    expect(whole.runs?.some((r) => r.code) ?? false).toBe(false);
  });

  it('are in one font where a name from code would be too wide for its box', () => {
    const els = read(
      cell(
        'a',
        'Catalog Plugin<br><font face="Courier New">plugin:catalog</font>',
        'whiteSpace=wrap;',
        {
          w: 90,
          h: 40,
        },
      ),
    );
    const text = byText(els, 'Catalog Plugin\nplugin:catalog');
    expect(text.containerId).toBeTruthy();
    expect(text.runs?.some((r) => r.code) ?? false).toBe(false);
    expect(text.fontSize).toBeGreaterThanOrEqual(9);
  });
});

describe('icons', () => {
  const icon = (style: string, value = '') =>
    read(cell('a', value, style, { w: 60, h: 60 })).find((e) => 'icon' in e && e.icon) as
      RectangleElement | undefined;

  it('are the nearest of ours by the words in their names', () => {
    expect(icon('shape=image;image=img/lib/azure2/storage/Blob_Block.svg;')?.icon).toBe('archive');
    expect(icon('shape=mxgraph.weblogos.github;')?.icon).toBe('git-branch');
    expect(icon('shape=mxgraph.networks.wireless_modem;')?.icon).toBe('radio-tower');
    expect(icon('shape=mxgraph.networks.something_else;')?.icon).toBe('box');
  });

  it('have their name under them once they get one', () => {
    expect(icon('shape=mxgraph.weblogos.github;')?.labelSide).toBe('bottom');
  });

  it('of an AWS product: its name under it, seen off the strip it was on', () => {
    const els = read(
      cell(
        'a',
        '<font color="#ffffff">Memcache</font>',
        'shape=mxgraph.aws4.productIcon;fillColor=#457b9d;prIcon=mxgraph.aws4.elasticache_for_memcached;',
        {
          w: 40,
          h: 60,
        },
      ),
    );
    const tile = only<RectangleElement>(els, 'rectangle');
    expect(tile).toMatchObject({ labelSide: 'bottom', width: 40, height: 40 });
    const text = byText(els, 'Memcache');
    expect(text.runs?.some((r) => r.color) ?? false).toBe(false);
    expect(text.strokeColor).not.toBe('#ffffff');
  });

  it('in a box, for what takes messages: the box stays', () => {
    const el = icon('shape=mxgraph.eip.polling_consumer;fillColor=#c0f5a9;strokeWidth=2;');

    expect(el).toMatchObject({ icon: 'cog', backgroundColor: '#c0f5a9', strokeWidth: 2 });
  });
});

describe('a page of its own colour', () => {
  const page = (attrs: string, cells: string) =>
    importFromDrawio(
      `<mxGraphModel ${attrs}><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells}</root></mxGraphModel>`,
    );

  it('is a frame behind what is on it, without a name or an outline', () => {
    const { diagrams, elements } = page(
      'background="#1D3557"',
      cell('a', 'A', '', { x: 50, y: 40 }),
    );
    expect(elements[0]).toMatchObject({
      type: 'frame',
      name: '',
      strokeWidth: 0,
      backgroundColor: '#1d3557',
      x: 30,
      y: 20,
      width: 160,
      height: 100,
    });
    expect(diagrams[0].viewBackgroundColor).toBe('#ffffff');
  });

  it('is nothing on a white page, or an empty one', () => {
    const none = (attrs: string, cells = cell('a', 'A', '')) =>
      page(attrs, cells).elements.every((e) => e.type !== 'frame');
    expect(none('background="#ffffff"')).toBe(true);
    expect(none('background="none"')).toBe(true);
    expect(none('background="#1D3557"', '')).toBe(true);
  });
});

describe('containers with no header', () => {
  const inside = cell('in', 'Box', '', { x: 20, y: 50 }, 'c');

  it('keep their words in them, and have no name', () => {
    const els = read(
      cell('c', 'Storage', 'container=1;verticalAlign=top;', { x: 100, y: 100, w: 300, h: 200 }),
      inside,
    );
    expect(only<FrameElement>(els, 'frame').name).toBe('');
    const text = byText(els, 'Storage');
    expect(text.y).toBeGreaterThanOrEqual(100);
    expect(text.y).toBeLessThan(120);
  });

  it('stay a shape on top of one with a colour, which would cover a frame', () => {
    const els = read(
      cell('under', '', 'fillColor=#a8dadc;', { w: 500, h: 400 }),
      cell('c', '', 'container=1;dashed=1;fillColor=none;', { x: 100, y: 100, w: 300, h: 200 }),
      inside,
    );
    expect(els.some((e) => e.type === 'frame')).toBe(false);
    expect(els.filter((e) => e.type === 'rectangle')).toHaveLength(3);
  });
});
