import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pressCanvas, useSelectionStore } from '../selectionStore';

const made = () => useSelectionStore.getState().made;

beforeEach(() => useSelectionStore.getState().clearSelection());

describe('a shape only just made', () => {
  it('is new until it is clicked', () => {
    useSelectionStore.getState().selectMade('a');
    expect(useSelectionStore.getState().selectedIds).toEqual(new Set(['a']));
    // Its label edited, say: still new
    useSelectionStore.getState().select('a');
    expect(made()).toBe('a');
    useSelectionStore.getState().clickedMade();
    expect(made()).toBeNull();
  });

  it('…or something else is selected', () => {
    const { selectMade, addToSelection, clearSelection } = useSelectionStore.getState();
    selectMade('a');
    addToSelection('b');
    expect(made()).toBeNull();
    selectMade('a');
    clearSelection();
    expect(made()).toBeNull();
    selectMade('a');
    selectMade('b');
    expect(made()).toBe('b');
  });
});

describe('the settled selection, which opens panels', () => {
  const settled = () => Array.from(useSelectionStore.getState().settledSelectedIds);
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('follows the selection after a moment, and lets go at once', () => {
    useSelectionStore.getState().select('a');
    expect(settled()).toEqual([]);
    vi.advanceTimersByTime(300);
    expect(settled()).toEqual(['a']);
    useSelectionStore.getState().clearSelection();
    expect(settled()).toEqual([]);
  });

  it('waits for the pointer to let go: what’s picked may be being dragged', () => {
    pressCanvas(true);
    useSelectionStore.getState().select('a');
    vi.advanceTimersByTime(5000);
    expect(settled()).toEqual([]);
    pressCanvas(false);
    vi.advanceTimersByTime(300);
    expect(settled()).toEqual(['a']);
    // Dragged again: a panel that's open stays
    pressCanvas(true);
    vi.advanceTimersByTime(5000);
    pressCanvas(false);
    expect(settled()).toEqual(['a']);
  });
});
