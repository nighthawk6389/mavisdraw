import { useElementsStore } from '../stores/elementsStore';
import { toast, type Toast } from '../stores/toastStore';

/** The step that undo would take back now, to know it again later. */
export function lastStep(): object | null {
  const { history, historyIndex } = useElementsStore.getState();
  // (A click that changed nothing leaves an empty one)
  for (let i = historyIndex; i >= 0; i--) if (history[i].before.size > 0) return history[i];
  return null;
}

/** Take back that step, if it's still the last one; never what was done since. */
export function undoStep(step: object | null): boolean {
  if (!step || lastStep() !== step) return false;
  useElementsStore.getState().undo();
  return true;
}

/**
 * The "Undo" of a notice about what was just done. It stays up for a while:
 * once something else was done, taking that back would be a surprise.
 */
export function undoAction(step: object | null = lastStep()): Toast['action'] {
  if (!step) return undefined;
  return {
    label: 'Undo',
    run: () => {
      if (!undoStep(step)) {
        toast('There are changes since then: undo those first (Ctrl+Z goes back through them)');
      }
    },
  };
}
