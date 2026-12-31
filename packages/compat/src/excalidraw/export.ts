import type {
  ConnectorBinding,
  ImageElement,
  MavisElement,
  RectangleElement,
  LinearElement,
  TextElement,
} from '@mavisdraw/types';
import { drawnRoute } from '@mavisdraw/export/library';
import { curveSegments, evaluateBezier, frameOfEach, webLink } from '@mavisdraw/math';
import { withoutLabelsBeside, withoutSystems, type ContentsOf } from '../standIns';
import { withoutTables } from '../tables';
import { labelNote, withoutOtherShapes } from './pieces';
import type { ExcalidrawBinding, ExcalidrawFile, ExcalidrawElement } from './types';
import {
  FONT_FAMILY_REVERSE,
  mavisRoundnessToExcalidraw,
  mapArrowheadToExcalidraw,
} from './mapping';
import { wordsAsDrawn } from './words';

/**
 * Convert MavisDraw elements to Excalidraw format.
 *
 * What Excalidraw has nothing like goes as shapes it does have, which
 * connectors still end on: a nested system as a box with its name and those
 * of what's inside (`contentsOf`), a table as a group of boxes, a database or
 * a hexagon as the lines it's drawn with (`pieces.ts`).
 */
export function exportToExcalidraw(
  given: MavisElement[],
  appState?: { viewBackgroundColor: string; gridSize: number },
  contentsOf?: ContentsOf,
): ExcalidrawFile {
  const excElements: ExcalidrawElement[] = [];
  const files: NonNullable<ExcalidrawFile['files']> = {};
  const { elements, notes } = withoutOtherShapes(
    withoutLabelsBeside(withoutSystems(withoutTables(given), contentsOf)),
  );
  const all = new Map(given.map((el) => [el.id, el]));
  for (const el of given) {
    const holder = el.type === 'text' && el.containerId ? all.get(el.containerId) : undefined;
    const note = holder && labelNote(holder, notes.get(holder.id));
    if (note) notes.set(el.id, note);
  }
  // Excalidraw keeps which frame each thing is in (and has none in another)
  const frameOf = frameOfEach(elements);
  const byId = new Map(elements.map((el) => [el.id, el]));

  for (const el of elements) {
    if (el.isDeleted) continue;

    const converted = convertToExcalidraw(el, byId);
    if (converted) {
      const note = notes.get(el.id);
      if (note) converted.customData = { mavisdraw: note };
      if (converted.type !== 'frame') {
        const container = el.type === 'text' ? el.containerId : null;
        converted.frameId = frameOf.get(container ?? el.id) ?? null;
      }
      if (el.type === 'image') {
        const file = pictureOf(el);
        if (!file) continue;
        files[file.id] = file;
        converted.fileId = file.id;
      }
      excElements.push(converted);
    }
  }

  return {
    type: 'excalidraw',
    version: 2,
    source: 'https://mavisdraw.app',
    elements: excElements,
    appState: {
      viewBackgroundColor: appState?.viewBackgroundColor || '#ffffff',
      gridSize: appState?.gridSize ?? null,
    },
    ...(Object.keys(files).length > 0 ? { files } : {}),
  };
}

/** A picture as Excalidraw keeps them: beside the elements, by id. */
function pictureOf({ id, imageUrl, updatedAt }: ImageElement) {
  const mimeType = /^data:(image\/[a-z0-9.+-]+)[;,]/i.exec(imageUrl)?.[1];
  return mimeType ? { mimeType, id: `${id}-file`, dataURL: imageUrl, created: updatedAt } : null;
}

function convertToExcalidraw(
  el: MavisElement,
  byId: Map<string, MavisElement>,
): ExcalidrawElement | null {
  const isBare = el.strokeWidth === 0 && el.type !== 'text';
  const base: Partial<ExcalidrawElement> = {
    id: el.id,
    x: el.x,
    y: el.y,
    width: el.width,
    height: el.height,
    angle: el.angle,
    // (A width of none is drawn as if it weren't said)
    strokeColor: isBare ? 'transparent' : el.strokeColor,
    backgroundColor: el.backgroundColor,
    fillStyle: el.fillStyle === 'none' ? 'hachure' : el.fillStyle,
    strokeWidth: isBare ? 1 : el.strokeWidth,
    strokeStyle: el.strokeStyle,
    roughness: el.roughness,
    opacity: el.opacity,
    seed: el.seed,
    version: el.version,
    versionNonce: Math.floor(Math.random() * 2147483647),
    isDeleted: false,
    // (Excalidraw keeps them from the innermost out)
    groupIds: [...el.groupIds].reverse(),
    boundElements: el.boundElements.length > 0 ? el.boundElements : null,
    updated: el.updatedAt,
    link: webLink(el.link),
    locked: el.isLocked,
  };

  switch (el.type) {
    case 'rectangle': {
      const rect = el as RectangleElement;
      // Excalidraw has no sticky notes: a square of paper, no outline
      if (rect.stencil === 'sticky-note') {
        return {
          ...base,
          type: 'rectangle',
          strokeColor: 'transparent',
          strokeWidth: 1,
          fillStyle: 'solid',
          roughness: 0,
          roundness: null,
        } as ExcalidrawElement;
      }
      return {
        ...base,
        type: 'rectangle',
        roundness: mavisRoundnessToExcalidraw(rect.roundness),
      } as ExcalidrawElement;
    }

    case 'ellipse':
      return {
        ...base,
        type: 'ellipse',
        roundness: null,
      } as ExcalidrawElement;

    case 'diamond':
      return {
        ...base,
        type: 'diamond',
        roundness: null,
      } as ExcalidrawElement;

    case 'line':
    case 'arrow':
    case 'freedraw': {
      const linear = el as LinearElement;
      const points = pointsAsDrawn(linear, byId);
      const [first, last] = [points[0], points[points.length - 1]];
      const isClosed = points.length > 3 && first[0] === last[0] && first[1] === last[1];
      return {
        ...base,
        type: el.type,
        points,
        startBinding: excalidrawBinding(linear.startBinding),
        endBinding: excalidrawBinding(linear.endBinding),
        startArrowhead: mapArrowheadToExcalidraw(linear.startArrowhead),
        endArrowhead: mapArrowheadToExcalidraw(linear.endArrowhead),
        lastCommittedPoint: last ?? null,
        elbowed: el.type === 'arrow' && linear.routingMode === 'elbow',
        ...(linear.elbowManualRoute ? { fixedSegments: heldSegments(points) } : {}),
        ...(el.type === 'line' && isClosed ? { polygon: true } : {}),
        roundness: linear.routingMode === 'curved' && points.length > 2 ? { type: 2 } : null,
      } as ExcalidrawElement;
    }

    case 'text': {
      const text = el as TextElement;
      return {
        ...base,
        type: 'text',
        text: text.text,
        originalText: text.text,
        ...wordsAsDrawn(text),
        fontSize: text.fontSize,
        fontFamily: FONT_FAMILY_REVERSE[text.fontFamily] || 1,
        textAlign: text.textAlign,
        verticalAlign: text.verticalAlign,
        containerId: text.containerId,
        lineHeight: text.lineHeight,
        autoResize: text.autoResize !== false,
        roundness: null,
      } as ExcalidrawElement;
    }

    case 'image':
      return {
        ...base,
        type: 'image',
        fileId: null,
        scale: [1, 1],
        status: 'saved',
        roundness: null,
      } as ExcalidrawElement;

    case 'frame':
      return {
        ...base,
        type: 'frame',
        name: el.name,
        angle: 0,
        roundness: null,
        frameId: null,
      } as ExcalidrawElement;

    default:
      return null;
  }
}

/**
 * A connector's points where it's drawn: a right-angled one's corners, and
 * for a curve without bends two on its way (Excalidraw's curves go through
 * their points; between two they're straight).
 */
function pointsAsDrawn(el: LinearElement, byId: Map<string, MavisElement>): [number, number][] {
  if (el.type === 'freedraw' || el.points.length < 2) return el.points;
  if (el.routingMode === 'elbow') return drawnRoute(el, byId);
  if (el.routingMode !== 'curved' || el.points.length > 2) return el.points;
  const [start, end] = el.points;
  const [side] = curveSegments(el, (id) => byId.get(id));
  const from = { x: start[0], y: start[1] };
  const on = [1 / 3, 2 / 3].map((t): [number, number] => {
    const { x, y } = evaluateBezier([from, side.cp1, side.cp2, side.end], t);
    return [x, y];
  });
  // (All in line: it's as straight as it looks)
  const [dx, dy] = [end[0] - start[0], end[1] - start[1]];
  const isStraight = on.every(
    ([x, y]) => Math.abs((x - start[0]) * dy - (y - start[1]) * dx) <= Math.hypot(dx, dy),
  );
  return isStraight ? el.points : [start, ...on, end];
}

/** The stretches between a route's corners, as Excalidraw keeps those that were put there by hand. */
const heldSegments = (points: [number, number][]) =>
  points.slice(1, -2).map((start, i) => ({ index: i + 2, start, end: points[i + 2] }));

/** An end's shape as Excalidraw has it, with the spot it's pinned to, if any. */
function excalidrawBinding(binding: ConnectorBinding | null): ExcalidrawBinding | null {
  if (!binding) return null;
  const { elementId, gap, anchor } = binding;
  return { elementId, focus: 0, gap, ...(anchor ? { fixedPoint: anchor } : {}) };
}
