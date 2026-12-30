import type { Diagram, MavisElement, TextElement } from '@mavisdraw/types';
import { diffElementMaps } from '../../stores/history';
import { buildTreeForParent, type DiagramTreeNode } from '../../stores/diagramStore';

/** Up to this many levels, the list shows all of them; past it, only the way to where you are. */
export const SHOW_ALL = 40;

/** A level someone folded or unfolded themselves, and where they were then. */
export interface Fold {
  open: boolean;
  at: string;
}

/** One line of the list. */
export interface LevelRow {
  diagram: Diagram;
  depth: number;
  parentId: string | null;
  hasChildren: boolean;
  open: boolean;
}

/**
 * The lines of the list of levels, top to bottom. What someone folded stays
 * folded, but the way to the level on screen is always open: going somewhere
 * inside a folded level opens it again.
 */
export function levelRows(
  diagrams: ReadonlyMap<string, Diagram>,
  path: readonly string[],
  folds: ReadonlyMap<string, Fold>,
): LevelRow[] {
  const active = path[path.length - 1];
  const above = new Set(path.slice(0, -1));
  const rows: LevelRow[] = [];
  const isOpen = (id: string): boolean => {
    const fold = folds.get(id);
    if (above.has(id) && fold?.at !== active) return true;
    return fold?.open ?? (diagrams.size <= SHOW_ALL || id === path[0]);
  };
  const add = (nodes: DiagramTreeNode[], depth: number, parentId: string | null) => {
    for (const { diagram, children } of nodes) {
      const hasChildren = children.length > 0;
      const open = hasChildren && isOpen(diagram.id);
      rows.push({ diagram, depth, parentId, hasChildren, open });
      if (open) add(children, depth + 1, diagram.id);
    }
  };
  add(buildTreeForParent(diagrams as Map<string, Diagram>, null), 0, null);
  return rows;
}

let countedFrom: Map<string, MavisElement> | null = null;
let countedKey = '';

/**
 * Which diagram an element counts towards, if any: what people would call a
 * shape, not the lines between them or the words in them.
 */
const countsFor = (el: MavisElement | undefined): string | null => {
  if (!el || el.isDeleted || el.type === 'arrow' || el.type === 'line') return null;
  if (el.type === 'text' && (el as TextElement).containerId) return null;
  return el.diagramId;
};

/**
 * "diagramId:count|…" for the shapes on each diagram — stable while only
 * positions change. Evaluated on every store change (each pointer move of a
 * drag), so it starts from the last answer and the changes since (the diff
 * undo history already worked out for this update), counting again only when
 * something was added, removed or moved to another diagram.
 */
export function elementCountsKey(elements: Map<string, MavisElement>): string {
  if (elements === countedFrom) return countedKey;
  if (countedFrom) {
    const before = countedFrom;
    const same = diffElementMaps(before, elements).every(
      (id) => countsFor(before.get(id)) === countsFor(elements.get(id)),
    );
    if (same) {
      countedFrom = elements;
      return countedKey;
    }
  }
  const counts: Record<string, number> = {};
  for (const el of elements.values()) {
    const on = countsFor(el);
    if (on) counts[on] = (counts[on] ?? 0) + 1;
  }
  countedFrom = elements;
  countedKey = Object.keys(counts)
    .sort()
    .map((id) => `${id}:${counts[id]}`)
    .join('|');
  return countedKey;
}

export function parseCountsKey(key: string): Map<string, number> {
  const counts = new Map<string, number>();
  if (!key) return counts;
  for (const part of key.split('|')) {
    const at = part.lastIndexOf(':');
    counts.set(part.slice(0, at), Number(part.slice(at + 1)));
  }
  return counts;
}
