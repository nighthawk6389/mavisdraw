import type { DrawioCell, DrawioDiagram, DrawioFile, DrawioGeometry } from './types';
import { numberOf, resolveStyle } from './style';

/**
 * A draw.io file's cells: read from its XML, in the order they're drawn (what's
 * in a container right after it), with everything placed on its page.
 */

export type XY = { x: number; y: number };

export function readDrawioXml(xml: string, newId: () => string): DrawioFile {
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  if (doc.querySelector('parsererror')) throw new Error('Invalid draw.io XML: parse error');
  const pages = Array.from(doc.querySelectorAll('diagram'));
  const diagrams: DrawioDiagram[] = [];
  // Without a <diagram>, the model on its own: what draw.io's clipboard holds
  for (const node of pages.length > 0 ? pages : [doc]) {
    const page = node instanceof Element ? node : null;
    const model = node.querySelector('mxGraphModel');
    if (!model) continue;
    const name = page?.getAttribute('name') || 'Untitled';
    const cells = Array.from(model.querySelectorAll('mxCell'), (cell) => readCell(cell, name));
    diagrams.push({
      name,
      id: page?.getAttribute('id') || newId(),
      cells: placeOnPage(inOrder(cells)),
      gridSize: parseInt(model.getAttribute('gridSize') || '10', 10),
      background: model.getAttribute('background') || undefined,
    });
  }
  // (draw.io puts its own address here)
  return { diagrams, isOurs: doc.querySelector('mxfile')?.getAttribute('host') === 'mavisdraw' };
}

function readCell(node: Element, page: string): DrawioCell {
  const get = (name: string) => node.getAttribute(name) || undefined;
  const cell: DrawioCell = {
    id: get('id') ?? '',
    value: get('value') ?? '',
    style: get('style') ?? '',
    vertex: get('vertex') === '1',
    edge: get('edge') === '1',
    source: get('source'),
    target: get('target'),
    parent: get('parent') ?? '',
    geometry: readGeometry(node),
    ...(get('visible') === '0' ? { hidden: true } : {}),
    ...(get('collapsed') === '1' ? { collapsed: true } : {}),
  };
  // One in an <object> or <UserObject> (custom data, a link) has its id, its
  // label and its link on that
  const holder = node.parentElement;
  if (holder?.tagName !== 'object' && holder?.tagName !== 'UserObject') return cell;
  cell.id = holder.getAttribute('id') || cell.id;
  cell.value = holder.getAttribute('label') || cell.value;
  const link = holder.getAttribute('link');
  if (link) cell.link = link;
  if (holder.getAttribute('mavisdraw') === 'link') cell.linkOnly = true;
  // …and its data, which its label can quote: "%owner%"
  if (holder.getAttribute('placeholders') === '1') {
    cell.value = cell.value.replace(/%([\w.-]+)%/g, (all, name: string) => {
      const said = holder.getAttribute(name) ?? (name === 'page' ? page : null);
      return said === null ? all : escaped(said);
    });
  }
  return cell;
}

const escaped = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;');

const point = (node: Element): XY => ({
  x: parseFloat(node.getAttribute('x') || '0') || 0,
  y: parseFloat(node.getAttribute('y') || '0') || 0,
});

function readGeometry(cell: Element): DrawioGeometry | undefined {
  const node = cell.querySelector('mxGeometry');
  if (!node) return undefined;
  const children = Array.from(node.children);
  const size = (of: Element | undefined) => ({
    width: Math.max(0, parseFloat(of?.getAttribute('width') || '0') || 0),
    height: Math.max(0, parseFloat(of?.getAttribute('height') || '0') || 0),
  });
  // The loose ends of an edge, a label's offset: points of the geometry itself
  const named = (as: string) => {
    const at = children.find((c) => c.tagName === 'mxPoint' && c.getAttribute('as') === as);
    return at && point(at);
  };
  const bends = Array.from(node.querySelector('Array')?.querySelectorAll('mxPoint') ?? [], point);
  const own = size(
    children.find((c) => c.tagName === 'mxRectangle' && c.getAttribute('as') === 'alternateBounds'),
  );
  return {
    ...point(node),
    ...size(node),
    relative: node.getAttribute('relative') === '1',
    points: bends.length > 0 ? bends : undefined,
    sourcePoint: named('sourcePoint'),
    targetPoint: named('targetPoint'),
    offset: named('offset'),
    ...(own.width > 0 && own.height > 0 ? { own } : {}),
  };
}

/**
 * The cells as draw.io stacks them: each followed by what's in it, a parent's
 * children in the file's order. One hidden, or in something hidden, says so.
 */
function inOrder(cells: DrawioCell[]): DrawioCell[] {
  const ids = new Set(cells.map((c) => c.id));
  const inside = new Map<string | null, DrawioCell[]>();
  for (const cell of cells) {
    const parent = ids.has(cell.parent) && cell.parent !== cell.id ? cell.parent : null;
    const others = inside.get(parent);
    if (others) others.push(cell);
    else inside.set(parent, [cell]);
  }
  const out: DrawioCell[] = [];
  const seen = new Set<DrawioCell>();
  // (Not by calling itself: a file could nest them thousands deep)
  const due = [...(inside.get(null) ?? [])].reverse().map((cell) => ({ cell, hidden: false }));
  while (due.length > 0) {
    const { cell, hidden } = due.pop()!;
    if (seen.has(cell)) continue;
    seen.add(cell);
    if (hidden) cell.hidden = true;
    out.push(cell);
    for (const child of [...(inside.get(cell.id) ?? [])].reverse()) {
      due.push({ cell: child, hidden: cell.hidden === true });
    }
  }
  // (Ones that are in each other are in nothing)
  return [...out, ...cells.filter((c) => !seen.has(c))];
}

/**
 * What's in a container (or a group, or a layer that was moved) is placed
 * from its corner, and what's relative to a shape by its size: put everything
 * where it is on the page. Labels on edges stay placed along them.
 */
function placeOnPage(cells: DrawioCell[]): DrawioCell[] {
  const byId = new Map(cells.map((c) => [c.id, c]));
  // (Parents come first)
  const corners = new Map<DrawioCell, XY>();
  for (const cell of cells) {
    const parent = byId.get(cell.parent);
    const from = (parent && corners.get(parent)) ?? { x: 0, y: 0 };
    const geo = cell.geometry;
    if (!geo) {
      corners.set(cell, from);
      continue;
    }
    const moved = (p: XY) => ({ x: p.x + from.x, y: p.y + from.y });
    if (cell.edge) {
      corners.set(cell, from);
      geo.points = geo.points?.map(moved);
      geo.sourcePoint = geo.sourcePoint && moved(geo.sourcePoint);
      geo.targetPoint = geo.targetPoint && moved(geo.targetPoint);
      continue;
    }
    if (geo.relative && parent?.edge) continue;
    if (geo.relative && parent?.vertex && parent.geometry) {
      const { width, height } = parent.geometry;
      const { x: right, y: down } = geo.offset ?? { x: 0, y: 0 };
      Object.assign(geo, { x: geo.x * width + right, y: geo.y * height + down, relative: false });
      geo.offset = undefined;
      turnWith(cell, parent);
    }
    Object.assign(geo, moved(geo));
    // (A layer has no size, but can be moved)
    corners.set(cell, { x: geo.x, y: geo.y });
  }
  return cells;
}

/** Something set on a turned shape goes round with it, upright itself. */
function turnWith(cell: DrawioCell, parent: DrawioCell): void {
  const angle = (numberOf(resolveStyle(parent.style, 'shape'), 'rotation') * Math.PI) / 180;
  const [geo, of] = [cell.geometry!, parent.geometry!];
  if (!angle) return;
  const dx = geo.x + geo.width / 2 - of.width / 2;
  const dy = geo.y + geo.height / 2 - of.height / 2;
  geo.x += dx * Math.cos(angle) - dy * Math.sin(angle) - dx;
  geo.y += dx * Math.sin(angle) + dy * Math.cos(angle) - dy;
}
