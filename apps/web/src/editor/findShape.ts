import type { Diagram, MavisElement } from '@mavisdraw/types';
import { nameIn } from '@mavisdraw/llm';
import { isTable, parseCellTextId, tableName } from '@mavisdraw/math';
import { getCanvasController } from '../components/canvas/canvasController';
import { pickCell } from './cells';
import { shapeNow } from './movedShapes';
import { catchUpLevels, loadDiagramElements } from '../services/diagramSync';
import { useDiagramStore } from '../stores/diagramStore';
import { useElementsStore } from '../stores/elementsStore';
import { useSelectionStore } from '../stores/selectionStore';

/** What a shape says: its own text, its label, or its name. A label by itself says nothing. */
export function labelOf(
  el: MavisElement,
  elements: ReadonlyMap<string, MavisElement>,
): string | null {
  if (el.type === 'portal') return el.label || null;
  if (el.type === 'frame') return el.name?.trim() || null;
  if (el.type === 'text') return el.containerId ? null : el.text;
  // (By its titles; the palette looks in every cell)
  if (isTable(el)) return tableName(el);
  for (const b of el.boundElements) {
    if (b.type !== 'text') continue;
    const t = elements.get(b.id);
    if (t?.type === 'text' && !t.isDeleted && t.text.trim()) return t.text;
  }
  return null;
}

/** What a shape is called, on one line: its name, without the list under it. */
export function shapeName(
  el: MavisElement,
  elements: ReadonlyMap<string, MavisElement>,
): string | null {
  const label = labelOf(el, elements);
  if (!label?.trim() || isTable(el)) return label;
  const name = (el.type === 'text' ? label : nameIn(el, label)) ?? label;
  return name.replace(/\s+/g, ' ').trim() || null;
}

/** A diagram by where it is: "Shop › Payments". */
export function pathTitle(diagrams: ReadonlyMap<string, Diagram>, id: string): string {
  const parts: string[] = [];
  let current: Diagram | undefined = diagrams.get(id);
  while (current && parts.length < 20) {
    parts.unshift(current.title);
    current = current.parentDiagramId ? diagrams.get(current.parentDiagramId) : undefined;
  }
  return parts.join(' › ');
}

/** Case-insensitive match; prefix and word-start matches rank higher. */
export function matchScore(text: string, query: string): number {
  if (!query) return 1;
  const t = text.toLowerCase();
  const idx = t.indexOf(query.toLowerCase());
  if (idx < 0) return 0;
  if (idx === 0) return 3;
  return /\W/.test(t[idx - 1]) ? 2 : 1;
}

/** To search the whole map: fetch the levels nobody has opened yet, and what's new on others. */
export function loadEveryLevel(): void {
  // (What doesn't load isn't found: offline, what's here still is)
  catchUpLevels().catch(() => undefined);
}

/**
 * A shape someone points to, as it is now: on the diagram it was on, or on
 * another it has been moved to since. Undefined if it's gone.
 */
export async function findShapeNow(
  diagramId: string,
  shapeId: string,
): Promise<MavisElement | undefined> {
  const now = () => shapeNow(shapeId, useElementsStore.getState().elements);
  if (!now()) await loadDiagramElements(diagramId).catch(() => undefined);
  // (Not there: it may be on one that hasn't been opened yet)
  if (!now()) await catchUpLevels().catch(() => undefined);
  return now();
}

/** Open a diagram on one of its shapes (or a table's cell), selected. Just the diagram, if it's gone. */
export async function goToShape(diagramId: string, shapeId: string): Promise<void> {
  const goTo = (id: string): boolean => {
    const { diagrams, activeDiagramId, navigateToDiagram } = useDiagramStore.getState();
    if (!diagrams.has(id)) return false;
    if (activeDiagramId !== id) navigateToDiagram(id);
    return true;
  };
  const inTable = parseCellTextId(shapeId);
  const id = inTable?.tableId ?? shapeId;
  const at = shapeNow(id, useElementsStore.getState().elements)?.diagramId ?? diagramId;
  if (!goTo(at)) return;
  const found = await findShapeNow(at, id);
  // Someone who went on elsewhere while it loaded isn't brought back
  if (!found || useDiagramStore.getState().activeDiagramId !== at || !goTo(found.diagramId)) return;
  const { elements } = useElementsStore.getState();
  // Labels are found by text, but the shape is what gets selected
  const holder =
    found.type === 'text' && found.containerId ? elements.get(found.containerId) : null;
  useSelectionStore.getState().select((holder ?? found).id);
  if (inTable && isTable(found)) pickCell(found, inTable.cell);
  // Let the canvas pick up the new diagram before zooming
  await new Promise((r) => requestAnimationFrame(r));
  getCanvasController()?.zoomToSelection();
}
