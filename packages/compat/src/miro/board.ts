/**
 * A board as Miro's REST API (v2) gives it, as far as it's read here. All of
 * it comes from outside, so anything may be missing or something else.
 */

export interface MiroPlace {
  /** The item's middle. */
  x?: number;
  y?: number;
  /** From the middle of the board, or from the top left of the frame it's in. */
  relativeTo?: 'canvas_center' | 'parent_top_left' | string;
}

export interface MiroBoardItem {
  id: string;
  /** shape, sticky_note, text, frame, image, card, app_card, embed, preview, document… */
  type: string;
  data?: Record<string, unknown>;
  style?: Record<string, unknown>;
  position?: MiroPlace;
  geometry?: { width?: number; height?: number; rotation?: number };
  parent?: { id?: string } | null;
}

export interface MiroBoardEnd {
  id?: string;
  /** Where on the item, in percent of its box. */
  position?: { x?: string | number; y?: string | number };
}

export interface MiroBoardConnector {
  id: string;
  shape?: string;
  startItem?: MiroBoardEnd;
  endItem?: MiroBoardEnd;
  captions?: { content?: string; position?: string | number }[];
  style?: Record<string, unknown>;
}

/** A mind map's node, from an API of Miro's that's still an experiment. */
export interface MiroMindNode extends MiroBoardItem {
  data?: {
    nodeView?: { data?: { content?: string }; content?: string };
    isRoot?: boolean;
    direction?: 'start' | 'end' | string;
  };
}

export interface MiroBoard {
  name: string;
  items: MiroBoardItem[];
  connectors: MiroBoardConnector[];
  /** What's grouped: each group's items. */
  groups?: { id: string; items: string[] }[];
  mindMap?: MiroMindNode[];
  /** Its pictures, as data URLs by their item's id. */
  pictures?: ReadonlyMap<string, string>;
}

/**
 * What couldn't come along, by what it is: a type of item Miro doesn't share
 * the contents of (as Miro calls it), or one of ours: `loose-arrow` (an end
 * that's on nothing: Miro doesn't say where), `unjoined-arrow` (to something
 * left out), `picture`, `in-unknown` (in something that isn't a frame).
 */
export type MiroLeftOut = Record<string, number>;
