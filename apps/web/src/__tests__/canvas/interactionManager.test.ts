import { describe, it, expect, vi, beforeEach } from 'vitest';
import { WheelInterpreter } from '../../components/canvas/wheel';
import { InteractionManager, type InteractionCallbacks } from '../../components/canvas/InteractionManager';
import { ViewportManager } from '../../components/canvas/ViewportManager';
import type { RectangleElement } from '@mavisdraw/types';

function makeRect(
  id: string,
  x: number,
  y: number,
  w: number,
  h: number,
): RectangleElement {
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
    renderMode: 'sketchy',
    layerId: 'default',
    groupIds: [],
    isLocked: false,
    isDeleted: false,
    boundElements: [],
    version: 1,
    updatedAt: Date.now(),
    roundness: 0,
  };
}

function createMockCallbacks(overrides?: Partial<InteractionCallbacks>): InteractionCallbacks {
  const viewport = new ViewportManager();
  let activeTool: string = 'select';

  return {
    getElements: () => [],
    getActiveTool: () => activeTool as any,
    getSelectedIds: () => new Set<string>(),
    getViewport: () => viewport,

    select: vi.fn(),
    selectMultiple: vi.fn(),
    addToSelection: vi.fn(),
    clearSelection: vi.fn(),
    selectElementsInBox: vi.fn(),
    setHovered: vi.fn(),

    startSelectionBox: vi.fn(),
    updateSelectionBox: vi.fn(),
    endSelectionBox: vi.fn(),

    createElement: vi.fn((type, diagramId, x, y, w, h) =>
      makeRect(`new-${type}`, x, y, w, h),
    ),
    addElement: vi.fn(),
    updateElement: vi.fn(),
    updateElementSilent: vi.fn(),
    updateElementsSilent: vi.fn(),
    deleteSelectedElements: vi.fn(),
    pushHistory: vi.fn(),

    bindArrow: vi.fn(),
    unbindArrow: vi.fn(),
    moveElementWithBindings: vi.fn(),

    startTextEditing: vi.fn(),

    resetToSelect: vi.fn(() => {
      activeTool = 'select';
    }),
    isToolLocked: () => false,

    invalidateStatic: vi.fn(),
    ...overrides,
  };
}

describe('InteractionManager', () => {
  describe('creatingElement lifecycle', () => {
    let mgr: InteractionManager;
    let callbacks: InteractionCallbacks;

    beforeEach(() => {
      callbacks = createMockCallbacks({
        getActiveTool: () => 'rectangle' as any,
      });
      mgr = new InteractionManager(callbacks, 'd1');
    });

    it('creatingElement is null before interaction', () => {
      expect(mgr.getCreatingElement()).toBeNull();
    });

    it('creatingElement is populated during drag', () => {
      mgr.onPointerDown(100, 100, { button: 0, shiftKey: false });
      expect(mgr.getMode()).toBe('creating');

      mgr.onPointerMove(200, 200);
      const el = mgr.getCreatingElement();
      expect(el).not.toBeNull();
      expect(el!.type).toBe('rectangle');
      expect(el!.width).toBeGreaterThan(0);
      expect(el!.height).toBeGreaterThan(0);
    });

    it('creatingElement grows as mouse moves further', () => {
      mgr.onPointerDown(100, 100, { button: 0, shiftKey: false });

      mgr.onPointerMove(150, 150);
      const first = mgr.getCreatingElement();
      const firstArea = first!.width * first!.height;

      mgr.onPointerMove(250, 250);
      const second = mgr.getCreatingElement();
      const secondArea = second!.width * second!.height;

      expect(secondArea).toBeGreaterThan(firstArea);
    });

    it('creatingElement is null after pointer up', () => {
      mgr.onPointerDown(100, 100, { button: 0, shiftKey: false });
      mgr.onPointerMove(200, 200);
      expect(mgr.getCreatingElement()).not.toBeNull();

      mgr.onPointerUp(200, 200);
      expect(mgr.getCreatingElement()).toBeNull();
      expect(mgr.getMode()).toBe('idle');
    });

    it('element is added to store on pointer up', () => {
      mgr.onPointerDown(100, 100, { button: 0, shiftKey: false });
      mgr.onPointerMove(200, 200);
      mgr.onPointerUp(200, 200);

      expect(callbacks.addElement).toHaveBeenCalledTimes(1);
    });

    it('jitter below the drag threshold shows no preview', () => {
      mgr.onPointerDown(100, 100, { button: 0, shiftKey: false });
      mgr.onPointerMove(101, 101);
      expect(mgr.getCreatingElement()).toBeNull();
    });

    // Previously a click with a shape tool created nothing. Like tldraw and
    // Miro, a click now places a default-size shape centred on the pointer.
    it('a click (or sub-threshold jitter) places a default-size shape centred on the pointer', () => {
      mgr.onPointerDown(100, 100, { button: 0, shiftKey: false });
      mgr.onPointerMove(101, 101);
      mgr.onPointerUp(101, 101);

      expect(callbacks.addElement).toHaveBeenCalledTimes(1);
      const placed = vi.mocked(callbacks.addElement).mock.calls[0][0];
      expect(placed).toMatchObject({ x: 20, y: 60, width: 160, height: 80 });
      expect(callbacks.select).toHaveBeenCalledWith(placed.id);
      expect(callbacks.resetToSelect).toHaveBeenCalled();
    });
  });

  describe('text tool', () => {
    it('writes where it’s clicked, once the button is let go', () => {
      const callbacks = createMockCallbacks({
        getActiveTool: () => 'text' as any,
      });
      const mgr = new InteractionManager(callbacks, 'd1');

      mgr.onPointerDown(200, 200, { button: 0, shiftKey: false });
      expect(callbacks.createElement).not.toHaveBeenCalled();
      mgr.onPointerUp(200, 200);

      expect(callbacks.createElement).toHaveBeenCalledWith(
        'text',
        'd1',
        expect.any(Number),
        expect.any(Number),
        200,
        30,
      );
      expect(callbacks.addElement).toHaveBeenCalled();
      expect(callbacks.startTextEditing).toHaveBeenCalled();
      expect(callbacks.select).toHaveBeenCalled();
    });

    it('resets to select tool after text creation (not locked)', () => {
      const callbacks = createMockCallbacks({
        getActiveTool: () => 'text' as any,
      });
      const mgr = new InteractionManager(callbacks, 'd1');

      mgr.onPointerDown(200, 200, { button: 0, shiftKey: false });
      mgr.onPointerUp(200, 200);
      expect(callbacks.resetToSelect).toHaveBeenCalled();
    });

    it('a drag draws the width its words wrap at, whichever way it goes', () => {
      const callbacks = createMockCallbacks({ getActiveTool: () => 'text' as any });
      const mgr = new InteractionManager(callbacks, 'd1');
      mgr.onPointerDown(400, 300, { button: 0, shiftKey: false });
      mgr.onPointerMove(300, 260);
      mgr.onPointerMove(160, 240);
      mgr.onPointerUp(160, 240);
      expect(callbacks.createElement).toHaveBeenCalledTimes(1);
      expect(callbacks.createElement).toHaveBeenCalledWith('text', 'd1', 160, 240, 240, 30);
      expect(callbacks.addElement).toHaveBeenCalledWith(
        expect.objectContaining({ autoResize: false, verticalAlign: 'top' }),
      );
      expect(callbacks.endSelectionBox).toHaveBeenCalled();
    });

    it('a drag too narrow to write in is a click', () => {
      const callbacks = createMockCallbacks({ getActiveTool: () => 'text' as any });
      const mgr = new InteractionManager(callbacks, 'd1');
      mgr.onPointerDown(200, 200, { button: 0, shiftKey: false });
      mgr.onPointerMove(212, 260);
      mgr.onPointerUp(212, 260);
      expect(callbacks.createElement).toHaveBeenCalledWith('text', 'd1', 200, 200, 200, 30);
      expect(callbacks.addElement).toHaveBeenCalledWith(
        expect.not.objectContaining({ autoResize: false }),
      );
    });
  });

  describe('arrow creation', () => {
    it('creates arrow with correct points during drag', () => {
      const callbacks = createMockCallbacks({
        getActiveTool: () => 'arrow' as any,
        createElement: vi.fn((type, diagramId, x, y, w, h) => ({
          ...makeRect(`new-${type}`, x, y, w, h),
          type: 'arrow' as const,
          points: [[0, 0], [w, h]] as [number, number][],
          startBinding: null,
          endBinding: null,
          routingMode: 'straight' as const,
          startArrowhead: 'none' as const,
          endArrowhead: 'arrow' as const,
        })),
      });
      const mgr = new InteractionManager(callbacks, 'd1');

      mgr.onPointerDown(100, 100, { button: 0, shiftKey: false });
      mgr.onPointerMove(300, 250);

      const el = mgr.getCreatingElement();
      expect(el).not.toBeNull();
      expect(el!.type).toBe('arrow');
      expect('points' in el!).toBe(true);
    });
  });

  describe('smart guides', () => {
    it('guides are empty by default', () => {
      const callbacks = createMockCallbacks();
      const mgr = new InteractionManager(callbacks, 'd1');
      expect(mgr.getSmartGuides()).toEqual([]);
    });
  });

  describe('panning', () => {
    it('enters panning mode on middle-click', () => {
      const callbacks = createMockCallbacks();
      const mgr = new InteractionManager(callbacks, 'd1');

      mgr.onPointerDown(200, 200, { button: 1, shiftKey: false });
      expect(mgr.getMode()).toBe('panning');
    });

    it('enters panning mode when space is pressed', () => {
      const callbacks = createMockCallbacks();
      const mgr = new InteractionManager(callbacks, 'd1');
      mgr.setSpacePressed(true);

      mgr.onPointerDown(200, 200, { button: 0, shiftKey: false });
      expect(mgr.getMode()).toBe('panning');
    });

    it('enters panning mode on right-click (Miro-style)', () => {
      const callbacks = createMockCallbacks();
      const mgr = new InteractionManager(callbacks, 'd1');

      mgr.onPointerDown(200, 200, { button: 2, shiftKey: false });
      expect(mgr.getMode()).toBe('panning');
    });

    it('pans the viewport during right-click drag', () => {
      const callbacks = createMockCallbacks();
      const mgr = new InteractionManager(callbacks, 'd1');
      const viewport = callbacks.getViewport();
      const before = viewport.getViewport();

      mgr.onPointerDown(200, 200, { button: 2, shiftKey: false });
      mgr.onPointerMove(250, 300);

      const after = viewport.getViewport();
      expect(after.scrollX).toBe(before.scrollX + 50);
      expect(after.scrollY).toBe(before.scrollY + 100);
    });

    it('returns to idle on pointer up after right-click pan', () => {
      const callbacks = createMockCallbacks();
      const mgr = new InteractionManager(callbacks, 'd1');

      mgr.onPointerDown(200, 200, { button: 2, shiftKey: false });
      mgr.onPointerMove(250, 300);
      mgr.onPointerUp(250, 300);

      expect(mgr.getMode()).toBe('idle');
    });
  });

  describe('scroll-to-zoom', () => {
    const wheel = (deltaY: number, ctrlKey = false, deltaX = 0) =>
      new WheelInterpreter().interpret({
        deltaX,
        deltaY,
        deltaMode: 0,
        ctrlKey,
        metaKey: false,
        shiftKey: false,
        timeStamp: 0,
      });

    it('zooms on mouse wheel without Ctrl (Miro-style)', () => {
      const callbacks = createMockCallbacks();
      const mgr = new InteractionManager(callbacks, 'd1');
      const viewport = callbacks.getViewport();
      const before = viewport.getViewport().zoom;

      mgr.onWheel(400, 300, wheel(100));
      expect(viewport.getViewport().zoom).toBeLessThan(before);
    });

    it('zooms in on scroll up without Ctrl', () => {
      const callbacks = createMockCallbacks();
      const mgr = new InteractionManager(callbacks, 'd1');
      const viewport = callbacks.getViewport();
      const before = viewport.getViewport().zoom;

      mgr.onWheel(400, 300, wheel(-100));
      expect(viewport.getViewport().zoom).toBeGreaterThan(before);
    });

    it('uses fine-grained zoom with Ctrl (trackpad pinch)', () => {
      const callbacks = createMockCallbacks();
      const mgr = new InteractionManager(callbacks, 'd1');
      const viewport = callbacks.getViewport();

      mgr.onWheel(400, 300, wheel(5, true));
      // factor = 1 - 5 * 0.01 = 0.95
      expect(viewport.getViewport().zoom).toBeCloseTo(0.95, 2);
    });

    it('pans on trackpad two-finger scroll', () => {
      const callbacks = createMockCallbacks();
      const mgr = new InteractionManager(callbacks, 'd1');
      const viewport = callbacks.getViewport();
      const before = viewport.getViewport();

      mgr.onWheel(400, 300, wheel(20, false, 30));
      const after = viewport.getViewport();
      expect(after.zoom).toBe(before.zoom);
      expect(after.scrollX).toBe(before.scrollX - 30);
      expect(after.scrollY).toBe(before.scrollY - 20);
    });
  });
});
