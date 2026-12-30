import type {
  LinearElement,
  MavisElement,
  RectangleElement,
  TableElement,
  TextElement,
} from '@mavisdraw/types';
import {
  cellBox,
  cellFill,
  cellSpace,
  cellText,
  hasEdge,
  isCovered,
  isTable,
  onCanvas,
  placedOn,
  tableLayout,
  tableLines,
} from '@mavisdraw/math';
import { wrapWords } from '@mavisdraw/export/layout';

/**
 * A table for an app that has none: a box as large as it is (what connectors
 * end on), and a box for every cell with its words in it, all in one group.
 * Words are on the lines they wrap onto, near enough (nothing's measured
 * here), in the middle of their cell or wherever they were put in it.
 * `looseLines`: whether the app has lines that join nothing, for a table
 * without some of its own (without them, its cells have their edges).
 */
export function tableAsBoxes(table: TableElement, looseLines = true): MavisElement[] {
  const { rows, columns, width, height } = tableLayout(table);
  const groupIds = [...table.groupIds, `${table.id}-table`];
  const box = (id: string, extra: Partial<RectangleElement>): RectangleElement => ({
    id,
    type: 'rectangle',
    diagramId: table.diagramId,
    x: table.x,
    y: table.y,
    width,
    height,
    angle: table.angle ?? 0,
    opacity: table.opacity,
    strokeColor: table.strokeColor,
    backgroundColor: table.backgroundColor,
    fillStyle: 'solid',
    strokeWidth: table.strokeWidth,
    strokeStyle: table.strokeStyle,
    roughness: table.roughness,
    seed: table.seed,
    renderMode: table.renderMode,
    layerId: table.layerId,
    groupIds,
    isLocked: table.isLocked,
    isDeleted: false,
    boundElements: [],
    version: table.version,
    updatedAt: table.updatedAt,
    roundness: 0,
    ...extra,
  });
  // All its lines: every cell's own edge. Else none of those, and the lines there are
  const { lines = 'all' } = table;
  const all = lines === 'all' || (!looseLines && (lines === 'rows' || lines === 'columns'));
  const noEdge = { strokeColor: 'transparent' };
  const out: MavisElement[] = [
    box(table.id, {
      ...(hasEdge(table) ? {} : noEdge),
      boundElements: table.boundElements,
      ...(table.link ? { link: table.link } : {}),
    }),
  ];
  for (const { id: row } of rows) {
    for (const { id: column } of columns) {
      if (isCovered(table, row, column)) continue;
      const cell = { row, column };
      const at = cellBox(table, cell);
      const text = cellText(table, cell);
      if (!at || !text) continue;
      const id = `${table.id}-${row}-${column}`;
      const said = text.text.trim() !== '';
      out.push(
        box(id, {
          ...placedOn(table, at),
          backgroundColor: cellFill(table, cell),
          ...(all ? {} : noEdge),
          boundElements: said ? [{ id: `${id}-text`, type: 'text' }] : [],
        }),
      );
      if (!said) continue;
      const words = { ...text, id: `${id}-text`, containerId: id, groupIds };
      out.push({ ...words, ...placeOfWords(table, at, text) });
    }
  }
  if (looseLines && !all && table.strokeWidth > 0) {
    tableLines(table).forEach(({ x1, y1, x2, y2 }, i) => {
      const [from, to] = [onCanvas(table, { x: x1, y: y1 }), onCanvas(table, { x: x2, y: y2 })];
      const { roundness: _roundness, ...rest } = box(`${table.id}-line-${i}`, {});
      out.push({
        ...rest,
        type: 'line',
        x: from.x,
        y: from.y,
        width: Math.abs(to.x - from.x),
        height: Math.abs(to.y - from.y),
        angle: 0,
        backgroundColor: 'transparent',
        points: [
          [0, 0],
          [to.x - from.x, to.y - from.y],
        ],
        startBinding: null,
        endBinding: null,
        routingMode: 'straight',
        startArrowhead: 'none',
        endArrowhead: 'none',
      } satisfies LinearElement);
    });
  }
  return out;
}

/** A cell's words where they're drawn in it, on the lines they wrap onto. */
function placeOfWords(table: TableElement, at: { x: number; y: number }, text: TextElement) {
  const high = wrappedText(text).split('\n').length * text.fontSize * text.lineHeight;
  const room = Math.max(0, text.height - high);
  const down = text.verticalAlign === 'top' ? 0 : text.verticalAlign === 'bottom' ? room : room / 2;
  const { padX, padY } = cellSpace(table);
  const [x, y] = [at.x + padX, at.y + padY + down];
  return placedOn(table, { x, y, width: text.width, height: high });
}

/**
 * What a text says with a line break wherever it wraps. Its cell was made as
 * high as its lines need, so more than fit in it are letters guessed too wide.
 */
export function wrappedText({ text, width, height, fontSize, lineHeight }: TextElement): string {
  const fit = Math.max(1, Math.floor(height / (fontSize * lineHeight) + 0.01));
  const guesses = [1, 1.12, 1.25, 1.4].map((by) => wrapWords(text, width * by, fontSize));
  return (guesses.find((lines) => lines.length <= fit) ?? guesses[0]).join('\n');
}

/** Elements with every table as boxes, where it was in the stack. */
export const withoutTables = (
  elements: readonly MavisElement[],
  looseLines = true,
): MavisElement[] =>
  elements.flatMap((el) => (isTable(el) && !el.isDeleted ? tableAsBoxes(el, looseLines) : [el]));
