import type {
  LinearElement,
  MavisElement,
  PortalElement,
  RectangleElement,
  TextElement,
  TriangleElement,
} from '@mavisdraw/types';
import { formatted, nameText, placedOn, textRuns } from '@mavisdraw/math';
import { wrapWords } from '@mavisdraw/export/layout';
import { labelSideOf, PORTAL_PAPER } from '@mavisdraw/export/library';

/**
 * What stands in for a shape in the files of an app that has nothing like it:
 * shapes it does have, under the same id, so connectors still end on them.
 * (Tables have theirs in tables.ts.)
 */

/** The names of what's in a diagram, for a nested system to list. */
export type ContentsOf = (diagramId: string) => string[];

const PAD = 10;
const LINE = 1.25;

/**
 * A nested system as a box that looks like its card: its name at the top and,
 * under it, the names of what's inside, as many as fit.
 */
export function systemAsBox(portal: PortalElement, contentsOf?: ContentsOf): MavisElement[] {
  const {
    targetDiagramId,
    label,
    runs: _runs,
    thumbnailDataUrl: _thumbnail,
    portalStyle,
    githubLink: _github,
    codePath: _path,
    ...rest
  } = portal;
  const badge = portalStyle === 'badge';
  const box: RectangleElement = {
    ...rest,
    type: 'rectangle',
    roundness: 12,
    // (A card is never see-through)
    ...(rest.backgroundColor === 'transparent' ? { backgroundColor: PORTAL_PAPER } : {}),
    fillStyle: 'solid',
  };
  const name = nameText(label.trim() ? portal : { ...portal, label: 'Nested diagram' });
  const { fontSize } = name;
  const width = Math.max(1, portal.width - PAD * 2);
  const high = (text: string) => wrapWords(text, width, fontSize).length;
  const room = Math.floor((portal.height - PAD * 2) / (fontSize * LINE)) - high(name.text) - 1;
  const inside = badge || !targetDiagramId ? [] : (contentsOf?.(targetDiagramId) ?? []);
  const shown = inside.length > room ? inside.slice(0, Math.max(0, room - 1)) : inside;
  const left = inside.length - shown.length;
  const list = [
    ...shown.map((line) => cut(`· ${line}`, width, fontSize)),
    ...(left > 0 && room > 0 ? [`+${left} more`] : []),
  ];
  const { text, runs } = formatted([
    ...textRuns(name),
    ...(list.length > 0 ? [{ text: `\n\n${list.join('\n')}` }] : []),
  ]);
  const height = Math.min(high(text) * fontSize * LINE, Math.max(1, portal.height - PAD));
  const words: TextElement = {
    ...name,
    id: `${portal.id}-text`,
    ...placedOn(portal, { x: PAD, y: badge ? (portal.height - height) / 2 : PAD, width, height }),
    groupIds: portal.groupIds,
    text,
    runs,
    textAlign: badge ? 'center' : 'left',
    verticalAlign: badge ? 'middle' : 'top',
    containerId: portal.id,
  };
  return [{ ...box, boundElements: [...box.boundElements, { id: words.id, type: 'text' }] }, words];
}

/** Words on one line, cut to about the width there is. */
function cut(text: string, width: number, fontSize: number): string {
  const fits = Math.max(2, Math.floor(width / (fontSize * 0.56)));
  return text.length > fits ? `${text.slice(0, fits - 1).trimEnd()}…` : text;
}

/** Elements with every nested system as a box, where it was in the stack. */
export const withoutSystems = (
  elements: readonly MavisElement[],
  contentsOf?: ContentsOf,
): MavisElement[] =>
  elements.flatMap((el) =>
    el.type === 'portal' && !el.isDeleted ? systemAsBox(el, contentsOf) : [el],
  );

/**
 * A triangle as a closed line, and an unseen box round it, in one group: the
 * box is what holds its label, and what connectors end on.
 */
export function triangleAsLine(el: TriangleElement): MavisElement[] {
  const { width: w, height: h } = el;
  const groupIds = [...el.groupIds, `${el.id}-triangle`];
  const line: LinearElement = {
    ...el,
    id: `${el.id}-outline`,
    type: 'line',
    groupIds,
    boundElements: [],
    link: undefined,
    points: [
      [0, 0],
      [w / 2, h],
      [-w / 2, h],
      [0, 0],
    ],
    // (From its tip, which a line's points start at)
    x: el.x + w / 2,
    startBinding: null,
    endBinding: null,
    routingMode: 'straight',
    startArrowhead: 'none',
    endArrowhead: 'none',
  };
  const box: RectangleElement = {
    ...el,
    type: 'rectangle',
    groupIds,
    strokeColor: 'transparent',
    backgroundColor: 'transparent',
    roundness: 0,
  };
  return [line, box];
}

export const withoutTriangles = (elements: readonly MavisElement[]): MavisElement[] =>
  elements.flatMap((el) => (el.type === 'triangle' && !el.isDeleted ? triangleAsLine(el) : [el]));

/**
 * A label beside its shape, for apps whose labels are only ever inside
 * theirs: words of its own, in one group with the shape.
 */
export function withoutLabelsBeside(elements: readonly MavisElement[]): MavisElement[] {
  const beside = new Set(
    elements.filter((el) => !el.isDeleted && standsApart(el)).map((el) => el.id),
  );
  if (beside.size === 0) return [...elements];
  const grouped = (el: MavisElement, shape: string) => [...el.groupIds, `${shape}-labelled`];
  const words = new Set<string>();
  const freed = elements.map((el): MavisElement => {
    if (el.type !== 'text' || !el.containerId || !beside.has(el.containerId)) return el;
    words.add(el.id);
    return { ...el, containerId: null, groupIds: grouped(el, el.containerId) };
  });
  return freed.map((el) =>
    el.boundElements.some(({ id }) => words.has(id))
      ? {
          ...el,
          boundElements: el.boundElements.filter(({ id }) => !words.has(id)),
          groupIds: grouped(el, el.id),
        }
      : el,
  );
}

/** Whether an element's label isn't in it, or on it: beside a shape, or dragged off its line. */
const standsApart = (el: MavisElement) =>
  el.type === 'arrow' || el.type === 'line'
    ? !!el.labelOffset?.some((by) => by !== 0)
    : !!labelSideOf({ ...el, stencil: stencilOf(el) });

const stencilOf = (el: MavisElement) => (el.type === 'rectangle' ? el.stencil : undefined);
