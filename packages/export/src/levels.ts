import type { MavisElement, PortalElement, TextElement } from '@mavisdraw/types';
import { computeElementsBounds } from './utils/bounds.js';

/** Between one level and the next in a picture of several. */
const LEVEL_GAP = 96;
/** How wide such a picture is for its height, before what the rows leave empty. */
const PICTURE_SHAPE = 2;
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

/** A level's shapes, with its name above them. */
export function withHeading(id: string, level: MavisElement[], name: string): MavisElement[] {
  const bounds = computeElementsBounds(level.filter((el) => !el.isDeleted));
  if (!bounds) return level;
  return [heading(id, name, bounds.x, bounds.y - TITLE.gap), ...level];
}

/**
 * Several levels as one picture, each with its name above it: the first on
 * top, then the rest in rows, read like a page. (Every level is drawn around
 * the same origin, so as they are they'd cover each other; and one under
 * another, dozens make a column too long to draw or look at.) One level alone
 * stays where it is, without a heading.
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

  const parts = drawn.map(([id, level]) => {
    const shapes = withHeading(id, level, nameOf(id));
    return { shapes, box: computeElementsBounds(shapes)! };
  });
  const area = parts.reduce(
    (sum, { box }) => sum + (box.width + LEVEL_GAP) * (box.height + LEVEL_GAP),
    0,
  );
  const room = Math.max(...parts.map(({ box }) => box.width), Math.sqrt(area * PICTURE_SHAPE));
  const out: MavisElement[] = [];
  let [left, top, tallest] = [0, 0, 0];
  parts.forEach(({ shapes, box }, i) => {
    if (i === 1 || (left > 0 && left + box.width > room)) {
      top += tallest + LEVEL_GAP;
      [left, tallest] = [0, 0];
    }
    const [dx, dy] = [left - box.x, top - box.y];
    for (const el of shapes) out.push({ ...el, x: el.x + dx, y: el.y + dy });
    left += box.width + LEVEL_GAP;
    tallest = Math.max(tallest, box.height);
  });
  return out;
}

/** A level's name, its foot at `bottom`. */
function heading(diagramId: string, name: string, x: number, bottom: number): TextElement {
  // (On one line, whatever it's called)
  const text = name.replace(/\s+/g, ' ').trim() || 'Untitled';
  const height = TITLE.size * TITLE.lineHeight;
  return {
    id: `level-${diagramId}`,
    type: 'text',
    diagramId,
    x,
    y: bottom - height,
    width: Math.ceil(text.length * TITLE.size * 0.62),
    height,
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
