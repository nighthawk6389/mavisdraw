import { describe, it, expect, vi } from 'vitest';
import type { MavisElement, RectangleElement, TableElement } from '@mavisdraw/types';
import { onCanvas } from '@mavisdraw/math';
import {
  normalizeAngle,
  resizeRotatedBox,
  rotatePoint,
  rotationDelta,
} from '../../components/canvas/gestures/transform';
import {
  getAnchorPoints,
  getVisualBounds,
  hitTestTransformHandle,
  rotationHandleCenter,
  selectionFrame,
} from '../../components/canvas/HitTesting';
import { getBindingEdgePoint, syncBoundElements } from '../../stores/elementBindings';
import { InteractionManager, type InteractionCallbacks } from '../../components/canvas/InteractionManager';
import { ViewportManager } from '../../components/canvas/ViewportManager';

const DEG = Math.PI / 180;

function rect(id: string, x: number, y: number, w: number, h: number, angle = 0): RectangleElement {
  return {
    id,
    type: 'rectangle',
    diagramId: 'd1',
    x,
    y,
    width: w,
    height: h,
    angle,
    opacity: 100,
    strokeColor: '#000',
    backgroundColor: 'transparent',
    fillStyle: 'none',
    strokeWidth: 2,
    strokeStyle: 'solid',
    roughness: 1,
    seed: 1,
    renderMode: 'clean',
    layerId: 'default',
    groupIds: [],
    isLocked: false,
    isDeleted: false,
    boundElements: [],
    version: 1,
    updatedAt: 0,
    roundness: 0,
  };
}

describe('rotation geometry', () => {
  it('rotates points clockwise on screen (y down)', () => {
    const p = rotatePoint({ x: 10, y: 0 }, { x: 0, y: 0 }, 90 * DEG);
    expect(p.x).toBeCloseTo(0);
    expect(p.y).toBeCloseTo(10);
  });

  it('normalises angles into one turn', () => {
    expect(normalizeAngle(-90 * DEG)).toBeCloseTo(270 * DEG);
    expect(normalizeAngle(Math.PI * 2)).toBe(0);
  });

  it('measures how far the pointer turned around the centre, Shift in 15° steps', () => {
    const centre = { x: 0, y: 0 };
    const start = { x: 0, y: -100 }; // straight up
    const pointer = rotatePoint(start, centre, 37 * DEG);
    expect(rotationDelta(centre, start, pointer, 0, false)).toBeCloseTo(37 * DEG);
    expect(rotationDelta(centre, start, pointer, 0, true)).toBeCloseTo(30 * DEG);
    // Snapping is on the resulting angle, not the delta
    expect(rotationDelta(centre, start, pointer, 10 * DEG, true)).toBeCloseTo(35 * DEG);
  });

  it('resizes a rotated box with the opposite corner pinned in place', () => {
    const start = { x: 100, y: 100, width: 200, height: 100 };
    const angle = 90 * DEG;
    const corner = (b: typeof start) =>
      rotatePoint({ x: b.x, y: b.y }, { x: b.x + b.width / 2, y: b.y + b.height / 2 }, angle);
    const before = corner(start);
    // Pull the (rotated) bottom-right handle 40px down on screen: that's its own +x
    const box = resizeRotatedBox(start, angle, 'bottom-right', { x: 0, y: 40 }, {
      keepAspect: false,
      fromCenter: false,
    });
    expect(box.width).toBeCloseTo(240);
    expect(box.height).toBeCloseTo(100);
    const after = corner(box);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });
});

describe('rotated hit-testing', () => {
  it('measures a rotated shape by its turned corners', () => {
    const b = getVisualBounds(rect('a', 0, 0, 100, 100, 45 * DEG));
    expect(b.width).toBeCloseTo(Math.SQRT2 * 100);
    expect(b.x).toBeCloseTo(50 - (Math.SQRT2 * 100) / 2);
  });

  it('gives a single rotated shape a frame turned with it', () => {
    expect(selectionFrame([rect('a', 0, 0, 100, 50, 30 * DEG)])).toEqual({
      bounds: { x: 0, y: 0, width: 100, height: 50 },
      angle: 30 * DEG,
    });
    // Several shapes: an axis-aligned frame
    const multi = selectionFrame([rect('a', 0, 0, 100, 50, 30 * DEG), rect('b', 300, 0, 10, 10)]);
    expect(multi?.angle).toBe(0);
  });

  it('finds the rotation handle above the frame, and handles of a turned frame', () => {
    const frame = { bounds: { x: 0, y: 0, width: 100, height: 50 }, angle: 0 };
    const handle = rotationHandleCenter(frame);
    expect(hitTestTransformHandle(handle, frame)).toEqual({ kind: 'rotate' });

    // Turned 90°: the "bottom-right" handle now sits at the bottom-left on screen
    const turned = { ...frame, angle: 90 * DEG };
    const local = { x: 104, y: 54 }; // bottom-right incl. 4px padding
    const screen = rotatePoint(local, { x: 50, y: 25 }, 90 * DEG);
    expect(hitTestTransformHandle(screen, turned)).toEqual({ kind: 'resize', handle: 'bottom-right' });
  });

  it('puts connection anchors on the turned edges', () => {
    const anchors = getAnchorPoints(rect('a', 0, 0, 200, 100, 90 * DEG));
    const top = anchors.find((a) => a.position === 'top')!;
    // The top edge's midpoint (100,0) turns about (100,50) to the right side
    expect(top.x).toBeCloseTo(150);
    expect(top.y).toBeCloseTo(50);
  });

  it('gives fingers and pens bigger handles', () => {
    const frame = { bounds: { x: 0, y: 0, width: 100, height: 50 }, angle: 0 };
    const near = { x: 104 + 10, y: 54 }; // 10px off the bottom-right handle
    expect(hitTestTransformHandle(near, frame, 1, false)).toBeNull();
    expect(hitTestTransformHandle(near, frame, 1, true)).toEqual({ kind: 'resize', handle: 'bottom-right' });
  });
});

describe('bindings on rotated shapes', () => {
  it('glues arrows to the turned outline', () => {
    // A 200×20 bar turned 90° is a tall thin bar: from the right, its edge is 10px out
    const bar = rect('bar', 0, 90, 200, 20, 90 * DEG);
    const edge = getBindingEdgePoint(bar, 500, 100, 0);
    expect(edge.x).toBeCloseTo(110);
    expect(edge.y).toBeCloseTo(100);
  });

  it('turns a label with its shape', () => {
    const shape = { ...rect('s', 0, 0, 160, 80, 30 * DEG), boundElements: [{ id: 't', type: 'text' }] };
    const label = {
      ...rect('t', 10, 10, 140, 60),
      type: 'text',
      text: 'API',
      containerId: 's',
    } as unknown as MavisElement;
    const map = new Map<string, MavisElement>([
      ['s', shape],
      ['t', label],
    ]);
    syncBoundElements(map, 's');
    expect(map.get('t')!.angle).toBeCloseTo(30 * DEG);
  });
});

function harness(initial: MavisElement[], selected: string[]) {
  const elements = new Map(initial.map((e) => [e.id, e] as const));
  let selection = new Set(selected);
  const callbacks = {
    getElements: () => Array.from(elements.values()),
    getActiveTool: () => 'select',
    getSelectedIds: () => selection,
    getViewport: () => new ViewportManager(),
    select: vi.fn(),
    selectMultiple: vi.fn((ids: string[]) => {
      selection = new Set(ids);
    }),
    addToSelection: vi.fn(),
    clearSelection: vi.fn(),
    selectElementsInBox: vi.fn(),
    setHovered: vi.fn(),
    startSelectionBox: vi.fn(),
    updateSelectionBox: vi.fn(),
    endSelectionBox: vi.fn(),
    createElement: vi.fn(),
    addElement: vi.fn(),
    updateElement: vi.fn(),
    updateElementSilent: vi.fn(),
    updateElementsSilent: vi.fn((updates: { id: string; changes: Partial<MavisElement> }[]) => {
      for (const { id, changes } of updates) {
        elements.set(id, { ...elements.get(id)!, ...changes } as MavisElement);
      }
    }),
    deleteSelectedElements: vi.fn(),
    pushHistory: vi.fn(),
    bindArrow: vi.fn(),
    unbindArrow: vi.fn(),
    moveElementWithBindings: vi.fn(),
    startTextEditing: vi.fn(),
    resetToSelect: vi.fn(),
    isToolLocked: () => false,
    invalidateStatic: vi.fn(),
  } as unknown as InteractionCallbacks;
  return { mgr: new InteractionManager(callbacks, 'd1'), el: (id: string) => elements.get(id)! };
}

describe('rotating with the handle', () => {
  // A 200×100 box at (100,100): centre (200,150); its handle is 20px out from
  // the bottom-left corner each way
  const handle = { x: 100 - 20, y: 200 + 20 };

  it('turns a single shape around its centre', () => {
    const h = harness([rect('a', 100, 100, 200, 100)], ['a']);
    h.mgr.onPointerDown(handle.x, handle.y, { button: 0, shiftKey: false });
    expect(h.mgr.getMode()).toBe('rotating');
    // Swing the pointer a quarter turn clockwise about the centre
    const p = rotatePoint(handle, { x: 200, y: 150 }, 90 * DEG);
    h.mgr.onPointerMove(p.x, p.y);
    expect(h.mgr.getSelectionLook().measure).toBe('90°');
    h.mgr.onPointerUp(p.x, p.y);
    expect(h.el('a').angle).toBeCloseTo(90 * DEG);
    expect(h.el('a')).toMatchObject({ x: 100, y: 100, width: 200, height: 100 });
  });

  it('Shift turns in 15° steps', () => {
    const h = harness([rect('a', 100, 100, 200, 100)], ['a']);
    h.mgr.onPointerDown(handle.x, handle.y, { button: 0, shiftKey: true });
    const p = rotatePoint(handle, { x: 200, y: 150 }, 22 * DEG);
    h.mgr.onPointerMove(p.x, p.y, { shiftKey: true });
    expect(h.el('a').angle).toBeCloseTo(15 * DEG);
  });

  it('turns a multi-selection around its common centre', () => {
    // Frame (0,0)–(300,100), centre (150,50)
    const h = harness([rect('a', 0, 0, 100, 100), rect('b', 200, 0, 100, 100)], ['a', 'b']);
    const from = { x: -20, y: 120 };
    const to = rotatePoint(from, { x: 150, y: 50 }, 90 * DEG);
    h.mgr.onPointerDown(from.x, from.y, { button: 0, shiftKey: false });
    h.mgr.onPointerMove(to.x, to.y);
    h.mgr.onPointerUp(to.x, to.y);
    // a's centre (50,50) orbits to (150,-50)
    expect(h.el('a').x + 50).toBeCloseTo(150);
    expect(h.el('a').y + 50).toBeCloseTo(-50);
    expect(h.el('a').angle).toBeCloseTo(90 * DEG);
    expect(h.el('b').y + 50).toBeCloseTo(150);
  });

  it('Escape puts the rotation back', () => {
    const h = harness([rect('a', 100, 100, 200, 100)], ['a']);
    h.mgr.onPointerDown(handle.x, handle.y, { button: 0, shiftKey: false });
    h.mgr.onPointerMove(276, 150);
    h.mgr.cancelGesture();
    expect(h.el('a').angle).toBe(0);
  });

  it('resizes a rotated shape from its turned handles', () => {
    const h = harness([rect('a', 100, 100, 200, 100, 90 * DEG)], ['a']);
    // Turned 90° about (200,150), the bottom-right handle shows at the bottom-left
    const br = rotatePoint({ x: 304, y: 204 }, { x: 200, y: 150 }, 90 * DEG);
    h.mgr.onPointerDown(br.x, br.y, { button: 0, shiftKey: false });
    expect(h.mgr.getMode()).toBe('resizing');
    h.mgr.onPointerMove(br.x, br.y + 40);
    h.mgr.onPointerUp(br.x, br.y + 40);
    expect(h.el('a').width).toBeCloseTo(240);
    expect(h.el('a').angle).toBeCloseTo(90 * DEG);
  });

  describe('a table', () => {
    /** Two columns of 100, two rows of 50. */
    const table = (angle = 0) => {
      const { roundness: _roundness, ...box } = rect('t', 100, 100, 200, 100, angle);
      return {
        ...box,
        type: 'table',
        fontSize: 16,
        fontFamily: 'sans-serif',
        columns: { a: { at: 0, size: 100 }, b: { at: 1, size: 100 } },
        rows: { x: { at: 0, size: 50, min: 50 }, y: { at: 1, size: 50, min: 50 } },
        cells: {},
      } as TableElement;
    };

    it('turns with what’s in its cells', () => {
      const note = { ...rect('note', 220, 160, 40, 30), backgroundColor: '#fff' };
      const h = harness([table(), note, rect('beside', 400, 100, 40, 30)], ['t']);
      h.mgr.onPointerDown(handle.x, handle.y, { button: 0, shiftKey: false });
      const p = rotatePoint(handle, { x: 200, y: 150 }, 90 * DEG);
      h.mgr.onPointerMove(p.x, p.y);
      h.mgr.onPointerUp(p.x, p.y);
      expect(h.el('t').angle).toBeCloseTo(90 * DEG);
      expect(h.el('note').angle).toBeCloseTo(90 * DEG);
      // Its middle was 40 right of the table's and 25 below: now 25 left, 40 below
      expect(h.el('note').x + 20).toBeCloseTo(175);
      expect(h.el('note').y + 15).toBeCloseTo(190);
      expect(h.el('beside')).toMatchObject({ x: 400, y: 100, angle: 0 });
    });

    it.each([
      ['its right side', [204, 20], [40, 0], [0, 0], [240, 100]],
      ['its left side', [-4, 20], [-40, 0], [1, 0], [240, 100]],
      ['its top left corner', [-4, -4], [-40, -20], [1, 1], [240, 120]],
      ['its bottom side', [60, 104], [0, 20], [0, 0], [200, 120]],
    ] as const)('turned, resizes by %s; what’s across from it stays', (_, from, by, held, size) => {
      const was = table(30 * DEG);
      const h = harness([was], ['t']);
      const start = onCanvas(was, { x: from[0], y: from[1] });
      const end = onCanvas(was, { x: from[0] + by[0], y: from[1] + by[1] });
      h.mgr.onPointerDown(start.x, start.y, { button: 0, shiftKey: false });
      expect(h.mgr.getMode()).toBe('resizing');
      h.mgr.onPointerMove(end.x, end.y);
      h.mgr.onPointerUp(end.x, end.y);
      const { rows, columns, x, y } = h.el('t') as TableElement;
      const total = (tracks: TableElement['rows']) =>
        Object.values(tracks).reduce((sum, { size: s }) => sum + s, 0);
      const [width, height] = [total(columns), total(rows)];
      expect([width, height].map(Math.round)).toEqual(size);
      const now = { ...was, x, y, width, height };
      const spot = onCanvas(now, { x: width * held[0], y: height * held[1] });
      const stays = onCanvas(was, { x: 200 * held[0], y: 100 * held[1] });
      expect(spot.x).toBeCloseTo(stays.x, 6);
      expect(spot.y).toBeCloseTo(stays.y, 6);
    });

    it('in its columns’ and rows’ cursors, too', () => {
      const cursorAt = (angle: number, x: number, y: number) => {
        const t = table(angle * DEG);
        const h = harness([t], ['t']);
        const p = onCanvas(t, { x, y });
        h.mgr.onPointerMove(p.x, p.y);
        return h.mgr.getCursor();
      };
      expect([0, 45, 90, 135].map((a) => cursorAt(a, 100, 20))).toEqual([
        'col-resize',
        'nwse-resize',
        'row-resize',
        'nesw-resize',
      ]);
      expect([0, 45, 90].map((a) => cursorAt(a, 50, 50))).toEqual([
        'row-resize',
        'nesw-resize',
        'col-resize',
      ]);
    });
  });
});
