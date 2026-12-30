import type { LinearElement } from '@mavisdraw/types';
import { useElementsStore } from '../../stores/elementsStore';
import { highlightBounds, type ChangeKind, type ElementChange } from '../../versions/diff';
import { connectorPath } from '../canvas/HitTesting';

export const CHANGE_COLORS: Record<ChangeKind, string> = {
  added: '#2f9e44',
  changed: '#f08c00',
  removed: '#e03131',
};

/**
 * One change on the canvas (inside an SVG in canvas coordinates): a box
 * around a shape, or a band along a connector, following it as it's drawn.
 * What was removed is a dashed ghost.
 */
export default function ChangeOutline({
  change,
  zoom,
  room,
}: {
  change: ElementChange;
  zoom: number;
  /** Between a shape and its box, in pixels */
  room: number;
}) {
  const elements = useElementsStore((s) => s.elements);
  const { element, kind } = change;
  const removed = kind === 'removed';
  const line = {
    fill: 'none',
    stroke: CHANGE_COLORS[kind],
    vectorEffect: 'non-scaling-stroke',
  } as const;
  if (element.type === 'arrow' || element.type === 'line') {
    const d = connectorPath(element as LinearElement, elements);
    return removed ? (
      <path d={d} {...line} strokeWidth={2.5} strokeDasharray="6 4" />
    ) : (
      <path
        d={d}
        {...line}
        strokeWidth={11}
        strokeOpacity={0.4}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    );
  }
  const b = highlightBounds(element);
  const pad = room / zoom;
  return (
    <rect
      x={b.x - pad}
      y={b.y - pad}
      width={b.width + pad * 2}
      height={b.height + pad * 2}
      rx={pad}
      {...line}
      fill={removed ? 'rgba(224,49,49,0.06)' : 'none'}
      strokeWidth={2.5}
      strokeDasharray={removed ? '6 4' : undefined}
    />
  );
}
