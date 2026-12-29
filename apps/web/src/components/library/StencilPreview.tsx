import { memo } from 'react';
import {
  BOX_CORNER,
  PATTERN_TONES,
  pathPolygons,
  roundRect,
  shapePaths,
  stencilById,
  type StencilPaths,
} from '@mavisdraw/export/library';
import { ShapeArt } from './ShapeArt';

const PAD = 2;
/** How tall a pattern is drawn, before it's scaled, and at most how wide for that. */
const TALL = 58;
const WIDEST = 1.65;
/** How much of its height the symbol on it takes. */
const SYMBOL = 0.62;

/** Where a mark is: its left, its middle and how wide it is. */
function boundsOf(path: string): { x: number; middle: number; size: number } {
  const points = pathPolygons(path).flat();
  const [xs, ys] = [0, 1].map((i) => points.map((p) => p[i]));
  const x = Math.min(...xs);
  return { x, middle: (Math.min(...ys) + Math.max(...ys)) / 2, size: Math.max(...xs) - x };
}

/** An ellipse that fills its box. */
const oval = (w: number, h: number) =>
  `M 0 ${h / 2} A ${w / 2} ${h / 2} 0 1 1 ${w} ${h / 2} A ${w / 2} ${h / 2} 0 1 1 0 ${h / 2} Z`;

interface PreviewProps {
  width?: number;
  height?: number;
  /** Instead of its tone's colour */
  color?: string;
  /** How much of its colour its fill has. */
  fillOpacity?: number;
}

/**
 * A pattern shape as the canvas draws it (the same geometry), in its tone's
 * colour, scaled to fit: the library's tiles, the shape picker and catalog
 * rows.
 */
export const StencilPreview = memo(function StencilPreview({
  id,
  color,
  ...size
}: PreviewProps & { id: string }) {
  const def = stencilById(id);
  if (!def) return null;
  // Drawn compact, not its own size made small: what tells it apart stays readable
  const h = Math.min(def.size.height, TALL);
  const w = Math.min((def.size.width / def.size.height) * h, h * WIDEST);
  const paths = def.paths(w, h);
  const tile = def.icon && def.iconTile?.(w, h);
  // The one symbol that says what it is: with no label beside it, in the middle and larger
  const symbol = tile
    ? { ...tile, middle: tile.y + tile.size / 2 }
    : paths.glyph?.length && paths.solid?.length === 1
      ? boundsOf(paths.solid[0])
      : null;
  const { top, right, bottom } = def.insets(w, h);
  const k = symbol ? Math.max(1, (SYMBOL * (h - top - bottom)) / symbol.size) : 1;
  const mark = symbol
    ? `translate(${(w - right) / 2} ${(h + top - bottom) / 2}) scale(${k}) ` +
      `translate(${-symbol.x - symbol.size / 2} ${-symbol.middle})`
    : undefined;
  return (
    <Art
      {...size}
      mark={mark}
      ink={color ?? (def.tone ? PATTERN_TONES[def.tone].strokeColor : 'currentColor')}
      paths={paths}
      icon={tile ? { id: def.icon!, tile } : null}
      w={w}
      h={h}
    />
  );
});

/** How large each plain shape is drawn, before it's scaled: as a new one is. */
const PLAIN_SIZE: Record<string, [number, number]> = {
  rectangle: [160, 90],
  ellipse: [150, 90],
  diamond: [150, 100],
  triangle: [116, 100],
  cylinder: [106, 100],
  queue: [160, 76],
};

/** A plain shape (a box, a diamond, a database), likewise. */
export const PlainPreview = memo(function PlainPreview({
  type,
  color = 'currentColor',
  ...size
}: PreviewProps & { type: string }) {
  const [w, h] = PLAIN_SIZE[type] ?? PLAIN_SIZE.rectangle;
  const body = type === 'ellipse' ? oval(w, h) : roundRect(0, 0, w, h, BOX_CORNER);
  const paths = shapePaths({ type, width: w, height: h }) ?? { body, details: [] };
  return <Art {...size} ink={color} paths={paths} icon={null} w={w} h={h} />;
});

function Art({
  width = 64,
  height = 40,
  ink,
  paths,
  icon,
  mark,
  fillOpacity,
  w,
  h,
}: Omit<PreviewProps, 'color'> & {
  ink: string;
  mark?: string;
  paths: StencilPaths;
  icon: Parameters<typeof ShapeArt>[0]['icon'];
  w: number;
  h: number;
}) {
  return (
    <svg
      viewBox={`${-PAD} ${-PAD} ${w + PAD * 2} ${h + PAD * 2}`}
      width={width}
      height={height}
      aria-hidden="true"
      focusable="false"
      className="shrink-0"
    >
      {/* (Lines as fine as the toolbar's icons') */}
      <ShapeArt
        paths={paths}
        ink={ink}
        icon={icon}
        mark={mark}
        fillOpacity={fillOpacity}
        strokeWidth={1.35}
        scaled
      />
    </svg>
  );
}
