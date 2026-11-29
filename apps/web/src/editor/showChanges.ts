import type { MavisElement } from '@mavisdraw/types';
import { useElementsStore } from '../stores/elementsStore';
import { useDiagramStore } from '../stores/diagramStore';
import { useSelectionStore } from '../stores/selectionStore';
import { useChangeFlashStore } from '../stores/changeFlashStore';
import { diffDiagrams, highlightBounds } from '../versions/diff';
import { getCanvasController } from '../components/canvas/canvasController';

/** A diagram's elements as they are now: compare with `showChanges` once something's applied. */
export function diagramSnapshot(diagramId: string): MavisElement[] {
  const out: MavisElement[] = [];
  for (const el of useElementsStore.getState().elements.values()) {
    if (el.diagramId === diagramId) out.push(el);
  }
  return out;
}

/**
 * After an apply (a proposal, a fix from the code, a finding): outline what
 * it added, changed and removed for a moment, and bring it into view if it
 * isn't. Nothing is selected, so the style panel doesn't open over it.
 * Returns how many things changed.
 */
export function showChanges(diagramId: string, before: MavisElement[]): number {
  const diff = diffDiagrams(before, diagramSnapshot(diagramId));
  if (diff.changes.length === 0) return 0;
  useChangeFlashStore.getState().show(diagramId, diff.changes);
  if (useDiagramStore.getState().activeDiagramId === diagramId) {
    useSelectionStore.getState().clearSelection();
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const c of diff.changes) {
      const b = highlightBounds(c.element);
      minX = Math.min(minX, b.x);
      minY = Math.min(minY, b.y);
      maxX = Math.max(maxX, b.x + b.width);
      maxY = Math.max(maxY, b.y + b.height);
    }
    const controller = getCanvasController();
    controller?.reveal?.({ x: minX, y: minY, width: maxX - minX, height: maxY - minY });
    controller?.invalidate();
  }
  return diff.changes.length;
}
