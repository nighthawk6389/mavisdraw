/** Miro REST API v2 compatible item types. */

export interface MiroPosition {
  x: number;
  y: number;
}

export interface MiroGeometry {
  width: number;
  height?: number;
  rotation?: number; // degrees
}

export interface MiroShapeItem {
  type: 'shape';
  data: {
    shape:
      | 'rectangle'
      | 'round_rectangle'
      | 'circle'
      | 'triangle'
      | 'rhombus'
      | 'star'
      | 'hexagon'
      | 'parallelogram'
      | 'trapezoid'
      | 'pentagon'
      | 'octagon'
      | 'cross'
      | 'cloud'
      | 'wedge_round_rectangle_callout'
      | 'flow_chart_predefined_process'
      | 'right_arrow'
      | 'left_arrow'
      | 'left_right_arrow'
      | 'can';
    content: string;
  };
  style: {
    fillColor: string;
    fillOpacity: string;
    borderColor: string;
    borderWidth: string;
    borderOpacity: string;
    borderStyle: 'normal' | 'dashed' | 'dotted';
    fontFamily: string;
    fontSize: string;
    textAlign: string;
    textAlignVertical: string;
    color: string;
  };
  position: MiroPosition;
  geometry: MiroGeometry;
}

export interface MiroTextItem {
  type: 'text';
  data: {
    content: string;
  };
  style: {
    fillColor: string;
    fillOpacity: string;
    color: string;
    fontFamily: string;
    fontSize: string;
    textAlign: string;
  };
  position: MiroPosition;
  geometry: MiroGeometry;
}

/** The line ends of Miro's REST API that we use. */
export type MiroStrokeCap =
  | 'none'
  | 'arrow'
  | 'triangle'
  | 'filled_triangle'
  | 'oval'
  | 'filled_oval'
  | 'diamond'
  | 'filled_diamond'
  | 'erd_one'
  | 'erd_only_one'
  | 'erd_many'
  | 'erd_one_or_many'
  | 'erd_zero_or_one'
  | 'erd_zero_or_many';

export interface MiroConnectorItem {
  type: 'connector';
  data: {
    shape: 'straight' | 'curved' | 'elbowed';
  };
  style: {
    startStrokeCap: MiroStrokeCap;
    endStrokeCap: MiroStrokeCap;
    strokeColor: string;
    strokeWidth: string;
    strokeStyle: 'normal' | 'dashed' | 'dotted';
  };
  startItem?: { id: string };
  endItem?: { id: string };
  /** What's written on it, and how far along ("50%"). */
  captions?: { content: string; position: string }[];
}

export interface MiroStickyNoteItem {
  type: 'sticky_note';
  data: {
    content: string;
    shape: 'square' | 'rectangle';
  };
  style: {
    /** One of Miro's note colours, by name. */
    fillColor: string;
    textAlign: string;
    textAlignVertical: string;
  };
  position: MiroPosition;
  /** Miro keeps a note's proportions: its width alone sizes it. */
  geometry: { width: number };
}

export interface MiroFrameItem {
  type: 'frame';
  data: {
    title: string;
    format: 'custom';
    type: 'freeform';
  };
  style: { fillColor: string };
  position: MiroPosition;
  geometry: { width: number; height: number };
}

export type MiroItem =
  | MiroFrameItem
  | MiroStickyNoteItem
  | MiroShapeItem
  | MiroTextItem
  | MiroConnectorItem;

export interface MiroBoardExport {
  type: 'miro-board';
  version: 1;
  items: MiroItem[];
}
