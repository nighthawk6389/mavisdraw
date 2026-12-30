/** Excalidraw element types based on their public JSON format. */

export interface ExcalidrawBinding {
  elementId: string;
  /** What it aims at and how far off it stands: not in files from its newer versions. */
  focus?: number;
  gap?: number;
  /**
   * Where on the shape's box an elbow arrow's end is (0–1 each way); for the
   * others (in newer versions) the point they aim at.
   */
  fixedPoint?: [number, number] | null;
}

export interface ExcalidrawElement {
  id: string;
  type:
    | 'rectangle'
    | 'ellipse'
    | 'diamond'
    | 'line'
    /** A line, as very old files call it. */
    | 'draw'
    | 'arrow'
    | 'freedraw'
    | 'text'
    | 'image'
    | 'frame'
    | 'magicframe'
    | 'stickynote'
    | 'embeddable'
    | 'iframe';
  x: number;
  y: number;
  width: number;
  height: number;
  angle: number;
  strokeColor: string;
  backgroundColor: string;
  fillStyle: 'solid' | 'hachure' | 'cross-hatch' | 'zigzag';
  strokeWidth: number;
  strokeStyle: 'solid' | 'dashed' | 'dotted';
  roughness: number;
  opacity: number;
  seed: number;
  version: number;
  versionNonce: number;
  isDeleted: boolean;
  groupIds: string[];
  boundElements: { id: string; type: string }[] | null;
  updated: number;
  link: string | null;
  locked: boolean;
  roundness: { type: number; value?: number } | null;
  /** The same, in files from before that ('round', 'sharp'). */
  strokeSharpness?: string;
  /** Whatever others want to keep on it. */
  customData?: Record<string, unknown>;
  index?: string;
  frameId?: string | null;
  /** A frame's name (null: "Frame", as Excalidraw shows it). */
  name?: string | null;

  // Linear element fields
  points?: [number, number][];
  startBinding?: ExcalidrawBinding | null;
  endBinding?: ExcalidrawBinding | null;
  startArrowhead?: string | null;
  endArrowhead?: string | null;
  lastCommittedPoint?: [number, number] | null;
  elbowed?: boolean;
  /** The stretches of a right-angled arrow someone put where they are. */
  fixedSegments?: unknown[] | null;
  /** A closed line that stays closed as its points are moved. */
  polygon?: boolean;

  // Text element fields
  text?: string;
  originalText?: string;
  fontSize?: number;
  /** See FONT_FAMILY_MAP; a name (`google:Roboto`) for one it gets from elsewhere. */
  fontFamily?: number | string;
  textAlign?: string;
  verticalAlign?: string;
  containerId?: string | null;
  lineHeight?: number;
  autoResize?: boolean;
  baseline?: number;

  // Image element fields
  fileId?: string | null;
  scale?: [number, number];
  status?: string;

  // Freedraw fields
  pressures?: number[];
  simulatePressure?: boolean;
}

export interface ExcalidrawAppState {
  viewBackgroundColor: string;
  gridSize: number | null;
}

export interface ExcalidrawFile {
  type: 'excalidraw';
  version: number;
  source: string;
  elements: ExcalidrawElement[];
  appState: ExcalidrawAppState;
  files?: Record<
    string,
    {
      mimeType: string;
      id: string;
      dataURL: string;
      created: number;
    }
  >;
}
