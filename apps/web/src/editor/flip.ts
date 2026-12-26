import type { Bounds, LinearElement, MavisElement } from '@mavisdraw/types';
import { unionVisualBounds } from '../components/canvas/HitTesting';

export type FlipAxis = 'horizontal' | 'vertical';

const TURN = Math.PI * 2;

/**
 * Mirror a selection about the middle of what it covers: horizontally swaps
 * left and right, vertically top and bottom (Excalidraw's Shift+H, Shift+V).
 * Lines, arrows and drawings are mirrored point by point. Shapes trade
 * places and turn the other way but keep their own orientation: a database
 * stays upright, text stays readable, an image isn't drawn back to front.
 * A triangle is the exception: flipped top to bottom it points the other
 * way (for one symmetric side to side, that's a half turn). Labels and
 * attached connectors follow (the store re-attaches them).
 */
export function flipChanges(
  elements: MavisElement[],
  axis: FlipAxis,
  /** Mirrored about the middle of this instead. */
  about?: Bounds | null,
): { id: string; changes: Partial<MavisElement> }[] {
  const movable = elements.filter(
    (el) => !el.isDeleted && !el.isLocked && !(el.type === 'text' && el.containerId),
  );
  const box = about ?? unionVisualBounds(movable);
  if (!box) return [];
  const horizontal = axis === 'horizontal';
  // Twice the mirror line's coordinate: a position p goes to `twice - p`
  const twice = horizontal ? 2 * box.x + box.width : 2 * box.y + box.height;
  return movable.map((el) => {
    const angle = el.angle ? (TURN - (el.angle % TURN)) % TURN : el.angle;
    if (el.type === 'arrow' || el.type === 'line' || el.type === 'freedraw') {
      const points = (el as LinearElement).points.map(
        ([px, py]) => (horizontal ? [-px, py] : [px, -py]) as [number, number],
      );
      const changes = horizontal
        ? { x: twice - el.x, points, angle }
        : { y: twice - el.y, points, angle };
      return { id: el.id, changes: changes as Partial<MavisElement> };
    }
    if (el.type === 'triangle' && !horizontal) {
      const pointing = (((Math.PI - (el.angle ?? 0)) % TURN) + TURN) % TURN;
      return { id: el.id, changes: { y: twice - el.y - el.height, angle: pointing } };
    }
    const changes = horizontal
      ? { x: twice - el.x - el.width, angle }
      : { y: twice - el.y - el.height, angle };
    return { id: el.id, changes };
  });
}
