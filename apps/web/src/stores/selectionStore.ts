import { create } from 'zustand';
import type { Point, Bounds } from '@mavisdraw/types';

interface SelectionState {
  selectedIds: Set<string>;
  /**
   * The selection once it has been stable for a moment. Contextual panels
   * use this so they don't pop up under the second click of a double-click.
   */
  settledSelectedIds: Set<string>;
  /** A first label is being typed: its shape's details wait until it's named. */
  naming: boolean;
  /**
   * The shape just drawn or added, while it's still what's selected: its
   * details stay away until it's clicked, so they don't come up over the
   * next one being placed.
   */
  made: string | null;
  selectionBox: Bounds | null;
  hoveredId: string | null;

  // Internal tracking for rubber-band selection
  _selectionStart: Point | null;

  // Actions
  select: (id: string) => void;
  /** Select a shape that was only just made (see `made`). */
  selectMade: (id: string) => void;
  /** It was clicked: its details may come. */
  clickedMade: () => void;
  selectMultiple: (ids: string[]) => void;
  addToSelection: (id: string) => void;
  removeFromSelection: (id: string) => void;
  toggleSelection: (id: string) => void;
  selectAll: (ids: string[]) => void;
  clearSelection: () => void;
  setHovered: (id: string | null) => void;
  setNaming: (naming: boolean) => void;

  // Selection box
  startSelectionBox: (point: Point) => void;
  updateSelectionBox: (point: Point) => void;
  endSelectionBox: () => Bounds | null;

  // Queries
  isSelected: (id: string) => boolean;
  hasSelection: () => boolean;
  getSelectedCount: () => number;
}

function computeBounds(start: Point, current: Point): Bounds {
  const x = Math.min(start.x, current.x);
  const y = Math.min(start.y, current.y);
  const width = Math.abs(current.x - start.x);
  const height = Math.abs(current.y - start.y);
  return { x, y, width, height };
}

export const useSelectionStore = create<SelectionState>((set, get) => ({
  selectedIds: new Set<string>(),
  settledSelectedIds: new Set<string>(),
  naming: false,
  made: null,
  selectionBox: null,
  hoveredId: null,
  _selectionStart: null,

  select: (id: string) => {
    set({ selectedIds: new Set([id]) });
  },

  selectMade: (id: string) => {
    set({ selectedIds: new Set([id]), made: id });
  },

  clickedMade: () => {
    if (get().made) set({ made: null });
  },

  selectMultiple: (ids: string[]) => {
    set({ selectedIds: new Set(ids) });
  },

  addToSelection: (id: string) => {
    set((state) => {
      const next = new Set(state.selectedIds);
      next.add(id);
      return { selectedIds: next };
    });
  },

  removeFromSelection: (id: string) => {
    set((state) => {
      const next = new Set(state.selectedIds);
      next.delete(id);
      return { selectedIds: next };
    });
  },

  toggleSelection: (id: string) => {
    set((state) => {
      const next = new Set(state.selectedIds);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return { selectedIds: next };
    });
  },

  selectAll: (ids: string[]) => {
    set({ selectedIds: new Set(ids) });
  },

  clearSelection: () => {
    set({ selectedIds: new Set<string>(), selectionBox: null, _selectionStart: null });
  },

  setHovered: (id: string | null) => {
    set({ hoveredId: id });
  },

  setNaming: (naming: boolean) => {
    set({ naming });
  },

  startSelectionBox: (point: Point) => {
    set({
      _selectionStart: point,
      selectionBox: { x: point.x, y: point.y, width: 0, height: 0 },
    });
  },

  updateSelectionBox: (point: Point) => {
    const state = get();
    if (!state._selectionStart) return;

    const bounds = computeBounds(state._selectionStart, point);
    set({ selectionBox: bounds });
  },

  endSelectionBox: () => {
    const state = get();
    const box = state.selectionBox;
    set({ selectionBox: null, _selectionStart: null });
    return box;
  },

  isSelected: (id: string) => {
    return get().selectedIds.has(id);
  },

  hasSelection: () => {
    return get().selectedIds.size > 0;
  },

  getSelectedCount: () => {
    return get().selectedIds.size;
  },
}));

// ── Settled selection (debounced; clearing is immediate) ─────────────────
const SETTLE_MS = 250;
let settleTimer: ReturnType<typeof setTimeout> | null = null;
/** The pointer is down on the canvas: what's selected may be on its way somewhere. */
let pressing = false;

function settleSoon() {
  if (settleTimer) clearTimeout(settleTimer);
  settleTimer = setTimeout(() => {
    settleTimer = null;
    if (pressing) return; // (once it's let go)
    useSelectionStore.setState({ settledSelectedIds: useSelectionStore.getState().selectedIds });
  }, SETTLE_MS);
}

/** The pointer went down on the canvas, or up: a panel doesn't open in the middle of a drag. */
export function pressCanvas(down: boolean): void {
  if (pressing === down) return;
  pressing = down;
  const { selectedIds, settledSelectedIds } = useSelectionStore.getState();
  if (!down && selectedIds !== settledSelectedIds) settleSoon();
}

useSelectionStore.subscribe((state, prev) => {
  if (state.selectedIds === prev.selectedIds) return;
  // Something else is selected: what was just made isn't new any more
  const { made, selectedIds } = state;
  if (made && !(selectedIds.size === 1 && selectedIds.has(made))) {
    useSelectionStore.setState({ made: null });
  }
  if (state.selectedIds.size === 0) {
    if (settleTimer) clearTimeout(settleTimer);
    useSelectionStore.setState({ settledSelectedIds: state.selectedIds });
    return;
  }
  settleSoon();
});
