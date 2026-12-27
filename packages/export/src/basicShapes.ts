/**
 * General shapes: what any drawing tool has, for flowcharts and everything
 * else that isn't one of the patterns. They carry no meaning of their own:
 * a hexagon is a box drawn as one, in whatever colours are being used.
 */
import { clamp, f, line, poly, roundRect } from './paths.js';
import type { Insets, StencilDefinition, StencilPaths } from './stencils.js';

type Corner = [number, number];

const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
const outline = (corners: Corner[], details: string[] = []): StencilPaths => ({
  body: poly(corners, true),
  details,
});

/** A shape as it's defined here: the rest is the same for all of them. */
const shape = (
  definition: Omit<StencilDefinition, 'category' | 'takesIcon'>,
): StencilDefinition => ({ ...definition, category: 'Shapes', takesIcon: true });

/** Corners given as shares of the box. */
const scaled = (corners: Corner[], w: number, h: number): Corner[] =>
  corners.map(([x, y]) => [x * w, y * h]);

const PENTAGON: Corner[] = [
  [0.5, 0],
  [1, 0.382],
  [0.809, 1],
  [0.191, 1],
  [0, 0.382],
];

/** A five-pointed star filling its box; its inner corners are `INNER` of the way out. */
const INNER = 0.46;
const STAR: Corner[] = PENTAGON.flatMap((point, i): Corner[] => {
  const turn = ((i + 0.5) * 2 * Math.PI) / 5;
  // (A regular one's middle, and how far its points are, as shares of its box)
  return [point, [0.5 + 0.5257 * INNER * Math.sin(turn), 0.5528 - 0.5528 * INNER * Math.cos(turn)]];
});

/** A cloud's outline: puffs (circles, stretched with the box) round a flat bottom. */
const PUFFS: Array<{ to: Corner; r: Corner }> = [
  { to: [0.068, 0.48], r: [0.192, 0.3] },
  { to: [0.33, 0.192], r: [0.199, 0.309] },
  { to: [0.694, 0.158], r: [0.204, 0.318] },
  { to: [0.944, 0.524], r: [0.199, 0.31] },
  { to: [0.853, 1], r: [0.179, 0.278] },
];

/** A page's wavy bottom edge from (x + w, y) back to (x, y), `a` high each way. */
function wave(x: number, y: number, w: number, a: number): string {
  const c = w / 2;
  const r = f((c * c) / (8 * a) + a / 2);
  return `L ${f(x + w)} ${f(y)} A ${r} ${r} 0 0 0 ${f(x + c)} ${f(y)} A ${r} ${r} 0 0 1 ${f(x)} ${f(y)}`;
}
const waveHeight = (h: number) => clamp(h * 0.12, 2, 16);

const slant = (w: number, h: number) => Math.min(w * 0.22, h * 0.45);
/** How deep a block arrow's head is, and how far in its shaft's sides are. */
const arrowHead = (w: number, h: number, heads = 1) => Math.min((w * 0.7) / heads, h * 0.6);
const SHAFT = 0.22;
const tailHeight = (h: number) => clamp(h * 0.22, 4, 28);
const cubeDepth = (w: number, h: number) => clamp(Math.min(w, h) * 0.18, 4, 28);
const tabHeight = (h: number) => clamp(h * 0.16, 4, 18);
const sheet = (w: number, h: number) => clamp(Math.min(w, h) * 0.07, 2, 8);
const sideBar = (w: number) => clamp(w * 0.09, 4, 14);

export const SHAPES: StencilDefinition[] = [
  shape({
    id: 'pill',
    name: 'Pill',
    description: 'A box with round ends: where a flow starts or stops.',
    size: { width: 160, height: 64 },
    keywords: 'pill stadium terminator start end stop capsule rounded',
    paths: (w, h) => ({ body: roundRect(0, 0, w, h, Math.min(w, h) / 2), details: [] }),
    insets: (w, h) => ({
      ...NO_INSETS,
      left: Math.min(w, h) * 0.15,
      right: Math.min(w, h) * 0.15,
    }),
  }),
  shape({
    id: 'parallelogram',
    name: 'Parallelogram',
    description: 'A slanted box: something going in or coming out of a flow.',
    size: { width: 180, height: 80 },
    keywords: 'parallelogram input output io data slanted',
    paths: (w, h) => {
      const k = slant(w, h);
      return outline([
        [k, 0],
        [w, 0],
        [w - k, h],
        [0, h],
      ]);
    },
    insets: (w, h) => ({ ...NO_INSETS, left: slant(w, h) * 0.6, right: slant(w, h) * 0.6 }),
  }),
  shape({
    id: 'trapezoid',
    name: 'Trapezoid',
    description: 'A box narrower at the top: a manual step, or things coming together.',
    size: { width: 180, height: 80 },
    keywords: 'trapezoid trapezium manual operation funnel',
    paths: (w, h) => {
      const k = slant(w, h);
      return outline([
        [k, 0],
        [w - k, 0],
        [w, h],
        [0, h],
      ]);
    },
    insets: (w, h) => ({ ...NO_INSETS, left: slant(w, h) * 0.6, right: slant(w, h) * 0.6 }),
  }),
  shape({
    id: 'hexagon',
    name: 'Hexagon',
    description: 'A six-sided box: preparation, a condition, or a bounded part of a system.',
    size: { width: 160, height: 96 },
    keywords: 'hexagon six sides preparation port adapter',
    paths: (w, h) => {
      const k = Math.min(w * 0.25, h * 0.29);
      return outline([
        [k, 0],
        [w - k, 0],
        [w, h / 2],
        [w - k, h],
        [k, h],
        [0, h / 2],
      ]);
    },
    insets: (w, h) => {
      const k = Math.min(w * 0.25, h * 0.29) * 0.6;
      return { ...NO_INSETS, left: k, right: k };
    },
  }),
  shape({
    id: 'pentagon',
    name: 'Pentagon',
    description: 'A five-sided shape, its point at the top.',
    size: { width: 160, height: 150 },
    keywords: 'pentagon five sides',
    paths: (w, h) => outline(scaled(PENTAGON, w, h)),
    insets: (w, h) => ({ top: h * 0.24, right: w * 0.1, bottom: 0, left: w * 0.1 }),
  }),
  shape({
    id: 'octagon',
    name: 'Octagon',
    description: 'An eight-sided shape, like a stop sign.',
    size: { width: 130, height: 130 },
    keywords: 'octagon eight sides stop sign',
    paths: (w, h) => {
      const k = Math.min(w, h) * 0.293;
      return outline([
        [k, 0],
        [w - k, 0],
        [w, k],
        [w, h - k],
        [w - k, h],
        [k, h],
        [0, h - k],
        [0, k],
      ]);
    },
    insets: (w, h) => {
      const k = Math.min(w, h) * 0.06;
      return { top: k, right: k, bottom: k, left: k };
    },
  }),
  shape({
    id: 'star',
    name: 'Star',
    description: 'A five-pointed star, to make something stand out.',
    size: { width: 170, height: 162 },
    keywords: 'star favourite favorite highlight important rating',
    paths: (w, h) => outline(scaled(STAR, w, h)),
    insets: (w, h) => ({ top: h * 0.32, right: w * 0.22, bottom: h * 0.2, left: w * 0.22 }),
  }),
  shape({
    id: 'cross',
    name: 'Cross',
    description: 'A plus sign: something added, or a first-aid cross.',
    size: { width: 140, height: 140 },
    keywords: 'cross plus add medical health',
    paths: (w, h) => {
      const k = Math.min(w, h) * 0.3;
      return outline([
        [k, 0],
        [w - k, 0],
        [w - k, k],
        [w, k],
        [w, h - k],
        [w - k, h - k],
        [w - k, h],
        [k, h],
        [k, h - k],
        [0, h - k],
        [0, k],
        [k, k],
      ]);
    },
    insets: (w, h) => {
      const k = Math.min(w, h) * 0.3;
      return { ...NO_INSETS, top: k, bottom: k };
    },
  }),
  shape({
    id: 'cloud',
    name: 'Cloud',
    description: 'A cloud: a network, the internet, or anything out of sight.',
    size: { width: 180, height: 112 },
    keywords: 'cloud internet network web outside',
    paths: (w, h) => ({
      body:
        `M ${f(w * 0.148)} ${f(h)} ` +
        PUFFS.map(
          ({ to, r }) => `A ${f(r[0] * w)} ${f(r[1] * h)} 0 0 1 ${f(to[0] * w)} ${f(to[1] * h)}`,
        ).join(' ') +
        ' Z',
      details: [],
    }),
    insets: (w, h) => ({ top: h * 0.2, right: w * 0.1, bottom: h * 0.04, left: w * 0.1 }),
  }),
  shape({
    id: 'speech-bubble',
    name: 'Speech bubble',
    description: 'What someone says, or a note pointing at something.',
    size: { width: 180, height: 104 },
    keywords: 'speech bubble callout comment say quote chat',
    paths: (w, h) => {
      const b = h - tailHeight(h);
      const r = Math.min(12, b / 2, w * 0.1);
      const c = (x: number, y: number) => `A ${f(r)} ${f(r)} 0 0 1 ${f(x)} ${f(y)}`;
      return {
        body: [
          `M ${f(r)} 0 L ${f(w - r)} 0`,
          c(w, r),
          `L ${f(w)} ${f(b - r)}`,
          c(w - r, b),
          `L ${f(w * 0.38)} ${f(b)} L ${f(w * 0.16)} ${f(h)} L ${f(w * 0.2)} ${f(b)} L ${f(r)} ${f(b)}`,
          c(0, b - r),
          `L 0 ${f(r)}`,
          c(r, 0),
          'Z',
        ].join(' '),
        details: [],
      };
    },
    insets: (_w, h) => ({ ...NO_INSETS, bottom: tailHeight(h) }),
  }),
  shape({
    id: 'subprocess',
    name: 'Subprocess',
    description: 'A step that is a flow of its own, described somewhere else.',
    size: { width: 180, height: 80 },
    keywords: 'subprocess predefined process subroutine module double',
    paths: (w, h) => {
      const k = sideBar(w);
      return {
        body: roundRect(0, 0, w, h, 0),
        details: [line(k, 0, k, h), line(w - k, 0, w - k, h)],
      };
    },
    insets: (w) => ({ ...NO_INSETS, left: sideBar(w), right: sideBar(w) }),
  }),
  shape({
    id: 'document',
    name: 'Document',
    description: 'A page: a report, a file, or anything written down.',
    size: { width: 160, height: 104 },
    keywords: 'document page paper report file doc',
    paths: (w, h) => {
      const a = waveHeight(h);
      return { body: `M 0 0 L ${f(w)} 0 ${wave(0, h - a, w, a)} Z`, details: [] };
    },
    insets: (_w, h) => ({ ...NO_INSETS, bottom: waveHeight(h) }),
  }),
  shape({
    id: 'documents',
    name: 'Documents',
    description: 'A pile of pages: several reports or files.',
    size: { width: 170, height: 116 },
    keywords: 'documents multiple pages papers files stack',
    paths: (w, h) => {
      const s = sheet(w, h);
      const a = waveHeight(h);
      const right = w - 2 * s;
      const low = h - a;
      return {
        // The front page, and what shows of the two behind it
        body:
          `M 0 ${f(2 * s)} L ${f(s)} ${f(2 * s)} L ${f(s)} ${f(s)} L ${f(2 * s)} ${f(s)} ` +
          `L ${f(2 * s)} 0 L ${f(w)} 0 L ${f(w)} ${f(low - 2 * s)} ` +
          `L ${f(w - s)} ${f(low - 2 * s)} L ${f(w - s)} ${f(low - s)} L ${f(right)} ${f(low - s)} ` +
          `${wave(0, low, right, a)} Z`,
        details: [
          poly([
            [s, 2 * s],
            [right, 2 * s],
            [right, low - s],
          ]),
          poly([
            [2 * s, s],
            [w - s, s],
            [w - s, low - 2 * s],
          ]),
        ],
      };
    },
    insets: (w, h) => ({
      top: 2 * sheet(w, h),
      right: 2 * sheet(w, h),
      bottom: waveHeight(h),
      left: 0,
    }),
  }),
  shape({
    id: 'manual-input',
    name: 'Manual input',
    description: 'A box with a sloping top: something a person types in.',
    size: { width: 180, height: 90 },
    keywords: 'manual input keyboard form entry sloping',
    paths: (w, h) =>
      outline([
        [0, Math.min(h * 0.25, 30)],
        [w, 0],
        [w, h],
        [0, h],
      ]),
    insets: (_w, h) => ({ ...NO_INSETS, top: Math.min(h * 0.25, 30) * 0.7 }),
  }),
  shape({
    id: 'step',
    name: 'Step',
    description: 'A chevron: one stage of a process that moves along.',
    size: { width: 200, height: 80 },
    keywords: 'step chevron stage phase process timeline',
    paths: (w, h) => {
      const k = Math.min(w * 0.22, h * 0.4);
      return outline([
        [0, 0],
        [w - k, 0],
        [w, h / 2],
        [w - k, h],
        [0, h],
        [k, h / 2],
      ]);
    },
    insets: (w, h) => {
      const k = Math.min(w * 0.22, h * 0.4);
      return { ...NO_INSETS, left: k * 0.9, right: k * 0.6 };
    },
  }),
  shape({
    id: 'arrow-right',
    name: 'Right arrow',
    description: 'A block arrow pointing right, with room for words.',
    size: { width: 190, height: 96 },
    keywords: 'arrow right block next forward',
    paths: (w, h) => {
      const d = arrowHead(w, h);
      const s = h * SHAFT;
      return outline([
        [0, s],
        [w - d, s],
        [w - d, 0],
        [w, h / 2],
        [w - d, h],
        [w - d, h - s],
        [0, h - s],
      ]);
    },
    insets: (w, h) => ({
      top: h * SHAFT,
      right: arrowHead(w, h) * 0.4,
      bottom: h * SHAFT,
      left: 0,
    }),
  }),
  shape({
    id: 'arrow-left',
    name: 'Left arrow',
    description: 'A block arrow pointing left, with room for words.',
    size: { width: 190, height: 96 },
    keywords: 'arrow left block back previous',
    paths: (w, h) => {
      const d = arrowHead(w, h);
      const s = h * SHAFT;
      return outline([
        [w, s],
        [d, s],
        [d, 0],
        [0, h / 2],
        [d, h],
        [d, h - s],
        [w, h - s],
      ]);
    },
    insets: (w, h) => ({
      top: h * SHAFT,
      right: 0,
      bottom: h * SHAFT,
      left: arrowHead(w, h) * 0.4,
    }),
  }),
  shape({
    id: 'arrow-up',
    name: 'Up arrow',
    description: 'A block arrow pointing up, with room for words.',
    size: { width: 130, height: 150 },
    keywords: 'arrow up block increase rise',
    paths: (w, h) => {
      const d = arrowHead(h, w);
      const s = w * SHAFT;
      return outline([
        [w / 2, 0],
        [w, d],
        [w - s, d],
        [w - s, h],
        [s, h],
        [s, d],
        [0, d],
      ]);
    },
    insets: (w, h) => ({
      top: arrowHead(h, w) * 0.6,
      right: w * SHAFT,
      bottom: 0,
      left: w * SHAFT,
    }),
  }),
  shape({
    id: 'arrow-down',
    name: 'Down arrow',
    description: 'A block arrow pointing down, with room for words.',
    size: { width: 130, height: 150 },
    keywords: 'arrow down block decrease drop',
    paths: (w, h) => {
      const d = arrowHead(h, w);
      const s = w * SHAFT;
      return outline([
        [s, 0],
        [w - s, 0],
        [w - s, h - d],
        [w, h - d],
        [w / 2, h],
        [0, h - d],
        [s, h - d],
      ]);
    },
    insets: (w, h) => ({
      top: 0,
      right: w * SHAFT,
      bottom: arrowHead(h, w) * 0.6,
      left: w * SHAFT,
    }),
  }),
  shape({
    id: 'arrow-both',
    name: 'Two-way arrow',
    description: 'A block arrow pointing both ways, with room for words.',
    size: { width: 230, height: 96 },
    keywords: 'arrow double both two-way left right exchange sync',
    paths: (w, h) => {
      const d = arrowHead(w, h, 2);
      const s = h * SHAFT;
      return outline([
        [0, h / 2],
        [d, 0],
        [d, s],
        [w - d, s],
        [w - d, 0],
        [w, h / 2],
        [w - d, h],
        [w - d, h - s],
        [d, h - s],
        [d, h],
      ]);
    },
    insets: (w, h) => {
      const side = arrowHead(w, h, 2) * 0.4;
      return { top: h * SHAFT, right: side, bottom: h * SHAFT, left: side };
    },
  }),
  shape({
    id: 'cube',
    name: 'Cube',
    description: 'A solid block: a machine, a node, or a package.',
    size: { width: 150, height: 120 },
    keywords: 'cube box 3d block server node machine package',
    paths: (w, h) => {
      const k = cubeDepth(w, h);
      const front: Corner[] = [
        [0, k],
        [w - k, k],
        [w - k, h],
      ];
      return {
        body: poly(
          [
            [0, k],
            [k, 0],
            [w, 0],
            [w, h - k],
            [w - k, h],
            [0, h],
          ],
          true,
        ),
        shade: [
          poly(
            [
              [w - k, k],
              [w, 0],
              [w, h - k],
              [w - k, h],
            ],
            true,
          ),
        ],
        details: [poly(front), line(w - k, k, w, 0)],
      };
    },
    insets: (w, h) => ({ ...NO_INSETS, top: cubeDepth(w, h), right: cubeDepth(w, h) }),
  }),
  shape({
    id: 'folder',
    name: 'Folder',
    description: 'A folder with a tab: files, or a package of things kept together.',
    size: { width: 160, height: 110 },
    keywords: 'folder package directory tab namespace uml',
    paths: (w, h) => {
      const t = tabHeight(h);
      const tab = w * 0.4;
      return outline(
        [
          [0, 0],
          [tab, 0],
          [tab + t * 0.6, t],
          [w, t],
          [w, h],
          [0, h],
        ],
        [line(0, t, tab + t * 0.6, t)],
      );
    },
    insets: (_w, h) => ({ ...NO_INSETS, top: tabHeight(h) }),
  }),
];
