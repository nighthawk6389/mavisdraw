import type { MavisElement, PortalElement } from '@mavisdraw/types';
import { apiDeleteDiagram } from '../services/api';
import { goToDiagram, loadDiagramElements, registerNewDiagram } from '../services/diagramSync';
import { renameEverywhere } from '../services/modelSync';
import { useDiagramStore } from '../stores/diagramStore';
import { useElementsStore } from '../stores/elementsStore';
import { useSelectionStore } from '../stores/selectionStore';
import { toast } from '../stores/toastStore';
import { getCanvasController } from '../components/canvas/canvasController';
import { defaultShapeSize } from '../components/canvas/gestures/transform';
import { freeSpot } from './insertFromLibrary';
import { colourDrawnShape } from './patternStyle';
import { settle } from './settle';
import { undoAction } from './undoAction';

/**
 * The levels of a map (its nested diagrams), wherever they're worked on: on
 * the canvas, in the list of levels, or in the path at the top. A level and
 * the card that opens it are one thing to people: they're named, made and
 * deleted together.
 */

/** As long as a title can be (the server's limit). */
const LONGEST_NAME = 255;

/** The cards that open a level, on the diagrams that are loaded. */
export function cardsInto(
  diagramId: string,
  elements: ReadonlyMap<string, MavisElement> = useElementsStore.getState().elements,
): PortalElement[] {
  const cards: PortalElement[] = [];
  for (const el of elements.values()) {
    if (el.type !== 'portal' || el.isDeleted) continue;
    if ((el as PortalElement).targetDiagramId === diagramId) cards.push(el as PortalElement);
  }
  return cards;
}

/** The same, once the diagram the level is on has loaded. */
async function loadedCardsInto(diagramId: string): Promise<PortalElement[]> {
  const parent = useDiagramStore.getState().diagrams.get(diagramId)?.parentDiagramId;
  if (parent) await loadDiagramElements(parent);
  return cardsInto(diagramId);
}

/** Give a card just drawn the level it opens into. Not an undo step of its own. */
export function giveLevel(card: PortalElement): void {
  const diagram = useDiagramStore
    .getState()
    .createDiagram(card.diagramId, card.id, card.label || 'New Diagram');
  registerNewDiagram(diagram);
  useElementsStore.getState().updateElement(card.id, {
    targetDiagramId: diagram.id,
  } as Partial<PortalElement>);
}

/** Name a level, and with it the card that opens it (and its component, wherever that's drawn). */
export async function renameLevel(diagramId: string, name: string): Promise<void> {
  const title = name.trim().slice(0, LONGEST_NAME);
  const { diagrams, updateDiagram } = useDiagramStore.getState();
  const diagram = diagrams.get(diagramId);
  if (!diagram || !title || title === diagram.title) return;
  let cards: PortalElement[];
  try {
    cards = await loadedCardsInto(diagramId);
  } catch {
    toast(`Couldn’t rename “${diagram.title}”: the diagram it’s on didn’t load`, 'error');
    return;
  }
  updateDiagram(diagramId, { title });
  if (cards.length === 0) return;
  const store = useElementsStore.getState();
  store.beginHistoryBatch();
  for (const card of cards)
    store.updateElement(card.id, { label: title } as Partial<PortalElement>);
  store.endHistoryBatch();
  renameEverywhere(cards[0].id);
}

/**
 * Delete a level: its card goes, as with Delete on the canvas, and undo
 * brings both back. One that no card opens is deleted for good, once asked.
 */
export async function deleteLevel(diagramId: string): Promise<void> {
  const { diagrams, diagramPath, navigateToDiagram } = useDiagramStore.getState();
  const diagram = diagrams.get(diagramId);
  if (!diagram?.parentDiagramId) return;
  const { title, parentDiagramId } = diagram;
  let cards: PortalElement[];
  try {
    cards = await loadedCardsInto(diagramId);
  } catch {
    toast(`Couldn’t delete “${title}”: the diagram it’s on didn’t load`, 'error');
    return;
  }
  if (cards.some((c) => c.isLocked)) {
    toast(`“${title}” is locked: unlock it on its diagram to delete it`);
    return;
  }
  const leave = () => {
    if (diagramPath.includes(diagramId)) navigateToDiagram(parentDiagramId);
  };
  if (cards.length > 0) {
    leave();
    useElementsStore.getState().deleteElements(cards.map((c) => c.id));
    useSelectionStore.getState().clearSelection();
    toast(`Deleted “${title}” and what’s in it`, 'info', undoAction());
    return;
  }
  if (!confirm(`Delete “${title}” and everything in it? This can’t be undone.`)) return;
  try {
    await apiDeleteDiagram(diagramId);
    leave();
    useDiagramStore.getState().deleteDiagram(diagramId);
  } catch (err) {
    console.warn('[levels] delete failed:', err);
    toast(`Couldn’t delete “${title}”: the server didn’t answer`, 'error');
  }
}

/** Put a new nested diagram on a level, in the middle of the view, its name ready to type. */
export async function addLevel(parentId: string): Promise<void> {
  if (!(await goToDiagram(parentId))) return;
  const store = useElementsStore.getState();
  const { width, height } = defaultShapeSize('portal');
  const middle = getCanvasController()?.getViewCenter?.() ?? { x: 0, y: 0 };
  const corner = { x: Math.round(middle.x - width / 2), y: Math.round(middle.y - height / 2) };
  const { x, y } = freeSpot(parentId, corner, width, height);
  const card = store.createElement('portal', parentId, x, y, width, height) as PortalElement;
  colourDrawnShape(card);
  store.beginHistoryBatch();
  store.addElement(card);
  giveLevel(card);
  store.endHistoryBatch();
  settle([card.id]);
  useSelectionStore.getState().selectMade(card.id);
  const controller = getCanvasController();
  controller?.reveal?.({ x, y, width, height });
  controller?.invalidate();
  controller?.editLabel?.(card.id, undefined, true);
}
