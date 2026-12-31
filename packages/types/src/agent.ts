import type { TableCell, TableElement } from './elements.js';

// ── Agent / AI Chat Types ──────────────────────────────────

/** What's inside a system a proposal adds: applied with it, in its nested diagram. */
export interface ProposedContents {
  /** The nested map, in MavisDraw's Markdown (its own nested levels included). */
  markdown: string;
  /** Names of the shapes in it, for reviewers (the first few). */
  shapes: string[];
  /** How many shapes there are in it, on every level. */
  total: number;
  /**
   * Its links to the rest of the map, by how it writes them (`"Billing" › "Ledger"`):
   * as an element's `link` is kept or, to what the proposal makes, by its names.
   */
  links?: Record<string, string>;
}

/** A shape to stand in a table's cell: one that's there, or (by its name) one the proposal adds. */
export interface ProposedHold {
  elementId?: string;
  label?: string;
  row: string;
  column: string;
}

/** A table as MavisDraw's Markdown writes it, for a new one (or all that one is to say). */
export interface ProposedTable {
  markdown: string;
  /** What stands in its cells, by the number of their row and column (from 1, titles too). */
  holds?: ProposedHold[];
}

/** How a cell of a table looks, by what's said of it; null for as its table does. */
export type ProposedCellLook = {
  [
    K in
      'backgroundColor' | 'strokeColor' | 'fontSize' | 'fontFamily' | 'textAlign' | 'verticalAlign'
  ]?: TableCell[K] | null;
};

/** How a table looks from now on, by what changes about that; null for as a new one does. */
export interface ProposedTableLook {
  table?: {
    [
      K in
        | 'striped'
        | 'compact'
        | 'lines'
        | 'backgroundColor'
        | 'strokeColor'
        | 'fontSize'
        | 'fontFamily'
    ]?: TableElement[K] | null;
  };
  /** How wide columns are, by their ids, and the least rows are high (null: as their words need). */
  widths?: Record<string, number>;
  heights?: Record<string, number | null>;
  /** By `row:column`. */
  cells?: Record<string, ProposedCellLook>;
}

/** Rows, or columns, as a proposal leaves them. */
export interface ProposedTracks {
  /** All of them, in order: those there now by their ids, new ones by ids of the proposal's own. */
  order: string[];
  added: string[];
  removed: string[];
}

export interface ProposedCell {
  row: string;
  column: string;
  /** What it says from now on, in Markdown (left out: what it says now). */
  words?: string;
  /** The last cell it's merged as far as (`row:column`); null for on its own. */
  to?: string | null;
}

/**
 * What a proposal changes about a table that's there. It goes by the ids of
 * rows and columns, so it still fits a table people have worked on since.
 */
export interface ProposedTableEdit {
  rows: ProposedTracks;
  columns: ProposedTracks;
  cells: ProposedCell[];
  /** Whether its first row, and column, are titles (left out: as they are). */
  titles?: { row?: boolean; column?: boolean };
  /** Columns whose words go on another side. */
  aligned?: Record<string, 'left' | 'center' | 'right'>;
  look?: ProposedTableLook;
  /** Shapes to put in its cells. */
  holds?: ProposedHold[];
  /** Shapes to take out of its cells and put beside it, by their ids. */
  out?: string[];
  /** All of it in words, for reviewers (the first few), and how many there are. */
  said: string[];
  total: number;
}

export interface ProposedChangeAdd {
  action: 'add';
  elementType: string; // 'rectangle' | 'ellipse' | 'diamond' | 'portal' | 'arrow' | 'table'
  /** With 'table': its rows. */
  table?: ProposedTable;
  /** What it's called: words alone. */
  label: string;
  /** Its name in Markdown, when it has formats (or lines): `Orders **API**`. */
  written?: string;
  /** What its label says under its name, as lines of Markdown (a list as `• item`). */
  under?: string;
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
  /**
   * What it opens, as an element's `link` is kept or, when the proposal makes
   * that too (so it has no id yet), by its names: `"Shipping" › "Labels"`.
   */
  link?: string;
}

export interface ProposedChangeModify {
  action: 'modify';
  /** A shape, or (for its link and what it says) a connector. */
  elementId: string;
  /** What it's called from now on, words alone ('': a connector says nothing). */
  label?: string;
  /** That in Markdown, when it's to have formats; without it they stay on the words that stay. */
  written?: string;
  /** What's under a shape's name from now on, as lines of Markdown ('': nothing). */
  under?: string;
  /** Draw it as this type from now on ('cylinder'; 'portal' makes it a system to open). */
  elementType?: string;
  /** With 'portal': what's inside it. */
  contents?: ProposedContents;
  /** A table: what changes about it, or all it's to say. */
  table?: ProposedTableEdit | ProposedTable;
  properties?: Record<string, unknown>;
  /** What it opens from now on, as a new one's `link` says it; null for nothing. */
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
  /** The row (or column) of a table it's at, by its name once the proposal is applied. */
  fromRow?: string;
  toRow?: string;
  /** An end that's a table there already, by its id (several can have the same titles). */
  fromId?: string;
  toId?: string;
  label?: string;
  /** What it says in Markdown, when that has formats. */
  written?: string;
  /** How it's drawn, as Markdown writes it (`||--o{`), when that's not `-->`. */
  arrow?: string;
  /** What it opens, as a new shape's `link` says it. */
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
