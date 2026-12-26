import type {
  MavisElement,
  Diagram,
  RectangleElement,
  EllipseElement,
  DiamondElement,
  TriangleElement,
  FrameElement,
  LinearElement,
  TextElement,
  RenderMode,
  PortalElement,
} from '@mavisdraw/types';
import { canLink, diagramLink, webLink } from '@mavisdraw/math';
import { readLabelHtml } from '../html';
import type { DrawioFile, DrawioDiagram, DrawioCell, DrawioGeometry } from './types';
import {
  parseDrawioStyle,
  inferElementType,
  inferRoutingMode,
  mapArrowhead,
  mapColors,
  mapStrokeWidth,
  mapOpacity,
  mapStrokeStyle,
  mapRoundness,
} from './mapping';

let idCounter = 0;
function generateId(): string {
  return `dio-${Date.now()}-${++idCounter}`;
}

/**
 * Parse draw.io XML and convert to MavisDraw elements.
 * Uses browser DOMParser (no external XML library needed).
 * Multi-page: each <diagram> element → separate MavisDraw Diagram.
 */
export function importFromDrawio(xmlString: string): {
  diagrams: Diagram[];
  elements: MavisElement[];
} {
  idCounter = 0;

  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlString, 'text/xml');

  const errorNode = doc.querySelector('parsererror');
  if (errorNode) {
    throw new Error('Invalid draw.io XML: parse error');
  }

  const drawioFile = parseDrawioXml(doc);
  return convertDrawioFile(drawioFile);
}

function parseDrawioXml(doc: Document): DrawioFile {
  const pages = Array.from(doc.querySelectorAll('diagram'));
  const diagrams: DrawioDiagram[] = [];

  // Without a <diagram>, the model on its own: what draw.io's clipboard holds
  for (const diagNode of pages.length > 0 ? pages : [doc]) {
    const page = diagNode instanceof Element ? diagNode : null;
    const name = page?.getAttribute('name') || 'Untitled';
    const id = page?.getAttribute('id') || generateId();

    // Find mxGraphModel — could be direct child or nested
    const graphModel = diagNode.querySelector('mxGraphModel');
    if (!graphModel) continue;

    const background = graphModel.getAttribute('background') || undefined;
    const gridSize = parseInt(graphModel.getAttribute('gridSize') || '10', 10);

    const cells: DrawioCell[] = [];
    // A cell in an <object> or <UserObject> (custom data, a link) is read with
    // its wrapper, which has its id, label and link: not on its own as well
    const wrapped = (node: Element) =>
      node.parentElement?.tagName === 'object' || node.parentElement?.tagName === 'UserObject';
    for (const cellNode of graphModel.querySelectorAll('mxCell')) {
      if (!wrapped(cellNode)) cells.push(parseMxCell(cellNode));
    }
    for (const objNode of graphModel.querySelectorAll('object, UserObject')) {
      const innerCell = objNode.querySelector('mxCell');
      if (!innerCell) continue;
      const cell = parseMxCell(innerCell);
      cell.id = objNode.getAttribute('id') || cell.id;
      cell.value = objNode.getAttribute('label') || cell.value;
      const link = objNode.getAttribute('link');
      if (link) cell.link = link;
      if (objNode.getAttribute('mavisdraw') === 'link') cell.linkOnly = true;
      cells.push(cell);
    }

    diagrams.push({ name, id, cells, gridSize, background: background || undefined });
  }

  return { diagrams };
}

function parseMxCell(cellNode: Element): DrawioCell {
  const id = cellNode.getAttribute('id') || '';
  const value = cellNode.getAttribute('value') || '';
  const style = cellNode.getAttribute('style') || '';
  const vertex = cellNode.getAttribute('vertex') === '1';
  const edge = cellNode.getAttribute('edge') === '1';
  const source = cellNode.getAttribute('source') || undefined;
  const target = cellNode.getAttribute('target') || undefined;
  const parent = cellNode.getAttribute('parent') || '1';

  let geometry: DrawioGeometry | undefined;
  const geoNode = cellNode.querySelector('mxGeometry');
  if (geoNode) {
    const points: { x: number; y: number }[] = [];
    const arrayNode = geoNode.querySelector('Array');
    if (arrayNode) {
      const pointNodes = arrayNode.querySelectorAll('mxPoint');
      for (const pt of pointNodes) {
        points.push({
          x: parseFloat(pt.getAttribute('x') || '0'),
          y: parseFloat(pt.getAttribute('y') || '0'),
        });
      }
    }

    geometry = {
      x: parseFloat(geoNode.getAttribute('x') || '0'),
      y: parseFloat(geoNode.getAttribute('y') || '0'),
      width: parseFloat(geoNode.getAttribute('width') || '100'),
      height: parseFloat(geoNode.getAttribute('height') || '60'),
      relative: geoNode.getAttribute('relative') === '1',
      points: points.length > 0 ? points : undefined,
    };
  }

  return { id, value, style, vertex, edge, source, target, parent, geometry };
}

function convertDrawioFile(file: DrawioFile): {
  diagrams: Diagram[];
  elements: MavisElement[];
} {
  const allDiagrams: Diagram[] = [];
  const allElements: MavisElement[] = [];

  // Every page first: a link can open a page that comes later in the file
  const pages = new Map<string, Diagram>();
  for (let i = 0; i < file.diagrams.length; i++) {
    const dioDiag = file.diagrams[i];
    const diagramId = generateId();

    const diagram: Diagram = {
      id: diagramId,
      projectId: 'imported',
      parentDiagramId: i === 0 ? null : allDiagrams[0]?.id || null,
      parentPortalId: null,
      title: dioDiag.name,
      viewBackgroundColor: dioDiag.background || '#ffffff',
      gridEnabled: true,
      gridSize: dioDiag.gridSize || 10,
      renderMode: 'clean' as RenderMode,
      layers: [
        { id: 'default', name: 'Layer 1', isVisible: true, isLocked: false, opacity: 100, order: 0 },
      ],
      createdBy: 'import',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    allDiagrams.push(diagram);
    if (!pages.has(dioDiag.id)) pages.set(dioDiag.id, diagram);
  }

  for (let i = 0; i < file.diagrams.length; i++) {
    const dioDiag = file.diagrams[i];
    const diagramId = allDiagrams[i].id;

    // Build ID map for this diagram
    const idMap = new Map<string, string>();
    for (const cell of dioDiag.cells) {
      if (cell.id === '0' || cell.id === '1') continue; // Skip root cells
      idMap.set(cell.id, generateId());
    }

    placeOnPage(dioDiag.cells);
    const joined = new Set(dioDiag.cells.flatMap((c) => (c.edge ? [c.source, c.target] : [])));

    // Convert cells to elements
    for (const cell of dioDiag.cells) {
      if (cell.id === '0' || cell.id === '1') continue;
      const newId = idMap.get(cell.id)!;

      // A shape that opens another page: a nested diagram (MavisDraw writes
      // nested systems this way, and draw.io users link pages with it)
      const linked = cell.vertex ? /^data:page\/id,(.+)$/.exec(cell.link ?? '')?.[1] : undefined;
      const page = linked !== undefined ? pages.get(linked) : undefined;
      const target = cell.linkOnly ? undefined : page;
      if (target && target.id !== diagramId) {
        const shape = convertCell(cell, newId, diagramId, idMap);
        if (!shape) continue;
        const { roundness: _roundness, ...rest } = shape as RectangleElement;
        const portal: PortalElement = {
          ...rest,
          type: 'portal',
          label: cellName(cell) || target.title,
          targetDiagramId: target.id,
          thumbnailDataUrl: null,
          portalStyle: 'card',
          githubLink: null,
        };
        allElements.push(portal);
        // It's nested in the page whose shape opens it (the first one, if several do)
        if (target.parentPortalId === null) {
          target.parentDiagramId = diagramId;
          target.parentPortalId = newId;
        }
        continue;
      }

      // A group is drawn as nothing itself
      if (!cell.value && parseDrawioStyle(cell.style).get('_shape') === 'group') continue;

      const element = convertCell(cell, newId, diagramId, idMap);
      if (element) {
        const link = page ? diagramLink(page.id) : webLink(cell.link);
        if (link && canLink(element)) element.link = link;
        // A container is a frame, unless connectors run to it (they can't to a frame)
        if (isContainer(cell) && !joined.has(cell.id)) {
          const { roundness: _roundness, ...rest } = element as RectangleElement;
          allElements.push({
            ...rest,
            type: 'frame',
            name: cellName(cell) || 'Frame',
          } satisfies FrameElement);
          continue;
        }
        allElements.push(element);

        // If vertex has text value, create a bound text element
        if (cell.vertex && cell.value && element.type !== 'text') {
          const textId = generateId();
          const textEl: TextElement = {
            id: textId,
            type: 'text',
            diagramId,
            x: element.x,
            y: element.y,
            width: element.width,
            height: element.height,
            angle: 0,
            opacity: 100,
            strokeColor: '#000000',
            backgroundColor: 'transparent',
            fillStyle: 'none',
            strokeWidth: 1,
            strokeStyle: 'solid',
            roughness: 0,
            seed: Math.floor(Math.random() * 2147483647),
            renderMode: 'clean',
            layerId: 'default',
            groupIds: [],
            isLocked: false,
            isDeleted: false,
            boundElements: [],
            version: 1,
            updatedAt: Date.now(),
            ...cellLabel(cell),
            fontSize: 14,
            fontFamily: 'sans-serif',
            textAlign: 'center',
            // A container's title is along its top, clear of what's in it
            verticalAlign: isContainer(cell) ? 'top' : 'middle',
            containerId: newId,
            lineHeight: 1.25,
          };
          allElements.push(textEl);

          // Add bound reference to parent
          element.boundElements.push({ id: textId, type: 'text' });
        }
      }
    }
  }

  return { diagrams: allDiagrams, elements: allElements };
}

/** A swimlane, or anything set to hold others (not a list, as a class's fields are). */
function isContainer(cell: DrawioCell): boolean {
  if (!cell.vertex) return false;
  const style = parseDrawioStyle(cell.style);
  return (
    (style.get('container') === '1' || /(^|;)swimlane(;|$)/.test(cell.style)) &&
    !style.has('childLayout')
  );
}

/**
 * What's in a container (or a group, or a layer that was moved) is placed
 * from its corner: put everything where it is on the page.
 */
function placeOnPage(cells: DrawioCell[]): void {
  const byId = new Map(cells.map((c) => [c.id, c]));
  const corner = (id: string, seen = new Set<string>()): { x: number; y: number } => {
    const cell = byId.get(id);
    if (!cell || cell.edge || !cell.vertex || seen.has(id)) return { x: 0, y: 0 };
    seen.add(id);
    const up = corner(cell.parent ?? '1', seen);
    return { x: up.x + (cell.geometry?.x ?? 0), y: up.y + (cell.geometry?.y ?? 0) };
  };
  const offsets = cells.map((c) => corner(c.parent ?? '1'));
  cells.forEach((cell, i) => {
    const geo = cell.geometry;
    const by = offsets[i];
    // (A label on a connector is placed along it)
    if (!geo || (!cell.edge && geo.relative) || (by.x === 0 && by.y === 0)) return;
    if (!cell.edge) {
      geo.x += by.x;
      geo.y += by.y;
    }
    geo.points = geo.points?.map((p) => ({ x: p.x + by.x, y: p.y + by.y }));
  });
}

function convertCell(
  cell: DrawioCell,
  newId: string,
  diagramId: string,
  idMap: Map<string, string>,
): MavisElement | null {
  const style = parseDrawioStyle(cell.style);
  const geo = cell.geometry;

  const colors = mapColors(style);

  const base = {
    id: newId,
    diagramId,
    x: geo?.x || 0,
    y: geo?.y || 0,
    width: geo?.width || 100,
    height: geo?.height || 60,
    angle: 0,
    opacity: mapOpacity(style),
    strokeColor: colors.strokeColor,
    backgroundColor: colors.backgroundColor,
    fillStyle: colors.backgroundColor === 'transparent' ? 'none' as const : 'solid' as const,
    strokeWidth: mapStrokeWidth(style),
    strokeStyle: mapStrokeStyle(style),
    roughness: 0,
    seed: Math.floor(Math.random() * 2147483647),
    renderMode: 'clean' as RenderMode,
    layerId: 'default',
    groupIds: [],
    isLocked: false,
    isDeleted: false,
    boundElements: [] as { id: string; type: string }[],
    version: 1,
    updatedAt: Date.now(),
  };

  const elementType = inferElementType(style, cell.edge);

  switch (elementType) {
    case 'rectangle':
      return {
        ...base,
        type: 'rectangle',
        roundness: mapRoundness(style),
        // draw.io's note: paper with a folded corner
        ...(/^note2?$/.test(style.get('shape') ?? '')
          ? {
              stencil: 'sticky-note' as const,
              roundness: 0,
              ...(style.get('strokeColor') === 'none'
                ? { strokeWidth: 0, strokeColor: '#1e1e1e' }
                : {}),
            }
          : {}),
      } as RectangleElement;

    case 'ellipse':
      return { ...base, type: 'ellipse' } as EllipseElement;

    case 'diamond':
      return { ...base, type: 'diamond' } as DiamondElement;

    case 'triangle':
      return { ...base, type: 'triangle' } as TriangleElement;

    case 'cylinder':
    case 'queue':
      return { ...base, type: elementType } as MavisElement;

    case 'text':
      return {
        ...base,
        type: 'text',
        ...cellLabel(cell),
        fontSize: parseInt(style.get('fontSize') || '14', 10),
        fontFamily: 'sans-serif',
        textAlign: (style.get('align') as 'left' | 'center' | 'right') || 'center',
        verticalAlign: (style.get('verticalAlign') as 'top' | 'middle' | 'bottom') || 'middle',
        containerId: null,
        lineHeight: 1.25,
      } as TextElement;

    case 'arrow': {
      // Build points from geometry
      const points: [number, number][] = [[0, 0]];
      if (geo?.points) {
        for (const pt of geo.points) {
          points.push([pt.x - (geo.x || 0), pt.y - (geo.y || 0)]);
        }
      }
      // Add endpoint
      const endX = (geo?.width || 100);
      const endY = (geo?.height || 0);
      points.push([endX, endY]);

      return {
        ...base,
        type: 'arrow',
        width: 0,
        height: 0,
        points,
        startBinding: cell.source
          ? { elementId: idMap.get(cell.source) || cell.source, gap: 5 }
          : null,
        endBinding: cell.target
          ? { elementId: idMap.get(cell.target) || cell.target, gap: 5 }
          : null,
        routingMode: inferRoutingMode(style),
        startArrowhead: mapArrowhead(style.get('startArrow')),
        endArrowhead: mapArrowhead(style.get('endArrow') || 'classic'),
      } as LinearElement;
    }

    default:
      return null;
  }
}

/** What a nested system or a frame is called: on one line. */
const cellName = (cell: DrawioCell) => readLabelHtml(cell.value).text.replace(/\s+/g, ' ').trim();

/** What a cell says; its style can make all of it bold (1) or italic (2). */
function cellLabel(cell: DrawioCell) {
  const fontStyle = parseInt(parseDrawioStyle(cell.style).get('fontStyle') || '0', 10);
  return readLabelHtml(cell.value, {
    bold: (fontStyle & 1) !== 0,
    italic: (fontStyle & 2) !== 0,
  });
}
