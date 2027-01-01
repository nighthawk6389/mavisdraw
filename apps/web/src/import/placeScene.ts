import type { Diagram, MavisElement } from '@mavisdraw/types';
import type { Measure } from '@mavisdraw/compat';
import { useElementsStore } from '../stores/elementsStore';
import { useDiagramStore } from '../stores/diagramStore';
import { useSelectionStore } from '../stores/selectionStore';
import { placeLabels, reglueArrowEndpoints } from '../stores/elementBindings';
import { toast } from '../stores/toastStore';
import { undoAction } from '../editor/undoAction';
import { registerNewDiagram } from '../services/diagramSync';
import { getCanvasController } from '../components/canvas/canvasController';
import { shiftClearOf } from '../layout/placement';
import { widestWord, wrappedTextSize } from '../utils/textLayout';
import { remapImport } from './remapImport';

/** What an import puts on the diagram on screen, wherever it was read from. */

/** How large words are in our fonts, for reading files that were laid out in others. */
export const sizeOfWords: Measure = (words, width = Infinity) => {
  const { text, runs, fontSize, fontFamily, lineHeight } = words;
  return {
    ...wrappedTextSize(text, width, fontSize, fontFamily, lineHeight, runs),
    word: widestWord(words),
  };
};

export interface ReadScene {
  diagrams: Diagram[];
  elements: MavisElement[];
  /** The one that joins the diagram on screen (absent: the one with no parent). */
  rootDiagramId?: string;
}

/**
 * Put a scene on the diagram on screen, beside what's there, as one step to
 * undo, with what came in selected and in view. Says how much there was of
 * it; null, saying why, when there's nothing to put in.
 */
export function placeScene(
  scene: ReadScene,
  { seatLabels = false }: { seatLabels?: boolean } = {},
): { shapes: number } | null {
  const { diagrams, rootDiagramId } = scene;
  if (scene.elements.length === 0 && diagrams.length === 0) {
    toast('Nothing to import: it has no shapes.', 'error');
    return null;
  }

  // Into this project: the file's top level joins the diagram on screen,
  // its nested diagrams become this project's (fresh ids throughout, so
  // nothing is written back to where the file came from, and importing
  // twice doesn't collide). Nothing already here is replaced.
  const { diagrams: current, activeDiagramId } = useDiagramStore.getState();
  const target = current.get(activeDiagramId);
  if (!target) return null;
  // Files written by hand or by older versions can leave out the lists
  // the editor walks (a shape's bound elements, its groups)
  const elements = scene.elements.map((el) => ({
    ...el,
    boundElements: Array.isArray(el.boundElements) ? el.boundElements : [],
    groupIds: Array.isArray(el.groupIds) ? el.groupIds : [],
  }));
  const imported = remapImport({ diagrams, elements, rootDiagramId }, target);

  const store = useElementsStore.getState();
  // Beside what's already on this diagram, never on top of it
  const onScreen = imported.elements.filter((el) => el.diagramId === target.id);
  const shift = shiftClearOf(
    onScreen,
    Array.from(store.elements.values()).filter((el) => el.diagramId === target.id),
  );
  if (shift) {
    imported.elements = imported.elements.map((el) =>
      el.diagramId === target.id ? { ...el, x: el.x + shift.x, y: el.y + shift.y } : el,
    );
  }
  store.beginHistoryBatch();
  try {
    store.pushHistory();
    useDiagramStore.setState((prev) => {
      const next = new Map(prev.diagrams);
      for (const d of imported.diagrams) next.set(d.id, d);
      return { diagrams: next };
    });
    useElementsStore.setState((prev) => {
      const next = new Map(prev.elements);
      for (const el of imported.elements) next.set(el.id, el);
      // Some have a label all over its shape: ours have a place in it
      if (seatLabels) placeLabels(next, imported.elements);
      // Connectors onto their shapes now, whatever the file said their
      // points were (not only once a shape is moved)
      for (const el of imported.elements) {
        if ((el.type === 'arrow' || el.type === 'line') && (el.startBinding || el.endBinding)) {
          reglueArrowEndpoints(next, el.id);
        }
      }
      return { elements: next };
    });
    for (const d of imported.diagrams) registerNewDiagram(d);
  } finally {
    useElementsStore.getState().endHistoryBatch();
  }
  // What came in, selected and in view, as a paste would be
  useSelectionStore
    .getState()
    .selectMultiple(
      imported.elements
        .filter(
          (el) =>
            el.diagramId === target.id && !el.isDeleted && !('containerId' in el && el.containerId),
        )
        .map((el) => el.id),
    );
  getCanvasController()?.invalidate();
  getCanvasController()?.zoomToSelection();

  // (Words on their own are one too, a shape's label isn't)
  const shapes = elements.filter(
    (el) => el.type !== 'arrow' && el.type !== 'line' && !('containerId' in el && el.containerId),
  ).length;
  const levels = imported.diagrams.length;
  toast(
    `Imported ${shapes} shape${shapes === 1 ? '' : 's'}` +
      (levels > 0 ? ` and ${levels} nested diagram${levels === 1 ? '' : 's'}` : ''),
    'success',
    undoAction(),
  );
  return { shapes };
}
