import type { MavisElement, RectangleElement, TextElement } from '@mavisdraw/types';
import type { FormattedText } from '@mavisdraw/math';
import { makeLabel } from '../editor/elementFactory';
import { useElementsStore } from '../stores/elementsStore';

/** How a note in a Mermaid diagram looks: a small yellow box, as Mermaid has it. */
export const NOTE_LOOK = {
  backgroundColor: '#fff9db',
  strokeColor: '#e8c547',
  strokeWidth: 1.5,
  fillStyle: 'solid',
  roundness: 2,
} satisfies Partial<RectangleElement>;

/** A note where it's given, with its words. */
export function noteShape(
  diagramId: string,
  { x, y, width, height }: { x: number; y: number; width: number; height: number },
  { text, runs }: FormattedText,
  fontSize: number,
): [note: MavisElement, words: TextElement] {
  const store = useElementsStore.getState();
  const note = {
    ...store.createElement('rectangle', diagramId, x, y, width, height),
    ...NOTE_LOOK,
  } as RectangleElement;
  const words = makeLabel(diagramId, note, text, fontSize, runs);
  note.boundElements = [{ id: words.id, type: 'text' }];
  return [note, words];
}
