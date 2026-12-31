import type {
  MavisElement,
  Diagram,
  RectangleElement,
  EllipseElement,
  DiamondElement,
  LinearElement,
  TextElement,
  ImageElement,
  FrameElement,
  RenderMode,
} from '@mavisdraw/types';
import { FRAME_STROKE, webLink } from '@mavisdraw/math';
import { ungrouped } from '../groups';
import { isFilled, joined, loopShape, routingOf, wayOf } from './lines';
import { isShapeNote, readNote, restored, withLabelsBeside } from './pieces';
import type { ExcalidrawFile, ExcalidrawElement } from './types';
import {
  fontOf,
  excalidrawRoundnessToMavis,
  mapArrowheadToMavis,
  mapFillStyle,
} from './mapping';

let idCounter = 0;
function generateId(): string {
  return `imp-${Date.now()}-${++idCounter}`;
}

/**
 * Convert an Excalidraw file to MavisDraw format.
 *
 * Creates a single root diagram containing all elements.
 * Frames come over with their names; what's in them follows from where it is.
 * Remaps all IDs and fixes cross-references.
 */
export function importFromExcalidraw(data: ExcalidrawFile): {
  diagrams: Diagram[];
  elements: MavisElement[];
} {
  idCounter = 0;
  data = { ...data, elements: data.elements.map(upToDate) };
  const diagramId = generateId();
  const idMap = new Map<string, string>(); // old ID → new ID

  // First pass: generate new IDs
  for (const el of data.elements) {
    idMap.set(el.id, generateId());
  }

  // Second pass: convert elements
  let elements: MavisElement[] = [];
  const bodies = new Map<string, ExcalidrawElement>();
  for (const el of data.elements) {
    if (!el.isDeleted && readNote(el) === 'body' && !bodies.has(el.groupIds?.[0])) {
      bodies.set(el.groupIds?.[0], el);
    }
  }

  const arrows: Array<[id: string, given: ExcalidrawElement]> = [];

  for (const excEl of data.elements) {
    if (excEl.isDeleted) continue;

    const newId = idMap.get(excEl.id)!;
    const note = readNote(excEl);
    // What one of our shapes was drawn with there: it's that shape again
    if (note === 'body' || note === 'piece') continue;
    const read = convertElement(excEl, newId, diagramId, idMap, data.files);
    const converted =
      isShapeNote(note)
        ? restored(read, note, looksOf(bodies.get(excEl.groupIds?.[0])))
        : read;
    elements.push(...converted);
    const [first] = converted;
    if (first?.type === 'arrow' || first?.type === 'line') arrows.push([first.id, excEl]);
  }

  elements = withLabelsBeside(elements, data.elements, (id) => idMap.get(id));
  // (A label isn't in its shape's groups here)
  elements = ungrouped(
    elements.map((el) => (el.type === 'text' && el.containerId ? { ...el, groupIds: [] } : el)),
  );

  // Arrows onto their shapes, now that every shape is there
  const byId = new Map(elements.map((el) => [el.id, el]));
  for (const [id, { startBinding, endBinding }] of arrows) {
    const arrow = byId.get(id) as LinearElement;
    for (const [end, given] of [['start', startBinding], ['end', endBinding]] as const) {
      const shape = given && byId.get(idMap.get(given.elementId) ?? '');
      if (shape) arrow[`${end}Binding`] = joined(arrow, end, given, shape);
    }
  }

  // Create root diagram
  const renderMode: RenderMode =
    data.elements.some((el) => el.roughness > 0) ? 'sketchy' : 'clean';

  const diagram: Diagram = {
    id: diagramId,
    projectId: 'imported',
    parentDiagramId: null,
    parentPortalId: null,
    title: 'Imported from Excalidraw',
    viewBackgroundColor: data.appState?.viewBackgroundColor || '#ffffff',
    gridEnabled: data.appState?.gridSize != null,
    gridSize: data.appState?.gridSize || 20,
    renderMode,
    layers: [{ id: 'default', name: 'Layer 1', isVisible: true, isLocked: false, opacity: 100, order: 0 }],
    createdBy: 'import',
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  return { diagrams: [diagram], elements };
}

/** An element with what older versions called something else by today's name. */
function upToDate(el: ExcalidrawElement): ExcalidrawElement {
  if (el.roundness !== undefined || el.strokeSharpness !== 'round') return el;
  return { ...el, roundness: { type: el.type === 'rectangle' ? 3 : 2 } };
}

/** How an element's drawn: its colours, its lines. */
const looksOf = <T extends ExcalidrawElement | undefined>(el: T) =>
  (el && {
    opacity: el.opacity,
    strokeColor: el.strokeColor,
    backgroundColor: el.backgroundColor,
    fillStyle: mapFillStyle(el.fillStyle),
    strokeWidth: el.strokeWidth,
    strokeStyle: el.strokeStyle as 'solid' | 'dashed' | 'dotted',
    roughness: el.roughness,
    renderMode: (el.roughness > 0 ? 'sketchy' : 'clean') as RenderMode,
  });

function convertElement(
  excEl: ExcalidrawElement,
  newId: string,
  diagramId: string,
  idMap: Map<string, string>,
  files: ExcalidrawFile['files'],
): MavisElement[] {
  const base = {
    id: newId,
    diagramId,
    x: excEl.x,
    y: excEl.y,
    width: excEl.width,
    height: excEl.height,
    angle: excEl.angle,
    ...looksOf(excEl),
    seed: excEl.seed,
    layerId: 'default',
    // (Excalidraw keeps them from the innermost out)
    groupIds: [...(excEl.groupIds || [])].reverse(),
    isLocked: excEl.locked || false,
    isDeleted: false,
    boundElements: remapBoundElements(excEl.boundElements, idMap),
    version: excEl.version || 1,
    updatedAt: excEl.updated || Date.now(),
    ...(webLink(excEl.link) ? { link: webLink(excEl.link)! } : {}),
  };

  /** A closed line that's filled, as a shape with that outline. */
  const filled = (): RectangleElement | null => {
    const shape = isFilled(excEl) ? loopShape(excEl) : null;
    return shape && ({ ...base, ...shape, type: 'rectangle', roundness: 0 } as RectangleElement);
  };

  switch (excEl.type) {
    case 'rectangle':
      return [
        {
          ...base,
          type: 'rectangle',
          roundness: excalidrawRoundnessToMavis(excEl),
        } as RectangleElement,
      ];

    case 'stickynote':
      return [
        {
          ...base,
          type: 'rectangle',
          stencil: 'sticky-note',
          fillStyle: 'solid',
          strokeWidth: 0,
          roundness: 0,
        } as RectangleElement,
      ];

    case 'ellipse':
      return [{ ...base, type: 'ellipse' } as EllipseElement];

    case 'diamond':
      return [{ ...base, type: 'diamond' } as DiamondElement];

    case 'line':
    case 'draw':
    case 'arrow':
    case 'freedraw': {
      const type = excEl.type === 'draw' ? 'line' : excEl.type;
      const line = {
        ...base,
        type,
        points: excEl.points?.length ? excEl.points : [[0, 0]],
        startBinding: null,
        endBinding: null,
        routingMode: routingOf(excEl),
        ...wayOf(excEl),
        startArrowhead: mapArrowheadToMavis(excEl.startArrowhead),
        endArrowhead: mapArrowheadToMavis(excEl.endArrowhead),
      } as LinearElement;
      const shape = type === 'arrow' ? null : filled();
      if (!shape) return [line];
      if (type === 'line') return [shape];
      // Drawn by hand: its stroke as it was, over what fills it
      const groupIds = [...base.groupIds, `${newId}-filled`];
      const fill = { ...shape, id: `${newId}-fill`, groupIds, strokeWidth: 0, boundElements: [] };
      return [fill, { ...line, groupIds, backgroundColor: 'transparent', fillStyle: 'none' }];
    }

    case 'text': {
      // Its words as they were typed: where they wrap is worked out here
      const wraps = !!excEl.containerId || excEl.autoResize === false;
      return [
        {
          ...base,
          type: 'text',
          text: (wraps && excEl.originalText) || excEl.text || '',
          fontSize: excEl.fontSize || 20,
          fontFamily: fontOf(excEl.fontFamily),
          textAlign: (excEl.textAlign as 'left' | 'center' | 'right') || 'left',
          verticalAlign: (excEl.verticalAlign as 'top' | 'middle' | 'bottom') || 'top',
          containerId: excEl.containerId ? (idMap.get(excEl.containerId) ?? null) : null,
          lineHeight: excEl.lineHeight || 1.25,
          // Given a width of its own, it wraps at it
          ...(excEl.autoResize === false && !excEl.containerId ? { autoResize: false } : {}),
        } as TextElement,
      ];
    }

    case 'image':
      return [
        {
          ...base,
          type: 'image',
          imageUrl: pictureIn(files, excEl.fileId),
          aspectRatio: excEl.width && excEl.height ? excEl.width / excEl.height : 1,
        } as ImageElement,
      ];

    case 'embeddable':
    case 'iframe': {
      // A page or a video shown in the drawing: a box that opens it
      const label = {
        ...base,
        id: `${newId}-label`,
        type: 'text',
        text: excEl.link || 'Embedded page',
        strokeWidth: 1,
        backgroundColor: 'transparent',
        fillStyle: 'none',
        boundElements: [],
        link: undefined,
        fontSize: 16,
        fontFamily: 'sans-serif',
        textAlign: 'center',
        verticalAlign: 'middle',
        containerId: newId,
        lineHeight: 1.25,
      } as TextElement;
      const box = {
        ...base,
        type: 'rectangle',
        roundness: excalidrawRoundnessToMavis(excEl),
        boundElements: [...base.boundElements, { id: label.id, type: 'text' }],
      } as RectangleElement;
      return [box, label];
    }

    case 'frame':
    case 'magicframe':
      return [
        {
          ...base,
          type: 'frame',
          angle: 0,
          name: excEl.name?.trim() || 'Frame',
          // Its frames all look the same, whatever the file says
          strokeColor: FRAME_STROKE,
          backgroundColor: 'transparent',
          fillStyle: 'none',
          strokeWidth: 1,
          strokeStyle: 'solid',
          boundElements: [],
        } as FrameElement,
      ];

    default:
      return [];
  }
}

/** A picture the file has with it, as a data URL ('': none, or not a picture). */
function pictureIn(files: ExcalidrawFile['files'], id: string | null | undefined): string {
  const url: unknown = id && files && Object.hasOwn(files, id) ? files[id]?.dataURL : null;
  return typeof url === 'string' && PICTURE.test(url) ? url : '';
}
const PICTURE = /^data:image\/(png|jpeg|gif|webp|avif|svg\+xml);base64,[A-Za-z0-9+/=]+$/;

function remapBoundElements(
  boundElements: { id: string; type: string }[] | null | undefined,
  idMap: Map<string, string>,
): { id: string; type: string }[] {
  if (!boundElements) return [];
  return boundElements.flatMap(({ id, type }) => {
    const now = idMap.get(id);
    return now ? [{ id: now, type }] : [];
  });
}
