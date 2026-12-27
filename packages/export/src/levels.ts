import type { MavisElement, PortalElement, TextElement } from '@mavisdraw/types';
import { computeElementsBounds } from './utils/bounds.js';

/** Between one level and the next in a picture of several. */
const LEVEL_GAP = 96;
/** A level's name, above it. */
const TITLE = { size: 28, lineHeight: 1.25, gap: 24 };

/**
 * A diagram and the ones nested in it, all the way down, as a reader would go
 * through them: each system followed by what's in it, in the order they stand
 * on their level (top to bottom, left to right). Each once, and none that's
 * empty except the first.
 */
export function levelsBelow(rootDiagramId: string, elements: Iterable<MavisElement>): string[] {
  const byLevel = new Map<string, MavisElement[]>();
  for (const el of elements) {
    if (el.isDeleted) continue;
    const level = byLevel.get(el.diagramId);
    if (level) level.push(el);
    else byLevel.set(el.diagramId, [el]);
  }
  const found = new Set<string>();
  const visit = (id: string) => {
    if (found.has(id)) return;
    found.add(id);
    const portals = (byLevel.get(id) ?? [])
      .filter((el): el is PortalElement => el.type === 'portal')
      .sort((a, b) => a.y - b.y || a.x - b.x);
    for (const { targetDiagramId } of portals) {
      if (targetDiagramId && byLevel.has(targetDiagramId)) visit(targetDiagramId);
    }
  };
  visit(rootDiagramId);
  return [...found];
}

/**
 * Several levels as one picture: one under another, each with its name above
 * it. (Every level is drawn around the same origin, so as they are they'd
 * cover each other.) One level alone stays where it is, without a heading.
 */
export function stackLevels(
  levels: string[],
  elements: Iterable<MavisElement>,
  nameOf: (diagramId: string) => string,
): MavisElement[] {
  const byLevel = new Map(levels.map((id) => [id, [] as MavisElement[]]));
  for (const el of elements) if (!el.isDeleted) byLevel.get(el.diagramId)?.push(el);
  const drawn = [...byLevel].filter(([, level]) => level.length > 0);
  if (drawn.length < 2) return drawn.flatMap(([, level]) => level);

  const out: MavisElement[] = [];
  let top = 0;
  for (const [id, level] of drawn) {
    const bounds = computeElementsBounds(level)!;
    const title = heading(id, nameOf(id), top);
    const dx = -bounds.x;
    const dy = top + title.height + TITLE.gap - bounds.y;
    out.push(title, ...level.map((el) => ({ ...el, x: el.x + dx, y: el.y + dy })));
    top += title.height + TITLE.gap + bounds.height + LEVEL_GAP;
  }
  return out;
}

function heading(diagramId: string, name: string, y: number): TextElement {
  // (On one line, whatever it's called)
  const text = name.replace(/\s+/g, ' ').trim() || 'Untitled';
  return {
    id: `level-${diagramId}`,
    type: 'text',
    diagramId,
    x: 0,
    y,
    width: Math.ceil(text.length * TITLE.size * 0.62),
    height: TITLE.size * TITLE.lineHeight,
    angle: 0,
    opacity: 100,
    strokeColor: '#1e1e1e',
    backgroundColor: 'transparent',
    fillStyle: 'none',
    strokeWidth: 1,
    strokeStyle: 'solid',
    roughness: 0,
    seed: 1,
    renderMode: 'clean',
    layerId: 'default',
    groupIds: [],
    isLocked: false,
    isDeleted: false,
    boundElements: [],
    version: 1,
    updatedAt: 0,
    text,
    runs: [{ text, bold: true }],
    fontSize: TITLE.size,
    fontFamily: 'sans-serif',
    textAlign: 'left',
    verticalAlign: 'top',
    containerId: null,
    lineHeight: TITLE.lineHeight,
  };
}
