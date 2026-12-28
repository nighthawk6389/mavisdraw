import type { MavisElement, TableCell, TableElement, TextElement } from '@mavisdraw/types';
import {
  cellChange,
  cellKey,
  cellText,
  changeCells,
  hasName,
  isTable,
  nameChange,
  nameText,
  parseCellTextId,
  parseNameTextId,
} from '@mavisdraw/math';

/**
 * Words an element holds itself, a table's cells and the name of a nested
 * system or a frame, found and changed as if they were a text element of
 * their own.
 */

interface Update {
  id: string;
  changes: Partial<MavisElement>;
}

/** Changes to such words as changes to what holds them (all of one element's in one). */
export function intoHolders(
  elements: ReadonlyMap<string, MavisElement>,
  updates: readonly Update[],
): Update[] {
  const cells = new Map<string, Record<string, Partial<TableCell>>>();
  const others: Update[] = [];
  /** `change` made to an element, on top of what else is about to change in it. */
  const changeHolder = (id: string, change: (now: MavisElement) => Partial<MavisElement>) => {
    const holder = elements.get(id);
    if (!holder) return;
    const at = others.findIndex((u) => u.id === id);
    const own = at < 0 ? {} : others[at].changes;
    const changes = { ...own, ...change({ ...holder, ...own } as MavisElement) };
    if (at < 0) others.push({ id, changes });
    else others[at] = { id, changes };
  };
  for (const update of updates) {
    const named = parseNameTextId(update.id);
    const at = parseCellTextId(update.id);
    if (named !== null) {
      changeHolder(named, (now) =>
        hasName(now) ? nameChange(now, update.changes as Partial<TextElement>) : {},
      );
    } else if (at) {
      const key = cellKey(at.cell.row, at.cell.column);
      const known = cells.get(at.tableId) ?? {};
      const change = cellChange(update.changes as Partial<TextElement>);
      cells.set(at.tableId, { ...known, [key]: { ...known[key], ...change } });
    } else others.push(update);
  }
  for (const [id, changes] of cells) {
    if (isTable(elements.get(id))) {
      changeHolder(id, (now) => changeCells(now as TableElement, changes));
    }
  }
  return others;
}

/** The text with this id: an element, a cell's words, or an element's name. */
export function textById(
  elements: ReadonlyMap<string, MavisElement>,
  id: string,
): TextElement | null {
  const el = elements.get(id);
  if (el) return el.type === 'text' ? el : null;
  const named = parseNameTextId(id);
  if (named !== null) {
    const holder = elements.get(named);
    return hasName(holder) ? nameText(holder) : null;
  }
  const at = parseCellTextId(id);
  const table = at && elements.get(at.tableId);
  return at && isTable(table) ? cellText(table, at.cell) : null;
}
