import type {
  ConnectorBinding,
  ImageElement,
  MavisElement,
  RectangleElement,
  LinearElement,
  TextElement,
} from '@mavisdraw/types';
import { frameOfEach, webLink } from '@mavisdraw/math';
import {
  withoutLabelsBeside,
  withoutSystems,
  withoutTriangles,
  type ContentsOf,
} from '../standIns';
import { withoutTables, wrappedText } from '../tables';
import type { ExcalidrawBinding, ExcalidrawFile, ExcalidrawElement } from './types';
import {
  FONT_FAMILY_REVERSE,
  mavisRoundnessToExcalidraw,
  mapArrowheadToExcalidraw,
} from './mapping';

/**
 * Convert MavisDraw elements to Excalidraw format.
 *
 * What Excalidraw has nothing like goes as shapes it does have, which
 * connectors still end on: a nested system as a box with its name and those
 * of what's inside (`contentsOf`), a table as a group of boxes, a triangle as
 * a closed line.
 */
export function exportToExcalidraw(
  given: MavisElement[],
  appState?: { viewBackgroundColor: string; gridSize: number },
  contentsOf?: ContentsOf,
): ExcalidrawFile {
  const excElements: ExcalidrawElement[] = [];
  const files: NonNullable<ExcalidrawFile['files']> = {};
  const elements = withoutTriangles(
    withoutLabelsBeside(withoutSystems(withoutTables(given), contentsOf)),
  );
  // (Excalidraw draws a text's lines as they're written, until it's edited)
  const isWrapped = (el: MavisElement) =>
    el.type === 'text' && !!el.containerId && el.id === `${el.containerId}-text`;
  // Excalidraw keeps which frame each thing is in (and has none in another)
  const frameOf = frameOfEach(elements);

  for (const el of elements) {
    if (el.isDeleted) continue;

    const converted = convertToExcalidraw(el);
    if (converted) {
      if (isWrapped(el)) converted.text = wrappedText(el as TextElement);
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

function convertToExcalidraw(el: MavisElement): ExcalidrawElement | null {
  const base: Partial<ExcalidrawElement> = {
    id: el.id,
    x: el.x,
    y: el.y,
    width: el.width,
    height: el.height,
    angle: el.angle,
    strokeColor: el.strokeColor,
    backgroundColor: el.backgroundColor,
    fillStyle: el.fillStyle === 'none' ? 'hachure' : el.fillStyle,
    strokeWidth: el.strokeWidth,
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

    // Excalidraw has no cylinders: a rounded box keeps the shape and its label
    case 'cylinder':
    case 'queue':
      return {
        ...base,
        type: 'rectangle',
        roundness: { type: 3 },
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
      return {
        ...base,
        type: el.type,
        points: linear.points,
        startBinding: excalidrawBinding(linear.startBinding),
        endBinding: excalidrawBinding(linear.endBinding),
        startArrowhead: mapArrowheadToExcalidraw(linear.startArrowhead),
        endArrowhead: mapArrowheadToExcalidraw(linear.endArrowhead),
        lastCommittedPoint: linear.points.length > 0
          ? linear.points[linear.points.length - 1]
          : null,
        elbowed: linear.routingMode === 'elbow',
        roundness: null,
      } as ExcalidrawElement;
    }

    case 'text': {
      const text = el as TextElement;
      return {
        ...base,
        type: 'text',
        text: text.text,
        originalText: text.text,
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

/** An end's shape as Excalidraw has it, with the spot it's pinned to, if any. */
function excalidrawBinding(binding: ConnectorBinding | null): ExcalidrawBinding | null {
  if (!binding) return null;
  const { elementId, gap, anchor } = binding;
  return { elementId, focus: 0, gap, ...(anchor ? { fixedPoint: anchor } : {}) };
}
