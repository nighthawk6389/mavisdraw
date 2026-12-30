import type { ModelComponentKind, StencilId } from '@mavisdraw/types';
import { ICONS, type IconDefinition } from './iconData.js';
import { roundPoly } from './paths.js';
import {
  isGeneralShape,
  stencilById,
  stencilInsets,
  TILE_GLYPH,
  tileBox,
  type StencilPaths,
  type Tile,
} from './stencils.js';

export * from './stencils.js';
export * from './portalCard.js';
export * from './shapeOutline.js';
export * from './labelPaper.js';

/**
 * Architecture shapes and icons, shared by the editor's canvas, SVG exports,
 * embeds and the server (proposals, PR checks), so a datastore looks like a
 * datastore everywhere.
 */

export { ICONS, type IconDefinition };
export { roundRect } from './paths.js';
export { drawnRoute } from './utils/route.js';
export { sansWidth } from './letterWidths.js';
export { BOX_CORNER } from '@mavisdraw/math';

// ── Icons ────────────────────────────────────────────────────

/** An icon by id (own entries only: never a prototype property). */
export function iconById(id: unknown): IconDefinition | null {
  if (typeof id !== 'string' || !Object.prototype.hasOwnProperty.call(ICONS, id)) return null;
  return ICONS[id];
}

/** The icon a shape draws: the one picked for it, else the one its pattern comes with. */
export function iconOf(el: {
  type: string;
  icon?: string | null;
  stencil?: string | null;
}): string | null {
  if (iconById(el.icon)) return el.icon!;
  return (el.type === 'rectangle' && stencilById(el.stencil)?.icon) || null;
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The tile a box's icon goes on, beside its label; null for shapes that have it elsewhere. */
function sideTile(el: { type: string; width: number; height: number; stencil?: string | null }) {
  const w = Math.abs(el.width);
  const h = Math.abs(el.height);
  if (el.type !== 'rectangle' || w < 72 || h < 28) return null;
  const stencil = stencilById(el.stencil);
  return stencil ? (stencil.iconTile?.(w, h) ?? null) : tileBox(w, h);
}

/** Room kept between a tile and the words beside it. */
const TILE_GAP = 4;

export interface IconPlacement {
  x: number;
  y: number;
  size: number;
  /** The tile under it, filled with the outline's colour; the icon's then in white (`inkOn`). */
  tile?: Tile;
}

/** Where an icon goes on a tile. */
export function onTile(tile: Tile): { x: number; y: number; size: number } {
  const size = tile.size * TILE_GLYPH;
  const pad = (tile.size - size) / 2;
  return { x: tile.x + pad, y: tile.y + pad, size };
}

const inTile = (tile: Tile): IconPlacement => ({ ...onTile(tile), tile });

/**
 * Where a shape's icon goes, in the shape's own coordinates. On a box, on a
 * tile beside its label; `words` is where the label's words are, and when
 * they need that room, the tile goes in the corner instead. Null when there's
 * no room for one.
 */
export function iconPlacement(
  el: {
    type: string;
    width: number;
    height: number;
    icon?: string | null;
    stencil?: string | null;
    labelSide?: unknown;
  },
  words?: Box | null,
): IconPlacement | null {
  const w = Math.abs(el.width);
  const h = Math.abs(el.height);
  // With its name beside it, a shape is there for its icon
  if (labelSideOf(el)) return inMiddleOf(el);
  if (w < 24 || h < 24) return null;
  const size = Math.round(Math.max(14, Math.min(28, Math.min(w, h) * 0.28)));
  const pad = Math.round(Math.max(6, size * 0.35));
  const side = sideTile(el);
  if (side) {
    const tile = besideWords(side, h, words);
    const clear =
      !words ||
      words.width <= 0 ||
      words.x >= tile.x + tile.size + TILE_GAP ||
      words.x + words.width <= tile.x - TILE_GAP ||
      words.y >= tile.y + tile.size ||
      words.y + words.height <= tile.y;
    if (clear) return inTile(tile);
    // The one its pattern comes with steps aside; one that was picked goes in the corner
    if (!iconById(el.icon)) return null;
    if (!stencilById(el.stencil)) return inTile({ x: pad, y: pad, size });
  }
  // A pattern shape: top right, inside its drawing (its glyph, if any, is on the left)
  const stencil = el.type === 'rectangle' ? stencilById(el.stencil) : null;
  if (stencil) {
    const inset = stencil.insets(w, h);
    // A general shape: above its label, in the middle, where every one of them has room
    if (isGeneralShape(stencil.id) && !stencil.iconTile)
      return { x: (w - size) / 2, y: inset.top + pad / 2, size };
    const small = Math.round(Math.max(12, Math.min(20, size * 0.8)));
    return { x: w - inset.right - small - pad / 2, y: inset.top + pad / 2, size: small };
  }
  switch (el.type) {
    case 'ellipse':
      return { x: (w - size) / 2, y: h * 0.12, size };
    case 'diamond':
      return { x: (w - size) / 2, y: h * 0.2, size };
    case 'triangle':
      // Above its label, where its sides are far enough apart
      return { x: (w - size) / 2, y: h * 0.26, size };
    case 'cylinder': {
      // On the lid, clear of the label in the middle
      const { ry } = cylinderPaths(w, h);
      const lid = Math.round(Math.max(10, Math.min(20, ry * 1.35)));
      return { x: (w - lid) / 2, y: ry - lid / 2, size: lid };
    }
    case 'queue': {
      // On the end facing you
      const { rx } = queuePaths(w, h);
      const cap = Math.round(Math.max(10, Math.min(20, rx * 1.2)));
      return { x: w - rx - cap / 2, y: (h - cap) / 2, size: cap };
    }
    default:
      return { x: pad, y: pad, size };
  }
}

/** An icon by itself in a shape: in the middle of what holds a label in others, and large. */
function inMiddleOf(el: Parameters<typeof iconPlacement>[0]): IconPlacement | null {
  const [w, h] = [Math.abs(el.width), Math.abs(el.height)];
  const k = labelShare(el.type);
  const caps = labelInsets(el.type, w, h, el.stencil);
  const wide = w * k - caps.left - caps.right;
  const high = h * k - caps.top - caps.bottom;
  const size = Math.min(120, Math.min(wide, high) * (k < 1 ? 0.85 : 0.62));
  if (!(size >= 8)) return null;
  const above = h * (1 - k) * (el.type === 'triangle' ? 1 : 0.5);
  return {
    x: (w * (1 - k)) / 2 + caps.left + (wide - size) / 2,
    y: above + caps.top + (high - size) / 2,
    size,
  };
}

/** A tile level with the words beside it: in the middle, or up at a title at the top. */
function besideWords(tile: Tile, h: number, words: Box | null | undefined): Tile {
  if (!words || words.height <= 0) return tile;
  const middle = words.y + words.height / 2;
  if (Math.abs(middle - h / 2) < tile.size * 0.6) return tile;
  const size = Math.min(tile.size, 28);
  // Beside its first lines, if there are many
  const level = words.height > size * 2 ? words.y : middle - size / 2;
  const edge = Math.min(tile.x, 10);
  return { x: edge, y: Math.max(edge, Math.min(h - size - edge, level)), size };
}

// ── Labels ───────────────────────────────────────────────────

/** Padding between a shape's edge and its label. */
export const LABEL_PADDING = 10;

/** The share of a shape's box (each way) its label can use. */
export function labelShare(type: string): number {
  if (type === 'ellipse') return Math.SQRT1_2;
  if (type === 'diamond' || type === 'triangle') return 0.5;
  return 1;
}

/** …and how far inside that it stays, on a shape with room to spare. */
export const labelPadding = (type: string) =>
  labelShare(type) === 1 ? LABEL_PADDING : LABEL_PADDING / 2;

/** …which is less of a small one, so that a box 30 high has room for a line of words. */
const PADDED = { across: 0.1, down: 0.16 };

/** How tall a shape's room must be for a label that tall. */
export const withPadding = (type: string, height: number): number =>
  Math.min(height + labelPadding(type) * 2, height / (1 - PADDED.down * 2));

/**
 * What of a shape its label keeps clear of besides its edges: a pattern's
 * glyph, a database's lid, a queue's ends.
 */
export function labelInsets(
  type: string,
  width: number,
  height: number,
  stencil?: string | null,
): { top: number; right: number; bottom: number; left: number } {
  const w = Math.abs(width);
  const h = Math.abs(height);
  if (type === 'rectangle' && stencil) return stencilInsets(stencil, w, h);
  if (type === 'cylinder') {
    const { ry } = cylinderPaths(w, h);
    return { top: ry * 2, right: 0, bottom: ry, left: 0 };
  }
  if (type === 'queue') {
    const { rx } = queuePaths(w, h);
    return { top: 0, right: rx * 2, bottom: 0, left: rx };
  }
  return { top: 0, right: 0, bottom: 0, left: 0 };
}

/**
 * The part of a shape that holds its label: the rectangle that fits inside
 * it, less a padding. A label in an ellipse or a diamond keeps clear of its
 * curve or corners, one in a triangle goes in its lower half.
 */
export function labelRoom(shape: {
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  stencil?: string | null;
}): Box {
  const { type, width, height } = shape;
  const k = labelShare(type);
  const caps = labelInsets(type, width, height, shape.stencil);
  const above = height * (1 - k) * (type === 'triangle' ? 1 : 0.5);
  const wide = Math.max(0, width * k - caps.left - caps.right);
  const high = Math.max(0, height * k - caps.top - caps.bottom);
  const padX = Math.min(labelPadding(type), wide * PADDED.across);
  const padY = Math.min(labelPadding(type), high * PADDED.down);
  const room = { width: Math.max(12, wide - padX * 2), height: Math.max(12, high - padY * 2) };
  return {
    // (In the middle of what there is, however little)
    x: shape.x + (width * (1 - k)) / 2 + caps.left + (wide - room.width) / 2,
    y: shape.y + above + caps.top + (high - room.height) / 2,
    ...room,
  };
}

/** How far from its shape a label beside it is, and how wide it gets at least before it wraps. */
const BESIDE = { gap: 4, across: 8, width: 160 };
/** What has its label inside it, whatever it says: its name, its rows, a note's words. */
const INSIDE = new Set(['portal', 'frame', 'table', 'arrow', 'line', 'freedraw', 'text']);

type Labelled = Parameters<typeof labelRoom>[0] & { angle?: number; labelSide?: unknown };

/** Which side of a shape its label is beside; null for one that's inside it. */
export function labelSideOf(shape: Pick<Labelled, 'type' | 'stencil' | 'labelSide'>) {
  const { labelSide: side, type } = shape;
  if (side !== 'top' && side !== 'right' && side !== 'bottom' && side !== 'left') return null;
  return INSIDE.has(type) || (type === 'rectangle' && shape.stencil === 'sticky-note')
    ? null
    : side;
}

/** How a label beside its shape is set: against it, level however its shape is turned. */
export const BESIDE_LOOK = {
  top: { textAlign: 'center', verticalAlign: 'bottom' },
  bottom: { textAlign: 'center', verticalAlign: 'top' },
  left: { textAlign: 'right', verticalAlign: 'middle' },
  right: { textAlign: 'left', verticalAlign: 'middle' },
} as const;

/** How wide a label beside a shape is before it wraps: as wide as a wide shape, or a few words. */
export const besideWidth = (shape: { width: number }): number =>
  Math.max(BESIDE.width, Math.abs(shape.width));

/** Where a label that large goes beside its shape (beside all of it, if it's turned). */
export function labelBeside(
  shape: Labelled,
  side: NonNullable<ReturnType<typeof labelSideOf>>,
  size: { width: number; height: number },
): Box {
  const { width: w, height: h, angle = 0 } = shape;
  const [cos, sin] = [Math.abs(Math.cos(angle)), Math.abs(Math.sin(angle))];
  const reach = { x: (w * cos + h * sin) / 2, y: (w * sin + h * cos) / 2 };
  const [cx, cy] = [shape.x + w / 2, shape.y + h / 2];
  const x = {
    left: cx - reach.x - BESIDE.across - size.width,
    right: cx + reach.x + BESIDE.across,
    top: cx - size.width / 2,
    bottom: cx - size.width / 2,
  }[side];
  const y = {
    left: cy - size.height / 2,
    right: cy - size.height / 2,
    top: cy - reach.y - BESIDE.gap - size.height,
    bottom: cy + reach.y + BESIDE.gap,
  }[side];
  return { x, y, ...size };
}

/** Where a label's words are, `drawn` that large, in its shape's own coordinates. */
export function wordsBox(
  shape: { x: number; y: number },
  label: Box & { textAlign?: string; verticalAlign?: string },
  drawn: { width: number; height: number },
): Box {
  const width = Math.min(label.width, drawn.width);
  const height = Math.min(label.height, drawn.height);
  const along = { left: 0, right: 1 }[label.textAlign ?? ''] ?? 0.5;
  const down = { top: 0, bottom: 1 }[label.verticalAlign ?? ''] ?? 0.5;
  return {
    x: label.x - shape.x + (label.width - width) * along,
    y: label.y - shape.y + (label.height - height) * down,
    width,
    height,
  };
}

/**
 * The part of a shape that holds its label beside its icon's tile. Null when
 * its icon isn't beside its label, or there's too little room for words there.
 */
export function roomBesideIcon(shape: {
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  icon?: string | null;
  stencil?: string | null;
  labelSide?: unknown;
}): Box | null {
  const tile = iconOf(shape) && !labelSideOf(shape) ? sideTile(shape) : null;
  if (!tile) return null;
  const room = labelRoom(shape);
  const left = Math.max(room.x, shape.x + tile.x + tile.size + 2 + LABEL_PADDING);
  const width = room.x + room.width - left;
  return width >= 48 ? { ...room, x: left, width } : null;
}

/** How much of the room for its label a shape's icon takes, on its tile beside it. */
export function iconRoom(shape: Parameters<typeof roomBesideIcon>[0]): number {
  const beside = roomBesideIcon(shape);
  return beside ? labelRoom(shape).width - beside.width : 0;
}

// ── Shapes with corners ──────────────────────────────────────

const softly = (w: number, h: number, corners: Array<[number, number]>) =>
  roundPoly(corners, Math.max(2, Math.min(10, Math.min(Math.abs(w), Math.abs(h)) * 0.1)));

/** A diamond as SVG path data, its corners softly rounded. */
export const diamondPath = (w: number, h: number): string =>
  softly(w, h, [
    [w / 2, 0],
    [w, h / 2],
    [w / 2, h],
    [0, h / 2],
  ]);

/** A triangle, likewise. */
export const trianglePath = (w: number, h: number): string =>
  softly(w, h, [
    [w / 2, 0],
    [w, h],
    [0, h],
  ]);

/**
 * A shape drawn from paths: a pattern or a general shape, a database, a
 * queue, a diamond, a triangle. Null for a box and an ellipse, which aren't.
 */
export function shapePaths(el: {
  type: string;
  width: number;
  height: number;
  stencil?: string | null;
}): StencilPaths | null {
  const { type, width: w, height: h } = el;
  switch (type) {
    case 'rectangle':
      return stencilById(el.stencil)?.paths(w, h) ?? null;
    case 'cylinder': {
      const { body, lid } = cylinderPaths(w, h);
      return { body, details: [], shade: [lid] };
    }
    case 'queue': {
      const { body, cap } = queuePaths(w, h);
      return { body, details: [], shade: [cap] };
    }
    case 'diamond':
      return { body: diamondPath(w, h), details: [] };
    case 'triangle':
      return { body: trianglePath(w, h), details: [] };
    default:
      return null;
  }
}

// ── Shapes with curved ends ──────────────────────────────────

/**
 * A cylinder (datastore) as SVG path data: its outline, and its lid.
 */
export function cylinderPaths(w: number, h: number): { body: string; lid: string; ry: number } {
  const ry = Math.max(2, Math.min(h * 0.12, w * 0.25, 18));
  const rx = w / 2;
  const body = `M 0 ${ry} L 0 ${h - ry} A ${rx} ${ry} 0 0 0 ${w} ${h - ry} L ${w} ${ry} A ${rx} ${ry} 0 0 0 0 ${ry} Z`;
  // The lid, whole: shaded, it gives the drum its depth
  const lid = `M 0 ${ry} A ${rx} ${ry} 0 1 0 ${w} ${ry} A ${rx} ${ry} 0 1 0 0 ${ry} Z`;
  return { body, lid, ry };
}

/**
 * A queue (a cylinder on its side) as SVG path data: its outline, and the
 * end facing you.
 */
export function queuePaths(w: number, h: number): { body: string; cap: string; rx: number } {
  const rx = Math.max(2, Math.min(w * 0.12, h * 0.25, 18));
  const ry = h / 2;
  const body = `M ${rx} 0 L ${w - rx} 0 A ${rx} ${ry} 0 0 1 ${w - rx} ${h} L ${rx} ${h} A ${rx} ${ry} 0 0 1 ${rx} 0 Z`;
  // The end facing you, whole: shaded
  const cap = `M ${w - 2 * rx} ${ry} A ${rx} ${ry} 0 1 0 ${w} ${ry} A ${rx} ${ry} 0 1 0 ${w - 2 * rx} ${ry} Z`;
  return { body, cap, rx };
}

/** The colour of a shape's shaded faces: its fill, darkened towards its outline. */
export function shadeOf(el: { backgroundColor: string; fillStyle: string; strokeColor: string }): {
  color: string;
  opacity: number;
} {
  const fill = el.fillStyle === 'none' ? null : hexRgb(el.backgroundColor);
  const ink = hexRgb(el.strokeColor) ?? [30, 30, 30];
  // Unfilled: a wash of the outline's colour
  if (!fill) return { color: rgbHex(ink), opacity: 0.14 };
  // (Ink makes a colour muddy sooner than a colour does)
  const t = Math.max(...ink) < 64 ? 0.14 : 0.3;
  return { color: rgbHex(fill.map((c, i) => c + (ink[i] - c) * t) as Rgb), opacity: 1 };
}

/** What reads on a face filled with a colour: white, or ink on a light one. */
export function inkOn(color: string): string {
  const rgb = hexRgb(color);
  if (!rgb) return '#ffffff';
  const [r, g, b] = rgb.map((c) => (c / 255) ** 2.2);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.5 ? '#1e1e1e' : '#ffffff';
}

/** How rough a hand-drawn shape's small solid faces are, at most: a tile, a dot. */
export const STEADY_HAND = 0.35;
/** …and its inner lines. */
export const DETAIL_HAND = 0.6;

/** Inner lines (a rim, a glyph) are lighter than the outline, so it reads first. */
export const detailWidth = (strokeWidth: number) => Math.max(1, strokeWidth * 0.75);

/** A light tint of a colour (a provider's, for its services' fill). */
export function tintOf(color: string, amount = 0.9): string | null {
  const rgb = hexRgb(color);
  return rgb ? rgbHex(rgb.map((c) => c + (255 - c) * amount) as Rgb) : null;
}

type Rgb = [number, number, number];

function hexRgb(color: string): Rgb | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color?.trim() ?? '');
  if (!m) return null;
  const hex = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
}

const rgbHex = (rgb: Rgb) =>
  '#' +
  rgb
    .map((c) =>
      Math.round(Math.max(0, Math.min(255, c)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');

// ── The catalog ──────────────────────────────────────────────

export type Provider = 'generic' | 'aws' | 'gcp' | 'azure' | 'kubernetes';

export const PROVIDERS: Record<Provider, { label: string; color: string }> = {
  generic: { label: 'Generic', color: '#1e1e1e' },
  aws: { label: 'AWS', color: '#c2410c' },
  gcp: { label: 'Google Cloud', color: '#1d4ed8' },
  azure: { label: 'Azure', color: '#0369a1' },
  kubernetes: { label: 'Kubernetes', color: '#3150b8' },
};

export type LibraryShape = 'rectangle' | 'cylinder' | 'queue';

export interface CatalogEntry {
  /** Stable id, e.g. "aws-s3". */
  id: string;
  provider: Provider;
  /** Shown in the library and used as the new shape's label. */
  name: string;
  shape: LibraryShape;
  /** The pattern shape it's drawn as (a box with this stencil), if any. */
  stencil?: StencilId;
  icon: string;
  kind: ModelComponentKind;
  /** Other names for it (technologies, products) for search and repo maps. */
  keywords: string[];
}

type Row = [
  name: string,
  shape: LibraryShape,
  icon: string,
  kind: ModelComponentKind,
  keywords?: string,
];

const ROWS: Record<Provider, Row[]> = {
  generic: [
    // Not "api": too common in names ("Anthropic API") to mean a generic service
    ['Service', 'rectangle', 'server', 'service', 'backend microservice'],
    [
      'Web app',
      'rectangle',
      'app-window',
      'service',
      'frontend web spa react next vue angular svelte',
    ],
    ['Mobile app', 'rectangle', 'smartphone', 'service', 'ios android react-native flutter'],
    ['Browser', 'rectangle', 'monitor', 'person', 'client desktop'],
    ['User', 'rectangle', 'user', 'person', 'customer person actor'],
    ['Users', 'rectangle', 'users', 'person', 'customers team people'],
    [
      'Database',
      'cylinder',
      'database',
      'datastore',
      'postgres postgresql mysql mariadb sql sqlite mongodb mongo mssql oracle cockroachdb neon supabase planetscale',
    ],
    ['Cache', 'cylinder', 'memory-stick', 'datastore', 'redis memcached valkey keydb dragonfly'],
    [
      'Search index',
      'cylinder',
      'search',
      'datastore',
      'elasticsearch opensearch meilisearch typesense solr algolia',
    ],
    [
      'Data warehouse',
      'cylinder',
      'warehouse',
      'datastore',
      'snowflake bigquery redshift clickhouse databricks',
    ],
    ['Object storage', 'rectangle', 'archive', 'datastore', 's3 gcs blob minio r2 bucket storage'],
    ['Queue', 'queue', 'list-ordered', 'queue', 'rabbitmq amqp sqs celery bullmq sidekiq activemq'],
    ['Topic', 'rectangle', 'radio', 'queue', 'sns pubsub pub-sub nats broadcast fan-out'],
    ['Event stream', 'queue', 'radio', 'queue', 'kafka kinesis pulsar redpanda event-hubs'],
    ['Function', 'rectangle', 'zap', 'service', 'lambda serverless faas'],
    ['Worker', 'rectangle', 'cog', 'service', 'job background consumer'],
    ['Scheduler', 'rectangle', 'calendar-clock', 'service', 'cron scheduled'],
    ['Load balancer', 'rectangle', 'split', 'service', 'nginx haproxy envoy traefik'],
    ['CDN', 'rectangle', 'globe', 'external', 'cloudflare fastly akamai'],
    ['API gateway', 'rectangle', 'arrow-right-left', 'service', 'kong apigee tyk'],
    [
      'Identity provider',
      'rectangle',
      'fingerprint',
      'external',
      'auth0 okta keycloak clerk sso oidc auth',
    ],
    ['Payments', 'rectangle', 'credit-card', 'external', 'stripe paypal braintree adyen'],
    ['Email', 'rectangle', 'mail', 'external', 'sendgrid mailgun postmark resend smtp'],
    ['Notifications', 'rectangle', 'bell', 'external', 'twilio sms push onesignal pusher'],
    [
      'Monitoring',
      'rectangle',
      'activity',
      'external',
      'datadog sentry prometheus grafana newrelic opentelemetry',
    ],
    ['Analytics', 'rectangle', 'chart-column', 'external', 'segment mixpanel amplitude posthog'],
    [
      'AI model',
      'rectangle',
      'brain-circuit',
      'external',
      'openai anthropic claude gemini llm huggingface',
    ],
    ['AI agent', 'rectangle', 'bot', 'service', 'agent assistant'],
    ['Secrets', 'rectangle', 'key', 'datastore', 'vault secrets'],
    ['Container', 'rectangle', 'container', 'service', 'docker'],
    ['Webhook', 'rectangle', 'webhook', 'external', 'callback'],
  ],
  aws: [
    ['EC2', 'rectangle', 'server', 'service', 'instance vm'],
    ['Lambda', 'rectangle', 'zap', 'service', 'function serverless'],
    ['ECS', 'rectangle', 'container', 'service', 'container fargate'],
    ['EKS', 'rectangle', 'boxes', 'system', 'kubernetes cluster'],
    ['S3', 'rectangle', 'archive', 'datastore', 'bucket object storage'],
    ['RDS', 'cylinder', 'database', 'datastore', 'postgres mysql database'],
    ['Aurora', 'cylinder', 'database', 'datastore', 'database'],
    ['DynamoDB', 'cylinder', 'database', 'datastore', 'nosql database'],
    ['ElastiCache', 'cylinder', 'memory-stick', 'datastore', 'redis memcached cache'],
    ['SQS', 'queue', 'list-ordered', 'queue', 'queue'],
    ['SNS', 'rectangle', 'radio', 'queue', 'topic pubsub notifications'],
    ['EventBridge', 'rectangle', 'share-2', 'queue', 'events bus'],
    ['Kinesis', 'queue', 'radio', 'queue', 'stream'],
    ['API Gateway', 'rectangle', 'arrow-right-left', 'service', 'api'],
    ['CloudFront', 'rectangle', 'globe', 'service', 'cdn'],
    ['Load Balancer', 'rectangle', 'split', 'service', 'elb alb nlb'],
    ['Route 53', 'rectangle', 'earth', 'service', 'dns'],
    ['Cognito', 'rectangle', 'fingerprint', 'service', 'auth identity'],
    ['Step Functions', 'rectangle', 'workflow', 'service', 'workflow orchestration'],
    ['CloudWatch', 'rectangle', 'activity', 'service', 'monitoring logs'],
    ['Redshift', 'cylinder', 'warehouse', 'datastore', 'warehouse'],
    ['Secrets Manager', 'rectangle', 'key', 'datastore', 'secrets'],
    ['SES', 'rectangle', 'mail', 'service', 'email'],
    ['Bedrock', 'rectangle', 'brain-circuit', 'service', 'ai llm model'],
  ],
  gcp: [
    ['Compute Engine', 'rectangle', 'server', 'service', 'vm instance'],
    ['Cloud Run', 'rectangle', 'container', 'service', 'container serverless'],
    ['Cloud Functions', 'rectangle', 'zap', 'service', 'function serverless'],
    ['GKE', 'rectangle', 'boxes', 'system', 'kubernetes cluster'],
    ['App Engine', 'rectangle', 'app-window', 'service', 'app'],
    ['Cloud Storage', 'rectangle', 'archive', 'datastore', 'gcs bucket object storage'],
    ['Cloud SQL', 'cylinder', 'database', 'datastore', 'postgres mysql database'],
    ['Firestore', 'cylinder', 'database', 'datastore', 'nosql database firebase'],
    ['Spanner', 'cylinder', 'database', 'datastore', 'database'],
    ['Bigtable', 'cylinder', 'database', 'datastore', 'database'],
    ['Memorystore', 'cylinder', 'memory-stick', 'datastore', 'redis cache'],
    ['BigQuery', 'cylinder', 'warehouse', 'datastore', 'warehouse analytics'],
    ['Pub/Sub', 'queue', 'radio', 'queue', 'pubsub topic stream'],
    ['Cloud Tasks', 'queue', 'list-ordered', 'queue', 'queue tasks'],
    ['Load Balancing', 'rectangle', 'split', 'service', 'load balancer'],
    ['Cloud CDN', 'rectangle', 'globe', 'service', 'cdn'],
    ['API Gateway', 'rectangle', 'arrow-right-left', 'service', 'api'],
    ['Cloud Scheduler', 'rectangle', 'calendar-clock', 'service', 'cron'],
    ['Vertex AI', 'rectangle', 'brain-circuit', 'service', 'ai ml gemini'],
    ['Secret Manager', 'rectangle', 'key', 'datastore', 'secrets'],
    ['Identity Platform', 'rectangle', 'fingerprint', 'service', 'auth identity'],
  ],
  azure: [
    ['Virtual Machines', 'rectangle', 'server', 'service', 'vm'],
    ['App Service', 'rectangle', 'app-window', 'service', 'web app'],
    ['Functions', 'rectangle', 'zap', 'service', 'function serverless'],
    ['AKS', 'rectangle', 'boxes', 'system', 'kubernetes cluster'],
    ['Container Apps', 'rectangle', 'container', 'service', 'container'],
    ['Blob Storage', 'rectangle', 'archive', 'datastore', 'blob object storage'],
    ['SQL Database', 'cylinder', 'database', 'datastore', 'sql server database'],
    ['Cosmos DB', 'cylinder', 'database', 'datastore', 'nosql database'],
    ['Cache for Redis', 'cylinder', 'memory-stick', 'datastore', 'redis cache'],
    ['Service Bus', 'queue', 'list-ordered', 'queue', 'queue'],
    ['Event Hubs', 'queue', 'radio', 'queue', 'stream events'],
    ['Event Grid', 'rectangle', 'share-2', 'queue', 'events'],
    ['API Management', 'rectangle', 'arrow-right-left', 'service', 'api gateway'],
    ['Front Door', 'rectangle', 'globe', 'service', 'cdn'],
    ['Application Gateway', 'rectangle', 'split', 'service', 'load balancer'],
    ['Entra ID', 'rectangle', 'fingerprint', 'service', 'active directory identity auth'],
    ['Key Vault', 'rectangle', 'key', 'datastore', 'secrets'],
    ['Monitor', 'rectangle', 'activity', 'service', 'monitoring'],
    ['OpenAI', 'rectangle', 'brain-circuit', 'service', 'ai llm'],
    ['Synapse', 'cylinder', 'warehouse', 'datastore', 'warehouse analytics'],
  ],
  kubernetes: [
    ['Cluster', 'rectangle', 'boxes', 'system', 'k8s'],
    ['Node', 'rectangle', 'server', 'service', 'machine'],
    ['Namespace', 'rectangle', 'folder', 'system', ''],
    ['Pod', 'rectangle', 'box', 'service', ''],
    ['Deployment', 'rectangle', 'layers', 'service', 'replicaset'],
    ['StatefulSet', 'rectangle', 'layers', 'service', ''],
    ['DaemonSet', 'rectangle', 'layers', 'service', ''],
    ['Service', 'rectangle', 'network', 'service', 'svc'],
    ['Ingress', 'rectangle', 'split', 'service', 'gateway'],
    ['ConfigMap', 'rectangle', 'file-text', 'datastore', 'config'],
    ['Secret', 'rectangle', 'key', 'datastore', 'secrets'],
    ['Persistent Volume', 'cylinder', 'hard-drive', 'datastore', 'pv pvc volume storage'],
    ['Job', 'rectangle', 'cog', 'service', ''],
    ['CronJob', 'rectangle', 'calendar-clock', 'service', 'cron'],
    ['Autoscaler', 'rectangle', 'gauge', 'service', 'hpa'],
  ],
};

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** Entries drawn as a pattern shape (by provider and name). */
const STENCIL_OF: Record<string, StencilId> = {
  'generic:Web app': 'web-client',
  'generic:Mobile app': 'mobile-client',
  'generic:Browser': 'web-client',
  'generic:User': 'person',
  'generic:Users': 'person',
  'generic:Cache': 'cache',
  'generic:Search index': 'search-index',
  'generic:Data warehouse': 'warehouse',
  'generic:Object storage': 'object-store',
  'generic:Topic': 'topic',
  'generic:Event stream': 'event-log',
  'generic:Function': 'function',
  'generic:Scheduler': 'scheduled-job',
  'generic:API gateway': 'gateway',
  'generic:CDN': 'external-system',
  'generic:Identity provider': 'external-system',
  'generic:Payments': 'external-system',
  'generic:Email': 'external-system',
  'generic:Notifications': 'external-system',
  'generic:Monitoring': 'external-system',
  'generic:Analytics': 'external-system',
  'generic:AI model': 'external-system',
  'aws:Lambda': 'function',
  'aws:S3': 'object-store',
  'aws:ElastiCache': 'cache',
  'aws:SNS': 'topic',
  'aws:EventBridge': 'message-bus',
  'aws:Kinesis': 'event-log',
  'aws:API Gateway': 'gateway',
  'aws:Redshift': 'warehouse',
  'gcp:Cloud Functions': 'function',
  'gcp:Cloud Storage': 'object-store',
  'gcp:Memorystore': 'cache',
  'gcp:BigQuery': 'warehouse',
  'gcp:Pub/Sub': 'topic',
  'gcp:API Gateway': 'gateway',
  'gcp:Cloud Scheduler': 'scheduled-job',
  'azure:Functions': 'function',
  'azure:Blob Storage': 'object-store',
  'azure:Cache for Redis': 'cache',
  'azure:Event Hubs': 'event-log',
  'azure:Event Grid': 'message-bus',
  'azure:API Management': 'gateway',
  'azure:Synapse': 'warehouse',
  'kubernetes:CronJob': 'scheduled-job',
};

export const CATALOG: CatalogEntry[] = (Object.keys(ROWS) as Provider[]).flatMap((provider) =>
  ROWS[provider].map(([name, shape, icon, kind, keywords]) => {
    const stencil = STENCIL_OF[`${provider}:${name}`];
    return {
      id: `${provider}-${slug(name)}`,
      provider,
      name,
      shape: stencil ? ('rectangle' as const) : shape,
      ...(stencil ? { stencil } : {}),
      icon,
      kind,
      keywords: (keywords ?? '').split(/\s+/).filter(Boolean),
    };
  }),
);

const normalize = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Entries matching a search, best first (all of them for an empty query). */
export function searchCatalog(query: string): CatalogEntry[] {
  const q = normalize(query);
  if (!q) return CATALOG;
  const words = q.split(' ');
  const scored: Array<{ entry: CatalogEntry; score: number }> = [];
  for (const entry of CATALOG) {
    const name = normalize(entry.name);
    const provider = normalize(PROVIDERS[entry.provider].label);
    const haystack = [name, provider, entry.provider, ...entry.keywords.map(normalize)];
    let score = 0;
    for (const word of words) {
      if (name === word || entry.keywords.includes(word)) score += 3;
      else if (haystack.some((h) => h.split(' ').some((part) => part.startsWith(word)))) score += 1;
      else {
        score = 0;
        break;
      }
    }
    if (name === q) score += 5;
    if (score > 0) scored.push({ entry, score });
  }
  return scored.sort((a, b) => b.score - a.score).map((s) => s.entry);
}

/** What a shape is a picture of already. */
const PICTURED: Partial<Record<LibraryShape, string>> = {
  cylinder: 'database',
  queue: 'list-ordered',
};

/**
 * How a catalog entry is drawn: its shape, its pattern, and its icon unless
 * the pattern already says it (a cache's bolt, a person's silhouette).
 */
export function entryLook(entry: CatalogEntry): {
  shape: LibraryShape;
  stencil?: StencilId;
  icon?: string;
} {
  // (A database drawn as one needs no picture of one on it, nor a queue)
  if (!entry.stencil) {
    const says = PICTURED[entry.shape] === entry.icon;
    return { shape: entry.shape, ...(says ? {} : { icon: entry.icon }) };
  }
  return {
    shape: 'rectangle',
    stencil: entry.stencil,
    ...(stencilById(entry.stencil)?.takesIcon ? { icon: entry.icon } : {}),
  };
}

/**
 * The entry for a technology or product name ("PostgreSQL", "redis",
 * "Stripe", "aws s3"), used to draw repo maps and proposals with the right
 * shape and icon. Generic entries win unless a provider is named.
 */
export function catalogFor(name: string): CatalogEntry | null {
  const q = normalize(name);
  if (!q) return null;
  const words = q.split(' ');
  const named = (Object.keys(PROVIDERS) as Provider[]).find(
    (p) => p !== 'generic' && (words.includes(p) || q.includes(normalize(PROVIDERS[p].label))),
  );
  const pool = CATALOG.filter((e) => (named ? e.provider === named : e.provider === 'generic'));
  // A technology it names ("kafka") says more than a word of its own ("topic")
  const byKeyword = (e: CatalogEntry) => words.some((w) => e.keywords.includes(w));
  const byName = (e: CatalogEntry) =>
    words.includes(normalize(e.name)) || q.includes(normalize(e.name));
  return (
    pool.find((e) => normalize(e.name) === q) ?? pool.find(byKeyword) ?? pool.find(byName) ?? null
  );
}

/** A resource found in code: what it's called, what kind it is, what it's on. */
export interface ResourceLike {
  name: string;
  /** 'datastore' | 'cache' | 'queue' | 'external' | … */
  kind: string;
  /** The technology it's on ("Kafka", "PostgreSQL") */
  technology?: string;
  /** What it is on that technology */
  detail?: 'database' | 'topic' | 'queue';
}

/**
 * The shape and icon a resource is drawn with, wherever it's drawn (a map from
 * code, a pull request's proposal): the library's entry for its technology (a
 * Kafka topic looks like Kafka), or its kind's.
 */
export function resourceLook(r: ResourceLike): {
  type: LibraryShape;
  stencil?: StencilId;
  icon?: string;
} {
  // Where messages that couldn't be handled go, whatever it's on
  if (r.kind === 'queue' && isDeadLetter(r.name))
    return { type: 'rectangle', stencil: 'dead-letter' };
  const entry = catalogFor(r.technology ?? r.name);
  if (entry) {
    const look = entryLook(entry);
    // A topic on a broker drawn as a queue (RabbitMQ, NATS) fans out all the same
    if (r.detail === 'topic' && look.shape === 'queue')
      return { type: 'rectangle', stencil: 'topic' };
    return {
      type: look.shape,
      ...(look.stencil ? { stencil: look.stencil } : {}),
      ...(look.icon ? { icon: look.icon } : {}),
    };
  }
  if (r.kind === 'datastore') return { type: 'cylinder' };
  if (r.kind === 'cache') return { type: 'rectangle', stencil: 'cache' };
  if (r.kind === 'queue') {
    return r.detail === 'topic' ? { type: 'rectangle', stencil: 'topic' } : { type: 'queue' };
  }
  if (r.kind === 'external') return { type: 'rectangle', stencil: 'external-system' };
  return { type: 'rectangle' };
}

/** "orders-dlq", "orders.DLQ", "dead_letter_orders", "OrdersDeadLetter". */
export function isDeadLetter(name: string): boolean {
  return (
    /(?:^|[^a-z0-9])(?:dlq|dead[-_. ]?letters?)(?:$|[^a-z0-9])/i.test(name) ||
    /DLQ|DeadLetter/.test(name)
  );
}
