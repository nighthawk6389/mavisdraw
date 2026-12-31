/**
 * What a Mermaid diagram of things joined to each other says, whichever kind
 * it is: a flowchart (flow.ts), a data model (er.ts), states (state.ts) or
 * classes (class.ts). And what they are read with.
 */

import type { Arrowhead, StencilId, TextRun } from '@mavisdraw/types';
import type { FormattedText } from '@mavisdraw/math';
import type { ClassParts } from './class';
import type { ErField } from './er';
import type { MermaidStyle } from './flowStyle';
import type { JoinedRows } from './joins';

export type MermaidDirection = 'TB' | 'BT' | 'LR' | 'RL';

export type MermaidShape =
  | 'rect'
  | 'round'
  | 'stadium'
  | 'subroutine'
  | 'cylinder'
  | 'circle'
  | 'diamond'
  | 'hexagon'
  | 'asymmetric'
  | 'parallelogram'
  | 'trapezoid'
  | 'ellipse'
  | 'triangle'
  | 'queue'
  /** Words with nothing round them. */
  | 'text'
  // Signs, with no words: where it starts and ends, a bar where it splits, a small diamond
  | 'start'
  | 'stop'
  | 'bar'
  | 'choice';

/** Said beside something: `note right of Busy : it's working`. */
export interface MermaidNote {
  words: FormattedText;
  side: 'left' | 'right';
}

export interface MermaidNode {
  id: string;
  label: string;
  /** Its label's words with their formats, when they have any. */
  runs?: TextRun[];
  shape: MermaidShape;
  /** The library shape it's drawn as (`A@{ shape: docs }`). */
  stencil?: StencilId;
  /** An icon it has, from the library. */
  icon?: string;
  /** Innermost subgraph the node belongs to, or null for the top level. */
  subgraph: string | null;
  /** Its class (`a:::topic`): the pattern a map MavisDraw wrote has there. */
  className?: string;
  /** Its colours, from its classes and its own. */
  style?: MermaidStyle;
  /** The web page it opens (`click id href "…"`). */
  link?: string;
  /** An entity's fields (`erDiagram`): it's a table. */
  fields?: ErField[];
  /** What a class has in it (`classDiagram`): it's a table too, of one column. */
  parts?: ClassParts;
  notes?: MermaidNote[];
  /** It's a note itself, about nothing in particular. */
  isNote?: boolean;
}

export interface MermaidEdge {
  from: string;
  to: string;
  label: string | null;
  style: 'solid' | 'dotted' | 'thick';
  arrowStart: boolean;
  arrowEnd: boolean;
  /** Its label's words with their formats, when they have any. */
  runs?: TextRun[];
  /** How its ends are drawn, when not all as arrows (`--o`, `--x`). */
  tips?: [Arrowhead, Arrowhead];
  /** Its colours (`linkStyle`). */
  look?: MermaidStyle;
  /** Kept for the layout only, not drawn: a note placed beside what it's about. */
  layoutOnly?: boolean;
  /** Between entities: how many of each there are, as the ends are drawn. */
  heads?: [Arrowhead, Arrowhead];
  /** The rows of the tables at its ends that it joins, by what they say. */
  rows?: JoinedRows;
}

export interface MermaidSubgraph {
  id: string;
  title: string;
  /** Its title's words with their formats, when they have any. */
  runs?: TextRun[];
  parent: string | null;
  direction: MermaidDirection | null;
  /** Its colours, from its classes and its own. */
  style?: MermaidStyle;
  notes?: MermaidNote[];
  /** A frame round part of its level, not a level (`class id frame`, as an exported map has it). */
  isFrame?: boolean;
}

export interface MermaidGraph {
  title?: string;
  direction: MermaidDirection;
  nodes: Map<string, MermaidNode>;
  edges: MermaidEdge[];
  /** In declaration order (parents before children). */
  subgraphs: Map<string, MermaidSubgraph>;
}

export class MermaidParseError extends Error {
  constructor(
    message: string,
    public line: number,
  ) {
    super(`Line ${line}: ${message}`);
    this.name = 'MermaidParseError';
  }
}

/** Strip a ```mermaid fence, its settings (`---`) and leading blank lines, if present. */
export function unfence(text: string): string {
  const fenced = /```\s*mermaid\s*\n([\s\S]*?)```/i.exec(text);
  // (As many lines as before: an error says which it's on)
  return (fenced ? fenced[1] : text).replace(
    /^\s*---[^\S\n]*\n[\s\S]*?\n[^\S\n]*---[^\S\n]*(?=\n)/,
    (settings) => settings.replace(/[^\n]/g, ''),
  );
}

/** The title given in the settings above a diagram (`title: Buying a book` between `---`s). */
export function titleAbove(text: string): string | undefined {
  const fenced = /```\s*mermaid\s*\n([\s\S]*?)```/i.exec(text);
  const settings = /^\s*---[^\S\n]*\n([\s\S]*?)\n[^\S\n]*---[^\S\n]*(?=\n)/.exec(
    fenced ? fenced[1] : text,
  )?.[1];
  const given = /^title[^\S\n]*:[^\S\n]*(.+?)[^\S\n]*$/m.exec(settings ?? '')?.[1];
  return given && (/^(["'])(.*)\1$/.exec(given)?.[2] ?? given);
}

export function normalizeDirection(dir: string | undefined): MermaidDirection {
  const d = (dir ?? 'TB').toUpperCase();
  return d === 'TD' ? 'TB' : (d as MermaidDirection);
}

export function cleanLabel(raw: string): string {
  let label = raw.trim();
  if (label.startsWith('"') && label.endsWith('"') && label.length >= 2) {
    label = label.slice(1, -1);
  }
  if (label.startsWith('`') && label.endsWith('`') && label.length >= 2) {
    label = label.slice(1, -1);
  }
  return label
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/#quot;/g, '"')
    .replace(/#amp;/g, '&')
    .replace(/#lt;/g, '<')
    .replace(/#gt;/g, '>')
    .trim();
}

export function slug(title: string): string {
  return title.replace(/[^\p{L}\p{N}_]+/gu, '_').replace(/^_+|_+$/g, '') || 'subgraph';
}
