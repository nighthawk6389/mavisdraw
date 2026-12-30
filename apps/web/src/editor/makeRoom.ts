import type { MavisElement } from '@mavisdraw/types';
import { cellsHeld } from '@mavisdraw/llm';
import { contentsOf, frameOfEach, isFrame, isTable } from '@mavisdraw/math';
import { useElementsStore } from '../stores/elementsStore';
import { wordsWhole } from '../utils/tableFit';
import { edgesOf, roomMoves } from '../utils/tableRoom';

/** Kept between what a growing table brought near a frame's side, and that side. */
const FRAME_ROOM = 20;

const elements = () => useElementsStore.getState().elements;

type Elements = ReadonlyMap<string, MavisElement>;

/**
 * Runs a change to a table, with columns wide enough for the words it brings,
 * and moves what it grew over out of its way (all in the same undo step).
 */
export function makingRoom(tableId: string, change: () => void): void {
  const before = elements();
  change();
  keepWordsWhole(tableId, before);
  makeRoomSince(tableId, before);
}

/** Widens a table's columns for the words written in it since the drawing was as in `before`. */
export function keepWordsWhole(tableId: string, before: Elements): void {
  const [was, now] = [before.get(tableId), elements().get(tableId)];
  if (!isTable(was) || !isTable(now) || now.isDeleted) return;
  const { columns } = wordsWhole(was, now);
  if (columns === now.columns) return;
  const changes = { columns } as Partial<MavisElement>;
  useElementsStore.getState().updateElementsSilent([{ id: tableId, changes }]);
}

/**
 * Moves what a table (or a frame) grew over since the drawing was as in
 * `before`, in the same undo step. A frame it's in grows with it, and makes
 * room round itself in turn.
 */
export function makeRoomSince(id: string, before: Elements): void {
  const [small, grown] = [before.get(id), elements().get(id)];
  if (!small || !grown || grown.isDeleted) return;
  if (grown.width <= small.width + 0.5 && grown.height <= small.height + 0.5) return;
  const onPage = (all: Elements) =>
    Array.from(all.values()).filter((el) => el.diagramId === small.diagramId && !el.isDeleted);
  // What was in what: what's in a table's cells has gone along with them already
  const then = onPage(before);
  const frameOf = frameOfEach(then);
  const now = onPage(elements());
  const byId = new Map(now.map((el) => [el.id, el]));
  const heldBy = (frame: MavisElement) =>
    contentsOf(before.get(frame.id) ?? frame, then).flatMap((el) => byId.get(el.id) ?? []);
  const changes = new Map<string, Partial<MavisElement>>();

  let step: [was: MavisElement, is: MavisElement] = [small, grown];
  let inside: ReadonlySet<string> = isTable(small)
    ? new Set(cellsHeld(small, then).keys())
    : new Set(heldBy(grown).map((el) => el.id));
  for (;;) {
    const [was, is] = step;
    const frame = byId.get(frameOf.get(was.id) ?? '');
    // Only what's in the same frame (or in none, as it is) is in its way
    const beside = now.filter((el) => frameOf.get(el.id) === frame?.id);
    const moves = roomMoves(was, is, new Map(beside.map((el) => [el.id, el])), inside);
    const reached = [is];
    for (const [id, { dx, dy }] of moves) {
      const el = byId.get(id)!;
      reached.push({ ...el, x: el.x + dx, y: el.y + dy });
      // (A frame brings what's in it)
      for (const { id, x, y } of [el, ...(isFrame(el) ? heldBy(el) : [])])
        changes.set(id, { x: x + dx, y: y + dy });
    }
    if (!frame || frame.isLocked) break;

    const [from, to] = [edgesOf(was), edgesOf(is)];
    let { width, height } = frame;
    for (const { right, bottom } of reached.map(edgesOf)) {
      if (to.right > from.right) width = Math.max(width, right + FRAME_ROOM - frame.x);
      if (to.bottom > from.bottom) height = Math.max(height, bottom + FRAME_ROOM - frame.y);
    }
    if (width === frame.width && height === frame.height) break;
    changes.set(frame.id, { width, height });
    // The frame grew: the same again, for what's round it
    inside = new Set(heldBy(frame).map((el) => el.id));
    step = [frame, { ...frame, width, height }];
  }
  if (changes.size === 0) return;
  useElementsStore
    .getState()
    .updateElementsSilent(Array.from(changes, ([id, change]) => ({ id, changes: change })));
}
