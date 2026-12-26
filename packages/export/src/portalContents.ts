import type { MavisElement, PortalElement, RectangleElement, TextElement } from '@mavisdraw/types';
import { isStickyNote } from './stencils.js';

const cache = new WeakMap<Map<string, MavisElement>, Map<string, string[]>>();

/**
 * The names of what's in a diagram (its labelled shapes and nested systems),
 * top to bottom, left to right: what a nested system's card lists, so a map
 * says what each part holds without opening it. Cached per elements map.
 */
export function portalContents(
  elements: Map<string, MavisElement>,
  diagramId: string,
  limit = 12,
): string[] {
  let byDiagram = cache.get(elements);
  if (!byDiagram) {
    byDiagram = new Map();
    cache.set(elements, byDiagram);
  }
  const hit = byDiagram.get(diagramId);
  if (hit) return hit;

  // The component itself, drawn on its own level, isn't something it holds
  const itself = new Set<string>();
  for (const el of elements.values()) {
    if (
      el.type === 'portal' &&
      !el.isDeleted &&
      (el as PortalElement).targetDiagramId === diagramId
    ) {
      itself.add(el.componentId ?? el.id);
    }
  }
  const named: { name: string; x: number; y: number }[] = [];
  for (const el of elements.values()) {
    if (el.diagramId !== diagramId || el.isDeleted) continue;
    if (el.type === 'portal') {
      const label = (el as PortalElement).label?.trim();
      if (label) named.push({ name: label, x: el.x, y: el.y });
      continue;
    }
    if (el.type !== 'text') continue;
    const container = (el as TextElement).containerId;
    if (!container) continue;
    const shape = elements.get(container);
    // Connector labels say how, not what
    if (!shape || shape.isDeleted || shape.type === 'arrow' || shape.type === 'line') continue;
    // …and sticky notes are about the diagram, not in the system
    if (isStickyNote(shape as RectangleElement)) continue;
    if (shape.componentId && itself.has(shape.componentId)) continue;
    const text = (el as TextElement).text.trim().split('\n')[0];
    if (text) named.push({ name: text, x: shape.x, y: shape.y });
  }
  named.sort((a, b) => a.y - b.y || a.x - b.x);
  const seen = new Set<string>();
  const names: string[] = [];
  for (const n of named) {
    if (seen.has(n.name)) continue;
    seen.add(n.name);
    names.push(n.name);
    if (names.length >= limit) break;
  }
  byDiagram.set(diagramId, names);
  return names;
}
