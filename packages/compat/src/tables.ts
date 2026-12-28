import type { MavisElement, RectangleElement, TableElement, TextElement } from '@mavisdraw/types';
import { cellBox, cellFill, cellText, isCovered, isTable, tableLayout } from '@mavisdraw/math';
import { wrapWords } from '@mavisdraw/export/layout';

/**
 * A table for an app that has none: a box as large as it is (what connectors
 * end on), and a box for every cell with its words in it, all in one group.
 * Words are on the lines they wrap onto, near enough (nothing's measured
 * here), in the middle of their cell or wherever they were put in it.
 */
export function tableAsBoxes(table: TableElement): MavisElement[] {
  const { rows, columns, width, height } = tableLayout(table);
  const groupIds = [`${table.id}-table`, ...table.groupIds];
  const box = (id: string, extra: Partial<RectangleElement>): RectangleElement => ({
    id,
    type: 'rectangle',
    diagramId: table.diagramId,
    x: table.x,
    y: table.y,
    width,
    height,
    angle: 0,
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
  const out: MavisElement[] = [
    box(table.id, {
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
          ...at,
          x: table.x + at.x,
          y: table.y + at.y,
          backgroundColor: cellFill(table, cell),
          boundElements: said ? [{ id: `${id}-text`, type: 'text' }] : [],
        }),
      );
      if (said) out.push(placed({ ...text, id: `${id}-text`, containerId: id, groupIds }));
    }
  }
  return out;
}

/** A cell's words where they're drawn in it, on the lines they wrap onto. */
function placed(text: TextElement): TextElement {
  const high = wrappedText(text).split('\n').length * text.fontSize * text.lineHeight;
  const room = Math.max(0, text.height - high);
  const down = text.verticalAlign === 'top' ? 0 : text.verticalAlign === 'bottom' ? room : room / 2;
  return { ...text, y: text.y + down, height: high };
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
export const withoutTables = (elements: readonly MavisElement[]): MavisElement[] =>
  elements.flatMap((el) => (isTable(el) && !el.isDeleted ? tableAsBoxes(el) : [el]));
