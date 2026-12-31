import { labelHtml } from '../html';
import {
  cellSpace,
  compareFrames,
  formatRange,
  formatted,
  frameOfEach,
  hasEdge,
  labelBesideShort,
  pointAlongPolyline,
  isTable,
  nameText,
  parseLink,
  pinnedSide,
  placedOn,
  rangeFormat,
  textRuns,
  type Named,
} from '@mavisdraw/math';
import type {
  Arrowhead,
  MavisElement,
  Diagram,
  FrameElement,
  ImageElement,
  RectangleElement,
  LinearElement,
  PortalElement,
  TableElement,
  TextElement,
} from '@mavisdraw/types';
import { buildDrawioStyle, mapArrowheadToDrawio } from './mapping';
import {
  iconById,
  labelRoom,
  labelSideOf,
  PORTAL_PAPER,
  stencilById,
} from '@mavisdraw/export/library';
import { iconPicture } from '../iconPictures';
import { ICON } from './icons';
import { patternStyles } from './pattern';
import { heldInCells, partAt, tableParts } from './tables';

/**
 * Convert MavisDraw elements to draw.io XML format.
 * Produces a valid .drawio XML file.
 */
export function exportToDrawio(
  diagrams: Diagram[],
  elementsByDiagram: Map<string, MavisElement[]>,
): string {
  const diagramXmls: string[] = [];

  // A nested system links to its own page, when that's in the file too
  const pages = new Set(diagrams.map((d) => d.id));
  for (const diagram of diagrams) {
    const elements = (elementsByDiagram.get(diagram.id) ?? []).filter((el) => !el.isDeleted);
    const xml = buildDiagramXml(diagram, elements, pages);
    diagramXmls.push(xml);
  }

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<mxfile host="mavisdraw" modified="' + new Date().toISOString() + '" agent="MavisDraw" type="device">',
    ...diagramXmls,
    '</mxfile>',
  ].join('\n');
}

function buildDiagramXml(diagram: Diagram, elements: MavisElement[], pages: Set<string>): string {
  const lines: string[] = [];

  lines.push(
    `  <diagram name="${escapeXml(diagram.title)}" id="${diagram.id}">`,
  );
  lines.push(
    `    <mxGraphModel dx="0" dy="0" grid="1" gridSize="${diagram.gridSize}" ` +
      `guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" ` +
      `pageScale="1" pageWidth="1100" pageHeight="850" ` +
      `background="${diagram.viewBackgroundColor}">`,
  );
  lines.push('      <root>');
  lines.push('        <mxCell id="0" />');
  lines.push('        <mxCell id="1" parent="0" />');

  // Build a map of text elements bound to containers
  const boundTextMap = new Map<string, TextElement>();
  for (const el of elements) {
    if (el.type === 'text') {
      const textEl = el as TextElement;
      if (textEl.containerId) {
        boundTextMap.set(textEl.containerId, textEl);
      }
    }
  }

  // A frame is a container there: its shapes are its children, placed from
  // its corner, so they move with it. Containers come before what's in them.
  // What stands in a table's cell is that cell's child in the same way.
  const frameOf = frameOfEach(elements);
  const cellOf = heldInCells(elements);
  const holding = new Set([...cellOf.values()].map(({ parent }) => parent));
  const byId = new Map(elements.map((el) => [el.id, el]));
  const within = <T extends MavisElement>(el: T): { el: T; parent: string } => {
    const cell = cellOf.get(el.id);
    if (cell) return { el: { ...el, x: el.x - cell.x, y: el.y - cell.y }, parent: cell.parent };
    const frame = byId.get(frameOf.get(el.id) ?? '');
    return frame
      ? { el: { ...el, x: el.x - frame.x, y: el.y - frame.y }, parent: frame.id }
      : { el, parent: '1' };
  };

  for (const original of [...elements].sort(compareFrames)) {
    // (Connectors keep the page's own coordinates)
    const { el, parent } =
      original.type === 'line' || original.type === 'arrow'
        ? { el: original, parent: '1' }
        : within(original);
    // Skip bound text elements — they're merged into parent's value
    if (el.type === 'text' && (el as TextElement).containerId) continue;
    // A nested system: a box with its name that opens its page (draw.io's
    // page links), so the connectors to it have an end
    if (el.type === 'portal') {
      lines.push(portalToMxCell(el as PortalElement, pages, parent));
      continue;
    }
    if (isTable(el)) {
      const [table, ...parts] = tableToMxCells(el, parent, holding);
      lines.push(withLink(table, el, pages), ...parts);
      continue;
    }
    const cellXml =
      el.type === 'frame' ? frameToMxCell(el, parent) : elementToMxCell(el, boundTextMap, parent, byId);
    if (!cellXml) continue;
    lines.push(withLink(cellXml, el, pages));
    const icon = iconToMxCell(el, boundTextMap.get(el.id));
    if (icon) lines.push(icon);
  }

  lines.push('      </root>');
  lines.push('    </mxGraphModel>');
  lines.push('  </diagram>');

  return lines.join('\n');
}

/**
 * A cell with its shape's link, as draw.io keeps links: on an object round
 * the cell, which takes its id and label. A page link is marked as one, so
 * reading it back doesn't make the shape a nested system. One to a shape
 * opens its page and picks it, as draw.io's own actions do.
 */
function withLink(cellXml: string, el: MavisElement, pages: Set<string>): string {
  const link = parseLink(el.link);
  if (!link || (link.kind === 'diagram' && !pages.has(link.id))) return cellXml;
  const target =
    link.kind === 'web'
      ? `link="${escapeXml(link.url)}"`
      : `link="${escapeXml(link.shape ? shapeAction(link.id, link.shape) : `data:page/id,${link.id}`)}" mavisdraw="link"`;
  const wrapped = cellXml.replace(
    /^\s*<mxCell id="([^"]*)" value="([^"]*)" /,
    (_, id: string, value: string) =>
      `        <UserObject id="${id}" label="${value}" ${target}>\n        <mxCell `,
  );
  return `${wrapped}\n        </UserObject>`;
}

/** Opens a page and picks a shape on it, as a draw.io custom link. */
const shapeAction = (page: string, shape: string) =>
  `data:action/json,${JSON.stringify({
    actions: [{ open: `data:page/id,${page}` }, { select: { cells: [shape] } }],
  })}`;

function elementToMxCell(
  el: MavisElement,
  boundTextMap: Map<string, TextElement>,
  parent: string,
  shapes: ReadonlyMap<string, MavisElement>,
): string | null {
  switch (el.type) {
    case 'rectangle':
    case 'ellipse':
    case 'diamond':
    case 'triangle':
    case 'cylinder':
    case 'queue':
      return shapeToMxCell(el, boundTextMap, parent);
    case 'text':
      return textToMxCell(el as TextElement, parent);
    case 'line':
    case 'arrow':
      return linearToMxCell(el as LinearElement, boundTextMap, shapes);
    case 'image':
      return imageToMxCell(el, parent);
    case 'freedraw':
      return drawingToMxCell(el as LinearElement);
    default:
      return null;
  }
}

/** A frame: draw.io's container, its name above its top left corner. */
function frameToMxCell(el: FrameElement, parent: string): string {
  const styles = new Map<string, string>([
    ['rounded', '0'],
    ['whiteSpace', 'wrap'],
    ['html', '1'],
    ['container', '1'],
    ['collapsible', '0'],
    ['dropTarget', '1'],
    ['html', '1'],
    ['fillColor', el.fillStyle === 'none' ? 'none' : el.backgroundColor],
    ['strokeColor', el.strokeColor],
    ['strokeWidth', String(el.strokeWidth)],
    ['verticalLabelPosition', 'top'],
    ['verticalAlign', 'bottom'],
    ['align', 'left'],
  ]);
  dashes(styles, el);
  if (el.opacity < 100) styles.set('opacity', String(el.opacity));
  const name = writtenName(el, styles);
  return (
    `        <mxCell id="${el.id}" value="${name}" ` +
    `style="${buildDrawioStyle(styles)}" vertex="1" parent="${parent}">\n` +
    `          <mxGeometry x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" as="geometry" />\n` +
    `        </mxCell>`
  );
}

/** A table: draw.io's own, with a row for each of its rows and a cell for each of theirs. */
function tableToMxCells(
  el: TableElement,
  parent: string,
  holding: ReadonlySet<string>,
): string[] {
  const cell = (
    id: string,
    value: string,
    within: string,
    style: Record<string, string | number>,
    [x, y, width, height]: [number, number, number, number],
    more: { hidden?: boolean; own?: { width: number; height: number } } = {},
  ) =>
    `        <mxCell id="${id}" value="${value}" ` +
    `style="${buildDrawioStyle(new Map(Object.entries(style).map(([k, v]) => [k, String(v)])))}" ` +
    `vertex="1" ${more.hidden ? 'visible="0" ' : ''}parent="${within}">\n` +
    `          <mxGeometry x="${x}" y="${y}" width="${width}" height="${height}" as="geometry"` +
    (more.own
      ? `>\n            <mxRectangle width="${more.own.width}" height="${more.own.height}" as="alternateBounds" />\n          </mxGeometry>\n`
      : ` />\n`) +
    `        </mxCell>`;
  const filled = el.fillStyle !== 'none' && el.backgroundColor !== 'transparent';
  const look = new Map<string, string>([
    ['shape', 'table'],
    ['startSize', '0'],
    ['container', '1'],
    ['collapsible', '0'],
    ['childLayout', 'tableLayout'],
    ['fillColor', filled ? el.backgroundColor : 'none'],
    ['strokeColor', el.strokeWidth > 0 && hasEdge(el) ? el.strokeColor : 'none'],
    ['strokeWidth', String(Math.max(1, el.strokeWidth))],
  ]);
  const { lines = 'all' } = el;
  const [across, down] = [['all', 'rows'], ['all', 'columns']].map((on) => on.includes(lines));
  if (!across) look.set('rowLines', '0');
  if (!down) look.set('columnLines', '0');
  dashes(look, el);
  if (el.opacity < 100) look.set('opacity', String(el.opacity));
  const opacity: Record<string, number> = el.opacity < 100 ? { opacity: el.opacity } : {};
  /** Its lines are the table's. */
  const plain = { strokeColor: 'inherit', top: 0, left: 0, bottom: 0, right: 0 };

  // Turned as draw.io turns one: each of its parts too, moved about what it's
  // in. (It has the lines between them upright all the same: the cells of a
  // turned one draw their own.)
  turned(look, el);
  const turn: Record<string, string> = look.has('rotation')
    ? { rotation: look.get('rotation')! }
    : {};
  if (turn.rotation) look.set('rowLines', '0').set('columnLines', '0');
  const out = [
    cell(el.id, '', parent, Object.fromEntries(look), [el.x, el.y, el.width, el.height]),
  ];
  const rows = tableParts(el);
  for (const [r, row] of rows.entries()) {
    const rowStyle = {
      shape: 'tableRow',
      horizontal: 0,
      startSize: 0,
      swimlaneHead: 0,
      swimlaneBody: 0,
      ...plain,
      collapsible: 0,
      dropTarget: 0,
      fillColor: 'none',
      points: '[[0,0.5],[1,0.5]]',
      portConstraint: 'eastwest',
      ...turn,
    };
    const line = placedOn(el, { x: 0, y: row.y, width: el.width, height: row.height });
    const from = (of: { x: number; y: number }, corner: { x: number; y: number }) =>
      [round(of.x - corner.x), round(of.y - corner.y)] as const;
    out.push(cell(row.id, '', el.id, rowStyle, [...from(line, el), line.width, line.height]));
    for (const [c, { id, x, own, whole, text, fill }] of row.cells.entries()) {
      const words = new Map<string, string>();
      labelLook(words, text);
      const cellStyle = {
        shape: 'partialRectangle',
        html: 1,
        whiteSpace: 'wrap',
        connectable: 0,
        ...plain,
        overflow: 'hidden',
        // (Where the table's own shows through, it's the table's)
        fillColor: filled && fill !== el.backgroundColor ? fill : 'none',
        ...Object.fromEntries(words),
        align: text.textAlign,
        verticalAlign: text.verticalAlign,
        spacingLeft: cellSpace(el).padX,
        spacingRight: cellSpace(el).padX,
        ...(whole && whole.rows > 1 ? { rowspan: whole.rows } : {}),
        ...(whole && whole.columns > 1 ? { colspan: whole.columns } : {}),
        // (One with shapes in it lets them be picked and moved on their own)
        ...(holding.has(id) ? { container: 1, collapsible: 0 } : {}),
        ...opacity,
        ...turn,
        ...(turn.rotation && {
          right: down && c + (whole?.columns ?? 1) < row.cells.length ? 1 : 0,
          bottom: across && r + (whole?.rows ?? 1) < rows.length ? 1 : 0,
        }),
      };
      // (draw.io keeps the cells a merged one covers, out of sight)
      const { width, height } = whole ?? own;
      const merged = !whole || whole.rows * whole.columns > 1;
      const more = merged ? { hidden: !whole, own } : {};
      const said = whole ? htmlValue(text) : '';
      const at = from(placedOn(el, { x, y: row.y, width, height }), line);
      out.push(cell(id, said, row.id, cellStyle, [...at, width, height], more));
    }
  }
  return out;
}

const round = (n: number) => Math.round(n * 100) / 100;

/** How far round a shape is, as draw.io says it (whole degrees or so, clockwise). */
function turned(styles: Map<string, string>, el: MavisElement): void {
  const degrees = Math.round((el.angle * 1800) / Math.PI) / 10;
  if (degrees) styles.set('rotation', String(degrees));
}

/** A label beside its shape, as draw.io says it: by its shape's side, and against that. */
const LABEL_BESIDE = {
  top: { verticalLabelPosition: 'top', verticalAlign: 'bottom', align: 'center' },
  bottom: { verticalLabelPosition: 'bottom', verticalAlign: 'top', align: 'center' },
  left: { labelPosition: 'left', align: 'right', verticalAlign: 'middle' },
  right: { labelPosition: 'right', align: 'left', verticalAlign: 'middle' },
} as const;

function shapeToMxCell(
  el: MavisElement,
  boundTextMap: Map<string, TextElement>,
  parent: string,
): string {
  const styles = new Map<string, string>();

  // Shape type
  switch (el.type) {
    case 'ellipse':
      styles.set('_shape', 'ellipse');
      break;
    case 'diamond':
      styles.set('_shape', 'rhombus');
      break;
    case 'triangle':
      // (Its triangles point to the right)
      styles.set('_shape', 'triangle');
      styles.set('direction', 'north');
      break;
    case 'cylinder':
      styles.set('shape', 'cylinder3');
      styles.set('boundedLbl', '1');
      break;
    case 'queue':
      // draw.io's cylinder, turned on its side (its top to the right)
      styles.set('shape', 'cylinder3');
      styles.set('direction', 'south');
      styles.set('boundedLbl', '1');
      break;
    case 'rectangle': {
      const rect = el as RectangleElement;
      if (rect.stencil === 'sticky-note') {
        styles.set('shape', 'note');
        styles.set('size', '18');
      } else if (rect.roundness > 0) {
        // (Its corners are a share of its size there, unless they're said to be this round)
        styles.set('rounded', '1');
        styles.set('absoluteArcSize', '1');
        styles.set('arcSize', String(round(rect.roundness * 2)));
      } else styles.set('rounded', '0');
      for (const [key, value] of patternStyles(rect)) styles.set(key, value);
      if (stencilById(rect.stencil) && iconById(rect.icon)) styles.set(ICON, rect.icon!);
      break;
    }
  }

  styles.set('whiteSpace', 'wrap');
  styles.set('html', '1');

  // (Left out, draw.io would fill it with its own colour)
  const filled = el.fillStyle !== 'none' && el.backgroundColor !== 'transparent';
  styles.set('fillColor', filled ? el.backgroundColor : 'none');
  styles.set('strokeColor', el.strokeWidth > 0 ? el.strokeColor : 'none');
  styles.set('strokeWidth', String(Math.max(1, el.strokeWidth)));
  dashes(styles, el);
  if (el.opacity < 100) styles.set('opacity', String(el.opacity));
  turned(styles, el);

  // Merge bound text into value
  const boundText = boundTextMap.get(el.id);
  const value = boundText ? htmlValue(boundText) : '';
  labelLook(styles, boundText);
  const side = boundText && labelSideOf({ ...el, stencil: (el as RectangleElement).stencil });
  if (side) {
    for (const [key, set] of Object.entries(LABEL_BESIDE[side])) styles.set(key, set);
    // (A few words wide, whatever the shape is)
    if (boundText.width > el.width) styles.delete('whiteSpace');
  } else if (boundText) {
    // (Some patterns put their label in a place of its own)
    if (!styles.has('align')) styles.set('align', boundText.textAlign);
    if (!styles.has('verticalAlign')) styles.set('verticalAlign', boundText.verticalAlign);
    // (Beside its icon, in what room that leaves)
    const taken = iconById((el as RectangleElement).icon)
      ? Math.round(labelRoom(el as RectangleElement).width - boundText.width)
      : 0;
    if (taken > 0 && !styles.has('spacingLeft')) styles.set('spacingLeft', String(taken));
  }

  return (
    `        <mxCell id="${el.id}" value="${value}" ` +
    `style="${buildDrawioStyle(styles)}" vertex="1" parent="${parent}">\n` +
    `          <mxGeometry x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" as="geometry" />\n` +
    `        </mxCell>`
  );
}

/** A picture in the file as draw.io writes one in a style: its ";base64" would end that there. */
function writtenPicture(url: string): string | null {
  if (/^https?:[^;]+$/.test(url)) return url;
  const [, type, how, rest] = /^data:(image\/[^;,]+)((?:;[^;,]*)*),(.*)$/s.exec(url) ?? [];
  if (!type) return null;
  if (/;base64$/i.test(how)) return `data:${type},${rest}`;
  try {
    const bytes = new TextEncoder().encode(decodeURIComponent(rest));
    return `data:${type},${btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''))}`;
  } catch {
    return null; // (Not as an address is written)
  }
}

function imageToMxCell(el: ImageElement, parent: string): string | null {
  const image = writtenPicture(el.imageUrl);
  if (!image) return null;
  const styles = new Map([
    ['shape', 'image'],
    ['imageAspect', '0'],
    ['aspect', 'fixed'],
  ]);
  if (el.opacity < 100) styles.set('opacity', String(el.opacity));
  turned(styles, el);
  styles.set('image', image);
  return (
    `        <mxCell id="${el.id}" value="" ` +
    `style="${escapeXml(buildDrawioStyle(styles))}" vertex="1" parent="${parent}">\n` +
    `          <mxGeometry x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" as="geometry" />\n` +
    `        </mxCell>`
  );
}

/**
 * A shape's icon: a picture that's part of the shape, as draw.io has the
 * parts of its own (picking it picks the shape). A pattern has it drawn on.
 */
function iconToMxCell(el: MavisElement, label: TextElement | undefined): string | null {
  const shape = el as RectangleElement;
  if (!iconById(shape.icon) || (el.type === 'rectangle' && stencilById(shape.stencil))) return null;
  const picture = iconPicture(shape, label);
  if (!picture) return null;
  const { width, height } = picture;
  const at = placedOn(el, picture);
  const styles = new Map([
    ['shape', 'image'],
    ['part', '1'],
    ['movable', '0'],
    ['resizable', '0'],
    ['rotatable', '0'],
    ['editable', '0'],
    ['allowArrows', '0'],
    ['pointerEvents', '0'],
    ['imageAspect', '0'],
    ['aspect', 'fixed'],
    [ICON, shape.icon!],
  ]);
  if (el.opacity < 100) styles.set('opacity', String(el.opacity));
  turned(styles, el);
  styles.set('image', writtenPicture(picture.url)!);
  return (
    `        <mxCell id="${el.id}-icon" value="" ` +
    `style="${buildDrawioStyle(styles)}" vertex="1" connectable="0" parent="${el.id}">\n` +
    `          <mxGeometry x="${round(at.x - el.x)}" y="${round(at.y - el.y)}" width="${width}" height="${height}" as="geometry" />\n` +
    `        </mxCell>`
  );
}

/** What a nested system or a frame is called; its colour, and bold for all of it, in its style. */
function writtenName(el: Named, styles: Map<string, string>): string {
  const { strokeColor, ...name } = nameText(el);
  const runs = textRuns(name);
  const { bold } = rangeFormat(runs);
  if (bold) styles.set('fontStyle', '1');
  styles.set('fontColor', strokeColor);
  return htmlValue(bold ? formatted(formatRange(runs, { bold: false })) : name);
}

function portalToMxCell(el: PortalElement, pages: Set<string>, parent: string): string {
  const styles = new Map<string, string>([
    ['rounded', '1'],
    ['arcSize', '8'],
    ['whiteSpace', 'wrap'],
    ['html', '1'],
    ['verticalAlign', 'top'],
    ['spacingTop', '6'],
    ['fillColor', el.backgroundColor !== 'transparent' ? el.backgroundColor : PORTAL_PAPER],
    ['strokeColor', el.strokeColor],
    ['strokeWidth', String(el.strokeWidth)],
  ]);
  const label = writtenName(el.label.trim() ? el : { ...el, label: 'Nested diagram' }, styles);
  const geometry =
    `<mxGeometry x="${el.x}" y="${el.y}" ` +
    `width="${el.width}" height="${el.height}" as="geometry" />`;
  const cell = (id: string, value: string) =>
    `<mxCell ${id}${value}style="${buildDrawioStyle(styles)}" vertex="1" parent="${parent}">\n` +
    `            ${geometry}\n` +
    `          </mxCell>`;
  if (el.targetDiagramId && pages.has(el.targetDiagramId)) {
    return (
      `        <UserObject id="${el.id}" label="${label}" ` +
      `link="data:page/id,${escapeXml(el.targetDiagramId)}">\n` +
      `          ${cell('', '')}\n` +
      `        </UserObject>`
    );
  }
  return `        ${cell(`id="${el.id}" `, `value="${label}" `)}`;
}

function textToMxCell(el: TextElement, parent: string): string {
  const styles = new Map<string, string>();
  styles.set('_shape', 'text');
  styles.set('html', '1');
  labelLook(styles, el);
  styles.set('align', el.textAlign);
  styles.set('verticalAlign', el.verticalAlign);
  // (A colour here is a border's)
  styles.set('strokeColor', 'none');
  // Given a width, it wraps at it
  if (el.autoResize === false) styles.set('whiteSpace', 'wrap');
  turned(styles, el);

  return (
    `        <mxCell id="${el.id}" value="${htmlValue(el)}" ` +
    `style="${buildDrawioStyle(styles)}" vertex="1" parent="${parent}">\n` +
    `          <mxGeometry x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" as="geometry" />\n` +
    `        </mxCell>`
  );
}

const OUTLINED = new Set<Arrowhead>(['triangle-outline', 'diamond-outline', 'circle']);

/** A pen drawing: a line by each of its points, as smooth as here, and marked to be read as one. */
function drawingToMxCell(el: LinearElement): string | null {
  const { points } = el;
  if (points.length < 2) return null;
  const at = ([x, y]: [number, number]) =>
    `x="${Math.round((el.x + x) * 10) / 10}" y="${Math.round((el.y + y) * 10) / 10}"`;
  const styles = new Map([
    ['curved', '1'],
    ['endArrow', 'none'],
    ['startArrow', 'none'],
    ['html', '1'],
    ['mavisdraw', 'drawing'],
    ['strokeColor', el.strokeColor],
    ['strokeWidth', String(el.strokeWidth)],
  ]);
  dashes(styles, el);
  if (el.opacity < 100) styles.set('opacity', String(el.opacity));
  const between = points.slice(1, -1).map((p) => `<mxPoint ${at(p)} />`);
  return (
    `        <mxCell id="${el.id}" value="" ` +
    `style="${buildDrawioStyle(styles)}" edge="1" parent="1">\n` +
    `          <mxGeometry relative="1" as="geometry">\n` +
    `            <mxPoint ${at(points[0])} as="sourcePoint" />\n` +
    `            <mxPoint ${at(points.at(-1)!)} as="targetPoint" />\n` +
    (between.length > 0 ? `            <Array as="points">${between.join('')}</Array>\n` : '') +
    `          </mxGeometry>\n` +
    `        </mxCell>`
  );
}

function linearToMxCell(
  el: LinearElement,
  boundTextMap: Map<string, TextElement>,
  shapes: ReadonlyMap<string, MavisElement>,
): string {
  const styles = new Map<string, string>();

  // Routing
  if (el.routingMode === 'elbow') {
    styles.set('edgeStyle', 'orthogonalEdgeStyle');
  } else if (el.routingMode === 'curved') {
    styles.set('curved', '1');
    // (Without bends, a curve there is a straight line unless it's routed)
    if (el.points.length < 3) styles.set('edgeStyle', 'orthogonalEdgeStyle');
  }

  styles.set('rounded', '0');
  styles.set('html', '1');
  styles.set('strokeColor', el.strokeColor);
  styles.set('strokeWidth', String(el.strokeWidth));
  dashes(styles, el);
  if (el.opacity < 100) styles.set('opacity', String(el.opacity));

  // Arrowheads
  if (el.type === 'arrow') {
    styles.set('endArrow', mapArrowheadToDrawio(el.endArrowhead));
    styles.set('startArrow', mapArrowheadToDrawio(el.startArrowhead));
    // Outlined heads are the filled ones, unfilled
    if (OUTLINED.has(el.endArrowhead)) styles.set('endFill', '0');
    if (OUTLINED.has(el.startArrowhead)) styles.set('startFill', '0');
  } else {
    styles.set('endArrow', 'none');
    styles.set('startArrow', 'none');
  }

  // What its ends are joined to (a table's row is a cell of its own), and the
  // spots there they're pinned to (not a dot it isn't at, having come to face
  // the other shape from another side: draw.io's face each other by themselves)
  const joined = (end: 'exit' | 'entry', binding: LinearElement['startBinding']) => {
    if (!binding) return '';
    const shape = shapes.get(binding.elementId);
    const part = shape && isTable(shape) ? partAt(shape, binding) : null;
    const [x, y] = el.points.at(end === 'exit' ? 0 : -1) ?? [0, 0];
    const { anchor } = binding;
    const held = anchor && (!shape || pinnedSide(anchor, shape, [el.x + x, el.y + y]));
    const at = part?.at ?? (held ? anchor : undefined);
    if (at) {
      styles.set(`${end}X`, String(Math.round(at[0] * 10000) / 10000));
      styles.set(`${end}Y`, String(Math.round(at[1] * 10000) / 10000));
    } else if (binding.gap > 0) {
      styles.set(`${end === 'exit' ? 'source' : 'target'}PerimeterSpacing`, String(binding.gap));
    }
    return part?.id ?? binding.elementId;
  };
  const sourceId = joined('exit', el.startBinding);
  const targetId = joined('entry', el.endBinding);
  const sourceAttr = sourceId ? ` source="${sourceId}"` : '';
  const targetAttr = targetId ? ` target="${targetId}"` : '';

  // Merge bound text
  const boundText = boundTextMap.get(el.id);
  const value = boundText ? htmlValue(boundText) : '';
  labelLook(styles, boundText);

  // An end no shape holds is a point of its own; then the bends
  const at = ([x, y]: [number, number]) => `x="${el.x + x}" y="${el.y + y}"`;
  const inside: string[] = [];
  if (el.points.length > 1) {
    if (!sourceId) inside.push(`<mxPoint ${at(el.points[0])} as="sourcePoint" />`);
    if (!targetId) {
      inside.push(`<mxPoint ${at(el.points[el.points.length - 1])} as="targetPoint" />`);
    }
  }
  const bends = el.points.slice(1, -1);
  if (bends.length > 0) {
    const pointsXml = bends.map((p) => `              <mxPoint ${at(p)} />`).join('\n');
    inside.push(`<Array as="points">\n${pointsXml}\n            </Array>`);
  }
  const beside = boundText && labelOffset(el, boundText);
  if (beside) inside.push(`<mxPoint x="${beside[0]}" y="${beside[1]}" as="offset" />`);
  const geometry =
    inside.length > 0 ? `\n            ${inside.join('\n            ')}\n          ` : '';
  // Where its label is along it: -1 the start, 1 the end
  const slid =
    boundText && el.labelPosition !== undefined
      ? ` x="${Math.round((el.labelPosition * 2 - 1) * 1000) / 1000}"`
      : '';

  return (
    `        <mxCell id="${el.id}" value="${value}" ` +
    `style="${buildDrawioStyle(styles)}" edge="1" parent="1"${sourceAttr}${targetAttr}>\n` +
    `          <mxGeometry${slid} relative="1" as="geometry">${geometry}</mxGeometry>\n` +
    `        </mxCell>`
  );
}

/** How far off its line a label goes: where it was dragged, or beside one too short to hold it. */
function labelOffset(el: LinearElement, label: TextElement): [number, number] | null {
  if (el.labelOffset) return [Math.round(el.labelOffset[0]), Math.round(el.labelOffset[1])];
  if (el.routingMode !== 'straight' || el.points.length < 2) return null;
  const on = pointAlongPolyline(el.points, el.labelPosition ?? 0.5);
  const [x, y] = labelBesideShort(el.points, on, label);
  const off: [number, number] = [Math.round(x - on[0]), Math.round(y - on[1])];
  return off[0] || off[1] ? off : null;
}

/** A label's value: draw.io reads it as HTML (`html=1`), so that's how it's written. */
const htmlValue = (label: Pick<TextElement, 'text' | 'runs'>) =>
  escapeXml(labelHtml(label, { bold: 'b', italic: 'i', underline: 'u', strike: 's', code: 'code' }));

function dashes(styles: Map<string, string>, el: MavisElement): void {
  if (el.strokeStyle === 'solid') return;
  styles.set('dashed', '1');
  if (el.strokeStyle === 'dotted') styles.set('dashPattern', '1 3');
}

/** The fonts draw.io shows ours in (its default is Helvetica, as our plain one). */
const DRAWIO_FONTS: Partial<Record<string, string>> = {
  'hand-drawn': 'Architects Daughter',
  serif: 'Georgia',
  rounded: 'Nunito',
  monospace: 'Courier New',
};

/** How a label's words look: draw.io keeps that in the style of what they're on. */
function labelLook(styles: Map<string, string>, label: TextElement | undefined): void {
  if (!label) return;
  styles.set('fontSize', String(label.fontSize));
  styles.set('fontColor', label.strokeColor);
  const font = DRAWIO_FONTS[label.fontFamily];
  if (font) styles.set('fontFamily', font);
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
