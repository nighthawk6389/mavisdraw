import type { Bounds, FrameElement, MavisElement } from '@mavisdraw/types';
import { FRAME_TITLE, isFrame, withContents } from '@mavisdraw/math';
import { useElementsStore } from '../stores/elementsStore';
import { useSelectionStore } from '../stores/selectionStore';
import { getCanvasController } from '../components/canvas/canvasController';
import { unionVisualBounds } from '../components/canvas/HitTesting';

/** Room left around shapes a frame is put round. */
export const FRAME_PADDING = 40;

const selection = (): MavisElement[] => {
  const { elements } = useElementsStore.getState();
  return Array.from(useSelectionStore.getState().selectedIds)
    .map((id) => elements.get(id))
    .filter((el): el is MavisElement => !!el && !el.isDeleted);
};

/**
 * A frame round the selected shapes (Figma, Miro), selected, its name ready
 * to type. False with nothing selected.
 */
export function frameSelection(): boolean {
  const shapes = selection();
  const box = unionVisualBounds(shapes);
  if (!box) return false;
  const store = useElementsStore.getState();
  const frame = store.createElement(
    'frame',
    shapes[0].diagramId,
    box.x - FRAME_PADDING,
    box.y - FRAME_PADDING,
    box.width + FRAME_PADDING * 2,
    box.height + FRAME_PADDING * 2,
  );
  store.pushHistory();
  store.addElement(frame);
  useSelectionStore.getState().select(frame.id);
  const controller = getCanvasController();
  controller?.reveal?.({ x: frame.x, y: frame.y, width: frame.width, height: frame.height });
  controller?.invalidate();
  controller?.editLabel?.(frame.id, undefined, true);
  return true;
}

/** Delete the selected frames with everything in them (Delete alone leaves that). */
export function deleteWithContents(): void {
  const ids = Array.from(useSelectionStore.getState().selectedIds);
  if (ids.length === 0) return;
  const store = useElementsStore.getState();
  store.deleteElements(withContents(store.elements, ids));
  useSelectionStore.getState().clearSelection();
}

/** A frame and its name above it (at 100%). */
export const frameWithTitle = (frame: MavisElement): Bounds => {
  const above = FRAME_TITLE.height + FRAME_TITLE.gap;
  return {
    x: frame.x,
    y: frame.y - above,
    width: frame.width,
    height: frame.height + above,
  };
};

/** A diagram's frames in reading order: top to bottom, left to right. */
export function framesInOrder(elements: Iterable<MavisElement>, diagramId: string): FrameElement[] {
  const frames: FrameElement[] = [];
  for (const el of elements) {
    if (isFrame(el) && !el.isDeleted && el.diagramId === diagramId) frames.push(el);
  }
  // Rows, roughly: frames beside each other are seldom level to the pixel
  return frames.sort((a, b) => Math.round(a.y / 80) - Math.round(b.y / 80) || a.x - b.x);
}
