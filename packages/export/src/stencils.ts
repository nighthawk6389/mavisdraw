/**
 * Pattern shapes: the notation programmers use for how systems talk.
 * Messaging after Enterprise Integration Patterns (channels, routers,
 * splitters...), the data stores, and the system notation (people, clients,
 * outside systems). Each is drawn from the same geometry by the editor's
 * canvas, the SVG export and embeds: an outline (filled and stroked) and
 * details (stroked), in the shape's own coordinates, scaled to its size.
 * The drawings are MavisDraw's own.
 */
import type { StencilId } from '@mavisdraw/types';

export type { StencilId };
export type StencilCategory = 'Messaging' | 'Data' | 'Systems';

/** What a pattern is, by colour: a glance tells a topic from a store from a client. */
export type PatternTone =
  | 'messaging'
  | 'data'
  | 'compute'
  | 'client'
  | 'external'
  | 'failure'
  | 'note';

export interface StencilPaths {
  /** The outline: filled and stroked (subpaths allowed). */
  body: string;
  /** Lines drawn over it: stroked only. */
  details: string[];
  /**
   * Faces filled a shade darker than the body, under its outline: a lid, an
   * end cap, a title bar, the chip behind a glyph. They give the shape its
   * volume.
   */
  shade?: string[];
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
  /** Its colours when new (see `PATTERN_TONES`). */
  tone: PatternTone;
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
  /**
   * Its silhouette, where it isn't just its outline: what arrows meet and
   * clicks hit (a topic's arrows fanning out are part of it).
   */
  outline?: (w: number, h: number) => string;
}

/** Anything drawn as a stencil: a pattern, or a sticky note (which is in no category). */
export type StencilShape = Omit<StencilDefinition, 'category'>;

// ── Path helpers ──────────────────────────────────────────────────────

const f = (n: number) => String(Math.round(n * 100) / 100);
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const line = (x1: number, y1: number, x2: number, y2: number) =>
  `M ${f(x1)} ${f(y1)} L ${f(x2)} ${f(y2)}`;
const poly = (pts: Array<[number, number]>, close = false) =>
  pts.map(([x, y], i) => `${i ? 'L' : 'M'} ${f(x)} ${f(y)}`).join(' ') + (close ? ' Z' : '');

function roundRect(x: number, y: number, w: number, h: number, r: number): string {
  const rr = clamp(r, 0, Math.min(w, h) / 2);
  if (rr === 0)
    return poly(
      [
        [x, y],
        [x + w, y],
        [x + w, y + h],
        [x, y + h],
      ],
      true,
    );
  return [
    `M ${f(x + rr)} ${f(y)}`,
    `L ${f(x + w - rr)} ${f(y)}`,
    `A ${f(rr)} ${f(rr)} 0 0 1 ${f(x + w)} ${f(y + rr)}`,
    `L ${f(x + w)} ${f(y + h - rr)}`,
    `A ${f(rr)} ${f(rr)} 0 0 1 ${f(x + w - rr)} ${f(y + h)}`,
    `L ${f(x + rr)} ${f(y + h)}`,
    `A ${f(rr)} ${f(rr)} 0 0 1 ${f(x)} ${f(y + h - rr)}`,
    `L ${f(x)} ${f(y + rr)}`,
    `A ${f(rr)} ${f(rr)} 0 0 1 ${f(x + rr)} ${f(y)} Z`,
  ].join(' ');
}

const ellipse = (cx: number, cy: number, rx: number, ry: number) =>
  `M ${f(cx - rx)} ${f(cy)} A ${f(rx)} ${f(ry)} 0 1 0 ${f(cx + rx)} ${f(cy)} A ${f(rx)} ${f(ry)} 0 1 0 ${f(cx - rx)} ${f(cy)} Z`;
const circle = (cx: number, cy: number, r: number) => ellipse(cx, cy, r, r);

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

/** A cylinder standing up: its outline, and its lid (the face you see). */
function drum(w: number, h: number, ry: number) {
  return {
    body: `M 0 ${f(ry)} L 0 ${f(h - ry)} A ${f(w / 2)} ${f(ry)} 0 0 0 ${f(w)} ${f(h - ry)} L ${f(w)} ${f(ry)} A ${f(w / 2)} ${f(ry)} 0 0 0 0 ${f(ry)} Z`,
    lid: ellipse(w / 2, ry, w / 2, ry),
  };
}

/** A cylinder standing up (a store): its lid's depth. */
const lidDepth = (w: number, h: number) => clamp(Math.min(h * 0.12, w * 0.25), 2, 18);

/** How far a message bus's taps reach out from it. */
const busTap = (h: number) => clamp(h * 0.2, 4, 16);

/** The gap between a warehouse's stacked disks. */
const warehouseBand = (h: number) => clamp(h * 0.1, 3, 14);

/** Where a box's glyph goes: a square on the left, centred. */
function glyphBox(w: number, h: number, cy = h / 2) {
  const g = clamp(Math.min(h * 0.5, w * 0.28), 14, 40);
  const pad = clamp(h * 0.16, 8, 16);
  return { x: pad, y: cy - g / 2, g, cy, inset: pad + g + pad * 0.6 };
}

/** The tinted chip a glyph sits on. */
function chip(b: { x: number; y: number; g: number }): string {
  const p = b.g * 0.2;
  return roundRect(b.x - p, b.y - p, b.g + p * 2, b.g + p * 2, b.g * 0.22);
}

/** A box with a glyph on its left, on a chip (the processing patterns). */
function glyphShape(
  glyph: (x: number, y: number, g: number, cy: number) => string[],
): Pick<StencilDefinition, 'paths' | 'insets'> {
  return {
    paths: (w, h) => {
      const b = glyphBox(w, h);
      return {
        body: roundRect(0, 0, w, h, Math.min(10, h * 0.2)),
        details: glyph(b.x, b.y, b.g, b.cy),
        shade: [chip(b)],
      };
    },
    insets: (w, h) => ({ ...NO_INSETS, left: glyphBox(w, h).inset }),
  };
}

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
      const tip = clamp(h * 0.12, 4, 8);
      // No steeper than the fan is wide, so the heads stay in the box
      const spread = Math.min(h * 0.34, fan);
      return {
        body: p.body,
        shade: [p.cap],
        details: [
          p.rim,
          arrow(x0, h / 2, w - 1, h / 2 - spread, tip),
          arrow(x0, h / 2, w - 1, h / 2, tip),
          arrow(x0, h / 2, w - 1, h / 2 + spread, tip),
        ],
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
      const y = h - band;
      const n = clamp(Math.round(w / 26), 4, 12);
      const cw = w / n;
      const cells = Array.from({ length: n - 1 }, (_, i) => line(cw * (i + 1), y, cw * (i + 1), h));
      // The next record goes on the end
      const cx = w - cw / 2;
      return {
        body: roundRect(0, 0, w, h, 6),
        shade: [bottomBand(w, h, y, 6)],
        details: [
          line(0, y, w, y),
          ...cells,
          poly([
            [cx - band * 0.15, y + band * 0.3],
            [cx + band * 0.15, y + band / 2],
            [cx - band * 0.15, y + band * 0.7],
          ]),
        ],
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
      const cy = h / 2;
      const d = r * 0.5;
      return {
        body: p.body,
        shade: [p.cap, circle(cx, cy, r)],
        details: [
          p.rim,
          circle(cx, cy, r),
          line(cx - d, cy - d, cx + d, cy + d),
          line(cx + d, cy - d, cx - d, cy + d),
        ],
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
      return {
        body: roundRect(0, 0, w, h, 4),
        shade: [
          poly(
            [
              [2, 2],
              [w / 2, d],
              [w - 2, 2],
            ],
            true,
          ),
        ],
        details: [
          poly([
            [2, 2],
            [w / 2, d],
            [w - 2, 2],
          ]),
        ],
      };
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
      const tap = (x: number, y1: number, y2: number) => [
        line(x, y1, x, y2),
        line(x - 5, y1, x + 5, y1),
      ];
      return {
        body: roundRect(0, top, w, bh, Math.min(bh / 2, 12)),
        details: [
          ...tap(w * 0.2, 0, top),
          ...tap(w * 0.5, 0, top),
          ...tap(w * 0.8, 0, top),
          ...tap(w * 0.35, h, top + bh),
          ...tap(w * 0.65, h, top + bh),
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
    ...glyphShape((x, _y, g, cy) => {
      const jx = x + g * 0.38;
      const k = g * 0.12;
      const tip = g * 0.14;
      return [
        line(x, cy, jx - k, cy),
        poly(
          [
            [jx - k, cy],
            [jx, cy - k],
            [jx + k, cy],
            [jx, cy + k],
          ],
          true,
        ),
        arrow(jx + k, cy, x + g, cy - g * 0.4, tip),
        arrow(jx + k, cy, x + g, cy, tip),
        arrow(jx + k, cy, x + g, cy + g * 0.4, tip),
      ];
    }),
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
    ...glyphShape((x, _y, g, cy) => {
      const bx = x + g * 0.38;
      const tip = g * 0.14;
      return [
        line(x, cy, bx, cy),
        line(bx, cy - g * 0.4, bx, cy + g * 0.4),
        arrow(bx, cy - g * 0.4, x + g, cy - g * 0.4, tip),
        arrow(bx, cy, x + g, cy, tip),
        arrow(bx, cy + g * 0.4, x + g, cy + g * 0.4, tip),
      ];
    }),
  },
  {
    id: 'aggregator',
    name: 'Aggregator',
    category: 'Messaging',
    description: 'Collects related messages and combines them into one.',
    tone: 'messaging',
    size: { width: 190, height: 70 },
    keywords: 'aggregator aggregate combine join collect batch',
    ...glyphShape((x, _y, g, cy) => {
      const bx = x + g * 0.62;
      const tip = g * 0.14;
      return [
        line(x, cy - g * 0.4, bx, cy - g * 0.4),
        line(x, cy, bx, cy),
        line(x, cy + g * 0.4, bx, cy + g * 0.4),
        line(bx, cy - g * 0.4, bx, cy + g * 0.4),
        arrow(bx, cy, x + g, cy, tip),
      ];
    }),
  },
  {
    id: 'translator',
    name: 'Translator',
    category: 'Messaging',
    description: 'Message translator: converts a message from one format or schema to another.',
    tone: 'messaging',
    size: { width: 190, height: 70 },
    keywords: 'translator transformer transform convert mapper adapter schema',
    ...glyphShape((x, _y, g, cy) => {
      const s = g * 0.32;
      return [
        roundRect(x, cy - s / 2, s, s, 2),
        arrow(x + s + 2, cy, x + g - s - 2, cy, g * 0.12),
        circle(x + g - s / 2, cy, s / 2),
      ];
    }),
  },
  {
    id: 'filter',
    name: 'Filter',
    category: 'Messaging',
    description: 'Message filter: lets only the messages that match through, and drops the rest.',
    tone: 'messaging',
    size: { width: 190, height: 70 },
    keywords: 'filter predicate drop select',
    ...glyphShape((x, _y, g, cy) => [
      poly(
        [
          [x, cy - g * 0.4],
          [x + g, cy - g * 0.4],
          [x + g * 0.6, cy + g * 0.05],
          [x + g * 0.6, cy + g * 0.42],
          [x + g * 0.4, cy + g * 0.42],
          [x + g * 0.4, cy + g * 0.05],
        ],
        true,
      ),
    ]),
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
    ...glyphShape((x, _y, g, cy) => [
      line(x + g * 0.3, cy - g * 0.45, x + g * 0.3, cy + g * 0.45),
      line(x + g * 0.7, cy - g * 0.45, x + g * 0.7, cy + g * 0.45),
      line(x + g * 0.22, cy - g * 0.45, x + g * 0.78, cy - g * 0.45),
      arrow(x, cy, x + g, cy, g * 0.14),
    ]),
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
      const ry = lidDepth(w, h);
      const b = glyphBox(w, h, (2 * ry + h - ry) / 2);
      const g = Math.min(b.g, (h - 3 * ry) * 0.8);
      const at = (u: number, v: number): [number, number] => [b.x + u * g, b.cy - g / 2 + v * g];
      const d = drum(w, h, ry);
      // A lightning bolt
      const bolt = poly(
        [at(0.58, 0), at(0.18, 0.56), at(0.46, 0.56), at(0.36, 1), at(0.82, 0.4), at(0.54, 0.4)],
        true,
      );
      return {
        body: d.body,
        shade: [d.lid, bolt],
        details: [`M 0 ${f(ry)} A ${f(w / 2)} ${f(ry)} 0 0 0 ${f(w)} ${f(ry)}`, bolt],
      };
    },
    insets: (w, h) => {
      const ry = lidDepth(w, h);
      return { top: ry * 2, bottom: ry, left: glyphBox(w, h).inset, right: 0 };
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
        details: [`M 0 ${f(ry)} A ${f(w / 2)} ${f(ry)} 0 0 0 ${f(w)} ${f(ry)}`],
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
      const b = glyphBox(w, h);
      const r = b.g * 0.3;
      const cx = b.x + r + 1;
      const cy = b.cy - b.g * 0.1;
      return {
        body: poly(
          [
            [0, 0],
            [w - fold, 0],
            [w, fold],
            [w, h],
            [0, h],
          ],
          true,
        ),
        shade: [
          poly(
            [
              [w - fold, 0],
              [w - fold, fold],
              [w, fold],
            ],
            true,
          ),
          circle(cx, cy, r),
        ],
        details: [
          poly([
            [w - fold, 0],
            [w - fold, fold],
            [w, fold],
          ]),
          circle(cx, cy, r),
          line(cx + r * 0.7, cy + r * 0.7, b.x + b.g * 0.85, b.cy + b.g * 0.4),
        ],
      };
    },
    insets: (w, h) => ({ ...NO_INSETS, left: glyphBox(w, h).inset, right: 4 }),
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
        details: [disk(ry), disk(ry + gap), disk(ry + gap * 2)],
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
    tone: 'external',
    size: { width: 170, height: 80 },
    keywords: 'external system saas third-party partner api vendor',
    paths: (w, h) => ({
      body: roundRect(0, 0, w, h, 10),
      details: [roundRect(4, 4, w - 8, h - 8, 7)],
    }),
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
      return {
        body: `${circle(w / 2, r + 1, r)} ${roundRect(0, top, w, h - top, Math.min(w * 0.22, (h - top) * 0.45))}`,
        shade: [circle(w / 2, r + 1, r)],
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
      const dot = bar * 0.16;
      return {
        body: roundRect(0, 0, w, h, 8),
        shade: [topBand(w, bar, 8)],
        details: [
          line(0, bar, w, bar),
          circle(bar * 0.6, bar / 2, dot),
          circle(bar * 1.05, bar / 2, dot),
          circle(bar * 1.5, bar / 2, dot),
        ],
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
    paths: (w, h) => ({
      body: roundRect(0, 0, w, h, Math.min(w * 0.18, 16)),
      details: [
        line(w * 0.4, h * 0.05, w * 0.6, h * 0.05),
        line(w * 0.35, h * 0.94, w * 0.65, h * 0.94),
      ],
    }),
    insets: (_w, h) => ({ top: h * 0.09, bottom: h * 0.09, left: 4, right: 4 }),
  },
  {
    id: 'function',
    name: 'Function',
    category: 'Systems',
    description: 'Code that runs on demand, per request or event (Lambda, Cloud Functions).',
    tone: 'compute',
    size: { width: 160, height: 70 },
    keywords: 'function serverless lambda faas cloud functions handler',
    paths: (w, h) => {
      const k = Math.min(h * 0.3, w * 0.15);
      return {
        body: poly(
          [
            [k, 0],
            [w - k, 0],
            [w, h / 2],
            [w - k, h],
            [k, h],
            [0, h / 2],
          ],
          true,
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
    ...glyphShape((x, _y, g, cy) => {
      const cx = x + g / 2;
      const r = g * 0.45;
      return [circle(cx, cy, r), line(cx, cy, cx, cy - r * 0.6), line(cx, cy, cx + r * 0.45, cy)];
    }),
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

/**
 * The colours a new shape gets: its pattern's tone, else a database's (data)
 * or a queue's (messaging), else its kind's (a catalog entry's: a service is
 * compute). Null for a plain shape.
 */
export function patternColors(look: {
  stencil?: string | null;
  type?: string;
  kind?: string;
}): { strokeColor: string; backgroundColor: string } | null {
  const tone =
    stencilById(look.stencil)?.tone ??
    (look.type === 'cylinder' ? 'data' : look.type === 'queue' ? 'messaging' : undefined) ??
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

const BY_ID = new Map<StencilId, StencilShape>([...STENCILS, STICKY_NOTE].map((s) => [s.id, s]));

/** A stencil by id (null for anything else, from a file or an older version). */
export function stencilById(id: unknown): StencilShape | null {
  return typeof id === 'string' ? (BY_ID.get(id as StencilId) ?? null) : null;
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
  for (let i = 0; i < t.length; ) {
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

/** Stencils whose name, description or keywords match (all of them for nothing). */
export function searchStencils(query: string): StencilDefinition[] {
  const q = query.trim().toLowerCase();
  if (!q) return STENCILS;
  return STENCILS.filter((s) =>
    `${s.name} ${s.keywords} ${s.description}`.toLowerCase().includes(q),
  );
}
