import { create } from 'zustand';
import type { Axis, CellRef } from '@mavisdraw/math';
import { useSelectionStore } from './selectionStore';
import { useToolStore } from './toolStore';

/** Which cells of the one selected table are picked: all from one to another. */
export interface CellSelection {
  tableId: string;
  /** Where it began: what typing goes into. */
  from: CellRef;
  /** Where it's been extended to. */
  to: CellRef;
  /** Picked by its grip: rows or columns themselves, not only what's in them. */
  whole: Axis | null;
}

interface CellState {
  picked: CellSelection | null;
  pick: (picked: CellSelection | null) => void;
}

/**
 * The cells picked in a table: this person's own, as the selection is. Only
 * while that table, and nothing else, is selected, with no other tool in hand.
 */
export const useCellStore = create<CellState>((set) => ({
  picked: null,
  pick: (picked) => set({ picked }),
}));

useSelectionStore.subscribe(({ selectedIds }) => {
  const { picked, pick } = useCellStore.getState();
  if (picked && !(selectedIds.size === 1 && selectedIds.has(picked.tableId))) pick(null);
});

useToolStore.subscribe(({ activeTool }) => {
  if (activeTool !== 'select' && useCellStore.getState().picked) {
    useCellStore.getState().pick(null);
  }
});
