import type { LinearElement, MavisElement, TextElement, TextRun } from '@mavisdraw/types';
import { connectorLabelRoom } from '@mavisdraw/math';
import { useElementsStore } from '../stores/elementsStore';
import {
  boundTextBox,
  getBindingEdgePoint,
  labelBoxFor,
  labelSizeIn,
} from '../stores/elementBindings';
import { wrappedTextSize } from '../utils/textLayout';

/**
 * Builders for programmatically created content (diagram-as-code import, AI
 * proposals). They return plain element objects, wired to each other, for the
 * caller to commit in a single store update (one undo step).
 */

export interface ConnectionStyle {
  style?: 'solid' | 'dotted' | 'thick';
  arrowStart?: boolean;
  /** Defaults to true. */
  arrowEnd?: boolean;
}

/** A label bound to a shape (fills it) or a connector (centred on it). */
export function makeLabel(
  diagramId: string,
  container: MavisElement,
  text: string,
  fontSize: number,
  runs?: TextRun[],
): TextElement {
  const store = useElementsStore.getState();
  const base = store.createElement('text', diagramId, 0, 0, 10, 10) as TextElement;
  const isConnector = container.type === 'arrow' || container.type === 'line';
  const words = {
    ...base,
    text,
    ...(runs ? { runs } : {}),
    fontSize,
    textAlign: 'center' as const,
    verticalAlign: 'middle' as const,
  };
  let box = isConnector ? null : labelBoxFor(container, words);
  if (!box) {
    // (As it's drawn: wrapped, not to hide its line)
    const room = connectorLabelRoom(container as LinearElement);
    const size = wrappedTextSize(text, room, fontSize, base.fontFamily, 1.25, runs);
    box = boundTextBox(container, { width: size.width + 10, height: size.height });
  }
  const label = {
    ...words,
    ...box,
    containerId: container.id,
    zIndex: container.zIndex,
  };
  return { ...label, ...labelSizeIn(container, label) };
}

export function connectElements(
  diagramId: string,
  from: MavisElement,
  to: MavisElement,
  edge: ConnectionStyle = {},
): LinearElement {
  const store = useElementsStore.getState();
  const fromCenter = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
  const toCenter = { x: to.x + to.width / 2, y: to.y + to.height / 2 };
  const start = getBindingEdgePoint(from, toCenter.x, toCenter.y, 4);
  const end = getBindingEdgePoint(to, fromCenter.x, fromCenter.y, 4);
  const arrow = store.createElement('arrow', diagramId, start.x, start.y, 1, 1) as LinearElement;
  arrow.points = [
    [0, 0],
    [end.x - start.x, end.y - start.y],
  ];
  arrow.width = Math.abs(end.x - start.x);
  arrow.height = Math.abs(end.y - start.y);
  // Not the routing last picked for drawing: placed connectors start straight
  arrow.routingMode = 'straight';
  arrow.startBinding = { elementId: from.id, gap: 4 };
  arrow.endBinding = { elementId: to.id, gap: 4 };
  // Placed by the app, not drawn: it finds its way around shapes as they move
  arrow.autoRoute = true;
  arrow.startArrowhead = edge.arrowStart ? 'arrow' : 'none';
  arrow.endArrowhead = edge.arrowEnd === false ? 'none' : 'arrow';
  if (edge.style === 'dotted') arrow.strokeStyle = 'dashed';
  if (edge.style === 'thick') arrow.strokeWidth = 3.5;
  from.boundElements = [...from.boundElements, { id: arrow.id, type: 'arrow' }];
  // (Once, for a table with a row that points to another of its rows)
  if (to !== from) to.boundElements = [...to.boundElements, { id: arrow.id, type: 'arrow' }];
  return arrow;
}
