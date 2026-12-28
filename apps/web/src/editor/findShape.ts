import type { Diagram, MavisElement } from '@mavisdraw/types';
import { nameIn } from '@mavisdraw/llm';
import { isTable, parseCellTextId, tableWords } from '@mavisdraw/math';
import { getCanvasController } from '../components/canvas/canvasController';
import { pickCell } from './cells';
import { loadDiagramElements } from '../services/diagramSync';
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
  if (isTable(el)) return (tableWords(el)[0] ?? []).filter((w) => w.trim()).join(', ') || null;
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
  if (!label?.trim()) return null;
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

/** To search the whole map: fetch the levels nobody has opened yet. */
export function loadEveryLevel(): void {
  for (const id of useDiagramStore.getState().diagrams.keys()) {
    loadDiagramElements(id).catch(() => undefined);
  }
}

/** Open a diagram on one of its shapes (or a table's cell), selected. Just the diagram, if it's gone. */
export async function goToShape(diagramId: string, shapeId: string): Promise<void> {
  const diagrams = useDiagramStore.getState();
  if (!diagrams.diagrams.has(diagramId)) return;
  if (diagrams.activeDiagramId !== diagramId) diagrams.navigateToDiagram(diagramId);
  await loadDiagramElements(diagramId).catch(() => undefined);
  // Someone who went on elsewhere while it loaded isn't brought back
  if (useDiagramStore.getState().activeDiagramId !== diagramId) return;
  const { elements } = useElementsStore.getState();
  const inTable = parseCellTextId(shapeId);
  const found = elements.get(inTable?.tableId ?? shapeId);
  if (!found || found.isDeleted || found.diagramId !== diagramId) return;
  // Labels are found by text, but the shape is what gets selected
  const holder =
    found.type === 'text' && found.containerId ? elements.get(found.containerId) : null;
  useSelectionStore.getState().select((holder ?? found).id);
  if (inTable && isTable(found)) pickCell(found, inTable.cell);
  // Let the canvas pick up the new diagram before zooming
  await new Promise((r) => requestAnimationFrame(r));
  getCanvasController()?.zoomToSelection();
}
