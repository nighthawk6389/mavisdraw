import { cellText, nextCell, tableLayout, type CellRef } from '@mavisdraw/math';
import type { TableElement } from '@mavisdraw/types';
import { getCanvasController } from '../components/canvas/canvasController';
import {
  openTable,
  pickAll,
  pickCell,
  pickedCells,
  pickTracks,
  stepCell,
  unpickCells,
} from './cells';
import { clearPicked, duplicatePicked, fillPicked, movePicked, removePicked } from './tableEdits';
import { useToolStore } from '../stores/toolStore';

const ARROWS: Record<string, [number, number]> = {
  arrowleft: [-1, 0],
  arrowright: [1, 0],
  arrowup: [0, -1],
  arrowdown: [0, 1],
};

/** Open the text editor on a cell; with `typed`, its words are replaced by what's typed. */
export function writeCell(table: TableElement, cell: CellRef, typed?: string): void {
  const text = cellText(table, cell);
  if (text) getCanvasController()?.editLabel?.(text.id, typed);
}

/**
 * Keys while a table's cells are picked, as in a spreadsheet: arrows go from
 * cell to cell (Shift: pick more, Ctrl/Cmd: all the way), typing writes,
 * Delete empties. True when the key was for the table.
 */
export function cellKeyDown(event: KeyboardEvent): boolean {
  if (useToolStore.getState().activeTool !== 'select') return false;
  const key = event.key.toLowerCase();
  const mod = event.ctrlKey || event.metaKey;
  const picked = pickedCells();
  if (!picked) {
    // Enter (F2) on a table goes into it
    const into = key === 'enter' || key === 'f2';
    const table = !mod && !event.altKey && into ? openTable() : null;
    if (!table) return false;
    const { rows, columns } = tableLayout(table);
    pickCell(table, { row: rows[0].id, column: columns[0].id });
    return true;
  }
  const { table } = picked;

  if (key === 'escape') {
    unpickCells();
    return true;
  }
  const arrow = ARROWS[key];
  if (arrow) {
    const [dx, dy] = arrow;
    if (event.altKey) {
      // Alt+arrow carries a picked row or column that way
      if (picked.whole === (dx ? 'column' : 'row')) {
        movePicked(picked, picked.whole, (dx || dy) as -1 | 1);
      }
      return true;
    }
    stepCell(picked, dx, dy, { extend: event.shiftKey, far: mod });
    return true;
  }
  if (key === 'tab' && !mod && !event.altKey) {
    const next = nextCell(table, picked.from, event.shiftKey);
    if (next) pickCell(table, next);
    return true;
  }
  if ((key === 'enter' || key === 'f2') && !mod && !event.altKey) {
    writeCell(table, picked.from);
    return true;
  }
  if (key === 'delete' || key === 'backspace') {
    if (picked.whole) removePicked(picked, picked.whole);
    else clearPicked(picked);
    return true;
  }
  // Whole rows and columns again beside them; other cells filled from above (Ctrl+D in Sheets)
  if (key === 'd' && mod && !event.shiftKey && !event.altKey) {
    if (picked.whole) duplicatePicked(picked, picked.whole);
    else fillPicked(picked, 'row');
    return true;
  }
  if (key === 'a' && mod && !event.shiftKey && !event.altKey) {
    pickAll(table);
    return true;
  }
  // Shift+Space: the whole row; Ctrl+Space: the whole column (Excel, Sheets)
  if (key === ' ' && (event.shiftKey || event.ctrlKey) && !event.altKey) {
    const axis = event.shiftKey ? 'row' : 'column';
    pickTracks(table, axis, picked.from[axis], picked.to[axis]);
    return true;
  }
  if (!mod && !event.altKey && event.key.length === 1 && event.key !== ' ') {
    writeCell(table, picked.from, event.key);
    return true;
  }
  return false;
}
