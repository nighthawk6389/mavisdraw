import type { MavisElement, Point } from '@mavisdraw/types';
import { unionVisualBounds } from '../components/canvas/HitTesting';
import { useElementsStore } from '../stores/elementsStore';
import { shiftClearOf } from '../layout/placement';
import { shelves } from '../layout/shelves';

/** Between two diagrams that came in together. */
const APART = 160;

/**
 * Put what was just imported about a point: several diagrams beside each
 * other, and all of it aside when it'd be on top of something there. It's
 * part of the import: no undo step of its own.
 */
export function placeImported(diagrams: readonly (readonly string[])[], at: Point): void {
  const { elements } = useElementsStore.getState();
  const groups = diagrams
    .map((ids) => ids.flatMap((id) => elements.get(id) ?? []))
    .filter((group) => group.length > 0);
  if (groups.length === 0) return;
  const { diagramId } = groups[0][0];
  const boxes = groups.map((group) => unionVisualBounds(group)!);
  let moves: Point[] = [{ x: 0, y: 0 }];
  if (groups.length > 1) {
    const spots = shelves(boxes, APART);
    const across = Math.max(...boxes.map((box, i) => spots[i].x + box.width));
    const down = Math.max(...boxes.map((box, i) => spots[i].y + box.height));
    moves = boxes.map((box, i) => ({
      x: Math.round(at.x - across / 2 + spots[i].x - box.x),
      y: Math.round(at.y - down / 2 + spots[i].y - box.y),
    }));
  }
  const moved = groups.flatMap((group, i) =>
    group.map((el): MavisElement => ({ ...el, x: el.x + moves[i].x, y: el.y + moves[i].y })),
  );
  const own = new Set(moved.map((el) => el.id));
  const there = Array.from(elements.values()).filter(
    (el) => el.diagramId === diagramId && !el.isDeleted && !own.has(el.id),
  );
  const lands = moved.filter((el) => el.type !== 'arrow' && el.type !== 'line');
  const onTop = there.some((el) => shiftClearOf(lands, [el]));
  const aside = (onTop && shiftClearOf(moved, there)) || { x: 0, y: 0 };
  if (groups.length === 1 && !onTop) return;
  useElementsStore.setState((prev) => {
    const next = new Map(prev.elements);
    for (const el of moved) next.set(el.id, { ...el, x: el.x + aside.x, y: el.y + aside.y });
    return { elements: next };
  });
}
