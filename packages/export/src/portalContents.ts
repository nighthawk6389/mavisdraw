import type { MavisElement, PortalElement, RectangleElement, TextElement } from '@mavisdraw/types';
import { isTable, tableName } from '@mavisdraw/math';
import { isStickyNote } from './stencils.js';

interface Level {
  /** Its labelled shapes, tables and nested systems, and its free text, where they are. */
  named: { name: string; x: number; y: number; componentId?: string }[];
  written: { text: string; x: number; y: number }[];
  /** The components drawn on it. */
  components: Set<string>;
  /** The nested systems that open it. */
  openedBy: PortalElement[];
}

/** Everything by the diagram it's on: one pass over a map, however many cards it has. */
const levelsOf = new WeakMap<Map<string, MavisElement>, Levels>();
const cache = new WeakMap<Map<string, MavisElement>, Map<string, string[]>>();

interface Levels {
  of: Map<string, Level>;
  /** The components with a level of their own → the diagrams their cards are on. */
  cards: Map<string, Set<string>>;
}

function levels(elements: Map<string, MavisElement>): Levels {
  const known = levelsOf.get(elements);
  if (known) return known;
  const all = new Map<string, Level>();
  const cards: Levels['cards'] = new Map();
  const level = (id: string): Level => {
    let at = all.get(id);
    if (!at) all.set(id, (at = { named: [], written: [], components: new Set(), openedBy: [] }));
    return at;
  };
  for (const el of elements.values()) {
    if (el.isDeleted) continue;
    const here = level(el.diagramId);
    if (el.componentId) here.components.add(el.componentId);
    if (el.type === 'portal') {
      const portal = el as PortalElement;
      if (portal.targetDiagramId) level(portal.targetDiagramId).openedBy.push(portal);
      const id = el.componentId ?? el.id;
      here.components.add(id);
      cards.set(id, (cards.get(id) ?? new Set()).add(el.diagramId));
      const name = portal.label?.trim();
      if (name)
        here.named.push({ name, x: el.x, y: el.y, componentId: el.componentId ?? undefined });
      continue;
    }
    if (isTable(el)) {
      const name = tableName(el);
      if (name)
        here.named.push({ name, x: el.x, y: el.y, componentId: el.componentId ?? undefined });
      continue;
    }
    if (el.type !== 'text') continue;
    const text = (el as TextElement).text.trim();
    if (!text) continue;
    const container = (el as TextElement).containerId;
    if (!container) {
      here.written.push({ text, x: el.x, y: el.y });
      continue;
    }
    const shape = elements.get(container);
    // Connector labels say how, not what
    if (!shape || shape.isDeleted || shape.type === 'arrow' || shape.type === 'line') continue;
    // …and sticky notes are about the diagram, not in the system
    if (isStickyNote(shape as RectangleElement)) continue;
    here.named.push({
      name: text.split('\n')[0],
      x: shape.x,
      y: shape.y,
      componentId: shape.componentId ?? undefined,
    });
  }
  const found = { of: all, cards };
  levelsOf.set(elements, found);
  return found;
}

const asRead = (a: { x: number; y: number }, b: { x: number; y: number }) => a.y - b.y || a.x - b.x;

/**
 * The names of what's in a diagram (its labelled shapes, tables and nested
 * systems), top to bottom, left to right: what a nested system's card lists, so a map
 * says what each part holds without opening it. Not itself, nor what it's
 * shown working with there: things drawn beside its card or further up, or
 * whose own card is on another level. When
 * that's all there is, what's written about it. Cached per elements map.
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

  const { of: all, cards } = levels(elements);
  const here = all.get(diagramId);
  const outside = new Set<string>();
  // Up through the levels it's in (one could be drawn inside itself)
  const seen = new Set<string>([diagramId]);
  const up = [...(here?.openedBy ?? [])];
  for (let portal = up.pop(); portal; portal = up.pop()) {
    outside.add(portal.componentId ?? portal.id);
    if (seen.has(portal.diagramId)) continue;
    seen.add(portal.diagramId);
    const above = all.get(portal.diagramId);
    for (const id of above?.components ?? []) outside.add(id);
    up.push(...(above?.openedBy ?? []));
  }
  const own = (here?.named ?? []).filter(({ name, componentId: id }) => {
    // ("12 more": a map's box for the rest of those around it)
    if (!id) return !/^\d+ more$/.test(name);
    const on = cards.get(id);
    return !outside.has(id) && (!on || on.has(diagramId));
  });
  let names = [...own].sort(asRead).map((n) => n.name);
  if (names.length === 0) {
    const [first] = [...(here?.written ?? [])].sort(asRead);
    names = first ? first.text.split('\n').map((line) => line.trim()) : [];
  }
  names = Array.from(new Set(names.filter(Boolean))).slice(0, limit);
  byDiagram.set(diagramId, names);
  return names;
}
