import { describe, it, expect } from 'vitest';
import type { MavisElement } from '@mavisdraw/types';
import {
  hasPatternTone,
  isGeneralShape,
  isStickyNote,
  outlineExit,
  outlineOfCorners,
  pathPolygons,
  pointInOutline,
  stencilOutline,
  PATTERN_TONES,
  patternColors,
  SHAPES,
  STENCILS,
  searchShapes,
  searchStencils,
  stencilById,
  stencilInsets,
} from '../stencils';
import {
  CATALOG,
  cylinderPaths,
  iconPlacement,
  labelRoom,
  queuePaths,
  shadeOf,
  tintOf,
} from '../library';
import { renderSvgMarkup } from '../svgMarkup';

/** Every point a path visits (moves, lines, arc ends). */
function points(d: string): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const tokens = d.trim().split(/\s+/);
  for (let i = 0; i < tokens.length; ) {
    const cmd = tokens[i++];
    if (cmd === 'M' || cmd === 'L') {
      out.push([Number(tokens[i]), Number(tokens[i + 1])]);
      i += 2;
    } else if (cmd === 'A') {
      // rx ry rotation large sweep x y
      out.push([Number(tokens[i + 5]), Number(tokens[i + 6])]);
      i += 7;
    } else if (cmd === 'Z') {
      continue;
    } else {
      throw new Error(`unexpected path command "${cmd}" in ${d}`);
    }
  }
  return out;
}

describe('pattern shapes', () => {
  it('each has its own id, a name, a meaning and a category', () => {
    expect(new Set(STENCILS.map((s) => s.id)).size).toBe(STENCILS.length);
    for (const s of STENCILS) {
      expect(s.name).toBeTruthy();
      expect(s.description.length).toBeGreaterThan(20);
      expect(['Messaging', 'Data', 'Systems']).toContain(s.category);
    }
    expect(STENCILS.filter((s) => s.category === 'Messaging').map((s) => s.id)).toEqual([
      'topic',
      'event-log',
      'dead-letter',
      'message',
      'message-bus',
      'router',
      'splitter',
      'aggregator',
      'translator',
      'filter',
      'gateway',
    ]);
  });

  it('draws inside its box, at its own size and when stretched or squashed', () => {
    for (const s of [...STENCILS, ...SHAPES]) {
      for (const [w, h] of [
        [s.size.width, s.size.height],
        [400, 60],
        [80, 200],
        [30, 30],
      ]) {
        const { body, open = '', details, ...faces } = s.paths(w, h);
        const { shade = [], solid = [], glyph = [], spots = [] } = faces;
        const outline = [body, open].filter(Boolean);
        expect(outline.length, s.id).toBeGreaterThan(0);
        for (const d of [...outline, ...details, ...shade, ...solid, ...glyph, ...spots]) {
          for (const [x, y] of points(d)) {
            expect(Number.isFinite(x) && Number.isFinite(y), `${s.id} ${d}`).toBe(true);
            expect(x, `${s.id} at ${w}×${h}`).toBeGreaterThanOrEqual(-0.5);
            expect(x, `${s.id} at ${w}×${h}`).toBeLessThanOrEqual(w + 0.5);
            expect(y, `${s.id} at ${w}×${h}`).toBeGreaterThanOrEqual(-0.5);
            expect(y, `${s.id} at ${w}×${h}`).toBeLessThanOrEqual(h + 0.5);
          }
        }
      }
    }
  });

  it('leaves room for a label at its own size', () => {
    for (const s of [...STENCILS, ...SHAPES]) {
      const { width: w, height: h } = s.size;
      const i = s.insets(w, h);
      // (A titled box's words are its title, in its corner)
      const least = s.id === 'titled-box' ? 100 : w * 0.45;
      expect(w - i.left - i.right, s.id).toBeGreaterThan(least);
      expect(h - i.top - i.bottom, s.id).toBeGreaterThanOrEqual(24);
    }
    expect(stencilInsets('nope', 100, 100)).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
  });

  it('fit their own name at the editor’s label size when new', () => {
    // 20px labels, about 11px a character in the hand-drawn font, 10px padding
    const charWidth = 11;
    const lineHeight = 25;
    for (const s of STENCILS) {
      const { width: w, height: h } = s.size;
      const i = s.insets(w, h);
      const across = w - i.left - i.right - 20;
      const down = h - i.top - i.bottom - 20;
      const name = s.name.replace(/\s*\(.*\)$/, '');
      const longestWord = Math.max(...name.split(' ').map((word) => word.length));
      expect(longestWord * charWidth, s.id).toBeLessThanOrEqual(across);
      const lines = Math.ceil((name.length * charWidth) / across);
      expect(lines * lineHeight, s.id).toBeLessThanOrEqual(down);
    }
  });

  it('are found by what they’re called and what they mean', () => {
    expect(stencilById('topic')?.name).toBe('Topic (pub-sub)');
    expect(stencilById('__proto__')).toBeNull();
    expect(searchStencils('kafka').map((s) => s.id)).toEqual(['event-log']);
    expect(searchStencils('dlq').map((s) => s.id)).toEqual(['dead-letter']);
    expect(searchStencils('').length).toBe(STENCILS.length);
  });

  it('general shapes are kept apart: they mean nothing, and wear no colours of their own', () => {
    expect(new Set([...STENCILS, ...SHAPES].map((s) => s.id)).size).toBe(
      STENCILS.length + SHAPES.length,
    );
    for (const s of SHAPES) {
      expect(s.category).toBe('Shapes');
      expect(stencilById(s.id)).toBe(s);
      expect(patternColors({ stencil: s.id }), s.id).toBeNull();
      // Filling its box: its outline touches all four sides
      const [xs, ys] = [0, 1].map((k) =>
        stencilOutline(s.id, 200, 100)!.flatMap((poly) => poly.map((p) => p[k])),
      );
      // (Curves are flattened to a few points, and corners rounded: a little short of the edge)
      expect(Math.abs(Math.min(...xs)), s.id).toBeLessThan(3);
      expect(Math.abs(Math.max(...xs) - 200), s.id).toBeLessThan(3);
      expect(Math.abs(Math.min(...ys)), s.id).toBeLessThan(3);
      expect(Math.abs(Math.max(...ys) - 100), s.id).toBeLessThan(3);
    }
    expect(searchShapes('callout').map((s) => s.id)).toEqual(['speech-bubble']);
    expect(searchStencils('hexagon')).toEqual([]);
  });

  it('put an icon top right, clear of the glyph on the left', () => {
    const at = iconPlacement({ type: 'rectangle', stencil: 'router', width: 170, height: 70 })!;
    expect(at.x).toBeGreaterThan(170 / 2);
    expect(at.x + at.size).toBeLessThanOrEqual(170);
    // A box without one has it on a tile, at its left
    const { x, tile } = iconPlacement({ type: 'rectangle', width: 170, height: 70 })!;
    expect(tile!.x).toBeLessThan(20);
    expect(x).toBeGreaterThan(tile!.x);
  });

  it('are what the catalog draws its services as', () => {
    const shapes = new Map(CATALOG.map((e) => [e.id, e.stencil]));
    expect(shapes.get('aws-s3')).toBe('object-store');
    expect(shapes.get('aws-sns')).toBe('topic');
    expect(shapes.get('gcp-pub-sub')).toBe('topic');
    expect(shapes.get('azure-event-hubs')).toBe('event-log');
    expect(shapes.get('generic-user')).toBe('person');
    expect(shapes.get('generic-payments')).toBe('external-system');
    for (const e of CATALOG) if (e.stencil) expect(e.shape).toBe('rectangle');
  });

  it('render in SVG exports, clean and hand-drawn', () => {
    const el = {
      id: 'b',
      type: 'rectangle',
      stencil: 'topic',
      x: 0,
      y: 0,
      width: 190,
      height: 64,
      angle: 0,
      roundness: 0,
      strokeColor: '#1e1e1e',
      backgroundColor: '#ffffff',
      fillStyle: 'solid',
      strokeWidth: 2,
      strokeStyle: 'solid',
      roughness: 1,
      opacity: 100,
      seed: 1,
      renderMode: 'clean',
      layerId: 'default',
      groupIds: [],
      isLocked: false,
      isDeleted: false,
      boundElements: [],
      version: 1,
      updatedAt: 1,
      diagramId: 'd',
    } as unknown as MavisElement;
    const clean = renderSvgMarkup([el], { renderMode: 'clean' });
    // Its fill, its end cap shaded, its outline over them, and what's in `paths` besides
    const { details, shade = [], solid = [], glyph = [], spots = [] } = stencilById('topic')!.paths(
      190,
      64,
    );
    const parts = [details, shade, solid, glyph, spots].flat().length;
    expect(clean.match(/<path /g)?.length).toBe(parts + 2);
    const sketchy = renderSvgMarkup([el], { renderMode: 'sketchy' });
    expect(sketchy.match(/<path /g)!.length).toBeGreaterThan(5);
  });

  it('show their volume: the faces you’d see are shaded', () => {
    const withFaces = STENCILS.filter(
      (s) => (s.paths(s.size.width, s.size.height).shade ?? []).length,
    );
    expect(withFaces.map((s) => s.id)).toEqual(
      expect.arrayContaining([
        ...['topic', 'dead-letter', 'message'],
        ...['cache', 'object-store', 'warehouse'],
      ]),
    );
    // …and most say what they are with a solid mark, and a white one on it
    const marked = STENCILS.filter((s) => {
      const { solid = [] } = s.paths(s.size.width, s.size.height);
      return solid.length > 0 || s.icon;
    });
    expect(marked.length).toBeGreaterThan(STENCILS.length / 2);
    // A database's lid and a queue's end, too
    expect(cylinderPaths(100, 80).lid).toMatch(/Z$/);
    expect(queuePaths(160, 60).cap).toMatch(/Z$/);
  });
});

describe('pattern colours', () => {
  it('each pattern has a tone, by what it is', () => {
    const tone = (id: string) => stencilById(id)!.tone;
    expect(['topic', 'event-log', 'router'].map(tone)).toEqual([
      'messaging',
      'messaging',
      'messaging',
    ]);
    expect(['cache', 'warehouse'].map(tone)).toEqual(['data', 'data']);
    expect(tone('dead-letter')).toBe('failure');
    expect(tone('external-system')).toBe('external');
    expect(tone('person')).toBe('client');
    expect(tone('function')).toBe('compute');
  });

  it('a new shape takes its pattern’s, a database’s or queue’s, else its kind’s colours', () => {
    expect(patternColors({ stencil: 'cache' })).toEqual(PATTERN_TONES.data);
    expect(patternColors({ type: 'cylinder' })).toEqual(PATTERN_TONES.data);
    expect(patternColors({ type: 'queue' })).toEqual(PATTERN_TONES.messaging);
    expect(patternColors({ type: 'portal' })).toEqual(PATTERN_TONES.system);
    expect(patternColors({ type: 'rectangle', kind: 'service' })).toEqual(PATTERN_TONES.compute);
    expect(patternColors({ type: 'rectangle' })).toBeNull();
    expect(patternColors({ stencil: 'nope', type: 'rectangle' })).toBeNull();
  });

  it('knows a toned shape from one someone coloured', () => {
    expect(hasPatternTone(PATTERN_TONES.messaging)).toBe(true);
    expect(hasPatternTone({ strokeColor: '#F08C00', backgroundColor: '#FFF4E6' })).toBe(true);
    expect(hasPatternTone({ strokeColor: '#f08c00', backgroundColor: '#ffffff' })).toBe(false);
  });

  it('shades a face darker than the fill, towards the outline; a wash where there’s no fill', () => {
    expect(
      shadeOf({ backgroundColor: '#ffffff', fillStyle: 'solid', strokeColor: '#000000' }),
    ).toEqual({ color: '#dbdbdb', opacity: 1 });
    expect(
      shadeOf({ backgroundColor: 'transparent', fillStyle: 'solid', strokeColor: '#1971c2' }),
    ).toEqual({ color: '#1971c2', opacity: 0.14 });
    expect(
      shadeOf({ backgroundColor: '#e7f5ff', fillStyle: 'none', strokeColor: '#1971c2' }).opacity,
    ).toBe(0.14);
    // Not a colour we can mix: the default ink's wash
    expect(shadeOf({ backgroundColor: 'red', fillStyle: 'solid', strokeColor: 'blue' })).toEqual({
      color: '#1e1e1e',
      opacity: 0.14,
    });
    expect(tintOf('#000000', 0.9)).toBe('#e6e6e6');
    expect(tintOf('#abc')).toBe('#f7f8fa');
    expect(tintOf('rebeccapurple')).toBeNull();
  });
});

describe('pattern silhouettes', () => {
  it('turn paths into polygons, arcs flattened', () => {
    const [ring] = pathPolygons('M 0 10 A 10 10 0 1 0 20 10 A 10 10 0 1 0 0 10 Z');
    for (const [x, y] of ring) expect(Math.hypot(x - 10, y - 10)).toBeCloseTo(10, 5);
    expect(ring.length).toBeGreaterThan(12);
    const subpaths = pathPolygons('M 0 0 L 10 0 L 10 10 Z M 20 20 L 30 20 L 30 30 Z');
    expect(subpaths).toHaveLength(2);
  });

  it('every pattern has one inside its box', () => {
    for (const s of STENCILS) {
      const polys = stencilOutline(s.id, s.size.width, s.size.height)!;
      expect(polys.length, s.id).toBeGreaterThan(0);
      for (const poly of polys) {
        for (const [x, y] of poly) {
          expect(x, s.id).toBeGreaterThanOrEqual(-0.5);
          expect(x, s.id).toBeLessThanOrEqual(s.size.width + 0.5);
          expect(y, s.id).toBeGreaterThanOrEqual(-0.5);
          expect(y, s.id).toBeLessThanOrEqual(s.size.height + 0.5);
        }
      }
    }
    expect(stencilOutline('nope', 100, 100)).toBeNull();
    expect(stencilOutline('topic', 0, 100)).toBeNull();
  });

  it('arrows meet a person at the head, and a topic at the tips of its fan', () => {
    const person = stencilOutline('person', 110, 120)!;
    // Straight up from the middle: the top of the head
    const [, top] = outlineExit(person, 55, 60, 55, -100)!;
    expect(top).toBeLessThan(3);
    // Towards the top-left corner: the body's rounded shoulder, not the box's corner
    const [x, y] = outlineExit(person, 55, 60, 0, 0)!;
    expect(x).toBeGreaterThan(5);
    expect(y).toBeGreaterThan(20);
    const topic = stencilOutline('topic', 210, 64)!;
    expect(outlineExit(topic, 105, 32, 400, 32)![0]).toBeCloseTo(210, 0);
    // A message bus: its bar, not the air where its taps are
    const bus = stencilOutline('message-bus', 260, 76)!;
    expect(outlineExit(bus, 130, 38, 130, -50)![1]).toBeGreaterThan(10);
  });

  it('a click beside a person’s head or outside a hexagon misses it', () => {
    const person = stencilOutline('person', 110, 120)!;
    expect(pointInOutline(person, 55, 80)).toBe(true);
    expect(pointInOutline(person, 55, 15)).toBe(true);
    expect(pointInOutline(person, 4, 4)).toBe(false);
    // …within a few pixels of the outline counts (the stroke)
    expect(pointInOutline(person, -2, 80, 4)).toBe(true);
    const fn = stencilOutline('function', 160, 70)!;
    expect(pointInOutline(fn, 3, 3)).toBe(false);
    expect(pointInOutline(fn, 80, 35)).toBe(true);
  });
});

describe('sticky notes', () => {
  const note = { type: 'rectangle', stencil: 'sticky-note' };

  it('are drawn like a pattern but are not one of them', () => {
    expect(stencilById('sticky-note')).toMatchObject({ name: 'Sticky note' });
    expect(STENCILS.some((s) => s.id === 'sticky-note')).toBe(false);
    expect(searchStencils('sticky')).toEqual([]);
    expect(isStickyNote(note)).toBe(true);
    expect(isStickyNote({ type: 'rectangle', stencil: 'cache' })).toBe(false);
    expect(isStickyNote({ type: 'ellipse', stencil: 'sticky-note' })).toBe(false);
  });

  it('keep their yellow a colour anyone can pick for a shape', () => {
    expect(hasPatternTone(PATTERN_TONES.note)).toBe(false);
  });

  it('are paper: a fold, no outline, and dark words even on a dark page', () => {
    const el = {
      id: 'n',
      diagramId: 'd',
      x: 0,
      y: 0,
      width: 160,
      height: 160,
      angle: 0,
      strokeColor: '#1e1e1e',
      backgroundColor: '#ffec99',
      fillStyle: 'solid',
      strokeWidth: 0,
      strokeStyle: 'solid',
      roughness: 1,
      opacity: 100,
      seed: 1,
      groupIds: [],
      boundElements: [{ id: 't', type: 'text' }],
      ...note,
    } as unknown as MavisElement;
    const words = {
      ...el,
      id: 't',
      type: 'text',
      text: 'Ask first',
      fontSize: 16,
      fontFamily: 'sans-serif',
      textAlign: 'center',
      verticalAlign: 'middle',
      lineHeight: 1.25,
      containerId: 'n',
      boundElements: [],
    } as unknown as MavisElement;
    const dark = renderSvgMarkup([el, words], { theme: 'dark' });
    expect(dark).toContain('fill="#ffec99"');
    expect(dark).toMatch(/<text[^>]*fill="#1e1e1e"/);
    // Hand-drawn, there's no hairline round it either
    const sketch = renderSvgMarkup([el], { renderMode: 'sketchy' });
    expect(sketch).not.toContain('stroke="#1e1e1e"');
  });
});

describe('an outline of its own', () => {
  const arrow = outlineOfCorners([
    [0, 0],
    [0.5, 0],
    [1, 0.5],
    [0.5, 1],
    [0, 1],
    [0, 0],
  ]);

  it('is its corners, each once, across whatever box it has', () => {
    expect(arrow).toBe('outline:0,0 0.5,0 1,0.5 0.5,1 0,1');
    const shape = stencilById(arrow)!;
    expect(shape.id).toBe(arrow);
    expect(points(shape.paths(200, 80).body)).toEqual([
      [0, 0],
      [100, 0],
      [200, 40],
      [100, 80],
      [0, 80],
    ]);
    expect(isGeneralShape(arrow)).toBe(true);
  });

  it('is what arrows end on and clicks hit', () => {
    const [outline] = stencilOutline(arrow, 200, 80)!;
    expect(pointInOutline([outline], 190, 5)).toBe(false);
    expect(pointInOutline([outline], 100, 40)).toBe(true);
  });

  it('that makes no sense is none', () => {
    for (const id of [
      'outline:',
      'outline:0,0 1,1',
      'outline:0,0 1,0 1,x',
      'outline:0,0 1,0 1,9',
      'outline:0,0 1,0 1',
      `outline:${'0,0 1,0 1,1 '.repeat(100).trim()}`,
      `outline:${'0,0 '.repeat(100_000)}`,
    ]) {
      expect(stencilById(id), id.slice(0, 40)).toBeNull();
    }
  });
});

describe('a sequence diagram’s shapes', () => {
  it('messages end on a lifeline’s line, and on its box', () => {
    const outline = stencilOutline('lifeline', 120, 400)!;
    expect(pointInOutline(outline, 60, 300)).toBe(true);
    expect(pointInOutline(outline, 20, 300)).toBe(false);
    expect(pointInOutline(outline, 20, 20)).toBe(true);
    expect(outlineExit(outline, 60, 200, 300, 200)).toEqual([61, 200]);
  });

  it('a titled box has a colour behind its title only, a bracket none', () => {
    const size = [400, 300] as const;
    const [titled, brace] = [stencilById('titled-box')!, stencilById('brace')!];
    expect(Math.max(...points(titled.paths(...size).body).map(([x]) => x))).toBeLessThan(140);
    expect(brace.paths(20, 200).body).toBe('');
    // Arrows still meet the whole of it, and a click anywhere in it is on it
    const outline = stencilOutline('titled-box', ...size)!;
    expect(pointInOutline(outline, 300, 200)).toBe(true);
    expect(outlineExit(outline, 200, 150, 600, 150)).toEqual([400, 150]);
  });

  it('a titled box’s words are in its corner, a bracket’s beside its point', () => {
    const titled = labelRoom({
      type: 'rectangle',
      stencil: 'titled-box',
      x: 0,
      y: 0,
      width: 400,
      height: 300,
    });
    expect(titled.x + titled.width).toBeLessThan(140);
    expect(titled.y + titled.height).toBeLessThan(30);
    const box = { type: 'rectangle', stencil: 'brace', x: 200, y: 0, width: 20, height: 200 };
    const beside = labelRoom(box);
    expect(beside.x + beside.width).toBeLessThanOrEqual(200);
    expect(beside.width).toBeGreaterThan(100);
  });
});
