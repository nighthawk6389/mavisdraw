import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import {
  InteractionManager,
  type InteractionCallbacks,
} from '../../components/canvas/InteractionManager';
import { ViewportManager } from '../../components/canvas/ViewportManager';
import { shownResizeHandles } from '../../components/canvas/HitTesting';
import type { LinearElement, MavisElement, RectangleElement } from '@mavisdraw/types';
import type { Tool } from '../../stores/toolStore';

function rect(id: string, x: number, y: number, w: number, h: number): RectangleElement {
  return {
    id,
    type: 'rectangle',
    diagramId: 'd1',
    x,
    y,
    width: w,
    height: h,
    angle: 0,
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

/**
 * An InteractionManager wired to a tiny in-memory store, so tests can assert
 * where things end up rather than which callbacks fired. The viewport is at
 * 100% with no scroll: screen coordinates equal canvas coordinates.
 */
function harness(initial: MavisElement[], options: { tool?: Tool; selected?: string[]; grid?: number } = {}) {
  const elements = new Map(initial.map((e) => [e.id, e] as const));
  let selected = new Set(options.selected ?? []);
  let tool: Tool = options.tool ?? 'select';
  const viewport = new ViewportManager();
  let created = 0;

  const callbacks: InteractionCallbacks = {
    getElements: () => Array.from(elements.values()).filter((e) => !e.isDeleted),
    getActiveTool: () => tool,
    getSelectedIds: () => selected,
    getViewport: () => viewport,
    select: vi.fn((id: string) => {
      selected = new Set([id]);
    }),
    selectMultiple: vi.fn((ids: string[]) => {
      selected = new Set(ids);
    }),
    addToSelection: vi.fn((id: string) => {
      selected = new Set([...selected, id]);
    }),
    clearSelection: vi.fn(() => {
      selected = new Set();
    }),
    selectElementsInBox: vi.fn((ids: string[]) => {
      selected = new Set(ids);
    }),
    setHovered: vi.fn(),
    startSelectionBox: vi.fn(),
    updateSelectionBox: vi.fn(),
    endSelectionBox: vi.fn(),
    createElement: vi.fn((type, _d, x, y, w, h) => {
      const base = rect(`new-${++created}`, x, y, w, h);
      if (type === 'arrow' || type === 'line') {
        return {
          ...base,
          type,
          points: [
            [0, 0],
            [w, h],
          ],
          startBinding: null,
          endBinding: null,
          routingMode: 'straight',
          startArrowhead: 'none',
          endArrowhead: 'arrow',
        } as LinearElement;
      }
      return type === 'text' ? { ...base, type, fontSize: 20, lineHeight: 1.25 } : base;
    }),
    addElement: vi.fn((el: MavisElement) => {
      elements.set(el.id, el);
    }),
    updateElement: vi.fn(),
    updateElementSilent: vi.fn((id: string, changes: Partial<MavisElement>) => {
      const current = elements.get(id);
      if (current) elements.set(id, { ...current, ...changes } as MavisElement);
    }),
    updateElementsSilent: vi.fn((updates) => {
      for (const { id, changes } of updates) {
        const current = elements.get(id);
        if (current) elements.set(id, { ...current, ...changes } as MavisElement);
      }
    }),
    duplicateElements: vi.fn((ids: string[]) =>
      ids.map((id) => {
        const copy = { ...elements.get(id)!, id: `${id}-copy` };
        elements.set(copy.id, copy);
        return copy;
      }),
    ),
    discardElements: vi.fn((ids: string[]) => ids.forEach((id) => elements.delete(id))),
    deleteSelectedElements: vi.fn(),
    pushHistory: vi.fn(),
    bindArrow: vi.fn(),
    unbindArrow: vi.fn(),
    moveElementWithBindings: vi.fn(),
    startTextEditing: vi.fn(),
    resetToSelect: vi.fn(() => {
      tool = 'select';
    }),
    isToolLocked: () => false,
    getGridSnap: () => options.grid ?? null,
    invalidateStatic: vi.fn(),
  };
  const mgr = new InteractionManager(callbacks, 'd1');
  return {
    mgr,
    callbacks,
    el: (id: string) => elements.get(id)!,
    all: () => Array.from(elements.values()),
    selected: () => Array.from(selected),
    /** Press, move in steps, release. */
    drag(from: [number, number], to: [number, number], mods: Record<string, boolean> = {}) {
      mgr.onPointerDown(from[0], from[1], { button: 0, shiftKey: false, ...mods });
      for (let i = 1; i <= 5; i++) {
        const t = i / 5;
        mgr.onPointerMove(from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, {
          shiftKey: false,
          ...mods,
        });
      }
      mgr.onPointerUp(to[0], to[1]);
    },
  };
}

describe('moving', () => {
  it('ignores jitter below the drag threshold (a click never nudges a shape)', () => {
    const h = harness([rect('a', 100, 100, 100, 60)]);
    h.drag([150, 130], [152, 131]);
    expect(h.el('a')).toMatchObject({ x: 100, y: 100 });
    expect(h.callbacks.updateElementsSilent).not.toHaveBeenCalled();
  });

  it('moves all selected shapes in one store update per pointer move', () => {
    const h = harness([rect('a', 100, 100, 100, 60), rect('b', 400, 400, 50, 50)], {
      selected: ['a', 'b'],
    });
    h.mgr.onPointerDown(150, 130, { button: 0, shiftKey: false });
    h.mgr.onPointerMove(173, 147);
    expect(h.callbacks.updateElementsSilent).toHaveBeenCalledTimes(1);
    expect(vi.mocked(h.callbacks.updateElementsSilent).mock.calls[0][0]).toHaveLength(2);
    h.mgr.onPointerUp(173, 147);
    expect(h.el('a')).toMatchObject({ x: 123, y: 117 });
    expect(h.el('b')).toMatchObject({ x: 423, y: 417 });
  });

  it('Shift locks the move to the dominant axis', () => {
    const h = harness([rect('a', 100, 100, 100, 60)]);
    h.drag([150, 130], [263, 151], { shiftKey: true });
    expect(h.el('a')).toMatchObject({ x: 213, y: 100 });
  });

  it('pressing Shift mid-drag locks the axis without waiting for the pointer', () => {
    const h = harness([rect('a', 100, 100, 100, 60)]);
    h.mgr.onPointerDown(150, 130, { button: 0, shiftKey: false });
    h.mgr.onPointerMove(263, 151, { shiftKey: false });
    expect(h.el('a').y).toBe(121);
    h.mgr.onModifiersChange({ shiftKey: true });
    expect(h.el('a')).toMatchObject({ x: 213, y: 100 });
  });

  it('snaps to another shape’s edge and shows a guide', () => {
    const h = harness([rect('a', 100, 100, 100, 60), rect('b', 400, 300, 80, 80)]);
    // Drag a so its left edge lands 3px right of b's left edge (403)
    h.mgr.onPointerDown(150, 130, { button: 0, shiftKey: false });
    h.mgr.onPointerMove(453, 230);
    expect(h.el('a').x).toBe(400);
    const guides = h.mgr.getSmartGuides();
    expect(guides.some((g) => g.kind === 'align' && g.axis === 'x' && g.position === 400)).toBe(true);
    h.mgr.onPointerUp(453, 230);
    expect(h.mgr.getSmartGuides()).toEqual([]);
  });

  it('ends, guides and all, when what’s moved is deleted by someone else meanwhile', () => {
    const h = harness([rect('a', 100, 100, 100, 60), rect('b', 400, 300, 80, 80)]);
    const notify = vi.fn();
    h.callbacks.notify = notify;
    h.mgr.onPointerDown(150, 130, { button: 0, shiftKey: false });
    h.mgr.onPointerMove(453, 230);
    expect(h.mgr.getSmartGuides().length).toBeGreaterThan(0);
    // A teammate deletes it
    h.callbacks.discardElements!(['a']);
    h.mgr.onPointerMove(460, 240);
    expect(h.mgr.getSmartGuides()).toEqual([]);
    expect(notify).toHaveBeenCalledWith('Someone else deleted what you were moving');
    // Nothing comes back when the button is let go
    h.mgr.onPointerUp(460, 240);
    expect(h.all().map((e) => e.id)).toEqual(['b']);
  });

  it('Ctrl/Cmd moves freely without snapping', () => {
    const h = harness([rect('a', 100, 100, 100, 60), rect('b', 400, 300, 80, 80)]);
    h.drag([150, 130], [453, 230], { ctrlKey: true });
    expect(h.el('a').x).toBe(403);
  });

  it('snaps to the grid when grid snapping is on', () => {
    const h = harness([rect('a', 100, 100, 100, 60)], { grid: 20 });
    h.drag([150, 130], [177, 138]);
    expect(h.el('a')).toMatchObject({ x: 120, y: 100 });
  });

  it('Alt-drag leaves the original and moves a copy', () => {
    const h = harness([rect('a', 100, 100, 100, 60)]);
    h.drag([150, 130], [150, 330], { altKey: true });
    expect(h.callbacks.duplicateElements).toHaveBeenCalledWith(['a']);
    expect(h.el('a')).toMatchObject({ x: 100, y: 100 });
    expect(h.el('a-copy')).toMatchObject({ x: 100, y: 300 });
    expect(h.selected()).toEqual(['a-copy']);
  });

  it('Escape mid-drag puts everything back (and drops Alt-drag copies)', () => {
    const h = harness([rect('a', 100, 100, 100, 60)]);
    h.mgr.onPointerDown(150, 130, { button: 0, shiftKey: false });
    h.mgr.onPointerMove(250, 230);
    expect(h.el('a').x).toBe(200);
    h.mgr.cancelGesture();
    expect(h.el('a')).toMatchObject({ x: 100, y: 100 });
    expect(h.mgr.getMode()).toBe('idle');

    h.mgr.resetClickTracking(); // a new gesture, not the second half of a double-click
    h.mgr.onPointerDown(150, 130, { button: 0, shiftKey: false, altKey: true });
    h.mgr.onPointerMove(150, 330, { shiftKey: false, altKey: true });
    expect(h.all()).toHaveLength(2);
    h.mgr.cancelGesture();
    expect(h.all()).toHaveLength(1);
    expect(h.selected()).toEqual(['a']);
  });

  it('wants edge scrolling only once a drag is under way', () => {
    const h = harness([rect('a', 100, 100, 100, 60)]);
    h.mgr.onPointerDown(150, 130, { button: 0, shiftKey: false });
    expect(h.mgr.wantsEdgeScroll()).toBe(false);
    h.mgr.onPointerMove(170, 150);
    expect(h.mgr.wantsEdgeScroll()).toBe(true);
    h.mgr.onPointerUp(170, 150);
    expect(h.mgr.wantsEdgeScroll()).toBe(false);
  });
});

describe('selecting', () => {
  it('Shift-click on a selected shape deselects it', () => {
    const h = harness([rect('a', 100, 100, 100, 60), rect('b', 300, 100, 100, 60)], {
      selected: ['a', 'b'],
    });
    h.mgr.onPointerDown(150, 130, { button: 0, shiftKey: true });
    h.mgr.onPointerUp(150, 130);
    expect(h.selected()).toEqual(['b']);
  });

  it('Shift-drag of a selected shape moves the selection instead of deselecting', () => {
    const h = harness([rect('a', 100, 100, 100, 60), rect('b', 300, 100, 100, 60)], {
      selected: ['a', 'b'],
    });
    h.drag([150, 130], [150, 190], { shiftKey: true });
    expect(h.selected().sort()).toEqual(['a', 'b']);
    expect(h.el('b').y).toBe(160);
  });

  it('clicking one shape of a multi-selection selects just that shape', () => {
    const h = harness([rect('a', 100, 100, 100, 60), rect('b', 300, 100, 100, 60)], {
      selected: ['a', 'b'],
    });
    h.mgr.onPointerDown(350, 130, { button: 0, shiftKey: false });
    h.mgr.onPointerUp(350, 130);
    expect(h.selected()).toEqual(['b']);
  });

  it('dragging empty space inside the selection frame moves the whole selection', () => {
    const h = harness([rect('a', 100, 100, 100, 60), rect('b', 300, 100, 100, 60)], {
      selected: ['a', 'b'],
    });
    // (250, 130) is between the two shapes but inside their common frame
    h.drag([250, 130], [250, 230]);
    expect(h.el('a').y).toBe(200);
    expect(h.el('b').y).toBe(200);
    expect(h.selected().sort()).toEqual(['a', 'b']);
  });

  it('a click on empty space inside the frame deselects', () => {
    const h = harness([rect('a', 100, 100, 100, 60), rect('b', 300, 100, 100, 60)], {
      selected: ['a', 'b'],
    });
    h.mgr.onPointerDown(250, 130, { button: 0, shiftKey: false });
    h.mgr.onPointerUp(250, 130);
    expect(h.selected()).toEqual([]);
  });

  it('the marquee selects live while dragging; Ctrl/Cmd requires full containment', () => {
    const h = harness([rect('a', 100, 100, 100, 60), rect('b', 300, 100, 100, 60)]);
    h.mgr.onPointerDown(50, 50, { button: 0, shiftKey: false });
    h.mgr.onPointerMove(150, 150);
    expect(h.selected()).toEqual(['a']); // touching a is enough
    h.mgr.onPointerMove(350, 200);
    expect(h.selected().sort()).toEqual(['a', 'b']);
    h.mgr.onModifiersChange({ shiftKey: false, ctrlKey: true });
    expect(h.selected()).toEqual(['a']); // b is only half inside
    h.mgr.onPointerUp(350, 200);
    expect(h.selected()).toEqual(['a']);
  });

  it('Shift-marquee adds to the selection', () => {
    const h = harness([rect('a', 100, 100, 100, 60), rect('b', 300, 100, 100, 60)], {
      selected: ['a'],
    });
    h.drag([280, 80], [320, 120], { shiftKey: true });
    expect(h.selected().sort()).toEqual(['a', 'b']);
  });

  it('a marquee only grabs a connector when it crosses the line itself', () => {
    const diagonal: LinearElement = {
      ...rect('arrow', 0, 0, 400, 400),
      type: 'arrow',
      points: [
        [0, 0],
        [400, 400],
      ],
      startBinding: null,
      endBinding: null,
      routingMode: 'straight',
      startArrowhead: 'none',
      endArrowhead: 'arrow',
    };
    const h = harness([diagonal]);
    // Inside the arrow's bounding box but far from the line
    h.drag([300, 20], [380, 90]);
    expect(h.selected()).toEqual([]);
    h.drag([150, 100], [250, 220]);
    expect(h.selected()).toEqual(['arrow']);
  });
});

describe('drawing', () => {
  it('Shift draws a square, Alt draws from the centre', () => {
    const h = harness([], { tool: 'rectangle' });
    h.drag([100, 100], [260, 180], { shiftKey: true });
    expect(h.all()[0]).toMatchObject({ x: 100, y: 100, width: 160, height: 160 });

    const g = harness([], { tool: 'rectangle' });
    g.drag([500, 300], [560, 340], { altKey: true });
    expect(g.all()[0]).toMatchObject({ x: 440, y: 260, width: 120, height: 80 });
  });

  it('the dragged corner snaps to other shapes', () => {
    const h = harness([rect('a', 300, 100, 100, 60)], { tool: 'rectangle' });
    h.drag([100, 300], [205 + 0, 103]);
    const drawn = h.all().find((e) => e.id !== 'a')!;
    // top (103) snapped to a's top (100); right edge free
    expect(drawn).toMatchObject({ x: 100, y: 100, width: 105, height: 200 });
  });

  it('Shift draws connectors in 15° steps', () => {
    const h = harness([], { tool: 'arrow' });
    h.drag([100, 100], [300, 110], { shiftKey: true });
    const arrow = h.all()[0] as LinearElement;
    expect(arrow.points[1][1]).toBe(0);
  });
});

describe('resizing', () => {
  // Bottom-right handle of a (100,100 200×100) sits at the padded corner (304, 204)
  it('Alt resizes from the centre', () => {
    const h = harness([rect('a', 100, 100, 200, 100)], { selected: ['a'] });
    h.drag([304, 204], [344, 224], { altKey: true });
    expect(h.el('a')).toMatchObject({ x: 60, y: 80, width: 280, height: 140 });
  });

  it('flips when dragged past the opposite edge', () => {
    const h = harness([rect('a', 100, 100, 200, 100)], { selected: ['a'] });
    h.drag([304, 204], [4, 54]);
    expect(h.el('a')).toMatchObject({ x: 0, y: 50, width: 100, height: 50 });
  });

  it('a shape can’t be made too small to hold its label: it stops at its height', () => {
    const box = { ...rect('a', 100, 100, 200, 100), boundElements: [{ id: 'l', type: 'text' }] };
    const label = {
      ...rect('l', 110, 110, 180, 80),
      type: 'text',
      text: 'Authentication Service handles login and tokens',
      fontSize: 20,
      fontFamily: 'sans-serif',
      lineHeight: 1.25,
      containerId: 'a',
    } as unknown as MavisElement;
    const h = harness([box, label], { selected: ['a'] });
    // Bottom-right handle dragged far up and in: the bottom stops where the label needs it
    h.drag([304, 204], [204, 110]);
    const a = h.el('a');
    expect(a.width).toBe(100);
    expect(a.y).toBe(100);
    expect(a.height).toBeGreaterThan(100);
    // From the top: the bottom stays put instead
    const g = harness([box, label], { selected: ['a'] });
    g.drag([304, 96], [304, 196]);
    const b = g.el('a');
    expect(b.y + b.height).toBe(200);
    expect(b.height).toBeGreaterThan(40);
  });

  it('a text box’s side handle sets where it wraps, keeping its size of type; a corner scales it', () => {
    const text = {
      ...rect('t', 100, 100, 240, 25),
      type: 'text',
      text: 'Authentication service handles login',
      fontSize: 20,
      fontFamily: 'sans-serif',
      lineHeight: 1.25,
      containerId: null,
      textAlign: 'left',
      verticalAlign: 'top',
    } as unknown as MavisElement;
    const h = harness([text], { selected: ['t'] });
    // Right-middle handle (at the padded edge) dragged in by 140
    h.drag([344, 112.5], [204, 112.5]);
    const t = h.el('t') as unknown as { width: number; height: number; fontSize: number; autoResize?: boolean };
    expect(t.fontSize).toBe(20);
    expect(t.width).toBe(100);
    expect(t.autoResize).toBe(false);
    expect(t.height).toBeGreaterThan(25);
    // A corner still scales the type
    const g = harness([text], { selected: ['t'] });
    g.drag([344, 129], [224, 117]);
    expect((g.el('t') as unknown as { fontSize: number }).fontSize).toBeLessThan(20);
  });

  it('the dragged edge snaps to other shapes', () => {
    const h = harness([rect('a', 100, 100, 200, 100), rect('b', 500, 400, 50, 50)], {
      selected: ['a'],
    });
    // Right edge would land at 503 → snaps to b's left (500)
    h.drag([304, 150], [507, 150]);
    expect(h.el('a').width).toBe(400);
  });
});

function arrow(id: string, from: [number, number], to: [number, number]): LinearElement {
  return {
    ...rect(id, from[0], from[1], to[0] - from[0], to[1] - from[1]),
    type: 'arrow',
    points: [
      [0, 0],
      [to[0] - from[0], to[1] - from[1]],
    ],
    startBinding: null,
    endBinding: null,
    routingMode: 'straight',
    startArrowhead: 'none',
    endArrowhead: 'arrow',
  };
}

/** One that add-next arrows aren't offered for: it shows connection dots. */
const picture = (...at: Parameters<typeof rect>) =>
  ({ ...rect(...at), type: 'image' }) as unknown as MavisElement;

describe('connection dots', () => {
  it('a click on a shape’s dot selects the shape; a drag from it draws a connector', () => {
    const h = harness([picture('a', 200, 200, 200, 100)]);
    // Hovering shows them just outside the outline of what add-next arrows
    // aren't for (an image): the top one is 14px above its middle
    h.mgr.onPointerMove(300, 250);
    h.mgr.onPointerMove(300, 186);
    h.mgr.onPointerDown(300, 186, { button: 0, shiftKey: false });
    h.mgr.onPointerMove(301, 187); // a wobble, not a drag
    h.mgr.onPointerUp(301, 187);
    expect(h.selected()).toEqual(['a']);
    expect(h.all()).toHaveLength(1);

    const g = harness([picture('a', 200, 200, 200, 100)]);
    g.mgr.onPointerMove(300, 186);
    g.drag([300, 186], [300, 60]);
    expect(g.all().map((e) => e.type)).toEqual(['image', 'arrow']);
  });

  it('grabbing a shape by the middle of its edge moves it (the dot is outside)', () => {
    const h = harness([rect('a', 200, 200, 200, 100)]);
    h.mgr.onPointerMove(300, 250);
    h.mgr.onPointerMove(300, 201);
    h.drag([300, 201], [300, 251]);
    expect(h.all()).toHaveLength(1);
    expect(h.el('a').y).toBe(250);
  });

  it('follow the shape when it’s dragged away, not left where it was', () => {
    const h = harness([picture('a', 200, 200, 200, 100)]);
    // Near its top edge: the dots show
    h.mgr.onPointerMove(300, 205);
    expect(h.mgr.getAnchorTarget()?.x).toBe(200);
    h.mgr.onPointerDown(300, 205, { button: 0, shiftKey: false });
    h.mgr.onPointerMove(400, 305);
    // None while it moves
    expect(h.mgr.getAnchorTarget()).toBeNull();
    h.mgr.onPointerMove(500, 405);
    h.mgr.onPointerUp(500, 405);
    // Selected now: its handles, not dots, and none left where it was
    expect(h.mgr.getAnchorTarget()).toBeNull();
    // Let go of and hovered again: on the shape where it is now
    h.callbacks.clearSelection();
    h.mgr.onPointerMove(500, 405);
    expect(h.mgr.getAnchorTarget()).toMatchObject({ id: 'a', x: 400, y: 400 });
  });

  it('answer at the same distance on screen at any zoom', () => {
    const h = harness([rect('a', 200, 200, 200, 100)]);
    h.callbacks.getViewport().setViewport({ scrollX: 0, scrollY: 0, zoom: 4 });
    // 30 screen px (7.5 canvas units) below the top dot: on the shape, not the dot
    h.mgr.onPointerMove(1200, 830);
    h.drag([1200, 830], [1200, 1030]);
    expect(h.all()).toHaveLength(1);
    expect(h.el('a').y).toBe(250);
  });
});

describe('deep select', () => {
  it('Ctrl/Cmd+click picks one shape inside a group, even straight after a click', () => {
    const a = { ...rect('a', 100, 100, 100, 60), groupIds: ['g'] };
    const b = { ...rect('b', 300, 100, 100, 60), groupIds: ['g'] };
    const h = harness([a, b]);
    h.mgr.onPointerDown(150, 130, { button: 0, shiftKey: false });
    h.mgr.onPointerUp(150, 130);
    expect(h.selected().sort()).toEqual(['a', 'b']);
    // Within the double-click window, at the same spot: still a pick, not a double-click
    h.mgr.onPointerDown(150, 130, { button: 0, shiftKey: false, ctrlKey: true });
    h.mgr.onPointerUp(150, 130);
    expect(h.selected()).toEqual(['a']);
    expect(h.callbacks.startTextEditing).not.toHaveBeenCalled();
  });
});

describe('connector points snap', () => {
  it('an arrow’s loose end lines up with a shape’s centre and shows a guide', () => {
    const h = harness([rect('a', 100, 100, 100, 60), arrow('arr', [300, 300], [500, 300])], {
      selected: ['arr'],
    });
    h.mgr.onPointerDown(500, 300, { button: 0, shiftKey: false });
    h.mgr.onPointerMove(500, 200);
    h.mgr.onPointerMove(500, 133);
    const end = (h.el('arr') as LinearElement).points[1];
    expect(300 + end[1]).toBe(130);
    expect(h.mgr.getSmartGuides().some((g) => g.kind === 'align' && g.axis === 'y')).toBe(true);
    h.mgr.onPointerUp(500, 133);
  });

  it('Ctrl/Cmd leaves the end where the pointer is', () => {
    const h = harness([rect('a', 100, 100, 100, 60), arrow('arr', [300, 300], [500, 300])], {
      selected: ['arr'],
    });
    h.drag([500, 300], [500, 133], { ctrlKey: true });
    const end = (h.el('arr') as LinearElement).points[1];
    expect(300 + end[1]).toBe(133);
  });
});

describe('handles on something small', () => {
  it('side handles go where they’d crowd the corners; a tiny shape keeps one corner', () => {
    expect(shownResizeHandles({ x: 0, y: 0, width: 200, height: 100 })).toHaveLength(8);
    // A line of text: its side handles stay (they set where it wraps)
    expect(shownResizeHandles({ x: 0, y: 0, width: 240, height: 25 })).toContain('middle-right');
    // Short: no top and bottom middles; narrow: no side middles
    const flat = shownResizeHandles({ x: 0, y: 0, width: 200, height: 12 });
    expect(flat).not.toContain('middle-left');
    expect(flat).toContain('top-center');
    expect(shownResizeHandles({ x: 0, y: 0, width: 12, height: 12 })).toEqual(['bottom-right']);
    // At 400% it isn't small any more
    expect(shownResizeHandles({ x: 0, y: 0, width: 12, height: 12 }, 4)).toHaveLength(8);
  });
});

describe('resizing several labelled shapes together', () => {
  it('scales their labels’ type with them; Escape puts it back', () => {
    const label = (id: string, container: string) =>
      ({
        ...rect(id, 0, 0, 80, 20),
        type: 'text',
        text: 'API',
        fontSize: 20,
        fontFamily: 'sans-serif',
        lineHeight: 1.25,
        containerId: container,
      }) as unknown as MavisElement;
    const a = { ...rect('a', 100, 100, 100, 60), boundElements: [{ id: 'la', type: 'text' }] };
    const b = { ...rect('b', 300, 100, 100, 60), boundElements: [{ id: 'lb', type: 'text' }] };
    const h = harness([a, b, label('la', 'a'), label('lb', 'b')], { selected: ['a', 'b'] });
    // The frame is (100,100)–(400,160); its bottom-right handle, dragged to double it
    h.drag([404, 164], [704, 224], { shiftKey: true });
    expect((h.el('la') as unknown as { fontSize: number }).fontSize).toBe(40);
    expect((h.el('lb') as unknown as { fontSize: number }).fontSize).toBe(40);

    const g = harness([a, b, label('la', 'a'), label('lb', 'b')], { selected: ['a', 'b'] });
    g.mgr.onPointerDown(404, 164, { button: 0, shiftKey: true });
    g.mgr.onPointerMove(704, 224, { shiftKey: true });
    expect((g.el('la') as unknown as { fontSize: number }).fontSize).toBe(40);
    g.mgr.cancelGesture();
    expect((g.el('la') as unknown as { fontSize: number }).fontSize).toBe(20);
  });
});

describe('resizing a selection with a turned shape', () => {
  it('scales uniformly, so the turned shape isn’t sheared', () => {
    const turned = { ...rect('a', 200, 200, 200, 100), angle: Math.PI / 2 };
    const h = harness([turned, rect('b', 500, 200, 100, 60)], { selected: ['a', 'b'] });
    // The frame is (250,150)–(600,350); its bottom-right handle is at the padded corner
    h.drag([604, 354], [804, 374]);
    const b = h.el('b');
    expect(b.width / b.height).toBeCloseTo(100 / 60, 5);
    expect(b.width).toBeGreaterThan(100);
    expect(h.el('a').width / h.el('a').height).toBeCloseTo(2, 5);
  });
});

describe('connectors attach where people expect', () => {
  it('an arrow drawn from inside one box to inside another attaches to both, highlighting the target on the way', () => {
    const h = harness([rect('a', 100, 100, 160, 80), rect('b', 400, 100, 160, 80)], {
      tool: 'arrow',
    });
    h.mgr.onPointerDown(180, 140, { button: 0, shiftKey: false });
    h.mgr.onPointerMove(300, 140);
    expect(h.mgr.getSnapTarget()).toBeNull();
    h.mgr.onPointerMove(480, 140);
    expect(h.mgr.getSnapTarget()?.element.id).toBe('b');
    h.mgr.onPointerUp(480, 140);
    const arrow = h.all().find((e) => e.type === 'arrow')!;
    expect(h.callbacks.bindArrow).toHaveBeenCalledWith(arrow.id, 'end', 'b', 0);
    expect(h.callbacks.bindArrow).toHaveBeenCalledWith(arrow.id, 'start', 'a', 0);
    expect(h.mgr.getSnapTarget()).toBeNull();
  });

  it('attaches just outside a shape at the same distance on screen at any zoom', () => {
    // Big enough on screen that the pointer is well away from its side's dot
    const h = harness([rect('b', 400, 100, 400, 400)], { tool: 'arrow' });
    h.callbacks.getViewport().setViewport({ scrollX: 0, scrollY: 0, zoom: 0.25 });
    // 12 screen px left of b's left edge (48 canvas units), away from its
    // connection dot: still attaches, to the outline level with the pointer
    h.drag([0, 28], [400 * 0.25 - 12, 28]);
    expect(h.callbacks.bindArrow).toHaveBeenCalledWith(
      expect.any(String),
      'end',
      'b',
      0,
      [0, 0.03],
    );
  });

  it('shows a shape’s arrows when hovering anywhere over it, not only near its edge', () => {
    const h = harness([rect('big', 100, 100, 400, 300)]);
    // The middle of a big box: 150 px from every edge
    h.mgr.onPointerMove(300, 250, { shiftKey: false });
    expect(h.mgr.getQuickAddTarget()?.id).toBe('big');
    // Far off it: nothing
    h.mgr.onPointerMove(900, 900, { shiftKey: false });
    expect(h.mgr.getQuickAddTarget()).toBeNull();
  });

  it('a shape selected on its own keeps its arrows, several selected don’t', () => {
    const boxes = [rect('a', 100, 100, 160, 80), rect('b', 400, 100, 160, 80)];
    const one = harness(boxes, { selected: ['a'] });
    one.mgr.onPointerMove(180, 140, { shiftKey: false });
    expect(one.mgr.getQuickAddTarget()?.id).toBe('a');
    // One thing on each side to grab: no dots under the arrows
    expect(one.mgr.getAnchorTarget()).toBeNull();
    const both = harness(boxes, { selected: ['a', 'b'] });
    both.mgr.onPointerMove(180, 140, { shiftKey: false });
    expect(both.mgr.getQuickAddTarget()).toBeNull();
  });

  it('the arrow tool shows where a connector would start before it’s pressed', () => {
    const h = harness([rect('a', 100, 100, 160, 80)], { tool: 'arrow' });
    // Just off its right side, a quarter down: that spot on the outline
    h.mgr.onPointerMove(268, 120, { shiftKey: false });
    expect(h.mgr.getSnapTarget()).toMatchObject({ element: { id: 'a' }, pin: { x: 260, y: 120 } });
    // Well inside: the shape as a whole
    h.mgr.onPointerMove(180, 140, { shiftKey: false });
    expect(h.mgr.getSnapTarget()).toMatchObject({ element: { id: 'a' }, pin: null });
    h.mgr.onPointerMove(500, 500, { shiftKey: false });
    expect(h.mgr.getSnapTarget()).toBeNull();
  });

  it('the selection steps aside while something new is drawn, and shows sizes as they change', () => {
    const h = harness([rect('a', 100, 100, 160, 80)], { selected: ['a'], tool: 'rectangle' });
    expect(h.mgr.getSelectionLook()).toEqual({ outline: true, handles: true, measure: null });
    h.mgr.onPointerDown(400, 100, { button: 0, shiftKey: false });
    h.mgr.onPointerMove(520, 160, { shiftKey: false });
    expect(h.mgr.getSelectionLook()).toEqual({
      outline: false,
      handles: false,
      measure: '120 × 60',
    });
  });

  it('pulls a dragged end onto a shape from a wide reach, before letting go (Miro)', () => {
    const h = harness([rect('b', 400, 100, 160, 160)], { tool: 'arrow' });
    h.mgr.onPointerDown(100, 140, { button: 0, shiftKey: false });
    h.mgr.onPointerMove(250, 140, { shiftKey: false });
    // 30 px short of b, away from its side dot: drawn touching b already,
    // where it will stay (on the outline, level with the pointer)
    h.mgr.onPointerMove(370, 140, { shiftKey: false });
    const drawing = h.mgr.getCreatingElement() as LinearElement;
    const end = drawing.points[drawing.points.length - 1];
    expect(drawing.x + end[0]).toBeCloseTo(400);
    expect(drawing.y + end[1]).toBeCloseTo(140);
    h.mgr.onPointerUp(370, 140);
    expect(h.callbacks.bindArrow).toHaveBeenCalledWith(
      expect.any(String),
      'end',
      'b',
      0,
      [0, 0.25],
    );
  });

  it('snaps onto a side dot it comes near, and stays loose with Ctrl/Cmd held', () => {
    const h = harness([rect('b', 400, 100, 160, 160)], { tool: 'arrow' });
    // Near the middle of b's left side (its dot): fixed to that side
    h.drag([100, 170], [385, 186]);
    expect(h.callbacks.bindArrow).toHaveBeenCalledWith(expect.any(String), 'end', 'b', 0, [0, 0.5]);

    const free = harness([rect('b', 400, 100, 160, 160)], { tool: 'arrow' });
    free.drag([100, 140], [380, 140], { ctrlKey: true });
    expect(free.callbacks.bindArrow).not.toHaveBeenCalled();
  });

  it('lets an end go free beyond the reach', () => {
    const h = harness([rect('b', 400, 100, 160, 160)], { tool: 'arrow' });
    h.drag([100, 140], [350, 140]);
    expect(h.callbacks.bindArrow).not.toHaveBeenCalled();
  });

  it('a click on an elbow connector’s segment changes nothing (only a drag reshapes it)', () => {
    const elbow = {
      ...arrow('e', [100, 100], [400, 300]),
      routingMode: 'elbow',
    } as LinearElement;
    const h = harness([elbow], { selected: ['e'] });
    // The middle (vertical) segment of the auto route
    h.mgr.onPointerDown(250, 200, { button: 0, shiftKey: false });
    h.mgr.onPointerUp(250, 200);
    expect((h.el('e') as LinearElement).elbowManualRoute).toBeFalsy();
    expect((h.el('e') as LinearElement).points).toHaveLength(2);
    expect(h.callbacks.pushHistory).not.toHaveBeenCalled();
  });

  it('a connector joined at both ends, dragged on its own, bends there and stays attached', () => {
    const bound = {
      ...arrow('c', [200, 130], [400, 130]),
      startBinding: { elementId: 'a', gap: 0 },
      endBinding: { elementId: 'b', gap: 0 },
    } as LinearElement;
    for (const selected of [['c'], []]) {
      const h = harness([rect('a', 100, 100, 100, 60), rect('b', 400, 100, 100, 60), bound], {
        selected,
      });
      // Off the midpoint handle, selected or not
      h.drag([250, 130], [250, 280]);
      expect(h.callbacks.unbindArrow).not.toHaveBeenCalled();
      const c = h.el('c') as LinearElement;
      expect(c.points).toHaveLength(3);
      expect([c.x + c.points[1][0], c.y + c.points[1][1]]).toEqual([250, 280]);
      // Both ends where they were
      expect(c.points[0]).toEqual([0, 0]);
      expect(c.points[2]).toEqual([200, 0]);
      expect(h.callbacks.pushHistory).toHaveBeenCalled();
      // Its first bend makes it a curve through the bend (Excalidraw)
      expect(c.routingMode).toBe('curved');
    }
  });

  it('one already bent and set to Straight keeps its corners when bent again', () => {
    const cornered = {
      ...arrow('c', [200, 130], [400, 130]),
      points: [
        [0, 0],
        [50, 100],
        [200, 0],
      ],
      startBinding: { elementId: 'a', gap: 0 },
      endBinding: { elementId: 'b', gap: 0 },
    } as LinearElement;
    const h = harness([rect('a', 100, 100, 100, 60), rect('b', 400, 100, 100, 60), cornered], {
      selected: ['c'],
    });
    // On its second leg, from (250, 230) to (400, 130)
    h.drag([325, 180], [325, 300]);
    const c = h.el('c') as LinearElement;
    expect(c.points).toHaveLength(4);
    expect(c.routingMode).toBe('straight');
  });

  it('a click on a connector’s line changes nothing', () => {
    const bound = {
      ...arrow('c', [200, 130], [400, 130]),
      startBinding: { elementId: 'a', gap: 0 },
      endBinding: { elementId: 'b', gap: 0 },
    } as LinearElement;
    const h = harness([rect('a', 100, 100, 100, 60), rect('b', 400, 100, 100, 60), bound]);
    h.drag([250, 130], [251, 131]);
    expect((h.el('c') as LinearElement).points).toHaveLength(2);
    expect(h.selected()).toEqual(['c']);
    expect(h.callbacks.pushHistory).not.toHaveBeenCalled();
  });

  it('a connector joined at one end only, dragged on its own, comes away and moves', () => {
    const bound = {
      ...arrow('c', [200, 130], [400, 130]),
      startBinding: { elementId: 'a', gap: 0 },
    } as LinearElement;
    const h = harness([rect('a', 100, 100, 100, 60), bound], { selected: ['c'] });
    h.drag([250, 130], [250, 280]);
    expect(h.callbacks.unbindArrow).toHaveBeenCalledWith('c', 'start', false);
  });

  /** Two boxes with 200 between them, an arrow across with its label in the middle. */
  const labelled = (more: Partial<LinearElement> = {}, options = {}) => {
    const bound = {
      ...arrow('c', [200, 130], [400, 130]),
      startBinding: { elementId: 'a', gap: 0 },
      endBinding: { elementId: 'b', gap: 0 },
      boundElements: [{ id: 'lbl', type: 'text' }],
      ...more,
    } as LinearElement;
    const label = {
      ...rect('lbl', 280, 120, 40, 20),
      type: 'text',
      text: 'HTTP',
      containerId: 'c',
    } as unknown as MavisElement;
    const boxes = [rect('a', 100, 100, 100, 60), rect('b', 400, 100, 100, 60)];
    return harness([...boxes, bound, label], options);
  };

  it('a connector’s label slides along it when dragged, keeping it attached', () => {
    const h = labelled();
    // Pressed on the label (drawn halfway along), dragged well off the line
    h.drag([300, 130], [350, 200]);
    expect(h.callbacks.unbindArrow).not.toHaveBeenCalled();
    const c = h.el('c') as LinearElement;
    expect(c.points).toEqual([
      [0, 0],
      [200, 0],
    ]);
    // Three quarters of the way along: across from where it was let go
    expect(c.labelPosition).toBeCloseTo(0.75);
    // …and as far off it as that was
    expect(c.labelOffset).toEqual([0, 70]);
  });

  it('a label dragged off its line keeps to right beside it, and goes back on it', () => {
    const offsetAt = (y: number, from: Partial<LinearElement> = {}) => {
      const h = labelled(from);
      const [, dy] = from.labelOffset ?? [0, 0];
      h.drag([300, 130 + dy], [300, y]);
      return (h.el('c') as LinearElement).labelOffset;
    };
    // Its foot 5 above the line: where it goes from a little nearer or further
    expect(offsetAt(112)).toEqual([0, -15]);
    expect(offsetAt(117)).toEqual([0, -15]);
    expect(offsetAt(90)).toEqual([0, -40]);
    // All but on the line is on it
    expect(offsetAt(139)).toBeUndefined();
    expect(offsetAt(133, { labelOffset: [0, -40] })).toBeUndefined();
  });

  it('…goes from where it was grabbed, and back there on Escape', () => {
    const h = labelled({ labelOffset: [0, -40] });
    // Pressed on a corner of it: it doesn't jump to the pointer
    h.mgr.onPointerDown(315, 97, { button: 0, shiftKey: false });
    h.mgr.onPointerMove(315, 87);
    h.mgr.onPointerMove(315, 77);
    expect((h.el('c') as LinearElement).labelOffset).toEqual([0, -60]);
    h.mgr.cancelGesture();
    expect(h.el('c')).toMatchObject({ labelOffset: [0, -40], labelPosition: undefined });
  });

  it('…and keeps its share of the way off it when resized with its shapes', () => {
    const h = labelled({ labelOffset: [0, -40] }, { selected: ['a', 'b', 'c'] });
    h.drag([504, 164], [904, 224]);
    const { labelOffset, points } = h.el('c') as LinearElement;
    expect(points[1][0]).toBeGreaterThan(300);
    expect(labelOffset![1]).toBeLessThan(-70);
  });

  it('dragged with one of its shapes, a connector stays attached and stretches', () => {
    const bound = {
      ...arrow('c', [200, 130], [400, 130]),
      startBinding: { elementId: 'a', gap: 0 },
      endBinding: { elementId: 'b', gap: 0 },
    } as LinearElement;
    const h = harness([rect('a', 100, 100, 100, 60), rect('b', 400, 100, 100, 60), bound], {
      selected: ['a', 'c'],
    });
    h.drag([150, 130], [150, 280]);
    expect(h.callbacks.unbindArrow).not.toHaveBeenCalled();
  });
});

describe('hitting thin lines', () => {
  it('answers at the same distance on screen whatever the zoom', () => {
    const line = arrow('l', [100, 100], [500, 100]);
    const h = harness([line]);
    const viewport = h.callbacks.getViewport();
    // At 25%: 4 screen px off the line (16 canvas units) is still on it
    viewport.setViewport({ scrollX: 0, scrollY: 0, zoom: 0.25 });
    h.mgr.onPointerDown(75, 25 + 4, { button: 0, shiftKey: false });
    h.mgr.onPointerUp(75, 29);
    expect(h.selected()).toEqual(['l']);
    // At 400%: 12 screen px off (3 canvas units) is... still near; 30 px off isn't
    const g = harness([line]);
    g.callbacks.getViewport().setViewport({ scrollX: 0, scrollY: 0, zoom: 4 });
    g.mgr.onPointerDown(1200, 400 + 30, { button: 0, shiftKey: false });
    g.mgr.onPointerUp(1200, 430);
    expect(g.selected()).toEqual([]);
  });
});

describe('starting to type', () => {
  const dblclick = (h: ReturnType<typeof harness>, x: number, y: number) => {
    for (let i = 0; i < 2; i++) {
      h.mgr.onPointerDown(x, y, { button: 0, shiftKey: false });
      h.mgr.onPointerUp(x, y);
    }
  };

  it('a double-click on empty canvas starts text there', () => {
    const h = harness([rect('a', 100, 100, 100, 60)]);
    dblclick(h, 400, 300);
    expect(h.callbacks.createElement).toHaveBeenCalledWith('text', 'd1', 400, 300, 200, 30);
    // Its line's middle where the pointer is
    expect(h.callbacks.startTextEditing).toHaveBeenCalledWith(
      expect.objectContaining({ x: 400, y: 300 - 12.5 }),
      true,
    );
  });

  it('two single clicks in different places don’t', () => {
    const h = harness([]);
    h.mgr.onPointerDown(400, 300, { button: 0, shiftKey: false });
    h.mgr.onPointerUp(400, 300);
    h.mgr.onPointerDown(450, 300, { button: 0, shiftKey: false });
    h.mgr.onPointerUp(450, 300);
    expect(h.all()).toHaveLength(0);
  });

  it('the Text tool on a shape edits its label, keeping the shape selected', () => {
    const h = harness([rect('a', 100, 100, 100, 60)], { tool: 'text' });
    h.mgr.onPointerDown(150, 130, { button: 0, shiftKey: false });
    h.mgr.onPointerUp(150, 130);
    expect(h.all()).toHaveLength(1);
    expect(h.callbacks.startTextEditing).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }), true);
    expect(h.selected()).toEqual(['a']);
  });

  it('a double-click on a shape edits its label with the shape selected, not the label', () => {
    const shape = { ...rect('a', 100, 100, 100, 60), boundElements: [{ id: 'l', type: 'text' }] };
    const label = { ...rect('l', 110, 110, 80, 40), type: 'text', containerId: 'a', text: 'API' };
    const h = harness([shape, label as unknown as MavisElement]);
    dblclick(h, 150, 130);
    expect(h.callbacks.startTextEditing).toHaveBeenCalledWith(expect.objectContaining({ id: 'l' }), false);
    expect(h.selected()).toEqual(['a']);
  });

  it('a double-click on an elbow connector edits its label', () => {
    const elbow = { ...arrow('e', [100, 100], [400, 300]), routingMode: 'elbow' } as LinearElement;
    const h = harness([elbow], { selected: ['e'] });
    dblclick(h, 250, 200);
    expect(h.callbacks.startTextEditing).toHaveBeenCalledWith(expect.objectContaining({ id: 'e' }), false);
  });
});

describe('drawing a connector point by point', () => {
  const click = (h: ReturnType<typeof harness>, x: number, y: number) => {
    h.mgr.onPointerMove(x, y);
    h.mgr.onPointerDown(x, y, { button: 0, shiftKey: false });
    h.mgr.onPointerUp(x, y);
  };
  const connectors = (h: ReturnType<typeof harness>) =>
    h.all().filter((e) => e.type === 'arrow') as LinearElement[];

  it('click, click, click, then a click on the last point: one connector with those points', () => {
    const h = harness([], { tool: 'arrow' });
    click(h, 100, 100);
    expect(h.mgr.isGestureActive()).toBe(true);
    h.mgr.onPointerMove(250, 120);
    // The point follows the pointer while drawing
    expect((h.mgr.getCreatingElement() as LinearElement).points.at(-1)).toEqual([150, 20]);
    click(h, 300, 100);
    click(h, 300, 250);
    click(h, 302, 251); // on the last point: done
    const [arrow] = connectors(h);
    expect(arrow.points).toEqual([
      [0, 0],
      [200, 0],
      [200, 150],
    ]);
    expect(h.mgr.isGestureActive()).toBe(false);
    expect(h.selected()).toEqual([arrow.id]);
  });

  it('Enter or Escape ends it with the points clicked so far; one point is nothing', () => {
    const h = harness([], { tool: 'line' });
    click(h, 100, 100);
    click(h, 200, 100);
    h.mgr.onPointerMove(400, 400);
    expect(h.mgr.finishPolyline()).toBe(true);
    const [line] = h.all().filter((e) => e.type === 'line') as LinearElement[];
    expect(line.points).toEqual([
      [0, 0],
      [100, 0],
    ]);

    const h2 = harness([], { tool: 'arrow' });
    click(h2, 100, 100);
    h2.mgr.onPointerMove(300, 300);
    h2.mgr.cancelGesture();
    expect(connectors(h2)).toHaveLength(0);
    expect(h2.mgr.isGestureActive()).toBe(false);
  });

  it('attaches its ends to the shapes they land on, and the closing double-click starts no text', () => {
    const h = harness([rect('a', 0, 0, 100, 100), rect('b', 400, 0, 100, 100)], { tool: 'arrow' });
    click(h, 50, 50);
    click(h, 250, 200);
    click(h, 450, 50);
    click(h, 450, 50);
    h.mgr.onDoubleClick(450, 50);
    const [arrow] = connectors(h);
    expect(arrow.points).toHaveLength(3);
    expect(h.callbacks.bindArrow).toHaveBeenCalledWith(arrow.id, 'start', 'a', expect.any(Number));
    expect(h.callbacks.bindArrow).toHaveBeenCalledWith(arrow.id, 'end', 'b', expect.any(Number));
    expect(h.callbacks.startTextEditing).not.toHaveBeenCalled();
  });

  it('a drag still draws a straight connector at once', () => {
    const h = harness([], { tool: 'arrow' });
    h.drag([100, 100], [300, 180]);
    expect(connectors(h)).toHaveLength(1);
    expect(h.mgr.isGestureActive()).toBe(false);
  });
});

describe('connection dots fix the side', () => {
  it('dragged from one shape’s right dot onto another’s top dot: both ends keep those sides', () => {
    const h = harness([rect('a', 100, 100, 100, 60), rect('b', 400, 300, 100, 60)]);
    // Hover by A's right side: its dots show (they sit 14 px outside the outline)
    h.mgr.onPointerMove(205, 130);
    h.mgr.onPointerDown(214, 130, { button: 0, shiftKey: false });
    for (const [x, y] of [
      [260, 200],
      [400, 280],
      [450, 286],
    ]) {
      h.mgr.onPointerMove(x, y);
    }
    // Over B's top dot, it's lit
    expect(h.mgr.getHoveredAnchor()).toBe('top');
    h.mgr.onPointerUp(450, 286);
    const arrowId = h.all().find((e) => e.type === 'arrow')!.id;
    expect(h.callbacks.bindArrow).toHaveBeenCalledWith(arrowId, 'start', 'a', 0, [1, 0.5]);
    expect(h.callbacks.bindArrow).toHaveBeenCalledWith(arrowId, 'end', 'b', 0, [0.5, 0]);
  });

  it('dropped inside a shape (not on a dot): the end slides to face the other end', () => {
    const h = harness([rect('b', 400, 100, 160, 80)], { tool: 'arrow' });
    h.drag([100, 140], [480, 140]);
    expect(h.callbacks.bindArrow).toHaveBeenCalledWith(expect.any(String), 'end', 'b', 0);
  });
});

describe('pressing the end of a selected connector', () => {
  const joined = () => ({
    ...arrow('c', [200, 130], [240, 130]),
    startBinding: { elementId: 'a', focus: 0, gap: 0 },
    endBinding: { elementId: 'b', focus: 0, gap: 0 },
  });
  const boxes = [rect('a', 100, 100, 100, 60), rect('b', 240, 100, 100, 60)];
  const press = (h: ReturnType<typeof harness>, x: number, y: number) => {
    h.mgr.onPointerDown(x, y, { button: 0, shiftKey: false });
    h.mgr.onPointerUp(x, y);
  };

  it('a click leaves it joined, and adds nothing to undo', () => {
    const h = harness([...boxes, joined()], { selected: ['c'] });
    press(h, 239, 130);
    expect(h.callbacks.unbindArrow).not.toHaveBeenCalled();
    expect(h.callbacks.pushHistory).not.toHaveBeenCalled();
  });

  it('a double-click writes its label: a short one is all ends', () => {
    const h = harness([...boxes, joined()], { selected: ['c'] });
    press(h, 239, 130);
    press(h, 239, 130);
    expect(h.callbacks.startTextEditing).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'c' }),
      false,
    );
    expect(h.callbacks.unbindArrow).not.toHaveBeenCalled();
  });

  it('a drag takes it off', () => {
    const h = harness([...boxes, joined()], { selected: ['c'] });
    h.drag([239, 130], [300, 400]);
    expect(h.callbacks.unbindArrow).toHaveBeenCalledWith('c', 'end');
  });
});

describe('a finger', () => {
  const touch = { button: 0, shiftKey: false, pointerType: 'touch' };
  const two = () => [rect('a', 100, 100, 100, 60), rect('b', 300, 100, 100, 60)];
  const view = (h: ReturnType<typeof harness>) => h.callbacks.getViewport().getViewport();
  const tap = (h: ReturnType<typeof harness>, x: number, y: number) => {
    h.mgr.onPointerDown(x, y, touch);
    h.mgr.onPointerUp(x, y);
  };
  const swipe = (h: ReturnType<typeof harness>, x: number, y: number, dx: number, dy: number) => {
    h.mgr.onPointerDown(x, y, touch);
    for (let i = 1; i <= 5; i++) h.mgr.onPointerMove(x + (dx * i) / 5, y + (dy * i) / 5);
    h.mgr.onPointerUp(x + dx, y + dy);
  };
  /** Put down and not moved for long enough to take hold. */
  const hold = (h: ReturnType<typeof harness>, x: number, y: number) => {
    h.mgr.onPointerDown(x, y, touch);
    vi.advanceTimersByTime(500);
  };
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('moves the view, over a shape or not, and what’s selected stays so', () => {
    const h = harness(two(), { selected: ['b'] });
    swipe(h, 150, 130, -80, 40);
    swipe(h, 250, 400, -80, 40);
    expect(h.el('a')).toMatchObject({ x: 100, y: 100 });
    expect(h.selected()).toEqual(['b']);
    // (All but the first few pixels, which might have been a tap)
    expect(view(h).scrollX).toBeLessThan(-100);
    expect(view(h).scrollY).toBeGreaterThan(50);
    expect(h.callbacks.pushHistory).not.toHaveBeenCalled();
  });

  it('selects with a tap, and then moves what it selected', () => {
    const h = harness(two());
    tap(h, 150, 130);
    expect(h.selected()).toEqual(['a']);
    swipe(h, 150, 130, 40, 100);
    expect(h.el('a')).toMatchObject({ x: 140, y: 200 });
    expect(view(h)).toMatchObject({ scrollX: 0, scrollY: 0 });
    tap(h, 600, 600);
    expect(h.selected()).toEqual([]);
  });

  it('takes hold of a shape by staying on it, and moves it from there', () => {
    const h = harness(two());
    hold(h, 150, 130);
    expect(h.selected()).toEqual(['a']);
    h.mgr.onPointerMove(170, 230);
    h.mgr.onPointerUp(170, 230);
    expect(h.el('a')).toMatchObject({ x: 120, y: 200 });
    expect(h.mgr.consumeContextMenuRequest()).toBe(false);
  });

  it('asks for the menu when it’s held and let go, on a selected shape too', () => {
    const h = harness(two());
    for (let i = 0; i < 2; i++) {
      hold(h, 150, 130);
      h.mgr.onPointerUp(151, 131);
      expect(h.mgr.consumeContextMenuRequest()).toBe(true);
      expect(h.selected()).toEqual(['a']);
    }
    expect(h.callbacks.startTextEditing).not.toHaveBeenCalled();
  });

  it('selects an area, held where there’s nothing', () => {
    const h = harness(two());
    hold(h, 80, 80);
    h.mgr.onPointerMove(420, 200);
    h.mgr.onPointerUp(420, 200);
    expect(h.selected()).toEqual(['a', 'b']);
    expect(view(h).scrollX).toBe(0);
  });

  it('writes in a shape with two taps, which land further apart than two clicks', () => {
    const h = harness(two());
    tap(h, 140, 120);
    tap(h, 158, 134);
    expect(h.callbacks.startTextEditing).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(500);
    expect(h.mgr.consumeContextMenuRequest()).toBe(false);
  });

  it('picks up a thin line it’s only near', () => {
    const line = {
      ...rect('l', 100, 300, 200, 0),
      type: 'arrow',
      points: [
        [0, 0],
        [200, 0],
      ],
      routingMode: 'straight',
    } as unknown as MavisElement;
    const h = harness([line]);
    tap(h, 200, 312);
    expect(h.selected()).toEqual(['l']);
    h.callbacks.clearSelection();
    h.mgr.onPointerDown(200, 312, { ...touch, pointerType: 'mouse' });
    expect(h.selected()).toEqual([]);
  });

  it('changes nothing when a second one comes down: that’s a pinch', () => {
    const h = harness(two());
    h.mgr.onPointerDown(150, 130, touch);
    h.mgr.cancelGesture();
    vi.advanceTimersByTime(500);
    expect(h.selected()).toEqual([]);
    // One lifted: the other goes on moving the view
    h.mgr.panOn(150, 130);
    h.mgr.onPointerMove(180, 130);
    h.mgr.onPointerUp(180, 130);
    expect(view(h).scrollX).toBe(30);
    expect(h.el('a').x).toBe(100);
  });
});
