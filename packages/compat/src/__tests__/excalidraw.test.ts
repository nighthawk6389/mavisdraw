import { describe, it, expect } from 'vitest';
import { importFromExcalidraw } from '../excalidraw/import';
import { exportToExcalidraw } from '../excalidraw/export';
import type { ExcalidrawFile } from '../excalidraw/types';
import type { LinearElement, MavisElement, RectangleElement, TextElement } from '@mavisdraw/types';

function makeExcalidrawFile(
  elements: ExcalidrawFile['elements'] = [],
): ExcalidrawFile {
  return {
    type: 'excalidraw',
    version: 2,
    source: 'https://excalidraw.com',
    elements,
    appState: {
      viewBackgroundColor: '#ffffff',
      gridSize: null,
    },
  };
}

function makeExcalidrawRect(overrides = {}): ExcalidrawFile['elements'][0] {
  return {
    id: 'exc-rect-1',
    type: 'rectangle',
    x: 100,
    y: 200,
    width: 150,
    height: 80,
    angle: 0,
    strokeColor: '#1e1e1e',
    backgroundColor: '#dae8fc',
    fillStyle: 'solid',
    strokeWidth: 2,
    strokeStyle: 'solid',
    roughness: 1,
    opacity: 100,
    seed: 12345,
    version: 5,
    versionNonce: 67890,
    isDeleted: false,
    groupIds: [],
    boundElements: null,
    updated: 1000,
    link: null,
    locked: false,
    roundness: { type: 3 },
    ...overrides,
  };
}

describe('importFromExcalidraw', () => {
  it('imports a rectangle with correct properties', () => {
    const file = makeExcalidrawFile([makeExcalidrawRect()]);
    const result = importFromExcalidraw(file);

    expect(result.diagrams).toHaveLength(1);
    expect(result.elements).toHaveLength(1);

    const el = result.elements[0] as RectangleElement;
    expect(el.type).toBe('rectangle');
    expect(el.x).toBe(100);
    expect(el.y).toBe(200);
    expect(el.width).toBe(150);
    expect(el.height).toBe(80);
    expect(el.strokeColor).toBe('#1e1e1e');
    expect(el.backgroundColor).toBe('#dae8fc');
    expect(el.roundness).toBe(20); // As it draws them: a quarter of its height, 32 at most
  });

  it('maps fontFamily numbers to strings', () => {
    const textEl = {
      ...makeExcalidrawRect(),
      id: 'exc-text-1',
      type: 'text' as const,
      text: 'Hello',
      fontSize: 20,
      fontFamily: 1,
      textAlign: 'center',
      verticalAlign: 'middle',
      containerId: null,
      lineHeight: 1.25,
    };
    const file = makeExcalidrawFile([textEl]);
    const result = importFromExcalidraw(file);

    const el = result.elements[0] as TextElement;
    expect(el.fontFamily).toBe('hand-drawn');
  });

  it('keeps frames, unnamed ones as Excalidraw shows them', () => {
    const frameEl = {
      ...makeExcalidrawRect(),
      id: 'exc-frame-1',
      type: 'frame' as const,
    };
    const file = makeExcalidrawFile([frameEl]);
    const result = importFromExcalidraw(file);

    expect(result.elements).toEqual([
      expect.objectContaining({ type: 'frame', name: 'Frame' }),
    ]);
  });

  it('skips deleted elements', () => {
    const deleted = makeExcalidrawRect({ id: 'del', isDeleted: true });
    const file = makeExcalidrawFile([deleted]);
    const result = importFromExcalidraw(file);

    expect(result.elements).toHaveLength(0);
  });

  it('remaps binding references', () => {
    const rect = makeExcalidrawRect({
      id: 'exc-rect',
      boundElements: [{ id: 'exc-arrow', type: 'arrow' }],
    });
    const arrow = {
      ...makeExcalidrawRect(),
      id: 'exc-arrow',
      type: 'arrow' as const,
      points: [[0, 0], [100, 50]] as [number, number][],
      startBinding: { elementId: 'exc-rect', focus: 0.5, gap: 5 },
      endBinding: null,
      startArrowhead: null,
      endArrowhead: 'arrow',
      elbowed: false,
    };
    const file = makeExcalidrawFile([rect, arrow]);
    const result = importFromExcalidraw(file);

    expect(result.elements).toHaveLength(2);
    const arrowEl = result.elements.find((e) => e.type === 'arrow') as LinearElement;
    const rectEl = result.elements.find((e) => e.type === 'rectangle');

    // Binding should reference the NEW rect ID, not the old Excalidraw ID
    expect(arrowEl.startBinding).not.toBeNull();
    expect(arrowEl.startBinding!.elementId).toBe(rectEl!.id);
    // focus should be dropped
    expect(arrowEl.startBinding).not.toHaveProperty('focus');
  });

  it('maps zigzag fillStyle to hachure', () => {
    const el = makeExcalidrawRect({ fillStyle: 'zigzag' });
    const file = makeExcalidrawFile([el]);
    const result = importFromExcalidraw(file);
    expect(result.elements[0].fillStyle).toBe('hachure');
  });

  it('infers render mode from roughness', () => {
    const smooth = makeExcalidrawRect({ roughness: 0 });
    const file = makeExcalidrawFile([smooth]);
    const result = importFromExcalidraw(file);
    expect(result.elements[0].renderMode).toBe('clean');
  });

  it('creates diagram with correct appState', () => {
    const file = makeExcalidrawFile([]);
    file.appState.viewBackgroundColor = '#f0f0f0';
    file.appState.gridSize = 15;

    const result = importFromExcalidraw(file);
    expect(result.diagrams[0].viewBackgroundColor).toBe('#f0f0f0');
    expect(result.diagrams[0].gridSize).toBe(15);
    expect(result.diagrams[0].gridEnabled).toBe(true);
  });
});

describe('exportToExcalidraw', () => {
  it('exports rectangle elements', () => {
    const rect: RectangleElement = {
      id: 'mv-rect',
      type: 'rectangle',
      diagramId: 'diag-1',
      x: 50,
      y: 100,
      width: 200,
      height: 100,
      angle: 0,
      opacity: 100,
      strokeColor: '#000',
      backgroundColor: '#fff',
      fillStyle: 'solid',
      strokeWidth: 2,
      strokeStyle: 'solid',
      roughness: 1,
      seed: 111,
      renderMode: 'sketchy',
      layerId: 'default',
      groupIds: ['g1'],
      isLocked: false,
      isDeleted: false,
      boundElements: [],
      version: 3,
      updatedAt: 2000,
      roundness: 8,
    };

    const file = exportToExcalidraw([rect]);
    expect(file.type).toBe('excalidraw');
    expect(file.version).toBe(2);
    expect(file.elements).toHaveLength(1);
    expect(file.elements[0].type).toBe('rectangle');
    expect(file.elements[0].roundness).toEqual({ type: 3, value: 8 });
    expect(file.elements[0].groupIds).toEqual(['g1']);
  });

  it('keeps groups in groups, from the innermost out as Excalidraw has them', () => {
    const file = makeExcalidrawFile([
      makeExcalidrawRect({ id: 'a', groupIds: ['inner', 'outer'] }),
      makeExcalidrawRect({ id: 'b', groupIds: ['inner', 'outer'] }),
      makeExcalidrawRect({ id: 'c', groupIds: ['outer'] }),
    ]);
    const { elements } = importFromExcalidraw(file);
    // Here the outermost is first: what a click picks
    expect(elements[0].groupIds).toEqual(['outer', 'inner']);
    expect(elements[2].groupIds).toEqual(['outer']);
    expect(exportToExcalidraw(elements).elements.map((e) => e.groupIds)).toEqual([
      ['inner', 'outer'],
      ['inner', 'outer'],
      ['outer'],
    ]);
  });

  it('draws portal elements as boxes with their names', () => {
    const portal = {
      id: 'portal-1',
      type: 'portal' as const,
      diagramId: 'diag-1',
      x: 0,
      y: 0,
      width: 100,
      height: 100,
      angle: 0,
      opacity: 100,
      strokeColor: '#000',
      backgroundColor: '#fff',
      fillStyle: 'solid' as const,
      strokeWidth: 2,
      strokeStyle: 'solid' as const,
      roughness: 0,
      seed: 1,
      renderMode: 'clean' as const,
      layerId: 'default',
      groupIds: [],
      isLocked: false,
      isDeleted: false,
      boundElements: [],
      version: 1,
      updatedAt: 1000,
      targetDiagramId: 'child',
      label: 'Sub',
      thumbnailDataUrl: null,
      portalStyle: 'card' as const,
      githubLink: null,
    };

    const file = exportToExcalidraw([portal]);
    expect(file.elements.map((e) => [e.type, e.text])).toEqual([
      ['rectangle', undefined],
      ['text', 'Sub'],
    ]);
  });

  it('draws triangle elements as closed lines', () => {
    const tri = {
      id: 'tri-1',
      type: 'triangle' as const,
      diagramId: 'diag-1',
      x: 0,
      y: 0,
      width: 100,
      height: 100,
      angle: 0,
      opacity: 100,
      strokeColor: '#000',
      backgroundColor: '#fff',
      fillStyle: 'solid' as const,
      strokeWidth: 2,
      strokeStyle: 'solid' as const,
      roughness: 0,
      seed: 1,
      renderMode: 'clean' as const,
      layerId: 'default',
      groupIds: [],
      isLocked: false,
      isDeleted: false,
      boundElements: [],
      version: 1,
      updatedAt: 1000,
    };

    const file = exportToExcalidraw([tri]);
    expect(file.elements.map((e) => e.type)).toEqual(['line', 'rectangle']);
  });

  it('maps text fontFamily to number', () => {
    const text: TextElement = {
      id: 'text-1',
      type: 'text',
      diagramId: 'diag-1',
      x: 0,
      y: 0,
      width: 100,
      height: 30,
      angle: 0,
      opacity: 100,
      strokeColor: '#000',
      backgroundColor: 'transparent',
      fillStyle: 'none',
      strokeWidth: 1,
      strokeStyle: 'solid',
      roughness: 0,
      seed: 1,
      renderMode: 'clean',
      layerId: 'default',
      groupIds: [],
      isLocked: false,
      isDeleted: false,
      boundElements: [],
      version: 1,
      updatedAt: 1000,
      text: 'Hello',
      fontSize: 20,
      fontFamily: 'monospace',
      textAlign: 'center',
      verticalAlign: 'middle',
      containerId: null,
      lineHeight: 1.25,
    };

    const file = exportToExcalidraw([text]);
    expect(file.elements[0].fontFamily).toBe(3); // monospace → 3
  });

  it('filters deleted elements', () => {
    const rect: RectangleElement = {
      id: 'del-rect',
      type: 'rectangle',
      diagramId: 'diag-1',
      x: 0, y: 0, width: 100, height: 50,
      angle: 0, opacity: 100,
      strokeColor: '#000', backgroundColor: '#fff',
      fillStyle: 'solid', strokeWidth: 2, strokeStyle: 'solid',
      roughness: 0, seed: 1, renderMode: 'clean',
      layerId: 'default', groupIds: [],
      isLocked: false, isDeleted: true,
      boundElements: [], version: 1, updatedAt: 1000,
      roundness: 0,
    };

    const file = exportToExcalidraw([rect]);
    expect(file.elements).toHaveLength(0);
  });
});

/** What its versions of 2026 save: an arrow's end says what it aims at, not how far off it is. */
describe('files from newer versions of Excalidraw', () => {
  const box = (id: string, x: number, y: number) =>
    makeExcalidrawRect({ id, x, y, width: 200, height: 100 });
  const arrow = (overrides: Record<string, unknown>) =>
    makeExcalidrawRect({
      id: 'arrow',
      type: 'arrow',
      backgroundColor: 'transparent',
      startArrowhead: null,
      endArrowhead: 'arrow',
      elbowed: false,
      roundness: { type: 2 },
      ...overrides,
    });
  const read = (...elements: ExcalidrawFile['elements']) => {
    const { elements: all } = importFromExcalidraw(makeExcalidrawFile(elements));
    return { all, line: all.find((el) => el.type === 'arrow') as LinearElement };
  };

  it('their arrows end where they’re drawn, and stay as far off when a shape is moved', () => {
    const { line } = read(
      box('a', 0, 0),
      box('b', 400, 0),
      arrow({
        x: 205,
        y: 50,
        width: 190,
        height: 25,
        points: [
          [0, 0],
          [190, 25],
        ],
        startBinding: { elementId: 'a', fixedPoint: [0.5001, 0.5001], mode: 'orbit' },
        endBinding: { elementId: 'b', fixedPoint: [0.1, 0.75], mode: 'orbit' },
      }),
    );
    expect(line.startBinding!.gap).toBe(5);
    // Towards the middle anyway: it goes there by itself
    expect(line.startBinding!.anchor).toBeUndefined();
    expect(line.endBinding!.gap).toBe(5);
    expect(line.endBinding!.anchor).toEqual([0, 0.75]);
    // Between two points it's straight, however rounded
    expect(line.routingMode).toBe('straight');
  });

  it('one through three points is a curve, a sharp one has corners', () => {
    const points = [
      [0, 0],
      [80, 60],
      [200, 0],
    ];
    expect(read(arrow({ points })).line.routingMode).toBe('curved');
    expect(read(arrow({ points, roundness: null })).line.routingMode).toBe('straight');
    // (As files of 2021 said it)
    const old = arrow({ points, roundness: undefined, strokeSharpness: 'round' });
    expect(read(old).line.routingMode).toBe('curved');
  });

  it('a closed line that’s filled is a shape with its outline', () => {
    const house = arrow({
      type: 'line',
      x: 100,
      y: 100,
      polygon: true,
      backgroundColor: '#ffc9c9',
      roundness: null,
      points: [
        [0, 0],
        [50, -40],
        [100, 0],
        [100, 60],
        [0, 60],
        [0, 0],
      ],
    });
    const { all } = read(house);
    expect(all).toHaveLength(1);
    const shape = all[0] as RectangleElement;
    expect(shape).toMatchObject({ type: 'rectangle', x: 100, y: 60, width: 100, height: 100 });
    expect(shape.stencil).toBe('outline:0,0.4 0.5,0 1,0.4 1,1 0,1');
    expect(shape.backgroundColor).toBe('#ffc9c9');
    // Rounded, it goes round the corners; with nothing in it, it's a line
    const soft = read({ ...house, roundness: { type: 2 } }).all[0] as RectangleElement;
    expect(soft.stencil!.split(' ').length).toBeGreaterThan(20);
    expect(read({ ...house, backgroundColor: 'transparent' }).all[0].type).toBe('line');
  });

  it('a scribble that’s filled keeps its stroke, over its fill', () => {
    const { all } = read(
      arrow({
        type: 'freedraw',
        backgroundColor: '#b2f2bb',
        points: [
          [0, 0],
          [40, 5],
          [45, 50],
          [2, 48],
          [1, 1],
        ],
      }),
    );
    expect(all.map((el) => [el.type, el.strokeWidth, el.backgroundColor])).toEqual([
      ['rectangle', 0, '#b2f2bb'],
      ['freedraw', 2, 'transparent'],
    ]);
    expect(all[0].groupIds).toEqual(all[1].groupIds);
  });

  it('labels wrap to their shape here, not where Excalidraw broke them', () => {
    const text = makeExcalidrawRect({
      id: 't',
      type: 'text',
      containerId: 'a',
      text: 'Payment\nservice',
      originalText: 'Payment service',
      fontFamily: 'google:Roboto',
      fontSize: 20,
    });
    const { all } = read(
      {
        ...box('a', 0, 0),
        boundElements: [
          { id: 't', type: 'text' },
          { id: 'gone', type: 'arrow' },
        ],
      },
      text,
    );
    expect(all[1]).toMatchObject({ text: 'Payment service', fontFamily: 'sans-serif' });
    // What's not in the file isn't on the shape
    expect(all[0].boundElements).toEqual([{ id: all[1].id, type: 'text' }]);
  });

  it('its notes are sticky notes, and a page shown in the drawing a box that opens it', () => {
    const note = makeExcalidrawRect({ type: 'stickynote', backgroundColor: '#ffec99' });
    expect(read(note).all[0]).toMatchObject({ type: 'rectangle', stencil: 'sticky-note' });
    const { all } = read(
      makeExcalidrawRect({ type: 'embeddable', link: 'https://example.com/video' }),
    );
    expect(all[0]).toMatchObject({ type: 'rectangle', link: 'https://example.com/video' });
    expect(all[1]).toMatchObject({ containerId: all[0].id, text: 'https://example.com/video' });
  });
});

describe('connectors and shapes in a file for Excalidraw', () => {
  const plain = {
    diagramId: 'd',
    angle: 0,
    opacity: 100,
    strokeColor: '#1e1e1e',
    backgroundColor: '#fff',
    fillStyle: 'solid',
    strokeWidth: 2,
    strokeStyle: 'solid',
    roughness: 0,
    seed: 1,
    groupIds: [],
    boundElements: [],
    isDeleted: false,
    isLocked: false,
    version: 1,
    updatedAt: 1,
  };
  const make = (el: Record<string, unknown>) => ({ ...plain, ...el }) as unknown as MavisElement;
  const rect = (id: string, x: number, y: number, more = {}) =>
    make({ id, type: 'rectangle', x, y, width: 100, height: 60, roundness: 0, ...more });
  const link = (routingMode: string) =>
    make({
      id: 'l',
      type: 'arrow',
      x: 104,
      y: 30,
      width: 1,
      height: 1,
      points: [
        [0, 0],
        [192, 200],
      ],
      routingMode,
      startBinding: { elementId: 'a', gap: 4 },
      endBinding: { elementId: 'b', gap: 4 },
      startArrowhead: 'none',
      endArrowhead: 'arrow',
    });
  const written = (...els: MavisElement[]) => exportToExcalidraw(els).elements;

  it('a right-angled one with all its corners, a curve through points on its way', () => {
    const shapes = [rect('a', 0, 0), rect('b', 300, 200)];
    const elbow = written(...shapes, link('elbow')).at(-1)!;
    expect(elbow.elbowed).toBe(true);
    expect(elbow.points!.length).toBe(4);
    elbow.points!.slice(1).forEach(([x, y], i) => {
      const [px, py] = elbow.points![i];
      expect(x === px || y === py).toBe(true);
    });
    const curve = written(...shapes, link('curved')).at(-1)!;
    expect(curve.points).toHaveLength(4);
    expect(curve.roundness).toEqual({ type: 2 });
    expect([curve.points![0], curve.points![3]]).toEqual([
      [0, 0],
      [192, 200],
    ]);
  });

  it('a hexagon as its outline, which stays closed, with a box for its label', () => {
    const [line, box] = written(rect('h', 10, 20, { stencil: 'hexagon' }));
    expect([line.type, box.type, box.id]).toEqual(['line', 'rectangle', 'h']);
    expect(line.polygon).toBe(true);
    // (Its corners are a little rounded: a few points each)
    expect(line.points!.length).toBeGreaterThan(6);
    // …and back as a hexagon, moved and coloured as it was there
    const there = [
      { ...line, x: line.x + 50, backgroundColor: '#b2f2bb' },
      { ...box, x: box.x + 50 },
    ];
    const [back, ...more] = importFromExcalidraw(makeExcalidrawFile(there)).elements;
    expect(more).toEqual([]);
    expect(back).toMatchObject({ type: 'rectangle', stencil: 'hexagon', x: 60, y: 20 });
    expect(back).toMatchObject({ width: 100, height: 60, backgroundColor: '#b2f2bb' });
    expect(back.groupIds).toEqual([]);
    // Without its note (from another app), it's the outline it's drawn with
    const plain = [{ ...line, customData: undefined }];
    const [drawn] = importFromExcalidraw(makeExcalidrawFile(plain)).elements;
    expect((drawn as RectangleElement).stencil).toMatch(/^outline:/);
  });

  it('a shape with an icon, its label where it is, and both back', () => {
    const topic = rect('t', 0, 0, {
      stencil: 'cache',
      width: 180,
      height: 80,
      boundElements: [{ id: 'w', type: 'text' }],
    });
    const words = make({
      id: 'w',
      type: 'text',
      x: 50,
      y: 10,
      width: 120,
      height: 60,
      text: 'Session cache',
      fontSize: 16,
      fontFamily: 'sans-serif',
      lineHeight: 1.25,
      textAlign: 'center',
      verticalAlign: 'middle',
      containerId: 't',
    });
    const file = exportToExcalidraw([topic, words]);
    // Its words are at the middle of the room they had, as high as they are
    const label = file.elements.find((e) => e.id === 'w')!;
    expect(label).toMatchObject({ y: 30, height: 20, text: 'Session cache' });
    // It's all one group
    const pieces = file.elements.filter((e) => e.id !== 'w');
    expect(new Set(pieces.map((e) => JSON.stringify(e.groupIds))).size).toBe(1);
    const back = importFromExcalidraw(JSON.parse(JSON.stringify(file))).elements;
    expect(back.map((e) => e.type)).toEqual(['rectangle', 'text']);
    expect(back[0]).toMatchObject({ stencil: 'cache', width: 180, height: 80 });
    expect(back[1]).toMatchObject({ containerId: back[0].id, text: 'Session cache' });
  });

  it('a box with an icon stays a box, with the icon as a picture on it', () => {
    const box = rect('b', 0, 0, { icon: 'database', width: 160, height: 60 });
    const file = exportToExcalidraw([box]);
    expect(file.elements.map((e) => e.type)).toEqual(['rectangle', 'line', 'image']);
    expect(Object.values(file.files!)[0].mimeType).toBe('image/svg+xml');
    const back = importFromExcalidraw(JSON.parse(JSON.stringify(file))).elements;
    expect(back).toHaveLength(1);
    expect(back[0]).toMatchObject({ type: 'rectangle', icon: 'database' });
  });

  it('a label beside its shape, on it again when it’s back', () => {
    const holder = rect('s', 0, 0, {
      icon: 'user',
      labelSide: 'bottom',
      boundElements: [{ id: 'w', type: 'text' }],
    });
    const words = make({
      id: 'w',
      type: 'text',
      x: -30,
      y: 64,
      width: 160,
      height: 20,
      text: 'Customer',
      fontSize: 16,
      fontFamily: 'sans-serif',
      lineHeight: 1.25,
      textAlign: 'center',
      verticalAlign: 'top',
      containerId: 's',
    });
    const file = exportToExcalidraw([holder, words]);
    expect(file.elements.find((e) => e.id === 'w')!.containerId).toBeNull();
    const back = importFromExcalidraw(JSON.parse(JSON.stringify(file))).elements;
    const [shape, text] = back;
    expect(back).toHaveLength(2);
    expect(shape).toMatchObject({ labelSide: 'bottom', icon: 'user', groupIds: [] });
    expect(shape.boundElements).toEqual([{ id: text.id, type: 'text' }]);
    expect(text).toMatchObject({ containerId: shape.id, groupIds: [] });
  });

  it('a label beside its line, on it again when it’s back', () => {
    const line = (id: string, y: number, more: object) =>
      make({
        id,
        type: 'arrow',
        x: 0,
        y,
        width: 300,
        height: 0,
        points: [[0, 0], [300, 0]],
        startBinding: null,
        endBinding: null,
        routingMode: 'straight',
        startArrowhead: 'none',
        endArrowhead: 'arrow',
        boundElements: [{ id: `${id}-words`, type: 'text' }],
        ...more,
      }); // prettier-ignore
    const said = (id: string, y: number) =>
      make({
        id: `${id}-words`,
        type: 'text',
        x: 100,
        y: y - 24,
        width: 100,
        height: 18,
        text: `${id} says`,
        fontSize: 14,
        fontFamily: 'sans-serif',
        lineHeight: 1.25,
        textAlign: 'center',
        verticalAlign: 'middle',
        containerId: id,
      });
    const file = exportToExcalidraw([
      rect('from', -120, -30),
      line('one', 0, {
        labelOffset: [0, -15],
        startBinding: { elementId: 'from', gap: 0, anchor: [1, 0.5] },
      }),
      said('one', 0),
      line('two', 100, { labelOffset: [4, 20], labelPosition: 0.25 }),
      said('two', 100),
    ]);
    expect(file.elements.filter((e) => e.containerId)).toEqual([]);
    const back = importFromExcalidraw(JSON.parse(JSON.stringify(file))).elements;
    const [from, one, first, two, second] = back;
    expect(one).toMatchObject({ labelOffset: [0, -15], groupIds: [] });
    expect((one as LinearElement).startBinding?.elementId).toBe(from.id);
    expect('labelPosition' in one).toBe(false);
    expect(two).toMatchObject({ labelOffset: [4, 20], labelPosition: 0.25, groupIds: [] });
    expect([first, second].map((el) => (el as TextElement).containerId)).toEqual([one.id, two.id]);
    expect(one.boundElements).toEqual([{ id: first.id, type: 'text' }]);

    // Taken off its line there, or with a place that's none: words of their own
    const placeless = { mavisdraw: { type: 'label', labelOffset: ['x'] } };
    for (const change of [{ groupIds: [] }, { customData: placeless }]) {
      const edited = file.elements.map((e) => (e.type === 'text' ? { ...e, ...change } : e));
      const loose = importFromExcalidraw({ ...file, elements: edited }).elements;
      expect(loose.filter((el) => el.type === 'text' && el.containerId)).toEqual([]);
    }
  });

  it('notes that aren’t ours, or say nothing we have, are left alone', () => {
    const odd = [
      { mavisdraw: { type: 'portal', targetDiagramId: 'x' } },
      { mavisdraw: { type: 'rectangle', stencil: 'nope', icon: 42 } },
      { mavisdraw: 'whatever' },
      { other: true },
    ];
    for (const customData of odd) {
      const [el] = importFromExcalidraw(
        makeExcalidrawFile([makeExcalidrawRect({ customData })]),
      ).elements as RectangleElement[];
      expect(el.type).toBe('rectangle');
      expect(el.stencil).toBeUndefined();
      expect(el.icon).toBeUndefined();
    }
  });

  it('right-angled arrows turn where they did', () => {
    const shapes = [rect('a', 0, 0), rect('b', 300, 200)];
    const turned = { ...link('elbow'), elbowTurns: [0.25] } as MavisElement;
    const file = exportToExcalidraw([...shapes, turned]);
    expect(file.elements.at(-1)!.points![1]).toEqual([48, 0]);
    const back = importFromExcalidraw(JSON.parse(JSON.stringify(file))).elements;
    expect((back.at(-1) as LinearElement).elbowTurns).toEqual([0.25]);
    // Put somewhere by hand, they stay there
    const held = {
      ...link('elbow'),
      elbowManualRoute: true,
      points: [
        [0, 0],
        [0, 90],
        [192, 90],
        [192, 200],
      ],
    } as MavisElement;
    const kept = exportToExcalidraw([...shapes, held]).elements.at(-1)!;
    expect(kept.fixedSegments).toEqual([{ index: 2, start: [0, 90], end: [192, 90] }]);
    const again = importFromExcalidraw(
      JSON.parse(JSON.stringify(exportToExcalidraw([...shapes, held]))),
    ).elements.at(-1) as LinearElement;
    expect(again.elbowManualRoute).toBe(true);
    expect(again.points).toHaveLength(4);
  });
});
