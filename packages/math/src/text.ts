/**
 * Laying text out in lines, shared by the editor's canvas, its label sizing
 * and the SVG export, so a label wraps the same everywhere.
 */
import type { MavisElement, TextElement } from '@mavisdraw/types';

/** The words in a shape or on a connector: part of it, not something on the canvas itself. */
export const isLabel = (el: MavisElement): el is TextElement =>
  el.type === 'text' && !!(el as TextElement).containerId;

/** Words on their own, which connectors can join as they do a shape. */
export const isFreeText = (el: MavisElement): el is TextElement =>
  el.type === 'text' && !(el as TextElement).containerId;

/** As long as a diagram's title can be. */
const LONGEST_TITLE = 255;

/**
 * A diagram's title from the words it's named after (its card's, a group's in
 * a file): never blank and never longer than the server keeps, which it would
 * refuse, and everything drawn on it with it.
 */
export const diagramTitle = (words: string | null | undefined): string =>
  // (Not half of an emoji at the end)
  (words ?? '')
    .trim()
    .slice(0, LONGEST_TITLE)
    .replace(/[\uD800-\uDBFF]$/, '')
    .trimEnd() || 'Untitled Diagram';

/**
 * How wide a line of text may get: that much, or a little more for a word
 * that would be broken otherwise (up to `word`).
 */
export type LineRoom = number | { width: number; word: number };

/** How wide a connector's label gets before it wraps (canvas units). */
export const CONNECTOR_LABEL_WIDTH = 200;
/** …and how wide for a name that long, not to break it (`createRemoteClusterInvitation`). */
const CONNECTOR_LABEL_WORD = 320;
/** What's left of a line at both ends of the words above it. */
const LINE_ENDS = 24;

/**
 * The room a connector's label has: on the line it's narrow, for the line to
 * be seen, and so it is straight to one side of it; put above or below it,
 * it's as wide as the line goes across.
 */
export function connectorLabelRoom(connector: {
  points: readonly (readonly [number, number])[];
  labelOffset?: readonly [number, number];
}): { width: number; word: number } {
  const { points, labelOffset } = connector;
  const beside = points.length > 0 && Array.isArray(labelOffset) && !!labelOffset[1];
  const along = beside ? Math.abs(points[points.length - 1][0] - points[0][0]) - LINE_ENDS : 0;
  return { width: Math.max(CONNECTOR_LABEL_WIDTH, along), word: CONNECTOR_LABEL_WORD };
}

export type ListKind = 'bullet' | 'number';

export interface ListMarker {
  kind: ListKind;
  /** Spaces before it. */
  indent: number;
  /** Characters up to the item's words: indent, marker and the space after. */
  length: number;
  number?: number;
}

/** A line's list marker, "• " or "1. ", if it starts with one. */
export function listMarker(line: string): ListMarker | null {
  const found = /^( *)(?:(•)|(\d{1,3})\.) +/.exec(line);
  if (!found) return null;
  const [all, spaces, bullet, number] = found;
  return bullet
    ? { kind: 'bullet', indent: spaces.length, length: all.length }
    : { kind: 'number', indent: spaces.length, length: all.length, number: Number(number) };
}

/** A line of a text once wrapped: which of its characters, and where they go. */
export interface TextLine {
  from: number;
  to: number;
  /** In from the left edge of its list's text: a list item's later lines line up with its words. */
  hang: number;
  /** As wide as it's drawn, `hang` left out. */
  width: number;
  /** Which run of list lines it's in; null outside lists. */
  list: number | null;
}

/**
 * Wrap text to a width, word by word, as the canvas draws a label: each
 * paragraph (line break) on its own lines, and a word too long for the width
 * (a URL, a long identifier) broken where it has to be, as CSS
 * `overflow-wrap: anywhere` does, so it stays inside its shape. The renderer
 * and label sizing share this, so what's measured is what's drawn. `measure`
 * is given a stretch of the text, whose characters may differ in format.
 */
export function layoutLines(
  text: string,
  lineRoom: LineRoom,
  measure: (from: number, to: number) => number,
): TextLine[] {
  const lines: TextLine[] = [];
  const maxWidth = typeof lineRoom === 'number' ? lineRoom : lineRoom.width;
  const longest = typeof lineRoom === 'number' ? lineRoom : Math.max(maxWidth, lineRoom.word);
  let start = 0;
  let list = -1;
  let inList = false;
  for (const paragraph of text.split('\n')) {
    const end = start + paragraph.length;
    const marker = listMarker(paragraph);
    if (marker && !inList) list++;
    inList = !!marker;
    const hanging = marker ? measure(start, start + marker.length) : 0;
    let first = true;
    const push = (from: number, to: number, width = measure(from, to)) => {
      lines.push({ from, to, hang: first ? 0 : hanging, width, list: marker ? list : null });
      first = false;
    };
    const room = (width = maxWidth) => (first ? width : Math.max(1, width - hanging));

    // The line so far; its first word starts where the marker does
    let from = start;
    let to = start;
    let wordAt = start + (marker ? marker.length : 0);
    if (marker) to = wordAt;
    for (;;) {
      const space = text.indexOf(' ', wordAt);
      const wordEnd = space < 0 || space >= end ? end : space;
      // Spaces a wrapped line would start with are left at the break
      if (!first && !text.slice(from, wordAt).trim()) from = to = wordAt;
      const empty = to === from;
      if (measure(from, wordEnd) <= room() || (empty && wordEnd - wordAt <= 1)) {
        to = wordEnd;
      } else {
        // (A word that follows only its marker is broken beside it, not put below)
        const besideMarker = !!marker && first && to === start + marker.length;
        if (!empty && !besideMarker) {
          push(from, to);
          from = wordAt;
        }
        // Too long for a line of its own: as much as fits on each line
        while (wordEnd - Math.max(from, wordAt) > 1 && measure(from, wordEnd) > room(longest)) {
          const least = Math.max(from, wordAt) + 1;
          const fits = longestFitting(from, least, wordEnd - 1, room(longest), measure);
          push(from, fits);
          from = fits;
        }
        to = wordEnd;
      }
      if (wordEnd >= end) break;
      wordAt = wordEnd + 1;
    }
    push(from, to);
    start = end + 1;
  }
  return lines;
}

/** `layoutLines` for text in one format, as the lines' words. */
export function wrapLines(
  text: string,
  maxWidth: number,
  measure: (s: string) => number,
): string[] {
  return layoutLines(text, maxWidth, (from, to) => measure(text.slice(from, to))).map((l) =>
    text.slice(l.from, l.to),
  );
}

/** How far into a word the text from `from` fits in `maxWidth` (at least to `least`). */
function longestFitting(
  from: number,
  least: number,
  most: number,
  maxWidth: number,
  measure: (from: number, to: number) => number,
): number {
  let lo = least;
  let hi = Math.max(least, most);
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (measure(from, mid) <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** The box laid-out lines take: as wide as the widest, its hang included. */
export const linesWidth = (lines: readonly TextLine[]): number =>
  lines.reduce((width, line) => Math.max(width, line.hang + line.width), 0);

/**
 * How far from the left of a box `width` wide each line starts. A list keeps
 * its markers in a column: it's placed as one block, as wide as its widest
 * line, and its lines run from the block's left.
 */
export function lineOffsets(
  lines: readonly TextLine[],
  width: number,
  align: 'left' | 'center' | 'right',
): number[] {
  const place = (w: number) =>
    align === 'center' ? (width - w) / 2 : align === 'right' ? width - w : 0;
  const blocks = new Map<number, number>();
  for (const { list, hang, width: w } of lines) {
    if (list !== null) blocks.set(list, Math.max(blocks.get(list) ?? 0, hang + w));
  }
  return lines.map((l) => (l.list === null ? place(l.width) : place(blocks.get(l.list)!) + l.hang));
}
