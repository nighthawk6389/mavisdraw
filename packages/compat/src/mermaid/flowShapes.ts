import type { StencilId } from '@mavisdraw/types';
import { iconById } from '@mavisdraw/export/library';
import type { MermaidShape } from './parse';

/** What a shape given by name (`A@{ shape: cyl }`) is here. */
export interface NamedShape {
  shape: MermaidShape;
  /** The library shape it's drawn as. */
  stencil?: StencilId;
  icon?: string;
}

/**
 * Mermaid's shapes by name, each with its other names. Where there's nothing
 * like one here, it's the nearest: a lined or divided box is a box.
 */
const GROUPS: Array<[NamedShape, string]> = [
  [
    { shape: 'rect' },
    'rect proc process rectangle square squareRect note notch-rect card notched-rectangle div-rect div-proc divided-rectangle divided-process win-pane internal-storage window-pane st-rect procs processes stacked-rectangle tag-rect tagged-rectangle tag-proc tagged-process console',
  ],
  [{ shape: 'round' }, 'rounded round event roundedRect state curv-trap curved-trapezoid display'],
  [{ shape: 'stadium' }, 'stadium terminal pill delay half-rounded-rectangle'],
  [
    { shape: 'subroutine' },
    'fr-rect subprocess subproc framed-rectangle subroutine lin-rect lined-rectangle lined-process lin-proc shaded-process',
  ],
  [
    { shape: 'cylinder' },
    'cyl db database cylinder lin-cyl disk lined-cylinder datastore data-store bow-rect stored-data bow-tie-rectangle',
  ],
  [{ shape: 'queue' }, 'h-cyl das horizontal-cylinder'],
  [{ shape: 'circle' }, 'circle circ dbl-circ double-circle doublecircle'],
  [{ shape: 'ellipse' }, 'ellipse'],
  [{ shape: 'diamond' }, 'diam decision diamond question'],
  [{ shape: 'hexagon' }, 'hex hexagon prepare'],
  [
    { shape: 'parallelogram' },
    'lean-r lean-right in-out lean_right lean-l lean-left out-in lean_left',
  ],
  [
    { shape: 'trapezoid' },
    'trap-b priority trapezoid-bottom trapezoid trap-t manual trapezoid-top inv-trapezoid inv_trapezoid notch-pent loop-limit notched-pentagon',
  ],
  [{ shape: 'triangle' }, 'tri extract triangle flip-tri manual-file flipped-triangle'],
  [{ shape: 'asymmetric' }, 'odd rect_left_inv_arrow'],
  [
    { shape: 'rect', stencil: 'document' },
    'doc document lin-doc lined-document tag-doc tagged-document flag paper-tape',
  ],
  [{ shape: 'rect', stencil: 'documents' }, 'docs documents st-doc stacked-document'],
  [{ shape: 'rect', stencil: 'manual-input' }, 'sl-rect manual-input sloped-rectangle'],
  [{ shape: 'rect', stencil: 'folder' }, 'folder directory'],
  [{ shape: 'rect', stencil: 'cloud' }, 'cloud'],
  [{ shape: 'rect', stencil: 'star' }, 'bang'],
  [{ shape: 'rect', stencil: 'person' }, 'person'],
  [{ shape: 'rect', stencil: 'web-client' }, 'browser'],
  [{ shape: 'rect', stencil: 'object-store' }, 'bucket'],
  [{ shape: 'rect', icon: 'zap' }, 'bolt com-link lightning-bolt'],
  [{ shape: 'text' }, 'text brace comment brace-l brace-r braces'],
  // Signs, with no words in them
  [{ shape: 'start' }, 'sm-circ start small-circle stateStart f-circ junction filled-circle'],
  [{ shape: 'stop' }, 'fr-circ stop framed-circle stateEnd cross-circ summary crossed-circle'],
  [{ shape: 'bar' }, 'fork join forkJoin'],
  [{ shape: 'choice' }, 'choice hourglass collate'],
];

const BY_NAME = new Map(
  GROUPS.flatMap(([named, names]) => names.split(' ').map((name) => [name.toLowerCase(), named])),
);

/** The shape of this name; a box for one there's none of. */
export const shapeNamed = (name: string): NamedShape =>
  BY_NAME.get(name.trim().toLowerCase()) ?? { shape: 'rect' };

/** Shapes that are a sign: what they're called isn't shown. */
export const isSign = (shape: MermaidShape): boolean =>
  shape === 'start' || shape === 'stop' || shape === 'bar' || shape === 'choice';

/** Icons other sets have under another name than the library here (which are Lucide's). */
const ICONS: Record<string, string> = {
  'address-card': 'id-card',
  'bar-chart': 'chart-column',
  bank: 'landmark',
  bolt: 'zap',
  brain: 'brain-circuit',
  browser: 'app-window',
  building: 'building-2',
  'cart-shopping': 'shopping-cart',
  'chart-bar': 'chart-column',
  'chart-line': 'activity',
  clock: 'timer',
  'code-branch': 'git-branch',
  code: 'app-window',
  comment: 'message-square',
  comments: 'message-square',
  cogs: 'cog',
  cube: 'box',
  cubes: 'boxes',
  desktop: 'monitor',
  dollar: 'credit-card',
  envelope: 'mail',
  exchange: 'arrow-right-left',
  gear: 'cog',
  gears: 'cog',
  hdd: 'hard-drive',
  'magnifying-glass': 'search',
  microchip: 'cpu',
  mobile: 'smartphone',
  money: 'credit-card',
  'money-bill': 'credit-card',
  'paper-plane': 'send',
  phone: 'smartphone',
  robot: 'bot',
  rss: 'radio',
  sitemap: 'workflow',
  stopwatch: 'timer',
  'tachometer-alt': 'gauge',
  tasks: 'list-ordered',
  'user-friends': 'users',
  'user-group': 'users',
  'www-browser': 'globe',
};

/** The library's icon for one of another set (`fa:fa-user`, `mdi:database`), if it has it. */
export function iconNamed(name: string): string | undefined {
  const bare = name
    .toLowerCase()
    .replace(/^[a-z0-9-]+:/, '')
    .replace(/^fa-/, '');
  for (const id of [bare, bare.replace(/-(?:alt|o|outline|solid|regular|filled)$/, '')]) {
    if (iconById(id)) return id;
    if (Object.hasOwn(ICONS, id)) return ICONS[id];
  }
  return undefined;
}
