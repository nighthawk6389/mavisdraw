import {
  detailWidth,
  iconById,
  iconOf,
  iconPlacement,
  inkOn,
  labelSideOf,
  pathPolygons,
  shadeOf,
  shapePaths,
  stencilById,
  STEADY_HAND,
  tilePath,
  wordsBox,
} from '@mavisdraw/export/library';
import { placedOn } from '@mavisdraw/math';
import type {
  ImageElement,
  LabelSide,
  LinearElement,
  MavisElement,
  RectangleElement,
  TextElement,
} from '@mavisdraw/types';
import type { ExcalidrawElement } from './types';
import { linesOf } from './words';

/**
 * Shapes Excalidraw doesn't have, drawn there out of lines: a database with
 * its lid, a hexagon, a topic with its icon. The pieces are one group, with
 * an unseen box that holds the label and that connectors end on. What the
 * shape was is noted on them (as `customData`, which Excalidraw keeps), so
 * that read here again it's that shape, wherever it was moved and whatever
 * colour it was given there.
 */

/** The shape an element stands for. */
interface ShapeNote {
  type: string;
  stencil?: string;
  icon?: string;
  labelSide?: LabelSide;
}
/** What's noted on a connector's label that stands beside its line: where that is. */
type LineLabel = { type: 'label' } & Pick<LinearElement, 'labelOffset' | 'labelPosition'>;
/** What's noted on an element: what it stands for, or what part it is of that. */
export type Note = ShapeNote | LineLabel | 'body' | 'piece' | 'label';

export const isShapeNote = (note: Note | null | undefined): note is ShapeNote =>
  typeof note === 'object' && note !== null && note.type !== 'label';

/** What to note on a label that isn't in its shape, or on its line; null for one that is. */
export function labelNote(holder: MavisElement, note: Note | undefined): Note | null {
  if (holder.type === 'arrow' || holder.type === 'line') {
    const { labelOffset, labelPosition } = holder;
    return labelOffset ? { type: 'label', labelOffset, labelPosition } : null;
  }
  return isShapeNote(note) && note.labelSide ? 'label' : null;
}

/** The types a note can say: those that are only a box, whatever's drawn in it. */
const TYPES = new Set(['rectangle', 'ellipse', 'diamond', 'triangle', 'cylinder', 'queue']);

const NO_FILL = { backgroundColor: 'transparent', fillStyle: 'none' } as const;

/** Whether Excalidraw has a shape as it is, but for its icon (a note is a square there). */
const isThere = ({ type, stencil }: RectangleElement) =>
  type === 'rectangle'
    ? !stencil || stencil === 'sticky-note'
    : type === 'ellipse' || type === 'diamond';

/** What's noted of a shape Excalidraw has nothing like, or not all of. */
function noteOf(el: RectangleElement): ShapeNote | null {
  const icon = iconById(el.icon) ? { icon: el.icon! } : {};
  const side = labelSideOf(el) as LabelSide | null;
  const labelSide = side ? { labelSide: side } : {};
  const stencil = el.type === 'rectangle' && el.stencil ? { stencil: el.stencil } : {};
  const note = { type: el.type, ...stencil, ...icon, ...labelSide };
  return Object.keys(note).length > 1 || !isThere(el) ? note : null;
}

/** The lines a path draws: each from its first point, a closed one back to it. */
const linesIn = (path: string): [number, number][][] =>
  path.split(/(?=M)/).flatMap((part) => {
    const [points] = pathPolygons(part);
    return points ? [/Z/.test(part) ? [...points, points[0]] : points] : [];
  });

/** An icon as a picture. */
function pictureOf(paths: string[], ink: string): string {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 24 24" fill="none" ` +
    `stroke="${ink}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">` +
    `${paths.map((d) => `<path d="${d}"/>`).join('')}</svg>`;
  return `data:image/svg+xml;base64,${btoa(svg)}`;
}

/** A shape as its pieces, from the back to the front, the box that stands for it last. */
function inPieces(
  el: RectangleElement,
  note: ShapeNote,
  label: TextElement | undefined,
  notes: Map<string, Note>,
): MavisElement[] {
  const { width: w, height: h } = el;
  if (!(w > 0) || !(h > 0)) return [el];
  const { stencil: _stencil, icon: _icon, labelSide: _side, link: _link, ...plain } = el;
  const part = { ...plain, groupIds: [...el.groupIds, `${el.id}-shape`], boundElements: [] };
  const out: MavisElement[] = [];
  const named = (kind: 'body' | 'piece') => {
    const id = `${el.id}-${kind}-${out.length}`;
    notes.set(id, kind);
    return id;
  };
  const draw = (paths: string[], look: Partial<MavisElement>, kind: 'body' | 'piece' = 'piece') => {
    for (const points of paths.flatMap(linesIn)) {
      const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)];
      const [left, top] = [Math.min(...xs), Math.min(...ys)];
      const size = { width: Math.max(...xs) - left, height: Math.max(...ys) - top };
      const [x0, y0] = points[0];
      // (A line is at its first point, and is turned about its own middle)
      const at = placedOn(el, { x: left, y: top, ...size });
      out.push({
        ...part,
        ...look,
        id: named(kind),
        type: 'line',
        ...size,
        x: at.x + x0 - left,
        y: at.y + y0 - top,
        points: points.map(([x, y]) => [x - x0, y - y0]),
        startBinding: null,
        endBinding: null,
        routingMode: 'straight',
        startArrowhead: 'none',
        endArrowhead: 'none',
      } as LinearElement);
    }
  };
  const face = (backgroundColor: string, opacity = 1) => ({
    backgroundColor,
    fillStyle: 'solid' as const,
    strokeColor: 'transparent',
    roughness: Math.min(STEADY_HAND, el.roughness),
    opacity: el.opacity * opacity,
  });
  const onInk = inkOn(el.strokeColor);

  const paths = isThere(el) ? null : shapePaths(el);
  if (paths) {
    const tone = shadeOf(el);
    draw([paths.body].filter(Boolean), {}, 'body');
    draw(paths.shade ?? [], face(tone.color, tone.opacity));
    draw(paths.solid ?? [], face(el.strokeColor));
    if (paths.open) draw([paths.open], NO_FILL, paths.body ? 'piece' : 'body');
    const thin = { strokeWidth: detailWidth(el.strokeWidth), strokeStyle: 'solid' as const };
    draw(paths.details, { ...NO_FILL, ...thin });
    draw(paths.spots ?? [], face(onInk));
    draw(paths.glyph ?? [], {
      ...NO_FILL,
      strokeColor: onInk,
      strokeWidth: paths.glyphWidth ?? 1.5,
      strokeStyle: 'solid',
      roughness: 0,
    });
  }

  const icon = iconById(iconOf(el));
  const at = icon && iconPlacement(el, label ? wordsIn(el, label) : null);
  if (icon && at) {
    if (at.tile) draw([tilePath(at.tile)], face(el.strokeColor));
    out.push({
      ...part,
      ...placedOn(el, { x: at.x, y: at.y, width: at.size, height: at.size }),
      id: named('piece'),
      type: 'image',
      imageUrl: pictureOf(icon.paths, at.tile ? onInk : el.strokeColor),
      aspectRatio: 1,
    } as ImageElement);
  }
  if (out.length === 0 && !paths) return [el];

  notes.set(el.id, note);
  const { groupIds } = part;
  if (!paths) return [{ ...el, groupIds }, ...out];
  const unseen = { ...NO_FILL, strokeColor: 'transparent', roundness: 0 };
  return [...out, { ...plain, ...unseen, link: el.link, groupIds, type: 'rectangle' }];
}

/** Where a shape's words are, in its own coordinates: its icon keeps clear of them. */
function wordsIn(el: MavisElement, label: TextElement) {
  const { lines, width } = linesOf(label);
  return wordsBox(el, label, { width, height: lines.length * label.fontSize * label.lineHeight });
}

/** Elements with every shape Excalidraw doesn't have in pieces, and what's to be noted on each. */
export function withoutOtherShapes(elements: readonly MavisElement[]) {
  const notes = new Map<string, Note>();
  const labels = new Map(
    elements.flatMap((el) =>
      el.type === 'text' && el.containerId && !el.isDeleted ? [[el.containerId, el]] : [],
    ),
  );
  const drawn = elements.flatMap((el) => {
    if (el.isDeleted || !TYPES.has(el.type)) return [el];
    const shape = el as RectangleElement;
    const note = noteOf(shape);
    if (!note) return [el];
    const pieces = inPieces(shape, note, labels.get(el.id), notes);
    // (All of it's there, but for what it's called)
    if (pieces.length === 1) notes.set(el.id, note);
    return pieces;
  });
  return { elements: drawn, notes };
}

/** What a file notes on an element, if it's one of ours and says something we have. */
export function readNote({ customData }: ExcalidrawElement): Note | null {
  const said = customData?.mavisdraw as Note | undefined;
  if (said === 'body' || said === 'piece' || said === 'label') return said;
  if (typeof said !== 'object' || said === null) return null;
  if (said.type === 'label') return readLineLabel(said as LineLabel);
  if (!isShapeNote(said) || !TYPES.has(said.type)) return null;
  const { type, stencil, icon } = said;
  const side = labelSideOf(said) as LabelSide | null;
  return {
    type,
    ...(type === 'rectangle' && stencilById(stencil) ? { stencil } : {}),
    ...(iconById(icon) ? { icon } : {}),
    ...(side ? { labelSide: side } : {}),
  };
}

function readLineLabel({ labelOffset: by, labelPosition: at }: LineLabel): LineLabel | null {
  if (!Array.isArray(by) || by.length !== 2 || !by.every(Number.isFinite)) return null;
  const labelPosition = Number.isFinite(at) ? Math.min(1, Math.max(0, at!)) : undefined;
  return {
    type: 'label',
    labelOffset: [by[0], by[1]],
    ...(labelPosition !== undefined && { labelPosition }),
  };
}

/**
 * An element that stands for a shape of ours as that shape, with the looks
 * its outline has (what stands for it may be unseen).
 */
export function restored(
  [el]: MavisElement[],
  note: ShapeNote,
  body: Partial<MavisElement> | undefined,
): MavisElement[] {
  if (!el) return [];
  const { roundness, ...plain } = el as RectangleElement;
  const { stencil, icon, labelSide } = note;
  const more = { ...(icon ? { icon } : {}), ...(labelSide ? { labelSide } : {}) };
  if (stencil === 'sticky-note' && el.type === 'rectangle') {
    return [{ ...plain, ...more, roundness: 0, stencil, fillStyle: 'solid', strokeWidth: 0 }];
  }
  // (Made another shape there, it's that)
  if (isThere(note as RectangleElement)) return [{ ...el, ...more }];
  const box = note.type === 'rectangle' ? { stencil, roundness: 0 } : {};
  return [{ ...plain, ...body, ...more, ...box, type: note.type } as MavisElement];
}

/** Elements with the labels that go beside them on them again, not only in a group with them. */
export function withLabelsBeside(
  elements: MavisElement[],
  given: readonly ExcalidrawElement[],
  idOf: (id: string) => string | undefined,
): MavisElement[] {
  /** By the group each is in with what it's a label of. */
  const labels = new Map<string, { id: string; line: LineLabel | null }>();
  for (const { id, type, groupIds = [], customData } of given) {
    const note =
      type === 'text' && customData ? readNote({ customData } as ExcalidrawElement) : null;
    if (note === null || isShapeNote(note) || note === 'body' || note === 'piece') continue;
    if (groupIds[0]) labels.set(groupIds[0], { id, line: note === 'label' ? null : note });
  }
  if (labels.size === 0) return elements;
  const byId = new Map(elements.map((el) => [el.id, el]));
  const holders = new Map<string, string>();
  const lines = new Map<string, LineLabel>();
  for (const { id, groupIds = [] } of given) {
    const el = byId.get(idOf(id) ?? '');
    if (!el) continue;
    const isLine = el.type === 'arrow' || el.type === 'line';
    if (!isLine && !(el as RectangleElement).labelSide) continue;
    const label = groupIds.map((group) => labels.get(group)).find((l) => l && !!l.line === isLine);
    const text = label && idOf(label.id);
    if (!text || holders.has(text)) continue;
    holders.set(text, el.id);
    if (label.line) lines.set(el.id, label.line);
  }
  const labelOf = new Map([...holders].map(([text, shape]) => [shape, text]));
  return elements.map((el) => {
    const text = labelOf.get(el.id);
    if (text) {
      const { type: _label, ...place } = lines.get(el.id) ?? { type: 'label' };
      const boundElements = [...el.boundElements, { id: text, type: 'text' as const }];
      return { ...el, ...place, boundElements } as MavisElement;
    }
    if (el.type !== 'text' || !holders.has(el.id)) return el;
    const { autoResize: _own, ...label } = el;
    return { ...label, containerId: holders.get(el.id)! };
  });
}
