import type { MavisElement, RectangleElement } from '@mavisdraw/types';
import { isStickyNote, patternColors, STICKY_NOTE } from '@mavisdraw/export/library';
import { useElementsStore } from '../stores/elementsStore';
import { useSelectionStore } from '../stores/selectionStore';
import { useStylePrefs } from '../stores/stylePrefsStore';
import { getCanvasController } from '../components/canvas/canvasController';

/** Is this a sticky note? */
export const isNote = (el: MavisElement | undefined): el is RectangleElement =>
  !!el && isStickyNote(el as RectangleElement);

/** Room between a note and the next one put beside it. */
const NOTE_GAP = 20;

/** A new sticky note (not added yet), in the colour last picked for one. */
export function newNote(
  diagramId: string,
  x: number,
  y: number,
  width: number = STICKY_NOTE.size.width,
  height: number = STICKY_NOTE.size.height,
): RectangleElement {
  const note = useElementsStore
    .getState()
    .createElement('rectangle', diagramId, x, y, width, height) as RectangleElement;
  const paper = patternColors({ stencil: STICKY_NOTE.id })!;
  return Object.assign(note, {
    stencil: STICKY_NOTE.id,
    // Paper: no outline, no hatching, whatever the last shape had
    strokeColor: paper.strokeColor,
    backgroundColor: useStylePrefs.getState().prefs.noteColor ?? paper.backgroundColor,
    fillStyle: 'solid' as const,
    strokeWidth: 0,
    strokeStyle: 'solid' as const,
    roundness: 0,
    opacity: 100,
  });
}

/**
 * Another note like `sourceId`, beside it that way (Miro): not joined to
 * it, and further along when there's something there already. Selected;
 * its id, or null when that isn't a note to follow.
 */
export function addNoteBeside(
  sourceId: string,
  direction: { x: -1 | 0 | 1; y: -1 | 0 | 1 } = { x: 1, y: 0 },
): string | null {
  const store = useElementsStore.getState();
  const source = store.elements.get(sourceId);
  if (!isNote(source) || source.isDeleted) return null;
  const { width, height, diagramId } = source;
  const others = Array.from(store.elements.values()).filter(
    (e) =>
      !e.isDeleted &&
      e.diagramId === diagramId &&
      e.type !== 'text' &&
      e.type !== 'arrow' &&
      e.type !== 'line' &&
      e.type !== 'freedraw' &&
      e.type !== 'frame' &&
      e.type !== 'table',
  );
  const taken = (x: number, y: number) =>
    others.some(
      (e) => x < e.x + e.width && e.x < x + width && y < e.y + e.height && e.y < y + height,
    );
  const at = { x: source.x, y: source.y };
  for (let i = 0; i < 50; i++) {
    at.x += direction.x * (width + NOTE_GAP);
    at.y += direction.y * (height + NOTE_GAP);
    if (!taken(at.x, at.y)) break;
  }
  const note = newNote(diagramId, at.x, at.y, width, height);
  Object.assign(note, {
    backgroundColor: source.backgroundColor,
    fillStyle: source.fillStyle,
    strokeColor: source.strokeColor,
    strokeWidth: source.strokeWidth,
    strokeStyle: source.strokeStyle,
    opacity: source.opacity,
  });
  store.pushHistory();
  store.addElement(note);
  useSelectionStore.getState().select(note.id);
  const controller = getCanvasController();
  controller?.reveal?.({ x: at.x, y: at.y, width, height });
  controller?.invalidate();
  return note.id;
}
