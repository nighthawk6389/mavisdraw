import type { Bounds, MavisElement } from '@mavisdraw/types';
import { isFrame, withFrameContents, withoutFrameContents } from '@mavisdraw/math';
import { unionVisualBounds } from '../components/canvas/HitTesting';

export type Alignment =
  | 'left'
  | 'center-horizontal'
  | 'right'
  | 'top'
  | 'center-vertical'
  | 'bottom';
export type Direction = 'horizontal' | 'vertical';

/** What moves as one when aligning: a whole group, or one shape. */
export interface ArrangeUnit {
  ids: string[];
  box: Bounds;
}

/**
 * The units of a selection: a group counts as one when all of it is
 * selected (inside an entered group, its members line up on their own).
 * Connectors and labels aren't units: they follow the shapes they belong
 * to. Boxes are what's drawn, so turned shapes line up by how they look.
 * A frame brings what's in it along; picked together with just that, it's
 * the contents that are arranged.
 */
export function arrangeUnits(elements: Map<string, MavisElement>, ids: string[]): ArrangeUnit[] {
  const picked = ids.map((id) => elements.get(id)).filter((el): el is MavisElement => !!el);
  if (!picked.some(isFrame)) return unitsOf(elements, ids);
  const units = unitsOf(
    elements,
    withoutFrameContents(picked).map((el) => el.id),
  );
  if (units.length < 2) {
    return unitsOf(
      elements,
      picked.filter((el) => !isFrame(el)).map((el) => el.id),
    );
  }
  return units.map((unit) => ({
    ...unit,
    ids: withFrameContents(elements, unit.ids, { moving: true }).filter(
      (id) => !elements.get(id)?.isLocked,
    ),
  }));
}

function unitsOf(elements: Map<string, MavisElement>, ids: string[]): ArrangeUnit[] {
  const selected = new Set(ids);
  const movable = (el: MavisElement | undefined): el is MavisElement =>
    !!el &&
    !el.isDeleted &&
    !el.isLocked &&
    el.type !== 'arrow' &&
    el.type !== 'line' &&
    !(el.type === 'text' && el.containerId);
  const units = new Map<string, MavisElement[]>();
  for (const id of ids) {
    const el = elements.get(id);
    if (!movable(el)) continue;
    const group = el.groupIds[0];
    let key = el.id;
    if (group) {
      const members = [...elements.values()].filter(
        (m) => !m.isDeleted && m.diagramId === el.diagramId && m.groupIds[0] === group,
      );
      if (members.every((m) => selected.has(m.id) || !movable(m))) key = `group:${group}`;
    }
    const list = units.get(key) ?? [];
    list.push(el);
    units.set(key, list);
  }
  const result: ArrangeUnit[] = [];
  for (const members of units.values()) {
    const box = unionVisualBounds(members);
    if (box) result.push({ ids: members.map((m) => m.id), box });
  }
  return result;
}

/** How far each unit moves to line up (by its index in `units`). */
export function alignOffsets(
  units: ArrangeUnit[],
  alignment: Alignment,
): { dx: number; dy: number }[] {
  const left = Math.min(...units.map((u) => u.box.x));
  const right = Math.max(...units.map((u) => u.box.x + u.box.width));
  const top = Math.min(...units.map((u) => u.box.y));
  const bottom = Math.max(...units.map((u) => u.box.y + u.box.height));
  return units.map(({ box }) => {
    switch (alignment) {
      case 'left':
        return { dx: left - box.x, dy: 0 };
      case 'right':
        return { dx: right - (box.x + box.width), dy: 0 };
      case 'center-horizontal':
        return { dx: (left + right) / 2 - (box.x + box.width / 2), dy: 0 };
      case 'top':
        return { dx: 0, dy: top - box.y };
      case 'bottom':
        return { dx: 0, dy: bottom - (box.y + box.height) };
      default:
        return { dx: 0, dy: (top + bottom) / 2 - (box.y + box.height / 2) };
    }
  });
}

/** Equal gaps between units, the outermost two staying put (by index in `units`). */
export function distributeOffsets(
  units: ArrangeUnit[],
  direction: Direction,
): { dx: number; dy: number }[] {
  const horizontal = direction === 'horizontal';
  const start = (b: Bounds) => (horizontal ? b.x : b.y);
  const size = (b: Bounds) => (horizontal ? b.width : b.height);
  const order = units.map((_, i) => i).sort((a, b) => start(units[a].box) - start(units[b].box));
  const first = units[order[0]].box;
  const last = units[order[order.length - 1]].box;
  const span = start(last) + size(last) - start(first);
  const total = units.reduce((sum, u) => sum + size(u.box), 0);
  const gap = (span - total) / (units.length - 1);
  const offsets = units.map(() => ({ dx: 0, dy: 0 }));
  let at = start(first) + size(first) + gap;
  for (const i of order.slice(1, -1)) {
    const d = at - start(units[i].box);
    offsets[i] = horizontal ? { dx: d, dy: 0 } : { dx: 0, dy: d };
    at += size(units[i].box) + gap;
  }
  return offsets;
}
