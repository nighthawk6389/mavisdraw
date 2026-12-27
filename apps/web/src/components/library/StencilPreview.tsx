import { memo } from 'react';
import { PATTERN_TONES, stencilById } from '@mavisdraw/export/library';

const PAD = 3;

/**
 * A pattern shape as the canvas draws it (the same geometry, its faces
 * shaded), in its tone's colour, scaled to fit: the library's tiles, the
 * shape picker and catalog rows. Fills are washes of the outline colour, so
 * it reads on light and dark panels alike.
 */
export const StencilPreview = memo(function StencilPreview({
  id,
  width = 64,
  height = 40,
  color,
}: {
  id: string;
  width?: number;
  height?: number;
  /** Instead of its tone's colour */
  color?: string;
}) {
  const def = stencilById(id);
  if (!def) return null;
  const ink = color ?? (def.tone ? PATTERN_TONES[def.tone].strokeColor : 'currentColor');
  const { width: w, height: h } = def.size;
  const { body, details, shade = [] } = def.paths(w, h);
  return (
    <svg
      viewBox={`${-PAD} ${-PAD} ${w + PAD * 2} ${h + PAD * 2}`}
      width={width}
      height={height}
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke={ink}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="shrink-0"
    >
      <path d={body} fill={ink} fillOpacity={0.1} stroke="none" />
      {shade.map((d, i) => (
        <path key={`s${i}`} d={d} fill={ink} fillOpacity={0.28} stroke="none" />
      ))}
      <path d={body} strokeWidth={1.6} vectorEffect="non-scaling-stroke" />
      {details.map((d, i) => (
        <path key={i} d={d} strokeWidth={1.1} vectorEffect="non-scaling-stroke" />
      ))}
    </svg>
  );
});
