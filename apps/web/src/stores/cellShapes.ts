import type { LinearElement, MavisElement, TableElement } from '@mavisdraw/types';
import {
  contentsOf,
  isTable,
  movedWithCells,
  roomNeeded,
  shapesInCells,
  type CellShape,
} from '@mavisdraw/math';
import { fitTable, fittingTable } from '../utils/tableFit';
import { roomMoves } from '../utils/tableRoom';

type Elements = ReadonlyMap<string, MavisElement>;

/** How far each shape in a table's cells goes with a change to it, and the connectors between them. */
function movesInCells(
  was: TableElement,
  now: TableElement,
  shapes: CellShape[],
  elements: Iterable<MavisElement>,
): Map<string, { dx: number; dy: number }> {
  const moves = movedWithCells(was, now, shapes);
  if (moves.size === 0) return moves;
  // A connector between two that go the same way goes along, bends and all
  for (const el of contentsOf(was, elements)) {
    const { startBinding, endBinding } = el as LinearElement;
    if (moves.has(el.id) || !startBinding || !endBinding) continue;
    const [a, b] = [moves.get(startBinding.elementId), moves.get(endBinding.elementId)];
    if (a && b && a.dx === b.dx && a.dy === b.dy) moves.set(el.id, a);
  }
  return moves;
}

/**
 * Elements read from a file, with rows high enough for their words, what's in
 * the cells in its place, and what a table grew over out of its way.
 */
export function withFittedTables(elements: MavisElement[]): MavisElement[] {
  const all = new Map(elements.map((el) => [el.id, el]));
  for (const { id } of elements) {
    const el = all.get(id);
    if (!isTable(el)) continue;
    const now = fitTable(el, { growOnly: true });
    all.set(id, now);
    if (now.rows === el.rows) continue;
    const shapes = shapesInCells(el, all.values());
    const inside = new Set(shapes.flatMap((held) => held.elements.map((shape) => shape.id)));
    const moves = new Map([
      ...roomMoves(el, now, all, inside),
      ...movesInCells(el, now, shapes, all.values()),
    ]);
    if (moves.size === 0) continue;
    for (const [key, shape] of all) {
      // (A shape's label goes with it)
      const by = moves.get(shape.type === 'text' && shape.containerId ? shape.containerId : key);
      if (by) all.set(key, { ...shape, x: shape.x + by.dx, y: shape.y + by.dy });
    }
  }
  return elements.map((el) => all.get(el.id)!);
}

/**
 * What's to put right after a change to a table's rows or columns came in on
 * top of one we made at the same moment (`before`: as we had it, `now`: with
 * theirs). Each of us moved what's in the cells for our own change only, and
 * one of those places won: two rows added above a note, and it's one down.
 * It goes as far from the corner of its cell as it was, which everyone who
 * works it out agrees on.
 */
export function putBackInCells(
  before: Elements,
  now: Elements,
  tableId: string,
): { id: string; changes: Partial<MavisElement> }[] {
  const [was, is] = [before.get(tableId), now.get(tableId)];
  if (!isTable(was) || !isTable(is) || was.isDeleted || is.isDeleted) return [];
  const shapes = shapesInCells(was, before.values());
  const moves = movesInCells(was, is, shapes, before.values());
  const inside = new Set([
    ...shapes.flatMap(({ elements }) => elements.map(({ id }) => id)),
    ...moves.keys(),
  ]);
  return Array.from(inside).flatMap((id) => {
    const [from, el] = [before.get(id)!, now.get(id)];
    if (!el || el.isDeleted || el.isLocked) return [];
    // (A label goes with its shape)
    if (el.type === 'text' && el.containerId) return [];
    const { dx, dy } = moves.get(id) ?? { dx: 0, dy: 0 };
    const [x, y] = [from.x + dx, from.y + dy];
    if (Math.abs(el.x - x) < 0.5 && Math.abs(el.y - y) < 0.5) return [];
    return [{ id, changes: { x, y } }];
  });
}

/**
 * Changes elements one by one, and takes the shapes in a table's cells
 * along as its rows and columns move: a row added above a note moves the
 * note down with the row it's in, as one undo step with it.
 */
export function cellMover(before: Elements) {
  const tables: { was: TableElement; now: TableElement; shapes: CellShape[] }[] = [];
  return {
    /** An element as a change leaves it (`fittingTable`). */
    fit(was: MavisElement, changed: MavisElement): MavisElement {
      if (!isTable(was)) return fittingTable(was, changed);
      let shapes: CellShape[] | undefined;
      const inCells = () => (shapes ??= shapesInCells(was, before.values()));
      const now = fittingTable(was, changed, () => roomNeeded(was, inCells())) as TableElement;
      if (now.rows !== was.rows || now.columns !== was.columns) {
        tables.push({ was, now, shapes: inCells() });
      }
      return now;
    },
    /** Moves what's in the changed tables' cells, but for `except`. Returns what moved. */
    move(next: Map<string, MavisElement>, except: ReadonlySet<string>): string[] {
      const moved: string[] = [];
      for (const { was, now, shapes } of tables) {
        if (shapes.length === 0) continue;
        const moves = movesInCells(was, now, shapes, before.values());
        for (const [id, { dx, dy }] of moves) {
          const el = next.get(id);
          if (!el || el.isLocked || except.has(id)) continue;
          next.set(id, {
            ...el,
            x: el.x + dx,
            y: el.y + dy,
            version: el.version + 1,
            updatedAt: Date.now(),
          } as MavisElement);
          moved.push(id);
        }
      }
      return moved;
    },
  };
}
