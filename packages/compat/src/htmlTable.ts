import type { TableCell } from '@mavisdraw/types';
import { hexColour } from './html';

/** Tables written in HTML: a page's, a spreadsheet's on the clipboard, a draw.io label's. */

/** Everything a cell has but its words, and how far it reaches. */
export type CellLook = Partial<Omit<TableCell, 'text' | 'runs' | 'to'>>;

export interface HtmlCell {
  td: HTMLTableCellElement;
  /** How many rows and columns it's over, when that's more than one. */
  over?: [number, number];
}

/** The most rows or columns one cell is taken to be over. */
const MAX_SPAN = 200;

/** A table's cells by row and column: null for what a merged one is over, or where there's none. */
export function cellGrid(table: HTMLTableElement): (HtmlCell | null)[][] {
  const rows: (HtmlCell | null)[][] = [];
  Array.from(table.rows).forEach((tr, r) => {
    const row = (rows[r] ??= []);
    for (const td of Array.from(tr.cells)) {
      // A cell over several: it's in the first, the others are part of it
      let c = 0;
      while (row[c] !== undefined) c += 1;
      const span = (n: number) => Math.max(1, Math.min(n, MAX_SPAN));
      const [down, across] = [span(td.rowSpan), span(td.colSpan)];
      for (let i = 0; i < down; i++) {
        for (let j = 0; j < across; j++) (rows[r + i] ??= [])[c + j] = null;
      }
      row[c] = { td, ...(down * across > 1 ? { over: [down, across] } : {}) };
    }
  });
  return rows.slice(0, table.rows.length).map((row) => Array.from(row, (cell) => cell ?? null));
}

export interface ReadLook {
  look: CellLook;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
}

export const isWhite = (color: string) => /^(#f{6}|transparent)$/i.test(color);

/** The side a cell says its words are on, itself or its row; null when it doesn't. */
export function sideOf(
  td: HTMLTableCellElement,
  sheet: ReadonlyMap<Element, CSSStyleDeclaration[]> = new Map(),
): 'left' | 'center' | 'right' | null {
  const row = td.parentElement as HTMLTableRowElement | null;
  const given = [...(sheet.get(td) ?? []), td.style].reduce((v, s) => s.textAlign || v, '');
  const align = given || td.align || row?.style.textAlign || row?.align || '';
  const side = /^(center|right|left|end|start)$/.exec(align.toLowerCase())?.[1];
  if (side === 'end') return 'right';
  return side === 'start' ? 'left' : ((side as 'left' | 'center' | 'right' | undefined) ?? null);
}

/**
 * How a cell looks: what differs from black on white. `sheet`: what its
 * page's style sheet says of it, which goes before what's on the cell.
 */
export function lookOfCell(
  td: HTMLTableCellElement,
  sheet: ReadonlyMap<Element, CSSStyleDeclaration[]> = new Map(),
): ReadLook {
  const row = td.parentElement as HTMLTableRowElement | null;
  const styles = [...(sheet.get(td) ?? []), td.style];
  const last = (read: (style: CSSStyleDeclaration) => string) =>
    styles.reduce((value, style) => read(style) || value, '');
  const behind =
    last((s) => s.backgroundColor) || td.bgColor || row?.style.backgroundColor || row?.bgColor;
  const fill = colour(behind);
  const ink = colour(last((s) => s.color) || row?.style.color);
  const side = sideOf(td, sheet);
  const weight = last((s) => s.fontWeight) || row?.style.fontWeight || '';
  const lines = last((s) => `${s.textDecoration} ${s.textDecorationLine}`.trim());
  const look: CellLook = {};
  if (fill && !isWhite(fill)) look.backgroundColor = fill;
  if (ink && !/^#(0{6}|1e1e1e)$/i.test(ink)) look.strokeColor = ink;
  if (side && side !== 'left') look.textAlign = side;
  return {
    look,
    bold: weight ? /^bold/.test(weight) || Number(weight) >= 600 : td.tagName === 'TH',
    italic: /^(italic|oblique)/.test(last((s) => s.fontStyle)),
    underline: lines.includes('underline'),
    strike: lines.includes('line-through'),
  };
}

let ruler: CanvasRenderingContext2D | null | undefined;

/** A CSS colour as hex, one with a name too ("yellow": Excel writes some so). */
export function colour(css: string | null | undefined): string | null {
  if (!css || /^(transparent|inherit|initial|currentcolor|window|windowtext)$/i.test(css))
    return null;
  const hex = hexColour(css);
  if (hex || !/^[a-z]+$/i.test(css)) return hex;
  ruler ??= document.createElement('canvas').getContext('2d');
  if (!ruler) return null;
  ruler.fillStyle = '#000000';
  ruler.fillStyle = css;
  return hexColour(String(ruler.fillStyle));
}
