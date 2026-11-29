import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { Diagram } from '@mavisdraw/types';
import { useElementsStore } from '../stores/elementsStore';
import { useDiagramStore } from '../stores/diagramStore';
import { useSelectionStore } from '../stores/selectionStore';
import { useChangeFlashStore } from '../stores/changeFlashStore';
import {
  registerCanvasController,
  type CanvasController,
} from '../components/canvas/canvasController';
import { diagramSnapshot, showChanges } from '../editor/showChanges';

const D = 'd1';
const store = () => useElementsStore.getState();

describe('after an apply: what changed is shown', () => {
  const reveal = vi.fn();
  beforeEach(() => {
    reveal.mockClear();
    useElementsStore.setState({ elements: new Map(), history: [], historyIndex: -1 });
    useDiagramStore.setState({
      diagrams: new Map([[D, { id: D, title: 'Root', layers: [] } as unknown as Diagram]]),
      activeDiagramId: D,
      diagramPath: [D],
    });
    useChangeFlashStore.setState({ flash: null });
    registerCanvasController({ reveal, invalidate: vi.fn() } as unknown as CanvasController);
  });

  it('outlines what was added and removed, brings it into view, selects nothing', () => {
    const kept = store().createElement('rectangle', D, 0, 0, 100, 50);
    const gone = store().createElement('rectangle', D, 0, 200, 100, 50);
    store().addElement(kept);
    store().addElement(gone);
    useSelectionStore.getState().selectMultiple([kept.id]);
    const before = diagramSnapshot(D);

    const added = store().createElement('rectangle', D, 600, 400, 120, 60);
    store().addElement(added);
    store().deleteElements([gone.id]);

    expect(showChanges(D, before)).toBe(2);
    const flash = useChangeFlashStore.getState().flash!;
    expect(flash.diagramId).toBe(D);
    expect(flash.changes.map((c) => [c.kind, c.id]).sort()).toEqual([
      ['added', added.id],
      ['removed', gone.id],
    ]);
    expect(useSelectionStore.getState().selectedIds.size).toBe(0);
    // The area spans both
    const area = reveal.mock.calls[0][0];
    expect(area.x).toBeLessThanOrEqual(0);
    expect(area.y).toBeLessThanOrEqual(200);
    expect(area.x + area.width).toBeGreaterThanOrEqual(720);
    expect(area.y + area.height).toBeGreaterThanOrEqual(460);
  });

  it('nothing changed: nothing shown, nothing moves', () => {
    const box = store().createElement('rectangle', D, 0, 0, 100, 50);
    store().addElement(box);
    expect(showChanges(D, diagramSnapshot(D))).toBe(0);
    expect(useChangeFlashStore.getState().flash).toBeNull();
    expect(reveal).not.toHaveBeenCalled();
  });

  it('goes by itself after a moment; a later one stays', () => {
    vi.useFakeTimers();
    try {
      useChangeFlashStore.getState().show(D, []);
      vi.advanceTimersByTime(2000);
      useChangeFlashStore.getState().show(D, []);
      const later = useChangeFlashStore.getState().flash!.id;
      vi.advanceTimersByTime(2500);
      expect(useChangeFlashStore.getState().flash?.id).toBe(later);
      vi.advanceTimersByTime(2000);
      expect(useChangeFlashStore.getState().flash).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
