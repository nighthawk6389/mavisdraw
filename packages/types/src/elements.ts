export type ElementType =
  | 'rectangle'
  | 'ellipse'
  | 'diamond'
  | 'triangle'
  | 'cylinder'
  | 'queue'
  | 'line'
  | 'arrow'
  | 'freedraw'
  | 'text'
  | 'image'
  | 'portal'
  | 'frame'
  | 'table';

export type FillStyle = 'solid' | 'hachure' | 'cross-hatch' | 'none';
export type StrokeStyle = 'solid' | 'dashed' | 'dotted';
export type RenderMode = 'sketchy' | 'clean';
export type Arrowhead =
  | 'none'
  | 'arrow'
  | 'triangle'
  | 'triangle-outline'
  | 'dot'
  | 'circle'
  | 'diamond'
  | 'diamond-outline'
  | 'bar'
  // How many of the shape at this end (crow's foot, for data models)
  | 'one'
  | 'many'
  | 'one-or-many'
  | 'zero-or-one'
  | 'zero-or-many';
export type RoutingMode = 'straight' | 'curved' | 'elbow';
export type FontFamily = 'hand-drawn' | 'sans-serif' | 'serif' | 'rounded' | 'monospace';
export type TextAlign = 'left' | 'center' | 'right';
export type VerticalAlign = 'top' | 'middle' | 'bottom';
export type PortalStyle = 'card' | 'badge' | 'expanded';

export type AnchorPosition = 'top' | 'right' | 'bottom' | 'left';

export interface Point {
  x: number;
  y: number;
}

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A side of a shape that its label can be beside. */
export type LabelSide = 'top' | 'right' | 'bottom' | 'left';

export interface BaseElement {
  id: string;
  type: ElementType;
  diagramId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  angle: number;
  opacity: number;

  // Styling
  strokeColor: string;
  backgroundColor: string;
  fillStyle: FillStyle;
  strokeWidth: number;
  strokeStyle: StrokeStyle;
  roughness: number;
  seed: number;
  renderMode: RenderMode;

  // Organization
  layerId: string;
  /** The groups it's in, the outermost first. */
  groupIds: string[];
  isLocked: boolean;
  isDeleted: boolean;
  /**
   * Stacking order within a diagram (higher renders on top). Optional for
   * backward compatibility: elements without it render in insertion order
   * beneath elements that have one.
   */
  zIndex?: number;

  /**
   * The architecture component this shape shows (see docs/model-layer.md).
   * Shared by every appearance of the component, on any diagram; unset on
   * plain drawing (unlabelled shapes, free text, arrows, doodles).
   */
  componentId?: string;

  /**
   * The ids it had on the diagrams it has been moved from: comments on it and
   * links to it find it by them. A copy starts without.
   */
  was?: string[];

  /**
   * An icon drawn inside the shape, by id (see @mavisdraw/export/library).
   * Unknown ids draw nothing.
   */
  icon?: string;

  /**
   * Beside which side of the shape its label is (an icon with its name below
   * it). Absent: inside it. See `labelOutside` (@mavisdraw/export/library).
   */
  labelSide?: LabelSide | null;

  /**
   * Where the shape's link goes: a web address, or `diagram:<id>` for
   * another diagram of the project (`diagram:<id>#<shape id>`: a shape on it). Read it with `parseLink`
   * (@mavisdraw/math), which refuses anything unsafe to open.
   */
  link?: string;

  // Binding
  boundElements: { id: string; type: string }[];

  // Versioning
  version: number;
  updatedAt: number;
}

/**
 * A pattern shape a box can take: messaging (after Enterprise Integration
 * Patterns), data stores and system notation. The geometry lives in
 * @mavisdraw/export (stencils.ts); anything that doesn't know a stencil
 * still has a box.
 */
export type StencilId =
  | 'topic'
  | 'event-log'
  | 'dead-letter'
  | 'message'
  | 'message-bus'
  | 'router'
  | 'splitter'
  | 'aggregator'
  | 'translator'
  | 'filter'
  | 'gateway'
  | 'cache'
  | 'object-store'
  | 'search-index'
  | 'warehouse'
  | 'external-system'
  | 'person'
  | 'web-client'
  | 'mobile-client'
  | 'function'
  | 'scheduled-job'
  // General shapes (basicShapes.ts): a box drawn as one, with no meaning of its own
  | 'pill'
  | 'parallelogram'
  | 'trapezoid'
  | 'hexagon'
  | 'pentagon'
  | 'octagon'
  | 'star'
  | 'cross'
  | 'cloud'
  | 'speech-bubble'
  | 'subprocess'
  | 'document'
  | 'documents'
  | 'manual-input'
  | 'step'
  | 'arrow-right'
  | 'arrow-left'
  | 'arrow-up'
  | 'arrow-down'
  | 'arrow-both'
  | 'cube'
  | 'folder'
  // …and those of a sequence diagram, and a bracket
  | 'lifeline'
  | 'titled-box'
  | 'brace'
  /** A sticky note: words beside the diagram, not a component of the system. */
  | 'sticky-note';

/**
 * A shape that isn't one of ours, from another tool's file: `outline:` and
 * its corners, 0–1 across its box ("outline:0.5,0 1,1 0,1"). Written by
 * `outlineOfCorners` (@mavisdraw/export).
 */
export type OutlineId = `outline:${string}`;

export interface RectangleElement extends BaseElement {
  type: 'rectangle';
  roundness: number;
  /** Drawn as this pattern shape, or this outline, instead of a plain box. */
  stencil?: StencilId | OutlineId | null;
}

export interface EllipseElement extends BaseElement {
  type: 'ellipse';
}

export interface DiamondElement extends BaseElement {
  type: 'diamond';
}

export interface TriangleElement extends BaseElement {
  type: 'triangle';
}

/** A datastore: a cylinder standing up. */
export interface CylinderElement extends BaseElement {
  type: 'cylinder';
}

/** A message queue or stream: a cylinder on its side. */
export interface QueueElement extends BaseElement {
  type: 'queue';
}

/** Where a connector's end is attached. */
export interface ConnectorBinding {
  elementId: string;
  /** How far outside the shape's outline the end sits. */
  gap: number;
  /**
   * A fixed point on the shape, kept as it moves or resizes: 0–1 across its
   * box, so [1, 0.5] is the middle of its right side. Set when a connector
   * starts from, or is dropped on, the shape's outline or one of its
   * connection dots. Absent, the end slides around the outline to face where
   * the connector goes.
   */
  anchor?: [number, number];
  /**
   * Stays at a connection dot even where that side faces away: it was put
   * there although the connector crosses the shape. Otherwise an end at a dot
   * moves to the side that faces while the shapes are that way round. (An
   * anchor that isn't a dot always stays.)
   */
  fixed?: boolean;
  /**
   * The row or column of a table the end is at, and follows as the table
   * changes: `anchor` is worked out from it (packages/math/src/tableEnds.ts).
   */
  track?: TrackBinding;
}

/** A table's row (an end on its left or right side) or column (on its top or bottom). */
export interface TrackBinding {
  axis: 'row' | 'column';
  id: string;
  /**
   * 0–1 down the row, or across the column. An end in the middle (0.5)
   * changes sides with what it's joined to, as at a connection dot.
   */
  along: number;
}

export interface LinearElement extends BaseElement {
  type: 'line' | 'arrow' | 'freedraw';
  points: [number, number][];
  startBinding: ConnectorBinding | null;
  endBinding: ConnectorBinding | null;
  routingMode: RoutingMode;
  startArrowhead: Arrowhead;
  endArrowhead: Arrowhead;
  /** When true, elbow routing uses stored points rather than computing on-the-fly. */
  elbowManualRoute?: boolean;
  /**
   * Where a layout had an elbow connector turn, in lanes of its own beside
   * others: how far along between its ends (0–1). Going past what's in
   * between it turns more than once, and between each two turns is how far to
   * the side of the middle of its ends it goes: [off, aside, back], or
   * [off, aside, over, aside, back]… Kept while that way is clear; absent (or
   * empty), it goes the way it finds best.
   */
  elbowTurns?: number[];
  /**
   * Bent around shapes by a layout (an import's, a generated map's), not by
   * hand: when an end moves, its bends are worked out again (straight when
   * nothing's in the way). Reshaping it by hand turns this off.
   */
  autoRoute?: boolean;
  /**
   * Where its label sits, as a fraction of the way along it as drawn
   * (0 the start, 1 the end). Absent: the middle. Set by sliding the label.
   */
  labelPosition?: number;
  /**
   * How far its label's middle is from that spot on it, for one that was
   * dragged off the line. Absent: on the line (or beside a short one).
   */
  labelOffset?: [number, number];
}

/** A stretch of text in one format. */
export interface TextRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  strike?: boolean;
  underline?: boolean;
  /** Its own colour (hex), over the text's. Read with `formatOf`, which checks it. */
  color?: string;
  /** The colour behind the words (hex), as from a marker pen. */
  highlight?: string;
  /** A name from code: drawn in the monospace font on a tint. */
  code?: boolean;
  /** What the words open, as a shape's `link` is kept. Read it with `parseLink`. */
  link?: string;
}

export interface TextElement extends BaseElement {
  type: 'text';
  /** The words alone, list markers ("• ", "1. ") included: what search, names and exports read. */
  text: string;
  /**
   * The same words with their format (bold, links…); absent when there's none.
   * Read it with `textRuns` (@mavisdraw/math): `text` may have been changed
   * since by something that knows only the words (a rename, an agent).
   */
  runs?: TextRun[];
  fontSize: number;
  fontFamily: FontFamily;
  textAlign: TextAlign;
  verticalAlign: VerticalAlign;
  containerId: string | null;
  lineHeight: number;
  /**
   * Free text: false once its width was set by hand (a side handle), so it
   * wraps at that width; absent or true, it's as wide as its longest line.
   */
  autoResize?: boolean;
}

export interface ImageElement extends BaseElement {
  type: 'image';
  imageUrl: string;
  aspectRatio: number;
}

export interface GitHubLink {
  owner: string;
  repo: string;
  path: string;
  ref: string;
  enterpriseUrl?: string;
}

export interface PortalElement extends BaseElement {
  type: 'portal';
  targetDiagramId: string;
  label: string;
  /**
   * The label with its format, as a text's `runs`, where that differs from
   * how its style has it (a card's is bold: `bold: false` is not). Read it
   * with `nameText` (@mavisdraw/math).
   */
  runs?: TextRun[];
  thumbnailDataUrl: string | null;
  portalStyle: PortalStyle;
  githubLink: GitHubLink | null;
  /** Folder in the linked repository this level stands for (set by repo → map). */
  codePath?: string | null;
}

/**
 * A named area of a diagram. What's in it is what sits on it (see
 * @mavisdraw/math, frames.ts): nothing records it. Drawn beneath
 * everything else; not part of the system it's drawn on.
 */
export interface FrameElement extends BaseElement {
  type: 'frame';
  /** Shown above its top left corner. */
  name: string;
  /** The name with its format, as a text's `runs`. Read it with `nameText` (@mavisdraw/math). */
  runs?: TextRun[];
}

/** A row or a column of a table. */
export interface TableTrack {
  /** Where it comes among the others: any number, the smaller first. */
  at: number;
  /** How high (a row) or wide (a column) it is drawn. */
  size: number;
  /** A row's height as set by hand: it grows past it when its words need more. */
  min?: number;
  /** Titles: drawn on a tint. */
  header?: boolean;
}

/** What's in a cell, and how it looks where that isn't as the rest of the table. */
export interface TableCell {
  /** Its words, and their format, as in a text (`TextElement`). */
  text: string;
  runs?: TextRun[];
  /**
   * Merged: this cell reaches to that one (its row's id and its column's, as
   * in `cells`), over all those between. They're in the order the table has
   * now, so a row added among them is in it too.
   */
  to?: string;
  /** Behind the words; the table's when absent. */
  backgroundColor?: string;
  /** Of the words. */
  strokeColor?: string;
  fontSize?: number;
  fontFamily?: FontFamily;
  textAlign?: TextAlign;
  verticalAlign?: VerticalAlign;
}

/** Which of a table's lines are drawn: those between its rows, its columns, both; and its edge. */
export type TableLines = 'all' | 'rows' | 'columns' | 'outline' | 'none';

/**
 * A table. Rows, columns and cells are kept by id, not by position, and are
 * shared one by one in a live room (collab/ydocElements.ts): two people can
 * write in different cells, or each add a row, and both stay. Read it with
 * `tableLayout` (@mavisdraw/math, tableLayout.ts), which puts them in order.
 */
export interface TableElement extends BaseElement {
  type: 'table';
  columns: Record<string, TableTrack>;
  rows: Record<string, TableTrack>;
  /** By `cellKey(row, column)`; an empty cell that looks like the rest isn't there. */
  cells: Record<string, TableCell>;
  /** All of them when absent. Only `none` leaves out the edge too. */
  lines?: TableLines;
  /** Every other row on a tint, titles aside. */
  striped?: boolean;
  /** Less room around the words in its cells, so that more fits. */
  compact?: boolean;
  /** How cells are written unless they say otherwise. */
  fontSize: number;
  fontFamily: FontFamily;
}

export type MavisElement =
  | RectangleElement
  | EllipseElement
  | DiamondElement
  | TriangleElement
  | CylinderElement
  | QueueElement
  | LinearElement
  | TextElement
  | ImageElement
  | PortalElement
  | FrameElement
  | TableElement;
