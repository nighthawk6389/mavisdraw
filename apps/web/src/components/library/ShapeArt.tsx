import { iconById, inkOn, onTile, tilePath } from '@mavisdraw/export/library';
import type { StencilPaths, Tile } from '@mavisdraw/export/library';

/**
 * A shape drawn from its paths, as the canvas draws one: its fill, its faces
 * a shade darker, the solid ones and what's on them, its outline and its
 * inner lines. Goes inside an `<svg>`.
 */
export function ShapeArt({
  paths,
  ink,
  fill = ink,
  fillOpacity = 0.1,
  strokeWidth = 1.6,
  icon,
  mark,
  scaled = false,
}: {
  paths: StencilPaths;
  /** Its outline's colour, and its solid faces'. */
  ink: string;
  /** Its fill's; a wash of its outline's by default, for light and dark panels alike. */
  fill?: string;
  fillOpacity?: number;
  strokeWidth?: number;
  /** An icon it has on a tile. */
  icon?: { id: string; tile: Tile } | null;
  /** How its solid faces and what's on them are moved, as an SVG transform. */
  mark?: string;
  /** Drawn larger or smaller than it is: its lines stay as thin as they are. */
  scaled?: boolean;
}) {
  const { body, open, details, shade = [], solid = [] } = paths;
  const { glyph = [], glyphWidth = 1.5, spots = [] } = paths;
  // (On a tile in the text's own colour: the panel's shows through)
  const onSolid = ink === 'currentColor' ? 'rgb(var(--ui-surface))' : inkOn(ink);
  const effect = scaled ? 'non-scaling-stroke' : undefined;
  const art = icon && iconById(icon.id);
  const at = icon && onTile(icon.tile);
  return (
    <g fill="none" stroke="none" strokeLinecap="round" strokeLinejoin="round">
      <path d={body} fill={fill} fillOpacity={fillOpacity} />
      {shade.map((d) => (
        <path key={d} d={d} fill={ink} fillOpacity={0.3} />
      ))}
      <path d={body} stroke={ink} strokeWidth={strokeWidth} vectorEffect={effect} />
      {open && <path d={open} stroke={ink} strokeWidth={strokeWidth} vectorEffect={effect} />}
      {details.map((d) => (
        <path key={d} d={d} stroke={ink} strokeWidth={strokeWidth * 0.7} vectorEffect={effect} />
      ))}
      <g transform={mark}>
        {[...solid, ...(icon ? [tilePath(icon.tile)] : [])].map((d) => (
          <path key={d} d={d} fill={ink} />
        ))}
        {spots.map((d) => (
          <path key={d} d={d} fill={onSolid} />
        ))}
        {glyph.map((d) => (
          <path key={d} d={d} stroke={onSolid} strokeWidth={glyphWidth} />
        ))}
        {art && at && (
          <g
            transform={`translate(${at.x} ${at.y}) scale(${at.size / 24})`}
            stroke={onSolid}
            strokeWidth={2}
          >
            {art.paths.map((d) => (
              <path key={d} d={d} />
            ))}
          </g>
        )}
      </g>
    </g>
  );
}
