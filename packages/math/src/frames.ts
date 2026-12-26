import type { FrameElement, LinearElement, MavisElement } from '@mavisdraw/types';

/** A frame's name above it, at 100%: how large, how high it stands, and its gap to the frame. */
export const FRAME_TITLE = { fontSize: 14, height: 18, gap: 7 } as const;

/** A new frame's outline: thin and grey, so what's in it stands out. */
export const FRAME_STROKE = '#868e96';

export const isFrame = (el: Pick<MavisElement, 'type'> | null | undefined): el is FrameElement =>
  el?.type === 'frame';

/** The colour of a frame's name: its outline's, darker when that's the default grey. */
export const frameInk = (frame: Pick<MavisElement, 'strokeColor'>): string =>
  frame.strokeColor === FRAME_STROKE ? '#495057' : frame.strokeColor;

/**
 * Frames are drawn beneath everything else, the larger beneath the smaller
 * (one in another shows whole), whatever their stacking order. 0 when that
 * doesn't decide between the two.
 */
export function compareFrames(a: MavisElement, b: MavisElement): number {
  const fa = isFrame(a);
  const fb = isFrame(b);
  if (fa !== fb) return fa ? -1 : 1;
  return fa ? b.width * b.height - a.width * a.height : 0;
}

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const isLinear = (el: MavisElement): el is LinearElement =>
  el.type === 'line' || el.type === 'arrow' || el.type === 'freedraw';

function boxOf(el: MavisElement): Box {
  if (isLinear(el) && el.points?.length > 0) {
    const xs = el.points.map((p) => el.x + p[0]);
    const ys = el.points.map((p) => el.y + p[1]);
    return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  }
  return { x0: el.x, y0: el.y, x1: el.x + el.width, y1: el.y + el.height };
}

/** In the frame by where its middle is, and small enough to be. */
function holds(frame: Box, box: Box): boolean {
  const cx = (box.x0 + box.x1) / 2;
  const cy = (box.y0 + box.y1) / 2;
  const area = (b: Box) => (b.x1 - b.x0) * (b.y1 - b.y0);
  return (
    cx >= frame.x0 && cx <= frame.x1 && cy >= frame.y0 && cy <= frame.y1 && area(box) < area(frame)
  );
}

/**
 * What's in a frame, worked out from where things are (nothing is stored,
 * so dropping a shape in it, or drawing it round some, is all it takes):
 * shapes whose middle is inside, groups as a whole, frames that are wholly
 * inside, and connectors whose ends are. Labels aren't listed: they go
 * with their shape.
 */
export function frameContents(
  frame: MavisElement,
  elements: Iterable<MavisElement>,
): MavisElement[] {
  const outer = boxOf(frame);
  const connectors: LinearElement[] = [];
  const rest: MavisElement[] = [];
  const groups = new Map<string, Box>();
  for (const el of elements) {
    if (el.isDeleted || el.id === frame.id || el.diagramId !== frame.diagramId) continue;
    if (el.type === 'text' && el.containerId) continue;
    const group = el.groupIds?.[0];
    if (group && !frame.groupIds?.includes(group)) {
      const box = boxOf(el);
      const all = groups.get(group);
      groups.set(
        group,
        all
          ? {
              x0: Math.min(all.x0, box.x0),
              y0: Math.min(all.y0, box.y0),
              x1: Math.max(all.x1, box.x1),
              y1: Math.max(all.y1, box.y1),
            }
          : box,
      );
    }
    if (el.type === 'arrow' || el.type === 'line') connectors.push(el);
    else rest.push(el);
  }

  const inside: MavisElement[] = [];
  const ids = new Set<string>();
  const take = (el: MavisElement) => {
    inside.push(el);
    ids.add(el.id);
  };
  const groupIn = (el: MavisElement) => {
    const all = el.groupIds?.[0] ? groups.get(el.groupIds[0]) : undefined;
    return all && holds(outer, all);
  };
  const contains = (x: number, y: number) =>
    x >= outer.x0 && x <= outer.x1 && y >= outer.y0 && y <= outer.y1;
  for (const el of rest) {
    const box = groups.get(el.groupIds?.[0] ?? '') ?? boxOf(el);
    const whole = contains(el.x, el.y) && contains(el.x + el.width, el.y + el.height);
    if (holds(outer, box) && (!isFrame(el) || whole)) take(el);
  }
  for (const el of connectors) {
    const end = (binding: LinearElement['startBinding'], point: [number, number] | undefined) =>
      binding ? ids.has(binding.elementId) : !!point && contains(el.x + point[0], el.y + point[1]);
    if (
      groupIn(el) ||
      (end(el.startBinding, el.points[0]) && end(el.endBinding, el.points[el.points.length - 1]))
    ) {
      take(el);
    }
  }
  return inside;
}

/**
 * These elements, and what's in the frames among them: moving, copying or
 * exporting a frame takes its contents along. `moving`: a locked frame
 * stays, and so does what's in it.
 */
export function withFrameContents(
  elements: Map<string, MavisElement>,
  ids: Iterable<string>,
  { moving = false }: { moving?: boolean } = {},
): string[] {
  const all = new Set(ids);
  for (const id of all) {
    const frame = elements.get(id);
    if (!isFrame(frame) || frame.isDeleted || (moving && frame.isLocked)) continue;
    // (Added while going through them: a frame in the frame brings its own)
    for (const el of frameContents(frame, elements.values())) all.add(el.id);
  }
  return Array.from(all);
}

/** These elements without the ones a frame among them brings along anyway. */
export function withoutFrameContents(elements: MavisElement[]): MavisElement[] {
  const frames = elements.filter(isFrame);
  if (frames.length === 0) return elements;
  const inside = new Set(frames.flatMap((f) => frameContents(f, elements).map((el) => el.id)));
  return elements.filter((el) => !inside.has(el.id));
}

/** Which frame each element is directly in (the innermost), by element id. */
export function frameOfEach(elements: MavisElement[]): Map<string, string> {
  const frameOf = new Map<string, string>();
  // The larger first: a smaller one inside then has the last word
  const frames = elements.filter((el) => isFrame(el) && !el.isDeleted).sort(compareFrames);
  for (const frame of frames) {
    for (const el of frameContents(frame, elements)) frameOf.set(el.id, frame.id);
  }
  return frameOf;
}
