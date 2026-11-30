import { onHistoryApplied, useElementsStore } from '../stores/elementsStore';
import { useDiagramStore } from '../stores/diagramStore';
import { toast } from '../stores/toastStore';

/**
 * Undo and redo change whatever a step changed, on any level. When none of it
 * is on the level on screen (it was made before drilling in or out), go to
 * the level it changed and say so: a change is never made out of sight.
 */
export function revealUndoneChanges(changedIds: string[]): void {
  const { elements } = useElementsStore.getState();
  const { activeDiagramId, diagrams, navigateToDiagram } = useDiagramStore.getState();
  const levels = new Map<string, number>();
  for (const id of changedIds) {
    const el = elements.get(id);
    if (el) levels.set(el.diagramId, (levels.get(el.diagramId) ?? 0) + 1);
  }
  if (levels.size === 0 || levels.has(activeDiagramId)) return;
  // The level with most of it
  const [level] = Array.from(levels).sort((a, b) => b[1] - a[1])[0];
  const diagram = diagrams.get(level);
  if (!diagram) return;
  navigateToDiagram(level);
  toast(`Went to “${diagram.title}”, where that change was`, 'info');
}

/** Reveal changes undone or redone on another level, while the editor is open. */
export function installUndoReveal(): () => void {
  return onHistoryApplied(revealUndoneChanges);
}
