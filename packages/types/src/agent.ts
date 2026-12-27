// ── Agent / AI Chat Types ──────────────────────────────────

/** What's inside a system a proposal adds: applied with it, in its nested diagram. */
export interface ProposedContents {
  /** The nested map, in MavisDraw's Markdown (its own nested levels included). */
  markdown: string;
  /** Names of the shapes in it, for reviewers (the first few). */
  shapes: string[];
  /** How many shapes there are in it, on every level. */
  total: number;
}

export interface ProposedChangeAdd {
  action: 'add';
  elementType: string; // 'rectangle' | 'ellipse' | 'diamond' | 'portal' | 'arrow'
  label: string;
  properties?: Record<string, unknown>;
  /**
   * Show a component the map already has (drawn on another diagram) here, as
   * another appearance of it rather than a new component.
   */
  componentId?: string;
  /** Where that component is drawn already ("Shop › Payments"), for reviewers. */
  drawnOn?: string;
  /** The nested diagram it opens into, if any (an added portal reuses it). */
  detailDiagramId?: string;
  contents?: ProposedContents;
  /** What it opens, as an element's `link` is kept. */
  link?: string;
}

export interface ProposedChangeModify {
  action: 'modify';
  /** A shape, or (for its link) a connector. */
  elementId: string;
  label?: string;
  /** Draw it as this type from now on ('cylinder'; 'portal' makes it a system to open). */
  elementType?: string;
  /** With 'portal': what's inside it. */
  contents?: ProposedContents;
  properties?: Record<string, unknown>;
  /** What it opens from now on, as an element's `link` is kept; null for nothing. */
  link?: string | null;
}

export interface ProposedChangeDelete {
  action: 'delete';
  elementId: string;
  /**
   * Remove every shape of this component, on any diagram, not only this one:
   * it's gone from the code. Only code and pull request checks set it.
   */
  everywhere?: boolean;
}

export type ProposedChange = ProposedChangeAdd | ProposedChangeModify | ProposedChangeDelete;

export interface ProposedConnection {
  fromLabel: string;
  toLabel: string;
  label?: string;
  /** What it opens, as an element's `link` is kept. */
  link?: string;
  /**
   * Set for an end that's a component drawn only on another diagram: the
   * relationship is recorded in the architecture model rather than drawn
   * here. (An end on this diagram is resolved by its label when applied.)
   */
  fromComponentId?: string;
  toComponentId?: string;
}

export interface DiagramProposal {
  proposalId: string;
  description: string;
  changes: ProposedChange[];
  connections: ProposedConnection[];
  status: 'pending' | 'applied' | 'dismissed';
}
