import { labelHtml } from '../html';
import type {
  MavisElement,
  RectangleElement,
  LinearElement,
  TextElement,
} from '@mavisdraw/types';
import { compareFrames } from '@mavisdraw/math';
import { withoutLabelsBeside, withoutSystems, type ContentsOf } from '../standIns';
import { withoutTables } from '../tables';
import type {
  MiroBoardExport,
  MiroItem,
  MiroShapeItem,
  MiroStickyNoteItem,
  MiroTextItem,
  MiroConnectorItem,
} from './types';
import {
  mapNoteColorToMiro,
  mapShapeToMiro,
  mapRoutingToMiro,
  mapArrowheadToMiro,
  mapStrokeStyleToMiro,
  mapFontToMiro,
  radToDeg,
} from './mapping';

/**
 * Convert MavisDraw elements to Miro REST API v2 compatible JSON.
 *
 * Coordinate conversion:
 * - MavisDraw: top-left (x, y) + (width, height)
 * - Miro: center-based (x, y)
 * So: miro.x = mavis.x + mavis.width / 2, miro.y = mavis.y + mavis.height / 2
 *
 * Skips element types with no Miro equivalent:
 * - freedraw (no Miro equivalent)
 * - image (would need URL; can't upload)
 *
 * A table goes as boxes: the REST API can't make one. A nested system is a
 * box with its name and those of what's inside (`contentsOf`).
 */
export function exportToMiro(given: MavisElement[], contentsOf?: ContentsOf): MiroBoardExport {
  const elements = withoutLabelsBeside(withoutSystems(withoutTables(given, false), contentsOf));
  const items: MiroItem[] = [];
  // A shape's label is part of the shape in Miro
  const labels = new Map<string, TextElement>();
  for (const el of elements) {
    if (el.type !== 'text' || el.isDeleted) continue;
    const text = el as TextElement;
    if (text.containerId) labels.set(text.containerId, text);
  }

  // Frames first: Miro stacks things in the order they're made
  const inOrder = [...elements].sort(compareFrames);
  for (const el of inOrder) {
    if (el.isDeleted) continue;

    // Skip bound text (handled as part of parent shape)
    if (el.type === 'text' && (el as TextElement).containerId) continue;

    const item = convertElement(el, labels.get(el.id));
    if (item) items.push(item);
  }

  return {
    type: 'miro-board',
    version: 1,
    items,
  };
}

function convertElement(el: MavisElement, label?: TextElement): MiroItem | null {
  switch (el.type) {
    case 'rectangle':
    case 'ellipse':
    case 'diamond':
    case 'triangle':
    case 'cylinder':
    case 'queue':
      return (el as RectangleElement).stencil === 'sticky-note' && el.type === 'rectangle'
        ? convertNote(el, label)
        : convertShape(el, label);
    case 'frame':
      return {
        type: 'frame',
        data: { title: el.name, format: 'custom', type: 'freeform' },
        style: { fillColor: el.fillStyle === 'none' ? 'transparent' : el.backgroundColor },
        position: { x: el.x + el.width / 2, y: el.y + el.height / 2 },
        geometry: { width: el.width, height: el.height },
      };
    case 'text':
      return convertText(el as TextElement);
    case 'line':
    case 'arrow':
      return convertConnector(el as LinearElement, label);
    default:
      return null;
  }
}

const paragraphs = (label: TextElement | undefined) =>
  label?.text ? `<p>${labelHtml(label, { bold: 'strong', italic: 'em', underline: 'u', strike: 's' })}</p>` : '';

function convertNote(el: MavisElement, label?: TextElement): MiroStickyNoteItem {
  return {
    type: 'sticky_note',
    data: {
      content: paragraphs(label),
      shape: el.width > el.height * 1.25 ? 'rectangle' : 'square',
    },
    style: {
      fillColor: mapNoteColorToMiro(el.backgroundColor),
      textAlign: label?.textAlign ?? 'center',
      textAlignVertical: label?.verticalAlign ?? 'middle',
    },
    position: { x: el.x + el.width / 2, y: el.y + el.height / 2 },
    geometry: { width: el.width },
  };
}

function convertShape(el: MavisElement, label?: TextElement): MiroShapeItem | null {
  const roundness = el.type === 'rectangle' ? (el as RectangleElement).roundness : 0;
  const stencil = el.type === 'rectangle' ? (el as RectangleElement).stencil : null;
  const miroShape = mapShapeToMiro(el.type, roundness, stencil);
  if (!miroShape) return null;

  return {
    type: 'shape',
    data: {
      shape: miroShape,
      content: paragraphs(label),
    },
    style: {
      fillColor: el.backgroundColor === 'transparent' ? '#ffffff' : el.backgroundColor,
      fillOpacity: String(el.opacity / 100),
      borderColor: el.strokeColor === 'transparent' ? '#ffffff' : el.strokeColor,
      borderWidth: String(el.strokeWidth),
      borderOpacity: el.strokeColor === 'transparent' ? '0.0' : '1.0',
      borderStyle: mapStrokeStyleToMiro(el.strokeStyle),
      fontFamily: mapFontToMiro(label?.fontFamily ?? 'sans-serif'),
      fontSize: String(Math.round(label?.fontSize ?? 14)),
      textAlign: label?.textAlign ?? 'center',
      textAlignVertical: label?.verticalAlign ?? 'middle',
      color: label?.strokeColor ?? el.strokeColor,
    },
    position: {
      x: el.x + el.width / 2,
      y: el.y + el.height / 2,
    },
    geometry: {
      width: el.width,
      height: el.height,
      rotation: radToDeg(el.angle),
    },
  };
}

function convertText(el: TextElement): MiroTextItem {
  return {
    type: 'text',
    data: {
      content: paragraphs(el),
    },
    style: {
      fillColor: 'transparent',
      fillOpacity: String(el.opacity / 100),
      color: el.strokeColor,
      fontFamily: mapFontToMiro(el.fontFamily),
      fontSize: String(el.fontSize),
      textAlign: el.textAlign,
    },
    position: {
      x: el.x + el.width / 2,
      y: el.y + el.height / 2,
    },
    geometry: {
      width: el.width,
      height: el.height,
      rotation: radToDeg(el.angle),
    },
  };
}

function convertConnector(el: LinearElement, label?: TextElement): MiroConnectorItem {
  const item: MiroConnectorItem = {
    type: 'connector',
    data: {
      shape: mapRoutingToMiro(el.routingMode),
    },
    style: {
      startStrokeCap: mapArrowheadToMiro(el.startArrowhead),
      endStrokeCap: mapArrowheadToMiro(el.endArrowhead),
      strokeColor: el.strokeColor,
      strokeWidth: String(el.strokeWidth),
      strokeStyle: mapStrokeStyleToMiro(el.strokeStyle),
    },
  };

  if (label?.text) {
    const along = `${Math.round((el.labelPosition ?? 0.5) * 100)}%`;
    // (No longer than Miro takes)
    const written = paragraphs(label);
    const content = written.length <= 200 ? written : label.text.slice(0, 200);
    item.captions = [{ content, position: along }];
  }
  if (el.startBinding) {
    item.startItem = { id: el.startBinding.elementId };
  }
  if (el.endBinding) {
    item.endItem = { id: el.endBinding.elementId };
  }

  return item;
}
