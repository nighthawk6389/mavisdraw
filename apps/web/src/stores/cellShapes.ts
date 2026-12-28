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

/** Elements read from a file, with rows high enough for their words and what's in the cells in its place. */
export function withFittedTables(elements: MavisElement[]): MavisElement[] {
  const moves = new Map<string, { dx: number; dy: number }>();
  const fitted = elements.map((el) => {
    if (!isTable(el)) return el;
    const now = fitTable(el, { growOnly: true });
    if (now.rows === el.rows) return now;
    for (const [id, by] of movesInCells(el, now, shapesInCells(el, elements), elements)) {
      moves.set(id, by);
    }
    return now;
  });
  if (moves.size === 0) return fitted;
  return fitted.map((el) => {
    // (A shape's label goes with it)
    const by = moves.get(el.type === 'text' && el.containerId ? el.containerId : el.id);
    return by ? { ...el, x: el.x + by.dx, y: el.y + by.dy } : el;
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
