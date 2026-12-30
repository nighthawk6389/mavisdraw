import type { MavisElement, RectangleElement } from '@mavisdraw/types';
import { isStickyNote, patternColors, STICKY_NOTE } from '@mavisdraw/export/library';
import { contentsOf, frameOfEach } from '@mavisdraw/math';
import { useElementsStore } from '../stores/elementsStore';
import { useSelectionStore } from '../stores/selectionStore';
import { useStylePrefs } from '../stores/stylePrefsStore';
import { getCanvasController } from '../components/canvas/canvasController';
import { makeRoomSince } from './makeRoom';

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

/** The frame something is directly in. */
function frameAround(el: MavisElement): MavisElement | null {
  const { elements } = useElementsStore.getState();
  const here = Array.from(elements.values()).filter(
    (e) => e.diagramId === el.diagramId && !e.isDeleted,
  );
  return elements.get(frameOfEach(here).get(el.id) ?? '') ?? null;
}

/**
 * Another note like `sourceId`, beside it that way (Miro): not joined to
 * it, and further along when there's something there already. Selected;
 * its id, or null when that isn't a note to follow. `inRows`: notes written
 * one after another stay in the frame they're in, in rows (a column of a
 * retro fills up downwards), and the frame gets longer when it's full.
 */
export function addNoteBeside(
  sourceId: string,
  direction: { x: -1 | 0 | 1; y: -1 | 0 | 1 } = { x: 1, y: 0 },
  { inRows = false }: { inRows?: boolean } = {},
): string | null {
  const store = useElementsStore.getState();
  const source = store.elements.get(sourceId);
  if (!isNote(source) || source.isDeleted) return null;
  const { width, height, diagramId } = source;
  const frame = inRows && direction.x > 0 ? frameAround(source) : null;
  // (In a frame only what's in it is in the way: it makes room for itself as it grows)
  const inFrame = frame ? contentsOf(frame, store.elements.values()) : [];
  const others = (frame ? inFrame : Array.from(store.elements.values())).filter(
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
  // Where the row it's in starts
  const row = inFrame.filter(
    (e) => isNote(e) && e.y < source.y + height && e.y + e.height > source.y,
  );
  const start = Math.min(source.x, ...row.map((e) => e.x));
  for (let i = 0; i < 200; i++) {
    at.x += direction.x * (width + NOTE_GAP);
    at.y += direction.y * (height + NOTE_GAP);
    if (frame && at.x + width > frame.x + frame.width) {
      at.x = start;
      at.y += height + NOTE_GAP;
    }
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
  const before = store.elements;
  store.pushHistory();
  store.addElement(note);
  const lacks = frame ? at.y + height + NOTE_GAP - (frame.y + frame.height) : 0;
  if (frame && !frame.isLocked && lacks > 0) {
    const changes = { height: frame.height + lacks };
    store.updateElementsSilent([{ id: frame.id, changes }]);
    makeRoomSince(frame.id, before);
  }
  useSelectionStore.getState().select(note.id);
  const controller = getCanvasController();
  controller?.reveal?.({ x: at.x, y: at.y, width, height });
  controller?.invalidate();
  return note.id;
}
