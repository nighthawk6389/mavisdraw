import type { FontFamily, TableCell, TableElement } from '@mavisdraw/types';
import { cellFill, type CellRef } from '@mavisdraw/math';
import { hexColour } from '@mavisdraw/compat/html';

/**
 * How cells look, on the clipboard: their colours and alignment as CSS, for
 * and from spreadsheets and documents. Cells copied here also carry what
 * they have of their own, so that they're pasted here exactly.
 */

/** Everything a cell has but its words, and how far it reaches. */
export type CellLook = Partial<Omit<TableCell, 'text' | 'runs' | 'to'>>;

const OWN = 'data-mavisdraw-cell';
const FONTS: FontFamily[] = ['hand-drawn', 'sans-serif', 'serif', 'rounded', 'monospace'];

const LOOK_KEYS = [
  'backgroundColor',
  'strokeColor',
  'fontSize',
  'fontFamily',
  'textAlign',
  'verticalAlign',
] as const satisfies readonly (keyof CellLook)[];

const isWhite = (color: string) => /^(#f{6}|transparent)$/i.test(color);

/** The attributes of a copied cell. */
export function lookAttributes(table: TableElement, at: CellRef, cell: TableCell): string {
  const fill = cellFill(table, at);
  const { strokeColor, textAlign, verticalAlign, fontSize } = cell;
  const css = [
    table.strokeWidth > 0 &&
      (table.lines ?? 'all') === 'all' &&
      `border: 1px solid ${table.strokeColor}`,
    !isWhite(fill) && `background-color: ${fill}`,
    strokeColor && `color: ${strokeColor}`,
    fontSize && `font-size: ${fontSize}px`,
    `text-align: ${textAlign ?? 'left'}`,
    `vertical-align: ${verticalAlign ?? 'middle'}`,
  ].filter(Boolean);
  const own = Object.fromEntries(LOOK_KEYS.flatMap((k) => (cell[k] ? [[k, cell[k]]] : [])));
  return ` ${OWN}="${quoted(JSON.stringify(own))}" style="${quoted(css.join('; '))}"`;
}

const quoted = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** What a cell copied here has of its own (nothing: undefined, so it goes over what was there). */
export function ownLook(td: Element): CellLook | null {
  const written = td.getAttribute(OWN);
  if (written === null) return null;
  let given: Record<string, unknown> = {};
  try {
    given = Object(JSON.parse(written)) as Record<string, unknown>;
  } catch {
    // (Cut short, or not ours after all: plain)
  }
  // Anyone can put this on a page: only what a cell can have
  const one = <T extends string>(value: unknown, of: readonly T[]) =>
    of.find((allowed) => allowed === value);
  const hex = (value: unknown) =>
    typeof value === 'string' && /^(#[0-9a-f]{6}|transparent)$/i.test(value) ? value : undefined;
  const size = Number(given.fontSize);
  return {
    backgroundColor: hex(given.backgroundColor),
    strokeColor: hex(given.strokeColor),
    fontSize: size >= 4 && size <= 400 ? size : undefined,
    fontFamily: one(given.fontFamily, FONTS),
    textAlign: one(given.textAlign, ['left', 'center', 'right']),
    verticalAlign: one(given.verticalAlign, ['top', 'middle', 'bottom']),
  };
}

/** What cells are styled as by a sheet of styles, as Excel writes it: by class, not on each. */
export function sheetStyles(doc: Document): Map<Element, CSSStyleDeclaration[]> {
  const found = new Map<Element, CSSStyleDeclaration[]>();
  const css = Array.from(doc.querySelectorAll('style'), (el) => el.textContent ?? '').join('\n');
  if (!css.trim()) return found;
  try {
    // (Read, never used on a page: nothing in it is fetched)
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css.replace(/<!--|-->/g, ''));
    for (const rule of Array.from(sheet.cssRules)) {
      if (!(rule instanceof CSSStyleRule)) continue;
      for (const el of Array.from(doc.querySelectorAll(rule.selectorText))) {
        if (!/^T[DHR]$/.test(el.nodeName)) continue;
        found.set(el, [...(found.get(el) ?? []), rule.style]);
      }
    }
  } catch {
    // An older browser, or styles it can't read: the words still come
  }
  return found;
}

export interface ReadLook {
  look: CellLook;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
}

/** How a cell from a spreadsheet or a page looks: what differs from black on white. */
export function lookOfCell(
  td: HTMLTableCellElement,
  sheet: ReadonlyMap<Element, CSSStyleDeclaration[]>,
): ReadLook {
  const row = td.parentElement as HTMLElement | null;
  const styles = [...(sheet.get(td) ?? []), td.style];
  const last = (read: (style: CSSStyleDeclaration) => string) =>
    styles.reduce((value, style) => read(style) || value, '');
  const behind = last((s) => s.backgroundColor) || td.bgColor || row?.style.backgroundColor;
  const fill = colour(behind);
  const ink = colour(last((s) => s.color));
  const align = last((s) => s.textAlign) || td.align;
  const across = /^(center|right|left|end|start)$/.exec(align.toLowerCase())?.[1];
  const weight = last((s) => s.fontWeight);
  const lines = last((s) => `${s.textDecoration} ${s.textDecorationLine}`.trim());
  const look: CellLook = {};
  if (fill && !isWhite(fill)) look.backgroundColor = fill;
  if (ink && !/^#(0{6}|1e1e1e)$/i.test(ink)) look.strokeColor = ink;
  if (across === 'center') look.textAlign = 'center';
  if (across === 'right' || across === 'end') look.textAlign = 'right';
  return {
    look,
    bold: td.tagName === 'TH' || /^bold/.test(weight) || Number(weight) >= 600,
    italic: /^(italic|oblique)/.test(last((s) => s.fontStyle)),
    underline: lines.includes('underline'),
    strike: lines.includes('line-through'),
  };
}

let ruler: CanvasRenderingContext2D | null | undefined;

/** A CSS colour as hex, one with a name too ("yellow": Excel writes some so). */
function colour(css: string | undefined): string | null {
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
