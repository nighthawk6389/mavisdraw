import { cellsHeld } from '@mavisdraw/llm';
import { isTable } from '@mavisdraw/math';
import { useElementsStore } from '../stores/elementsStore';
import { roomMoves } from '../utils/tableRoom';

/** Runs a change to a table, and moves what it grew over out of its way (same undo step). */
export function makingRoom(tableId: string, change: () => void): void {
  const elements = () => useElementsStore.getState().elements;
  const was = elements().get(tableId);
  if (!isTable(was)) return change();
  const inside = new Set(cellsHeld(was, elements().values()).keys());
  change();
  const now = elements().get(tableId);
  if (!isTable(now)) return;
  const moves = roomMoves(was, now, elements(), inside);
  if (moves.size === 0) return;
  useElementsStore.getState().updateElementsSilent(
    Array.from(moves, ([id, { dx, dy }]) => {
      const { x, y } = elements().get(id)!;
      return { id, changes: { x: x + dx, y: y + dy } };
    }),
  );
}
