/**
 * Pattern shapes: the notation programmers use for how systems talk.
 * Messaging after Enterprise Integration Patterns (channels, routers,
 * splitters...), the data stores, and the system notation (people, clients,
 * outside systems); and the general shapes any drawing needs
 * (`basicShapes.ts`). Each is drawn from the same geometry by the editor's
 * canvas, the SVG export and embeds: an outline (filled and stroked) and
 * details (stroked), in the shape's own coordinates, scaled to its size.
 * The drawings are MavisDraw's own.
 */
import type { OutlineId, StencilId } from '@mavisdraw/types';
import { SHAPES } from './basicShapes.js';
import { circle, clamp, ellipse, f, line, placed, poly, roundPoly, roundRect } from './paths.js';

export type { StencilId };
export { SHAPES };
export type StencilCategory = 'Messaging' | 'Data' | 'Systems' | 'Shapes';

/** What a pattern is, by colour: a glance tells a topic from a store from a client. */
export type PatternTone =
  'messaging' | 'data' | 'compute' | 'client' | 'external' | 'failure' | 'system' | 'note';

export interface StencilPaths {
  /** The outline: filled and stroked (subpaths allowed). */
  body: string;
  /** The rest of its outline, round nothing that's filled: stroked as the body is. */
  open?: string;
  /** Lines drawn over it: stroked only. */
  details: string[];
  /**
   * Faces filled a shade darker than the body, under its outline: a lid, an
   * end cap, a fold, a cube's side. They give the shape its volume.
   */
  shade?: string[];
  /**
   * Faces filled with the outline's own colour: the one strong mark that says
   * what the shape is from across the room (the tile behind a glyph, a
   * browser's bar, a person's head).
   */
  solid?: string[];
  /** Lines over the solid faces, in white (or ink, on a light colour). */
  glyph?: string[];
  /** …and how thick: they scale with the glyph, not with the outline. */
  glyphWidth?: number;
  /** Spots over the solid faces, filled in that same white. */
  spots?: string[];
}

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface StencilDefinition {
  id: StencilId;
  /** What it's called in the library, and a new one's label. */
  name: string;
  category: StencilCategory;
  /** What it means, in a sentence (shown where it's picked). */
  description: string;
  /** Size of a new one. */
  size: { width: number; height: number };
  /** Its colours when new (see `PATTERN_TONES`); none for a general shape, drawn like any box. */
  tone?: PatternTone;
  /** Other words for it (search). */
  keywords: string;
  paths: (w: number, h: number) => StencilPaths;
  /** What the drawing takes from the label area. */
  insets: (w: number, h: number) => Insets;
  /**
   * Whether an icon still says something on it (what kind of outside system);
   * the others say what they are by their shape and glyph.
   */
  takesIcon?: boolean;
  /** The icon it draws when none was picked for it. */
  icon?: string;
  /** Where its icon goes: a tile beside its label (else in its top right corner). */
  iconTile?: (w: number, h: number) => Tile;
  /**
   * Its silhouette, where it isn't just its outline: what arrows meet and
   * clicks hit (a topic's arrows fanning out are part of it).
   */
  outline?: (w: number, h: number) => string;
}

/** Anything drawn as a stencil: a pattern, or (in no category) a sticky note or an outline. */
export type StencilShape = Omit<StencilDefinition, 'category' | 'id'> & {
  id: StencilId | OutlineId;
};

// ── Glyph helpers ─────────────────────────────────────────────────────

/** The band across the top of a box (`depth` deep), its top corners rounded `r`. */
function topBand(w: number, depth: number, r: number): string {
  const rr = clamp(r, 0, Math.min(w / 2, depth));
  return `M 0 ${f(depth)} L 0 ${f(rr)} A ${f(rr)} ${f(rr)} 0 0 1 ${f(rr)} 0 L ${f(w - rr)} 0 A ${f(rr)} ${f(rr)} 0 0 1 ${f(w)} ${f(rr)} L ${f(w)} ${f(depth)} Z`;
}

/** The band across the bottom of a box from `y` down, its bottom corners rounded `r`. */
function bottomBand(w: number, h: number, y: number, r: number): string {
  const rr = clamp(r, 0, Math.min(w / 2, h - y));
  return `M 0 ${f(y)} L ${f(w)} ${f(y)} L ${f(w)} ${f(h - rr)} A ${f(rr)} ${f(rr)} 0 0 1 ${f(w - rr)} ${f(h)} L ${f(rr)} ${f(h)} A ${f(rr)} ${f(rr)} 0 0 1 0 ${f(h - rr)} Z`;
}

/** An open arrowhead at (x, y), pointing along (dx, dy). */
function head(x: number, y: number, dx: number, dy: number, size: number): string {
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const back = (side: number) => [
    x - ux * size + -uy * size * 0.6 * side,
    y - uy * size + ux * size * 0.6 * side,
  ];
  const [ax, ay] = back(1);
  const [bx, by] = back(-1);
  return `M ${f(ax)} ${f(ay)} L ${f(x)} ${f(y)} L ${f(bx)} ${f(by)}`;
}

const arrow = (x1: number, y1: number, x2: number, y2: number, size: number) =>
  `${line(x1, y1, x2, y2)} ${head(x2, y2, x2 - x1, y2 - y1, size)}`;

const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

/** A pipe on its side (a channel): its rounded ends' depth. */
const pipeEnd = (w: number, h: number) => clamp(Math.min(w * 0.12, h * 0.25), 2, 18);

function pipe(w: number, h: number) {
  const rx = pipeEnd(w, h);
  const ry = h / 2;
  return {
    rx,
    body: `M ${f(rx)} 0 L ${f(w - rx)} 0 A ${f(rx)} ${f(ry)} 0 0 1 ${f(w - rx)} ${f(h)} L ${f(rx)} ${f(h)} A ${f(rx)} ${f(ry)} 0 0 1 ${f(rx)} 0 Z`,
    rim: `M ${f(w - rx)} 0 A ${f(rx)} ${f(ry)} 0 0 0 ${f(w - rx)} ${f(h)}`,
    /** The end facing you */
    cap: ellipse(w - rx, ry, rx, ry),
  };
}

/** An envelope's flap: down to a rounded point and back up. */
function flap(w: number, d: number, k: number): string {
  const [dx, dy] = [w / 2 - k, d - k];
  const len = Math.hypot(dx, dy) || 1;
  const back = Math.min(8, len * 0.3);
  const [bx, by] = [(dx / len) * back, (dy / len) * back];
  // (The circle that leaves both sides `back` from the point)
  const r = back * (dx / dy);
  return `M ${f(k)} ${f(k)} L ${f(w / 2 - bx)} ${f(d - by)} A ${f(r)} ${f(r)} 0 0 0 ${f(w / 2 + bx)} ${f(d - by)} L ${f(w - k)} ${f(k)}`;
}

/** A cylinder standing up: its outline, and its lid (the face you see). */
function drum(w: number, h: number, ry: number) {
  return {
    body: `M 0 ${f(ry)} L 0 ${f(h - ry)} A ${f(w / 2)} ${f(ry)} 0 0 0 ${f(w)} ${f(h - ry)} L ${f(w)} ${f(ry)} A ${f(w / 2)} ${f(ry)} 0 0 0 0 ${f(ry)} Z`,
    lid: ellipse(w / 2, ry, w / 2, ry),
  };
}

/** A cylinder standing up (a store): its lid's depth. */
const lidDepth = (w: number, h: number) => clamp(Math.min(h * 0.12, w * 0.25), 2, 18);

/** Where a cache's bolt goes: on the drum's side, under its lid. */
function cacheTile(w: number, h: number) {
  const ry = lidDepth(w, h);
  const room = h - 3 * ry;
  const size = clamp(Math.min(room * 0.6, w * 0.22), 12, 40);
  const x = clamp(w * 0.07, 6, 14);
  // (As its label: between the lid and the rounded bottom)
  return { x, y: ry * 2 + (room - size) / 2, size, inset: x + size + 2 };
}

/** How far a message bus's taps reach out from it. */
const busTap = (h: number) => clamp(h * 0.2, 4, 16);

/** The gap between a warehouse's stacked disks. */
const warehouseBand = (h: number) => clamp(h * 0.1, 3, 14);

/** A square behind a glyph or an icon. */
export interface Tile {
  x: number;
  y: number;
  size: number;
}

/** How round a box's corners are. */
const boxCorner = (h: number) => Math.min(12, h * 0.2);

/**
 * The tile a glyph sits on, at a box's left, `cy` down it: a square with
 * soft corners, and how much of the box's left it takes.
 */
export function tileBox(w: number, h: number, cy = h / 2): Tile & { inset: number } {
  const size = clamp(Math.min(h * 0.5, w * 0.24), 16, 40);
  const x = clamp((h - size) / 2, 6, 14);
  return { x, y: cy - size / 2, size, inset: x + size + 2 };
}

/** A tile's outline. */
export const tilePath = (t: Tile) => roundRect(t.x, t.y, t.size, t.size, t.size * 0.28);

/** The glyph on a tile, drawn on a 24 by 24 grid: how much of the tile it fills. */
export const TILE_GLYPH = 0.62;

/** A glyph on its tile. */
function glyphOnTile(t: Tile, glyph: string[]) {
  const size = t.size * TILE_GLYPH;
  const pad = (t.size - size) / 2;
  return {
    solid: [tilePath(t)],
    glyph: glyph.map((d) => placed(d, t.x + pad, t.y + pad, size)),
    glyphWidth: (size / 24) * 2.1,
  };
}

/** A box with a glyph on a tile at its left (the processing patterns). */
function glyphShape(glyph: string[]): Pick<StencilDefinition, 'paths' | 'insets'> {
  return {
    paths: (w, h) => ({
      body: roundRect(0, 0, w, h, boxCorner(h)),
      details: [],
      ...glyphOnTile(tileBox(w, h), glyph),
    }),
    insets: (w, h) => ({ ...NO_INSETS, left: tileBox(w, h).inset }),
  };
}

/** The glyphs, on a 24 by 24 grid (M, L, A and Z only, as everything here). */
const GLYPHS = {
  // One way in, one of two ways out
  router: [
    'M 3 12 L 7 12 L 13 5.5 L 20 5.5',
    'M 17 2.5 L 20 5.5 L 17 8.5',
    'M 11 16.3 L 13 18.5 L 20 18.5',
    'M 17 15.5 L 20 18.5 L 17 21.5',
  ],
  splitter: [
    'M 3 12 L 21 12',
    'M 21 4.5 L 12.5 4.5 A 3.5 3.5 0 0 0 9 8 L 9 16 A 3.5 3.5 0 0 0 12.5 19.5 L 21 19.5',
  ],
  aggregator: [
    'M 3 4.5 L 9.5 4.5 A 3.5 3.5 0 0 1 13 8 L 13 16 A 3.5 3.5 0 0 1 9.5 19.5 L 3 19.5',
    'M 3 12 L 21 12',
    'M 17.5 8.5 L 21 12 L 17.5 15.5',
  ],
  // A square becomes a circle
  translator: [
    roundRect(2.5, 2.5, 8, 8, 1.8),
    circle(17.5, 17.5, 4),
    'M 14.5 6.5 L 15 6.5 A 2.5 2.5 0 0 1 17.5 9 L 17.5 10',
    'M 6.5 14 L 6.5 15 A 2.5 2.5 0 0 0 9 17.5 L 9.8 17.5',
  ],
  filter: ['M 3 4 L 21 4 L 14.2 12 L 14.2 18 L 9.8 20.5 L 9.8 12 Z'],
  // Through the one opening in a wall
  gateway: [
    'M 12 2.5 L 12 7',
    'M 12 17 L 12 21.5',
    'M 3 12 L 21 12',
    'M 17.5 8.5 L 21 12 L 17.5 15.5',
  ],
  clock: [circle(12, 12, 9), 'M 12 6.8 L 12 12 L 15.4 13.9'],
  search: [circle(10.5, 10.5, 6.8), 'M 15.6 15.6 L 20.8 20.8'],
  bolt: ['M 13.2 2.5 L 4.5 13.6 L 11.2 13.6 L 10.4 21.5 L 19.5 10 L 12.6 10 Z'],
  cross: ['M 6 6 L 18 18', 'M 18 6 L 6 18'],
};

// ── The shapes ─────────────────────────────────────────────────────────

export const STENCILS: StencilDefinition[] = [
  // Messaging
  {
    id: 'topic',
    name: 'Topic (pub-sub)',
    category: 'Messaging',
    description:
      'Publish-subscribe channel: every subscriber gets its own copy of each message (SNS, Pub/Sub, NATS subjects).',
    tone: 'messaging',
    size: { width: 210, height: 64 },
    keywords: 'topic publish subscribe pubsub pub-sub broadcast fan-out sns channel',
    paths: (w, h) => {
      const fan = clamp(w * 0.16, 14, 34);
      const p = pipe(w - fan, h);
      const x0 = w - fan;
      const dot = clamp(h * 0.06, 2.5, 4.5);
      const spread = Math.min(h * 0.34, fan);
      const ends = [-spread, 0, spread].map((dy) => [w - dot, h / 2 + dy] as const);
      return {
        body: p.body,
        // A copy to every subscriber
        shade: [p.cap],
        solid: ends.map(([x, y]) => circle(x, y, dot)),
        details: ends.map(([x, y]) => line(x0, h / 2, x, y)),
      };
    },
    outline: (w, h) => {
      const fan = clamp(w * 0.16, 14, 34);
      const spread = Math.min(h * 0.34, fan);
      return `${pipe(w - fan, h).body} ${poly(
        [
          [w - fan - pipeEnd(w - fan, h), h / 2 - spread],
          [w, h / 2 - spread],
          [w, h / 2 + spread],
          [w - fan - pipeEnd(w - fan, h), h / 2 + spread],
        ],
        true,
      )}`;
    },
    insets: (w, h) => {
      const fan = clamp(w * 0.16, 14, 34);
      const rx = pipeEnd(w - fan, h);
      return { ...NO_INSETS, left: rx, right: fan + rx * 2 };
    },
  },
  {
    id: 'event-log',
    name: 'Event stream',
    category: 'Messaging',
    description:
      'An ordered, retained log of events that each consumer reads at its own pace (Kafka, Kinesis, Event Hubs).',
    tone: 'messaging',
    size: { width: 190, height: 84 },
    keywords: 'event stream log kafka kinesis pulsar redpanda partition append',
    paths: (w, h) => {
      const band = clamp(h * 0.3, 12, 26);
      const side = clamp(band * 0.4, 5, 10);
      const high = band - side * 0.6;
      const y = h - high - side;
      const n = clamp(Math.round(w / 26), 4, 12);
      const gap = clamp(high * 0.2, 2, 4);
      const wide = (w - side * 2 - gap * (n - 1)) / n;
      const cells = Array.from({ length: n }, (_, i) =>
        roundRect(side + i * (wide + gap), y, wide, high, Math.min(4, high * 0.25)),
      );
      return {
        body: roundRect(0, 0, w, h, boxCorner(h)),
        // The records so far, and where the next one goes
        solid: cells.slice(0, -1),
        details: [cells[n - 1]],
      };
    },
    insets: (_w, h) => ({ ...NO_INSETS, bottom: clamp(h * 0.3, 12, 26) }),
  },
  {
    id: 'dead-letter',
    name: 'Dead-letter queue',
    category: 'Messaging',
    description:
      'Dead-letter channel: where messages go when they can’t be delivered or processed, to be looked at later.',
    tone: 'failure',
    size: { width: 230, height: 72 },
    keywords: 'dead letter dlq poison failed retry parking',
    paths: (w, h) => {
      const p = pipe(w, h);
      const r = clamp(h * 0.16, 6, 11);
      const cx = p.rx + r + 6;
      const g = r * 1.25;
      return {
        body: p.body,
        shade: [p.cap],
        solid: [circle(cx, h / 2, r)],
        glyph: GLYPHS.cross.map((d) => placed(d, cx - g / 2, h / 2 - g / 2, g)),
        glyphWidth: r * 0.2,
        details: [],
      };
    },
    insets: (w, h) => {
      const rx = pipeEnd(w, h);
      return { ...NO_INSETS, left: rx + clamp(h * 0.16, 6, 11) * 2 + 10, right: rx * 2 };
    },
  },
  {
    id: 'message',
    name: 'Message',
    category: 'Messaging',
    description: 'A message, command or event, as it travels between services.',
    tone: 'messaging',
    size: { width: 130, height: 76 },
    keywords: 'message event command envelope payload',
    paths: (w, h) => {
      const d = clamp(h * 0.36, 8, 28);
      const r = Math.min(10, h * 0.14);
      // The flap, from corner to corner, its point rounded
      const k = r * 0.3;
      const point = roundPoly(
        [
          [k, k],
          [w - k, k],
          [w / 2, d + 4],
        ],
        8,
      );
      return { body: roundRect(0, 0, w, h, r), shade: [point], details: [flap(w, d + 4, k)] };
    },
    insets: (_w, h) => ({ ...NO_INSETS, top: clamp(h * 0.36, 8, 28) }),
  },
  {
    id: 'message-bus',
    name: 'Message bus',
    category: 'Messaging',
    description:
      'A shared backbone services publish to and subscribe from, so they needn’t know each other (event bus, ESB).',
    tone: 'messaging',
    size: { width: 260, height: 76 },
    keywords: 'message bus event bus esb eventbridge event grid backbone',
    paths: (w, h) => {
      const top = busTap(h);
      const bh = h - top * 2;
      const dot = Math.min(4, top * 0.3);
      const above = [0.2, 0.5, 0.8].map((k) => w * k);
      const below = [0.35, 0.65].map((k) => w * k);
      return {
        body: roundRect(0, top, w, bh, Math.min(bh / 2, 14)),
        // What's plugged into it
        solid: [
          ...above.map((x) => circle(x, dot, dot)),
          ...below.map((x) => circle(x, h - dot, dot)),
        ],
        details: [
          ...above.map((x) => line(x, dot, x, top)),
          ...below.map((x) => line(x, h - dot, x, top + bh)),
        ],
      };
    },
    insets: (_w, h) => ({ top: busTap(h), bottom: busTap(h), left: 6, right: 6 }),
  },
  {
    id: 'router',
    name: 'Router',
    category: 'Messaging',
    description:
      'Content-based router: sends each message to one of several destinations, by what it contains.',
    tone: 'messaging',
    size: { width: 190, height: 70 },
    keywords: 'router content-based routing switch dispatch',
    ...glyphShape(GLYPHS.router),
  },
  {
    id: 'splitter',
    name: 'Splitter',
    category: 'Messaging',
    description:
      'Breaks one message into several, one per item, for each to be handled on its own.',
    tone: 'messaging',
    size: { width: 190, height: 70 },
    keywords: 'splitter split fan-out batch items',
    ...glyphShape(GLYPHS.splitter),
  },
  {
    id: 'aggregator',
    name: 'Aggregator',
    category: 'Messaging',
    description: 'Collects related messages and combines them into one.',
    tone: 'messaging',
    size: { width: 190, height: 70 },
    keywords: 'aggregator aggregate combine join collect batch',
    ...glyphShape(GLYPHS.aggregator),
  },
  {
    id: 'translator',
    name: 'Translator',
    category: 'Messaging',
    description: 'Message translator: converts a message from one format or schema to another.',
    tone: 'messaging',
    size: { width: 190, height: 70 },
    keywords: 'translator transformer transform convert mapper adapter schema',
    ...glyphShape(GLYPHS.translator),
  },
  {
    id: 'filter',
    name: 'Filter',
    category: 'Messaging',
    description: 'Message filter: lets only the messages that match through, and drops the rest.',
    tone: 'messaging',
    size: { width: 190, height: 70 },
    keywords: 'filter predicate drop select',
    ...glyphShape(GLYPHS.filter),
  },
  {
    id: 'gateway',
    name: 'Gateway',
    category: 'Messaging',
    description:
      'One entry point in front of other services: an API gateway, or a messaging gateway.',
    tone: 'compute',
    size: { width: 190, height: 70 },
    keywords: 'gateway api gateway ingress edge proxy entry',
    ...glyphShape(GLYPHS.gateway),
  },

  // Data
  {
    id: 'cache',
    name: 'Cache',
    category: 'Data',
    description:
      'Fast, short-lived copies of data in memory, in front of a slower store (Redis, Memcached).',
    tone: 'data',
    size: { width: 160, height: 96 },
    keywords: 'cache redis memcached valkey in-memory',
    paths: (w, h) => {
      const d = drum(w, h, lidDepth(w, h));
      const tile = cacheTile(w, h);
      return {
        body: d.body,
        details: [],
        ...glyphOnTile(tile, GLYPHS.bolt),
        shade: [d.lid],
      };
    },
    insets: (w, h) => {
      const ry = lidDepth(w, h);
      return { top: ry * 2, bottom: ry, left: cacheTile(w, h).inset, right: 0 };
    },
  },
  {
    id: 'object-store',
    name: 'Object storage',
    category: 'Data',
    description: 'Files and blobs, kept by key in buckets (S3, Cloud Storage, Blob Storage).',
    tone: 'data',
    size: { width: 160, height: 110 },
    keywords: 'object storage bucket blob s3 gcs files',
    paths: (w, h) => {
      const ry = lidDepth(w, h);
      const t = w * 0.1;
      return {
        body: `M 0 ${f(ry)} L ${f(t)} ${f(h - ry)} A ${f(w / 2 - t)} ${f(ry)} 0 0 0 ${f(w - t)} ${f(h - ry)} L ${f(w)} ${f(ry)} A ${f(w / 2)} ${f(ry)} 0 0 0 0 ${f(ry)} Z`,
        // Looking into the bucket
        shade: [ellipse(w / 2, ry, w / 2, ry)],
        details: [],
      };
    },
    insets: (w, h) => {
      const ry = lidDepth(w, h);
      return { top: ry * 2, bottom: ry, left: w * 0.1, right: w * 0.1 };
    },
  },
  {
    id: 'search-index',
    name: 'Search index',
    category: 'Data',
    description: 'Documents indexed for full-text and faceted search (Elasticsearch, OpenSearch).',
    tone: 'data',
    size: { width: 160, height: 84 },
    keywords: 'search index elasticsearch opensearch solr meilisearch typesense full-text',
    paths: (w, h) => {
      const fold = clamp(Math.min(w, h) * 0.22, 8, 18);
      const r = boxCorner(h) * 0.8;
      const c = (x: number, y: number) => `A ${f(r)} ${f(r)} 0 0 1 ${f(x)} ${f(y)}`;
      return {
        // A page with its corner turned down
        body: `M ${f(r)} 0 L ${f(w - fold)} 0 L ${f(w)} ${f(fold)} L ${f(w)} ${f(h - r)} ${c(w - r, h)} L ${f(r)} ${f(h)} ${c(0, h - r)} L 0 ${f(r)} ${c(r, 0)} Z`,
        shade: [
          poly(
            [
              [w - fold, 0],
              [w - fold, fold],
              [w, fold],
            ],
            true,
          ),
        ],
        details: [
          poly([
            [w - fold, 0],
            [w - fold, fold],
            [w, fold],
          ]),
        ],
        ...glyphOnTile(tileBox(w, h), GLYPHS.search),
      };
    },
    insets: (w, h) => ({ ...NO_INSETS, left: tileBox(w, h).inset, right: 4 }),
  },
  {
    id: 'warehouse',
    name: 'Data warehouse',
    category: 'Data',
    description:
      'Data gathered from many sources for analytics and reporting (Snowflake, BigQuery, Redshift).',
    tone: 'data',
    size: { width: 180, height: 130 },
    keywords: 'data warehouse lake lakehouse analytics snowflake bigquery redshift databricks olap',
    paths: (w, h) => {
      const ry = lidDepth(w, h);
      const gap = warehouseBand(h);
      const disk = (y: number) => `M 0 ${f(y)} A ${f(w / 2)} ${f(ry)} 0 0 0 ${f(w)} ${f(y)}`;
      const d = drum(w, h, ry);
      return {
        body: d.body,
        shade: [d.lid],
        details: [disk(ry + gap), disk(ry + gap * 2)],
      };
    },
    insets: (w, h) => {
      const ry = lidDepth(w, h);
      return { top: ry * 2 + warehouseBand(h) * 2, bottom: ry, left: 0, right: 0 };
    },
  },

  // Systems
  {
    id: 'external-system',
    name: 'External system',
    category: 'Systems',
    description:
      'A system outside yours that yours depends on: a SaaS API, a partner, another company.',
    takesIcon: true,
    icon: 'globe',
    iconTile: tileBox,
    tone: 'external',
    size: { width: 170, height: 80 },
    keywords: 'external system saas third-party partner api vendor',
    paths: (w, h) => ({ body: roundRect(0, 0, w, h, boxCorner(h)), details: [] }),
    insets: () => ({ top: 4, right: 4, bottom: 4, left: 4 }),
  },
  {
    id: 'person',
    name: 'Person',
    category: 'Systems',
    description: 'Someone who uses the system: a customer, an operator, an admin.',
    tone: 'client',
    size: { width: 110, height: 120 },
    keywords: 'person user actor customer human operator admin',
    paths: (w, h) => {
      const r = clamp(Math.min(w * 0.17, h * 0.17), 6, 24);
      const top = r * 2 + 4;
      // Shoulders: round at the top, square at the foot
      const s = Math.min(w * 0.3, (h - top) * 0.55);
      const b = Math.min(12, (h - top) * 0.2);
      const c = (k: number, x: number, y: number) => `A ${f(k)} ${f(k)} 0 0 1 ${f(x)} ${f(y)}`;
      const head = circle(w / 2, r + 1, r);
      return {
        body: `${head} M ${f(s)} ${f(top)} L ${f(w - s)} ${f(top)} ${c(s, w, top + s)} L ${f(w)} ${f(h - b)} ${c(b, w - b, h)} L ${f(b)} ${f(h)} ${c(b, 0, h - b)} L 0 ${f(top + s)} ${c(s, s, top)} Z`,
        solid: [head],
        details: [],
      };
    },
    insets: (w, h) => ({
      ...NO_INSETS,
      top: clamp(Math.min(w * 0.17, h * 0.17), 6, 24) * 2 + 4,
    }),
  },
  {
    id: 'web-client',
    name: 'Web app',
    category: 'Systems',
    description: 'An app running in the browser (a single-page app, a website).',
    tone: 'client',
    size: { width: 170, height: 110 },
    keywords: 'web app browser frontend spa website react vue angular client',
    paths: (w, h) => {
      const bar = clamp(h * 0.18, 10, 18);
      const dot = bar * 0.14;
      const r = Math.min(12, h * 0.12);
      const at = [0.7, 1.2, 1.7].map((k) => bar * k);
      return {
        body: roundRect(0, 0, w, h, r),
        solid: [topBand(w, bar, r)],
        // Its buttons and its address
        spots: [
          ...at.map((x) => circle(x, bar / 2, dot)),
          ...(w > bar * 5
            ? [roundRect(bar * 2.4, bar * 0.3, w - bar * 3, bar * 0.4, bar * 0.2)]
            : []),
        ],
        details: [],
      };
    },
    insets: (_w, h) => ({ ...NO_INSETS, top: clamp(h * 0.18, 10, 18) }),
  },
  {
    id: 'mobile-client',
    name: 'Mobile app',
    category: 'Systems',
    description: 'An app on a phone or tablet (iOS, Android).',
    tone: 'client',
    size: { width: 96, height: 160 },
    keywords: 'mobile app ios android phone tablet react-native flutter client',
    paths: (w, h) => {
      const thick = clamp(h * 0.03, 2.5, 5);
      return {
        body: roundRect(0, 0, w, h, Math.min(w * 0.2, 20)),
        // Its camera, and the bar to swipe home
        solid: [
          roundRect(w * 0.36, h * 0.035, w * 0.28, thick * 1.3, thick),
          roundRect(w * 0.33, h * 0.965 - thick * 0.8, w * 0.34, thick * 0.8, thick),
        ],
        details: [],
      };
    },
    insets: (_w, h) => ({ top: h * 0.09, bottom: h * 0.09, left: 4, right: 4 }),
  },
  {
    id: 'function',
    name: 'Function',
    category: 'Systems',
    description: 'Code that runs on demand, per request or event (Lambda, Cloud Functions).',
    icon: 'lambda',
    // Clear of the slanted side
    iconTile: (w, h) => {
      const size = clamp(Math.min(h * 0.44, w * 0.2), 14, 36);
      const k = Math.min(h * 0.3, w * 0.15);
      return { x: k * (size / h) + clamp(h * 0.1, 4, 8), y: (h - size) / 2, size };
    },
    tone: 'compute',
    size: { width: 180, height: 70 },
    keywords: 'function serverless lambda faas cloud functions handler',
    paths: (w, h) => {
      const k = Math.min(h * 0.3, w * 0.15);
      return {
        body: roundPoly(
          [
            [k, 0],
            [w - k, 0],
            [w, h / 2],
            [w - k, h],
            [k, h],
            [0, h / 2],
          ],
          Math.min(10, h * 0.14),
        ),
        details: [],
      };
    },
    insets: (w, h) => {
      const k = Math.min(h * 0.3, w * 0.15);
      return { ...NO_INSETS, left: k * 0.8, right: k * 0.8 };
    },
  },
  {
    id: 'scheduled-job',
    name: 'Scheduled job',
    category: 'Systems',
    description: 'Work that runs on a schedule (cron jobs, nightly batches).',
    tone: 'compute',
    size: { width: 190, height: 70 },
    keywords: 'scheduled job cron batch nightly timer periodic',
    ...glyphShape(GLYPHS.clock),
  },
];

/**
 * Each tone's colours: the outline from the style panel's swatches, the fill
 * a light tint of it (dark mode turns both into dark tints of the same hue).
 */
export const PATTERN_TONES: Record<PatternTone, { strokeColor: string; backgroundColor: string }> =
  {
    messaging: { strokeColor: '#f08c00', backgroundColor: '#fff4e6' },
    data: { strokeColor: '#1971c2', backgroundColor: '#e7f5ff' },
    compute: { strokeColor: '#2f9e44', backgroundColor: '#ebfbee' },
    client: { strokeColor: '#7048e8', backgroundColor: '#f3f0ff' },
    external: { strokeColor: '#868e96', backgroundColor: '#f8f9fa' },
    failure: { strokeColor: '#e03131', backgroundColor: '#fff5f5' },
    system: { strokeColor: '#0c8599', backgroundColor: '#f3fbfc' },
    note: { strokeColor: '#1e1e1e', backgroundColor: '#ffec99' },
  };

/** What each kind of component is, by colour, when it has no pattern of its own. */
const KIND_TONE: Partial<Record<string, PatternTone>> = {
  service: 'compute',
  datastore: 'data',
  queue: 'messaging',
  external: 'external',
  person: 'client',
};

/** …and the shapes that say what they are by themselves. */
const TYPE_TONE: Partial<Record<string, PatternTone>> = {
  cylinder: 'data',
  queue: 'messaging',
  portal: 'system',
};

/**
 * How wide a new shape's outline is when it's coloured by what it is: finer
 * than plain ink's (2), as its fill already sets it off from the page.
 */
export const TONE_OUTLINE = 1.5;

/**
 * The colours a new shape gets: its pattern's tone, else a database's (data),
 * a queue's (messaging) or a nested system's, else its kind's (a catalog entry's: a service is
 * compute). Null for a plain shape.
 */
export function patternColors(look: {
  stencil?: string | null;
  type?: string;
  kind?: string;
}): { strokeColor: string; backgroundColor: string } | null {
  const tone =
    stencilById(look.stencil)?.tone ??
    TYPE_TONE[look.type ?? ''] ??
    (look.kind ? KIND_TONE[look.kind] : undefined);
  return tone ? PATTERN_TONES[tone] : null;
}

/** Whether a shape wears one of the tones (so picking another pattern may recolour it). */
export function hasPatternTone(el: { strokeColor: string; backgroundColor: string }): boolean {
  return Object.entries(PATTERN_TONES).some(
    ([tone, t]) =>
      // A note's paper is a swatch anyone can pick for a shape
      tone !== 'note' &&
      t.strokeColor === el.strokeColor.toLowerCase() &&
      t.backgroundColor === el.backgroundColor.toLowerCase(),
  );
}

/** How much of a sticky note's corner is folded over. */
const noteFold = (w: number, h: number) => clamp(Math.min(w, h) * 0.12, 6, 28);

/**
 * A sticky note: a square of paper with a folded corner. Drawn like a
 * pattern, but not one of them (`STENCILS`): it says something about the
 * diagram rather than being a part of what's drawn.
 */
export const STICKY_NOTE: StencilShape = {
  id: 'sticky-note',
  name: 'Sticky note',
  description: 'Words beside the diagram: an idea, a question, a decision.',
  tone: 'note',
  size: { width: 160, height: 160 },
  keywords: 'sticky note post-it postit comment idea',
  paths: (w, h) => {
    const c = noteFold(w, h);
    return {
      body: poly(
        [
          [0, 0],
          [w, 0],
          [w, h - c],
          [w - c, h],
          [0, h],
        ],
        true,
      ),
      details: [],
      shade: [
        poly(
          [
            [w, h - c],
            [w - c, h - c],
            [w - c, h],
          ],
          true,
        ),
      ],
    };
  },
  insets: () => NO_INSETS,
};

/** Is this shape a sticky note (a box drawn as one)? */
export const isStickyNote = (el: { type: string; stencil?: string | null }): boolean =>
  el.type === 'rectangle' && el.stencil === 'sticky-note';

const BY_ID = new Map<string, StencilShape>(
  [...STENCILS, ...SHAPES, STICKY_NOTE].map((s) => [s.id, s]),
);

/** Is this one of the general shapes (a hexagon, an outline…), which mean nothing by themselves? */
export const isGeneralShape = (id: unknown): boolean =>
  SHAPES.some((s) => s.id === id) || (typeof id === 'string' && id.startsWith(OUTLINE));

/** The most corners an outline of its own has; more than any shape a hand would draw. */
const MAX_CORNERS = 200;
const OUTLINE = 'outline:';

/** The id of a shape drawn from its corners, 0–1 across its box, joined by straight sides. */
export function outlineOfCorners(corners: ReadonlyArray<readonly [number, number]>): OutlineId {
  const n = (v: number) => String(Math.round(v * 10_000) / 10_000);
  const said = corners.map(([x, y]) => `${n(x)},${n(y)}`);
  // (A corner twice is one, and the last is joined to the first anyway)
  const own = said.filter((corner, i) => i === 0 || corner !== said[i - 1]);
  if (own.length > 1 && own[own.length - 1] === own[0]) own.pop();
  return `${OUTLINE}${own.slice(0, MAX_CORNERS).join(' ')}`;
}

const outlines = new Map<string, StencilShape | null>();

/** The corners an outline's id says, checked: it may come from a file. */
function cornersIn(id: string): Polygon | null {
  if (id.length > MAX_CORNERS * 16) return null;
  const corners = id
    .slice(OUTLINE.length)
    .split(' ')
    .map((corner) => corner.split(',').map(Number) as [number, number]);
  const fine = corners.every(
    (corner) => corner.length === 2 && corner.every((v) => v >= -0.001 && v <= 1.001),
  );
  return fine && corners.length >= 3 && corners.length <= MAX_CORNERS ? corners : null;
}

function ownOutline(id: string): StencilShape | null {
  let shape = outlines.get(id);
  if (shape === undefined) {
    const corners = cornersIn(id);
    shape = corners && {
      id: id as OutlineId,
      name: 'Shape',
      description: 'A shape from another tool.',
      size: { width: 160, height: 80 },
      keywords: '',
      paths: (w, h) => ({
        body: poly(
          corners.map(([x, y]): [number, number] => [x * w, y * h]),
          true,
        ),
        details: [],
      }),
      insets: () => NO_INSETS,
      takesIcon: true,
    };
    if (outlines.size > 500) outlines.clear();
    outlines.set(id, shape);
  }
  return shape;
}

/** A stencil by id, or an outline's (null for anything else, from a file or an older version). */
export function stencilById(id: unknown): StencilShape | null {
  if (typeof id !== 'string') return null;
  return BY_ID.get(id) ?? (id.startsWith(OUTLINE) ? ownOutline(id) : null);
}

// ── Silhouettes: where arrows meet a pattern, and what a click hits ────

export type Polygon = Array<[number, number]>;

/**
 * A path as polygons (one per subpath), arcs flattened. Reads the paths the
 * helpers above write: M, L, A (unrotated) and Z.
 */
export function pathPolygons(d: string, stepsPerArc = 10): Polygon[] {
  const t = d.trim().split(/\s+/);
  const out: Polygon[] = [];
  let poly: Polygon = [];
  let x = 0;
  let y = 0;
  for (let i = 0; i < t.length;) {
    const cmd = t[i++];
    if (cmd === 'M') {
      if (poly.length > 1) out.push(poly);
      x = Number(t[i++]);
      y = Number(t[i++]);
      poly = [[x, y]];
    } else if (cmd === 'L') {
      x = Number(t[i++]);
      y = Number(t[i++]);
      poly.push([x, y]);
    } else if (cmd === 'A') {
      const rx = Math.abs(Number(t[i++]));
      const ry = Math.abs(Number(t[i++]));
      i++; // rotation: always 0 here
      const large = t[i++] === '1';
      const sweep = t[i++] === '1';
      const x2 = Number(t[i++]);
      const y2 = Number(t[i++]);
      poly.push(...arcPoints(x, y, rx, ry, large, sweep, x2, y2, stepsPerArc));
      x = x2;
      y = y2;
    } else if (cmd === 'Z') {
      continue;
    } else {
      throw new Error(`Unexpected path command "${cmd}"`);
    }
  }
  if (poly.length > 1) out.push(poly);
  return out;
}

/** The points along an SVG arc (endpoint form, no rotation), its end included. */
function arcPoints(
  x1: number,
  y1: number,
  rx: number,
  ry: number,
  large: boolean,
  sweep: boolean,
  x2: number,
  y2: number,
  steps: number,
): Polygon {
  if (rx === 0 || ry === 0 || (x1 === x2 && y1 === y2)) return [[x2, y2]];
  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const lambda = (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry);
  if (lambda > 1) {
    rx *= Math.sqrt(lambda);
    ry *= Math.sqrt(lambda);
  }
  const num = rx * rx * ry * ry - rx * rx * dy * dy - ry * ry * dx * dx;
  const den = rx * rx * dy * dy + ry * ry * dx * dx;
  const coef = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num / den));
  const cxp = (coef * rx * dy) / ry;
  const cyp = (-coef * ry * dx) / rx;
  const cx = cxp + (x1 + x2) / 2;
  const cy = cyp + (y1 + y2) / 2;
  const angle = (ux: number, uy: number, vx: number, vy: number) =>
    Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const start = angle(1, 0, (dx - cxp) / rx, (dy - cyp) / ry);
  let delta = angle((dx - cxp) / rx, (dy - cyp) / ry, (-dx - cxp) / rx, (-dy - cyp) / ry);
  if (!sweep && delta > 0) delta -= 2 * Math.PI;
  if (sweep && delta < 0) delta += 2 * Math.PI;
  const n = Math.max(2, Math.ceil((steps * Math.abs(delta)) / Math.PI));
  const pts: Polygon = [];
  for (let k = 1; k <= n; k++) {
    const a = start + (delta * k) / n;
    pts.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]);
  }
  pts[pts.length - 1] = [x2, y2];
  return pts;
}

const silhouettes = new Map<string, Polygon[]>();

/** A pattern's silhouette at a size, as polygons (null for anything that isn't one). */
export function stencilOutline(id: unknown, w: number, h: number): Polygon[] | null {
  const def = stencilById(id);
  if (!def || !(w > 0) || !(h > 0)) return null;
  const key = `${def.id}:${w}:${h}`;
  let polys = silhouettes.get(key);
  if (!polys) {
    polys = pathPolygons(def.outline?.(w, h) ?? def.paths(w, h).body);
    if (silhouettes.size > 500) silhouettes.clear();
    silhouettes.set(key, polys);
  }
  return polys;
}

/**
 * Where a ray from (cx, cy) through (tx, ty) leaves the silhouette: the
 * outermost crossing (so an arrow to a person meets the head, not the gap
 * beside it). Null if it doesn't cross.
 */
export function outlineExit(
  polys: Polygon[],
  cx: number,
  cy: number,
  tx: number,
  ty: number,
): [number, number] | null {
  const dx = tx - cx;
  const dy = ty - cy;
  if (dx === 0 && dy === 0) return null;
  let best = -1;
  for (const poly of polys) {
    for (let i = 0; i < poly.length; i++) {
      const [ax, ay] = poly[i];
      const [bx, by] = poly[(i + 1) % poly.length];
      const ex = bx - ax;
      const ey = by - ay;
      const den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((ax - cx) * ey - (ay - cy) * ex) / den;
      const u = ((ax - cx) * dy - (ay - cy) * dx) / den;
      if (t > 0 && u >= 0 && u <= 1 && t > best) best = t;
    }
  }
  return best > 0 ? [cx + dx * best, cy + dy * best] : null;
}

/** Inside the silhouette, or within `tolerance` of its outline. */
export function pointInOutline(polys: Polygon[], x: number, y: number, tolerance = 0): boolean {
  for (const poly of polys) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i];
      const [xj, yj] = poly[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    if (inside) return true;
  }
  if (tolerance <= 0) return false;
  for (const poly of polys) {
    for (let i = 0; i < poly.length; i++) {
      const [ax, ay] = poly[i];
      const [bx, by] = poly[(i + 1) % poly.length];
      const ex = bx - ax;
      const ey = by - ay;
      const len2 = ex * ex + ey * ey || 1;
      const u = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / len2));
      if (Math.hypot(x - (ax + u * ex), y - (ay + u * ey)) <= tolerance) return true;
    }
  }
  return false;
}

/** What a stencil's drawing takes from a box's label area. */
export function stencilInsets(id: unknown, w: number, h: number): Insets {
  return stencilById(id)?.insets(Math.abs(w), Math.abs(h)) ?? NO_INSETS;
}

/** Patterns whose name, description or keywords match (all of them for nothing). */
export const searchStencils = (query: string) => matching(STENCILS, query);

/** The general shapes a search finds. */
export const searchShapes = (query: string) => matching(SHAPES, query);

function matching(all: StencilDefinition[], query: string): StencilDefinition[] {
  const q = query.trim().toLowerCase();
  if (!q) return all;
  return all.filter((s) => `${s.name} ${s.keywords} ${s.description}`.toLowerCase().includes(q));
}
