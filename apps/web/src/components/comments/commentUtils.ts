import type { MavisElement, Point, TableElement } from '@mavisdraw/types';
import { cellBox, cellText, isTable, onCanvas, type CellRef } from '@mavisdraw/math';
import type { CommentThreadData, Member } from '../../services/api';

type Pinned = Pick<CommentThreadData, 'elementId' | 'cell' | 'x' | 'y' | 'offsetX' | 'offsetY'>;

/** A spot on the canvas; in a table, a top corner of the cell its pin is in. */
export interface PinSpot extends Point {
  /** Which end of the cell: clear of where its words start. */
  inCell?: 'left' | 'right';
}

/** How large a pin is on the screen, whatever the zoom, and how far it keeps from a cell's lines. */
export const PIN_SIZE = 28;
const PIN_GAP = 2;

/**
 * Where a thread's pin sits in canvas coordinates: on its element (so the
 * pin travels when the shape moves), at the cell of a table it's about, or
 * where it was placed if the element has since been deleted.
 */
export function threadAnchor(thread: Pinned, elements: ReadonlyMap<string, MavisElement>): PinSpot {
  const el = thread.elementId ? elements.get(thread.elementId) : undefined;
  if (!el || el.isDeleted) return { x: thread.x, y: thread.y };
  const [row, column] = thread.cell?.split(':') ?? [];
  const corner = column && isTable(el) ? cellCorner(el, { row, column }) : null;
  return corner ?? { x: el.x + thread.offsetX, y: el.y + thread.offsetY };
}

/** The corner of a table's cell a pin about it is in; null once the cell is gone. */
export function cellCorner(table: TableElement, cell: CellRef): PinSpot | null {
  if (!table.rows[cell.row] || !table.columns[cell.column]) return null;
  const box = cellBox(table, cell);
  if (!box) return null;
  const inCell = cellText(table, cell)?.textAlign === 'right' ? 'left' : 'right';
  return {
    ...onCanvas(table, { x: box.x + (inCell === 'left' ? 0 : box.width), y: box.y }),
    inCell,
  };
}

/** Where the tip of a pin (its bottom left) is on the screen, for its spot there. */
export function pinTip({ x, y, inCell }: PinSpot): Point {
  if (!inCell) return { x, y };
  return {
    x: inCell === 'left' ? x + PIN_GAP : x - PIN_SIZE - PIN_GAP,
    y: y + PIN_SIZE + PIN_GAP,
  };
}

/**
 * Where these threads' pins are, as one string. A selector that returns it
 * changes only when one of them moves (not on every edit of the canvas).
 */
export function pinPositionsKey(
  elements: ReadonlyMap<string, MavisElement>,
  threads: readonly Pinned[],
): string {
  return threads
    .map((thread) => {
      const { x, y, inCell = '' } = threadAnchor(thread, elements);
      return `${x},${y},${inCell}`;
    })
    .join('|');
}

/** The positions in a `pinPositionsKey`, by thread. */
export function readPinPositions<T extends Pinned>(
  key: string,
  threads: readonly T[],
): Map<T, PinSpot> {
  const parts = key.split('|');
  return new Map(
    threads.map((thread, i) => {
      const [x, y, inCell] = parts[i].split(',');
      const spot: PinSpot = { x: Number(x), y: Number(y) };
      return [thread, inCell ? { ...spot, inCell: inCell as PinSpot['inCell'] } : spot];
    }),
  );
}

// ── @mentions ──────────────────────────────────────────────────────────

export interface MentionQuery {
  /** Index of the '@' in the text. */
  start: number;
  query: string;
}

/** The '@name' being typed at the caret, if any (names may contain spaces). */
export function activeMentionQuery(text: string, caret: number): MentionQuery | null {
  const before = text.slice(0, caret);
  const at = before.lastIndexOf('@');
  if (at < 0) return null;
  if (at > 0 && !/\s/.test(before[at - 1])) return null; // e.g. an email address
  const query = before.slice(at + 1);
  if (query.length > 40 || /[\n@]/.test(query)) return null;
  return { start: at, query };
}

/** Members matching what's typed after '@' (prefix of any word in the name first). */
export function matchMembers(members: Member[], query: string, limit = 6): Member[] {
  const q = query.trim().toLowerCase();
  if (!q) return members.slice(0, limit);
  const starts = members.filter((m) => m.name.toLowerCase().startsWith(q));
  const words = members.filter(
    (m) =>
      !starts.includes(m) &&
      m.name
        .toLowerCase()
        .split(/\s+/)
        .some((w) => w.startsWith(q)),
  );
  return [...starts, ...words].slice(0, limit);
}

/** Replace the '@query' at `start..caret` with '@Name '. */
export function insertMention(
  text: string,
  start: number,
  caret: number,
  member: Member,
): { text: string; caret: number } {
  const insert = `@${member.name} `;
  return {
    text: text.slice(0, start) + insert + text.slice(caret),
    caret: start + insert.length,
  };
}

/** Ids of the members whose '@Name' still appears in the body. */
export function mentionsInBody(body: string, members: Member[]): string[] {
  return members.filter((m) => body.includes(`@${m.name}`)).map((m) => m.id);
}

export interface BodySegment {
  text: string;
  mentionId?: string;
}

/** Split a comment body into plain text and highlighted '@Name' mentions. */
export function bodySegments(body: string, mentioned: Member[]): BodySegment[] {
  const names = [...mentioned].sort((a, b) => b.name.length - a.name.length);
  const segments: BodySegment[] = [];
  let i = 0;
  let plain = '';
  while (i < body.length) {
    const hit = body[i] === '@' ? names.find((m) => body.startsWith(`@${m.name}`, i)) : undefined;
    if (hit) {
      if (plain) segments.push({ text: plain });
      plain = '';
      segments.push({ text: `@${hit.name}`, mentionId: hit.id });
      i += hit.name.length + 1;
    } else {
      plain += body[i];
      i += 1;
    }
  }
  if (plain) segments.push({ text: plain });
  return segments;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return (
    (parts[0]?.[0] ?? '?') + (parts.length > 1 ? parts[parts.length - 1][0] : '')
  ).toUpperCase();
}

export function relativeTime(iso: string, now = Date.now()): string {
  const diff = Math.max(0, now - new Date(iso).getTime());
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min}m`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
