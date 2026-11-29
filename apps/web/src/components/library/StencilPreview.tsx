import { memo } from 'react';
import { stencilById } from '@mavisdraw/export/library';

const PAD = 3;

/**
 * A pattern shape as the canvas draws it (the same geometry), scaled to fit:
 * the library's tiles, the shape picker and catalog rows.
 */
export const StencilPreview = memo(function StencilPreview({
  id,
  width = 64,
  height = 40,
  color = 'currentColor',
}: {
  id: string;
  width?: number;
  height?: number;
  color?: string;
}) {
  const def = stencilById(id);
  if (!def) return null;
  const { width: w, height: h } = def.size;
  const { body, details } = def.paths(w, h);
  return (
    <svg
      viewBox={`${-PAD} ${-PAD} ${w + PAD * 2} ${h + PAD * 2}`}
      width={width}
      height={height}
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke={color}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="shrink-0"
    >
      <path
        d={body}
        fill={color}
        fillOpacity={0.08}
        strokeWidth={1.5}
        vectorEffect="non-scaling-stroke"
      />
      {details.map((d, i) => (
        <path key={i} d={d} strokeWidth={1.25} vectorEffect="non-scaling-stroke" />
      ))}
    </svg>
  );
});
