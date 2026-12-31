/** Parsed representation of a draw.io mxCell. */
export interface DrawioCell {
  id: string;
  value: string;
  style: string;
  vertex: boolean;
  edge: boolean;
  source?: string;
  target?: string;
  parent: string;
  geometry?: DrawioGeometry;
  /** A link on its wrapper (`data:page/id,…` opens another page of the file). */
  link?: string;
  /** A page link MavisDraw wrote for a shape's link: the shape isn't a nested system. */
  linkOnly?: boolean;
  /** Out of sight, itself or with what it's in (a hidden layer). */
  hidden?: boolean;
  /** Folded: what's in it is out of sight. */
  collapsed?: boolean;
}

export interface DrawioGeometry {
  x: number;
  y: number;
  width: number;
  height: number;
  relative?: boolean;
  points?: { x: number; y: number }[];
  /** Where an edge's end is when no shape holds it. */
  sourcePoint?: { x: number; y: number };
  targetPoint?: { x: number; y: number };
  /** The size of a merged cell of a table on its own (its `alternateBounds`). */
  own?: { width: number; height: number };
  /** How far a label is moved from its place on its edge, in pixels. */
  offset?: { x: number; y: number };
}

export interface DrawioDiagram {
  name: string;
  id: string;
  cells: DrawioCell[];
  gridSize?: number;
  background?: string;
}

export interface DrawioFile {
  diagrams: DrawioDiagram[];
  /** Written by us, and not saved in draw.io since. */
  isOurs: boolean;
}
