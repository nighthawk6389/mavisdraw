import type {
  ConnectorBinding,
  MavisElement,
  Diagram,
  RectangleElement,
  EllipseElement,
  DiamondElement,
  LinearElement,
  TextElement,
  ImageElement,
  FrameElement,
  RoutingMode,
  RenderMode,
} from '@mavisdraw/types';
import { FRAME_STROKE, webLink } from '@mavisdraw/math';
import type { ExcalidrawBinding, ExcalidrawFile, ExcalidrawElement } from './types';
import {
  FONT_FAMILY_MAP,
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
  const diagramId = generateId();
  const idMap = new Map<string, string>(); // old ID → new ID

  // First pass: generate new IDs
  for (const el of data.elements) {
    idMap.set(el.id, generateId());
  }

  // Second pass: convert elements
  const elements: MavisElement[] = [];

  for (const excEl of data.elements) {
    if (excEl.isDeleted) continue;

    const newId = idMap.get(excEl.id)!;
    const converted = convertElement(excEl, newId, diagramId, idMap, data.files);
    if (converted) {
      elements.push(converted);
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

function convertElement(
  excEl: ExcalidrawElement,
  newId: string,
  diagramId: string,
  idMap: Map<string, string>,
  files: ExcalidrawFile['files'],
): MavisElement | null {
  const base = {
    id: newId,
    diagramId,
    x: excEl.x,
    y: excEl.y,
    width: excEl.width,
    height: excEl.height,
    angle: excEl.angle,
    opacity: excEl.opacity,
    strokeColor: excEl.strokeColor,
    backgroundColor: excEl.backgroundColor,
    fillStyle: mapFillStyle(excEl.fillStyle),
    strokeWidth: excEl.strokeWidth,
    strokeStyle: excEl.strokeStyle as 'solid' | 'dashed' | 'dotted',
    roughness: excEl.roughness,
    seed: excEl.seed,
    renderMode: (excEl.roughness > 0 ? 'sketchy' : 'clean') as RenderMode,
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

  switch (excEl.type) {
    case 'rectangle':
      return {
        ...base,
        type: 'rectangle',
        roundness: excalidrawRoundnessToMavis(excEl.roundness),
      } as RectangleElement;

    case 'ellipse':
      return { ...base, type: 'ellipse' } as EllipseElement;

    case 'diamond':
      return { ...base, type: 'diamond' } as DiamondElement;

    case 'line':
    case 'arrow':
    case 'freedraw':
      return {
        ...base,
        type: excEl.type,
        points: excEl.points || [[0, 0]],
        startBinding: remapBinding(excEl.startBinding, idMap, excEl.elbowed),
        endBinding: remapBinding(excEl.endBinding, idMap, excEl.elbowed),
        routingMode: inferRoutingMode(excEl),
        startArrowhead: mapArrowheadToMavis(excEl.startArrowhead),
        endArrowhead: mapArrowheadToMavis(excEl.endArrowhead),
      } as LinearElement;

    case 'text':
      return {
        ...base,
        type: 'text',
        text: excEl.text || '',
        fontSize: excEl.fontSize || 20,
        fontFamily: FONT_FAMILY_MAP[excEl.fontFamily || 1] || 'hand-drawn',
        textAlign: (excEl.textAlign as 'left' | 'center' | 'right') || 'left',
        verticalAlign: (excEl.verticalAlign as 'top' | 'middle' | 'bottom') || 'top',
        containerId: excEl.containerId ? (idMap.get(excEl.containerId) ?? null) : null,
        lineHeight: excEl.lineHeight || 1.25,
        // Given a width of its own, it wraps at it
        ...(excEl.autoResize === false && !excEl.containerId ? { autoResize: false } : {}),
      } as TextElement;

    case 'image':
      return {
        ...base,
        type: 'image',
        imageUrl: pictureIn(files, excEl.fileId),
        aspectRatio: excEl.width && excEl.height ? excEl.width / excEl.height : 1,
      } as ImageElement;

    case 'frame':
    case 'magicframe':
      return {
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
      } as FrameElement;

    default:
      return null;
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
  return boundElements
    .map((be) => ({
      id: idMap.get(be.id) ?? be.id,
      type: be.type,
    }))
    .filter((be) => idMap.has(be.id) || be.id === be.id);
}

function remapBinding(
  binding: ExcalidrawBinding | null | undefined,
  idMap: Map<string, string>,
  elbowed?: boolean,
): ConnectorBinding | null {
  if (!binding) return null;
  const newId = idMap.get(binding.elementId);
  if (!newId) return null;
  // An elbow arrow keeps the spot it was put on. (Others carry a point too,
  // but only as what they aim at.) Its own points say how far off it stands.
  const [x, y] = binding.fixedPoint ?? [NaN, NaN];
  const inside = (v: number) => Math.min(1, Math.max(0, v));
  return {
    elementId: newId,
    gap: binding.gap,
    ...(elbowed && Number.isFinite(x) && Number.isFinite(y)
      ? { anchor: [inside(x), inside(y)] as [number, number] }
      : {}),
  };
}

function inferRoutingMode(excEl: ExcalidrawElement): RoutingMode {
  if (excEl.elbowed) return 'elbow';
  if (excEl.points && excEl.points.length === 2) return 'curved';
  return 'straight';
}
