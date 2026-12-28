import type { LinearElement } from '@mavisdraw/types';
import { cellSpace, formatRange, formatted, TABLE, textRuns } from '@mavisdraw/math';
import { estimateTextWidth, wrapWords } from '@mavisdraw/export/layout';
import { hexColour, readLabelHtml } from '../html';
import { cellGrid, colour, lookOfCell, sideOf } from '../htmlTable';
import { inferElementType, parseDrawioStyle } from './mapping';
import { patternOf } from './pattern';
import type { DrawioCell } from './types';
import {
  rowId,
  type drawioTableLook,
  type LineCell,
  type ReadCell,
  type ReadLines,
} from './tables';

/**
 * Boxes with a table written in their label: draw.io's older entity shapes
 * and its "HTML tables". What's in the label is one of our tables, as large
 * as the box, and a connector pinned beside one of its rows is at that row.
 */

export interface HtmlTable extends ReadLines {
  look: Partial<ReturnType<typeof drawioTableLook>>;
  /** How far down the box each row starts as draw.io draws it, and the last one ends (0–1). */
  starts: number[];
}

/** Around a cell's words, where its table doesn't say. */
const PADDING = 2;
/** Beside a column's words here, at the least; and an empty one's width. */
const ROOM = cellSpace({ compact: true }).padX * 2 + 2;
const EMPTY = 24;
const rounded = (n: number) => Math.round(n * 100) / 100;
/** How much wider than guessed words can be, in bold say. */
const WIDER = 1.2;

/**
 * The table a box's label is, and nothing else but a name above it; null for
 * any other label (one that has pictures, or words under the table).
 * `read`: how the box's own words look.
 */
export function htmlTableIn(
  cell: DrawioCell,
  read: (cell: DrawioCell) => ReadCell,
): HtmlTable | null {
  if (!cell.vertex || !cell.geometry || !/<table[\s>]/i.test(cell.value)) return null;
  const style = parseDrawioStyle(cell.style);
  if (style.get('html') !== '1' || patternOf(style)) return null;
  if (!/^(rectangle|text)$/.test(inferElementType(style, false))) return null;
  // (Parsed on its own: nothing in it loads or runs)
  const { body } = new DOMParser().parseFromString(cell.value, 'text/html');
  const [table, another] = Array.from(body.querySelectorAll('table')).filter(
    (el) => !el.parentElement?.closest('table'),
  );
  if (!table || another || body.querySelector('img, svg')) return null;
  const grid = cellGrid(table);
  const count = Math.max(0, ...grid.map((row) => row.length));
  if (table.querySelectorAll('td, th').length < 2 || count > TABLE.maxColumns) return null;
  if ((grid.length + 1) * count > TABLE.maxCells) return null;
  const [above, below] = [body.ownerDocument.createRange(), body.ownerDocument.createRange()];
  above.setStart(body, 0);
  above.setEndBefore(table);
  below.setStartAfter(table);
  below.setEnd(body, body.childNodes.length);
  if (below.toString().trim()) return null;

  const usual = read({ ...cell, value: '' });
  const fontSize = usual.fontSize ?? 12;
  // (On the side the box says, as any label of its; halfway down, as cells are)
  const own = (words: string, look: Partial<ReadCell>): LineCell => ({
    ...read({ ...cell, value: words }),
    verticalAlign: 'middle',
    fill: null,
    ...look,
  });
  const { width: boxWidth, height: boxHeight } = cell.geometry;
  const cells = grid.map((row) =>
    Array.from({ length: count }, (_, c): LineCell => {
      const found = row[c];
      if (!found) return { text: '', fill: null };
      const { look, bold, italic, underline, strike } = lookOfCell(found.td);
      const { backgroundColor: fill = null, ...rest } = look;
      const side = sideOf(found.td) ?? (found.td.tagName === 'TH' ? 'center' : null);
      if (side) rest.textAlign = side;
      const said = own(found.td.innerHTML, { ...rest, fill });
      const marks = Object.entries({ bold, italic, underline, strike }).filter(([, on]) => on);
      const runs =
        marks.length > 0 && said.text
          ? formatRange(textRuns(said), Object.fromEntries(marks))
          : null;
      return {
        ...said,
        ...(runs ? formatted(runs) : {}),
        ...(found.over ? { over: found.over } : {}),
      };
    }),
  );

  // Its columns: as wide as they say, the rest by their words
  const padding = table.cellPadding ? parseFloat(table.cellPadding) || 0 : PADDING;
  const said = Array.from({ length: count }, (_, c) => {
    for (const row of grid) {
      const at = row[c];
      if (!at || (at.over?.[1] ?? 1) > 1) continue;
      const wide = /^([\d.]+)(px|%)?$/.exec((at.td.style.width || at.td.width).trim());
      if (wide) return parseFloat(wide[1]) * (wide[2] === '%' ? boxWidth / 100 : 1);
    }
    return null;
  });
  const sum = (sizes: number[]) => sizes.reduce((all, size) => all + size, 0);
  const widest = (c: number, words: (text: string) => string[]) =>
    Math.max(
      EMPTY,
      ...cells.flatMap((row) => {
        const { text, over = [1, 1], fontSize: size = fontSize } = row[c];
        if (over[1] > 1 || !text) return [];
        return words(text).map((word) => estimateTextWidth(word, size) * WIDER + ROOM);
      }),
    );
  // (No word has to break, if there's room for that)
  const least = said.map((size, c) =>
    Math.max(
      size ?? 0,
      widest(c, (text) => text.split(/\s+/)),
    ),
  );
  const more = said.map((size, c) => (size ? 0 : widest(c, (text) => [text]) - least[c]));
  const free = Math.max(0, boxWidth - sum(least));
  const wide = least.map(
    (size, c) => size + (sum(more) > 0 ? (free * more[c]) / sum(more) : (free * size) / sum(least)),
  );
  const widths = wide.map((size) => rounded((size * boxWidth) / sum(wide)));

  // Its rows, as high as draw.io has them
  const heightOf = (row: LineCell[], given: number) =>
    Math.max(
      given,
      ...row.map((at, c) => {
        if (at.over && at.over[0] > 1) return 0;
        const size = at.fontSize ?? fontSize;
        const across = sum(widths.slice(c, c + (at.over?.[1] ?? 1))) - padding * 2;
        return wrapWords(at.text, across, size).length * size * 1.2 + padding * 2;
      }),
    );
  const lines: ReadLines['lines'] = cells.map((row, r) => {
    const tr = table.rows[r];
    const heights = [tr, ...Array.from(tr.cells)].map((el) => {
      const height = el.style.height || el.getAttribute('height') || '';
      return /^[\d.]+(px)?$/.test(height) ? parseFloat(height) : 0;
    });
    return {
      height: heightOf(row, Math.max(0, ...heights)),
      cells: row,
      ...(row.some((c) => c.text) && Array.from(tr.cells).every((td) => td.tagName === 'TH')
        ? { titles: true }
        : {}),
    };
  });

  // Its name, above: a row of its own
  const holder = body.ownerDocument.createElement('div');
  holder.append(above.cloneContents());
  const name = own(holder.innerHTML, {});
  const drawn = lines.map((line) => line.height);
  if (name.text.trim()) {
    const blocks = Array.from(holder.querySelectorAll<HTMLElement>('*'));
    const first = <T>(of: (el: HTMLElement) => T | null) =>
      blocks.reduce<T | null>((found, el) => found ?? of(el), null);
    const fill = first((el) => colour(el.style.backgroundColor || el.style.background));
    const side = first(
      (el) =>
        /^(left|center|right)$/.exec(
          el.style.textAlign || (el as HTMLDivElement).align || '',
        )?.[0] ?? null,
    );
    const title: LineCell = {
      ...name,
      textAlign: (side ?? usual.textAlign ?? 'center') as LineCell['textAlign'],
      fill,
      ...(count > 1 ? { over: [1, count] } : {}),
    };
    const height = heightOf([title], 0);
    drawn.unshift(height);
    lines.unshift({
      height,
      titles: true,
      cells: Array.from({ length: count }, (_, c) => (c === 0 ? title : { text: '', fill: null })),
    });
  }

  // Filling the box: rows that don't are drawn at its top, middle or bottom
  const all = sum(drawn);
  const fills = /^100%$/.test(table.style.height || table.getAttribute('height') || '');
  const scale = boxHeight / all;
  const place = style.get('overflow') === 'fill' ? 'top' : (style.get('verticalAlign') ?? 'middle');
  const blank = fills ? 0 : boxHeight - all;
  const from = place === 'top' ? 0 : place === 'bottom' ? blank : blank / 2;
  const starts = [0, ...drawn].map(
    (_, i, sizes) => (from + sum(sizes.slice(0, i + 1)) * (fills ? scale : 1)) / boxHeight,
  );
  for (const line of lines) line.height = rounded(line.height * scale);
  return {
    widths,
    lines,
    angle: ((parseFloat(style.get('rotation') ?? '') || 0) * Math.PI) / 180,
    look: lookOf(table, style),
    starts,
  };
}

/** Its lines and colours: the box's, and those its table draws. */
function lookOf(table: HTMLTableElement, style: Map<string, string>): HtmlTable['look'] {
  const text = inferElementType(style, false) === 'text';
  const given = (key: string, usual: string) => style.get(key) ?? (text ? 'none' : usual);
  const [stroke, fill] = [given('strokeColor', '#000000'), given('fillColor', '#ffffff')];
  const edge = (el: HTMLElement) =>
    /\bnone\b|^0/.test(el.style.border) ? '' : el.style.border || el.style.borderBottom;
  const inCells = Array.from(table.querySelectorAll<HTMLElement>('td, th')).map(edge).find(Boolean);
  const inRows = Array.from(table.rows, edge).find(Boolean);
  const bordered = (parseFloat(table.getAttribute('border') ?? '') || 0) > 0;
  const outline = stroke !== 'none' || !!edge(table);
  const lines = bordered || inCells ? 'all' : inRows ? 'rows' : outline ? 'outline' : 'none';
  const ink =
    hexColour(stroke) ?? hexColour(inCells) ?? hexColour(inRows) ?? hexColour(edge(table));
  return {
    strokeColor: ink ?? (lines === 'none' ? TABLE.stroke : '#000000'),
    strokeWidth: parseFloat(style.get('strokeWidth') ?? '') || 1,
    ...(lines === 'all' ? {} : { lines }),
    backgroundColor: hexColour(fill) ?? (fill === 'none' ? 'transparent' : '#ffffff'),
    fillStyle: fill === 'none' ? 'none' : 'solid',
  };
}

/** A connector's end pinned to the side of such a box: at the row drawn there, in the middle of it. */
export function pinToRow(
  connector: LinearElement,
  end: 'startBinding' | 'endBinding',
  { starts, lines }: HtmlTable,
): void {
  const binding = connector[end];
  if (!binding?.anchor) return;
  const [x, y] = binding.anchor;
  if (x !== 0 && x !== 1) return;
  const at = starts.findIndex((start, i) => y >= start && y < (starts[i + 1] ?? start));
  if (at < 0 || at >= lines.length) return;
  const sum = (count: number) => lines.slice(0, count).reduce((all, { height }) => all + height, 0);
  connector[end] = {
    elementId: binding.elementId,
    gap: 0,
    anchor: [x, (sum(at) + lines[at].height / 2) / sum(lines.length)],
    track: { axis: 'row', id: rowId(at), along: 0.5 },
  };
}
