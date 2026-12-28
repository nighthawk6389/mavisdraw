import type { MavisElement, RectangleElement, TextElement } from '@mavisdraw/types';
import { isStickyNote } from '@mavisdraw/export/library';
import { isTable, parseCellTextId } from '@mavisdraw/math';
import { useElementsStore } from '../stores/elementsStore';
import { useStylePrefs } from '../stores/stylePrefsStore';

export type Swatch = { value: string; name: string };

export const STROKE_COLORS: Swatch[] = [
  { value: '#1e1e1e', name: 'Black' },
  { value: '#e03131', name: 'Red' },
  { value: '#2f9e44', name: 'Green' },
  { value: '#1971c2', name: 'Blue' },
  { value: '#f08c00', name: 'Orange' },
  { value: '#7048e8', name: 'Violet' },
  { value: '#0c8599', name: 'Teal' },
  { value: '#e64980', name: 'Pink' },
  { value: '#868e96', name: 'Grey' },
  { value: '#ffffff', name: 'White' },
];

/** Fills are lighter tints, so outlines and labels stay readable (Excalidraw). */
export const BACKGROUND_COLORS: Swatch[] = [
  { value: '#ffc9c9', name: 'Light red' },
  { value: '#b2f2bb', name: 'Light green' },
  { value: '#a5d8ff', name: 'Light blue' },
  { value: '#ffec99', name: 'Light yellow' },
  { value: '#ffd8a8', name: 'Light orange' },
  { value: '#d0bfff', name: 'Light violet' },
  { value: '#99e9f2', name: 'Light teal' },
  { value: '#fcc2d7', name: 'Light pink' },
  { value: '#e9ecef', name: 'Light grey' },
  { value: '#ffffff', name: 'White' },
];

/** Marker pens: light enough to read any ink on. */
export const HIGHLIGHT_COLORS: Swatch[] = [
  { value: '#ffec99', name: 'Yellow' },
  { value: '#b2f2bb', name: 'Green' },
  { value: '#a5d8ff', name: 'Blue' },
  { value: '#fcc2d7', name: 'Pink' },
  { value: '#ffd8a8', name: 'Orange' },
  { value: '#d0bfff', name: 'Violet' },
];

/** The fill a shape gets when a fill style is picked while it has no colour. */
export const DEFAULT_FILL = '#a5d8ff';

/** Shapes that can be filled (not connectors, text or images). */
export const FILLABLE = new Set([
  'rectangle',
  'ellipse',
  'diamond',
  'triangle',
  'cylinder',
  'queue',
  'portal',
  'frame',
  'table',
]);

/** Locked, or the label of a locked shape or connector. */
export function isLockedIn(elements: Map<string, MavisElement>, el: MavisElement): boolean {
  if (el.isLocked) return true;
  const containerId = el.type === 'text' ? (el as TextElement).containerId : null;
  return !!containerId && !!elements.get(containerId)?.isLocked;
}

/**
 * Change how shapes look, element by element (`changesFor`), in one store
 * update and one undo step (`undoKey`: changes in a row with the same key
 * merge into one). It's remembered for new shapes too. Locked shapes, and
 * their labels, keep their look.
 */
export function applyStyle(
  elements: MavisElement[],
  changesFor: (el: MavisElement) => Partial<MavisElement>,
  remembered: Record<string, unknown>,
  undoKey: string,
): void {
  // A note's paper is for the next note, not for the next shape
  const notes = elements.length > 0 && elements.every((el) => isStickyNote(el as RectangleElement));
  // …and a frame's look is its own, as a table's is
  const frames =
    elements.length > 0 &&
    elements.every((el) => el.type === 'frame' || isTable(el) || parseCellTextId(el.id));
  const paper = remembered.backgroundColor;
  useStylePrefs
    .getState()
    .remember(
      frames
        ? {}
        : !notes
          ? remembered
          : paper && paper !== 'transparent'
            ? { noteColor: paper }
            : {},
    );
  const store = useElementsStore.getState();
  const open = elements.filter((el) => !isLockedIn(store.elements, el));
  if (open.length === 0) return;
  store.pushHistory(undoKey);
  store.updateElementsSilent(open.map((el) => ({ id: el.id, changes: changesFor(el) })));
}

/** A fill colour shows at once: picking one fills a shape that had no fill. */
export function fillChange(color: string): {
  changesFor: (el: MavisElement) => Partial<MavisElement>;
  remembered: Record<string, unknown>;
} {
  return {
    changesFor: (el) =>
      color !== 'transparent' && el.fillStyle === 'none'
        ? { backgroundColor: color, fillStyle: 'solid' }
        : { backgroundColor: color },
    remembered:
      color === 'transparent'
        ? { backgroundColor: color }
        : { backgroundColor: color, fillStyle: 'solid' },
  };
}

/** What they all share, or null when they differ (or there are none). */
export function common<T, V>(items: T[], of: (item: T) => V): V | null {
  if (items.length === 0) return null;
  const first = of(items[0]);
  return items.every((item) => of(item) === first) ? first : null;
}
