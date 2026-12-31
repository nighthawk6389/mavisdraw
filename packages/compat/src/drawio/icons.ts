import type { MavisElement } from '@mavisdraw/types';
import { catalogFor, iconById } from '@mavisdraw/export/library';
import { colourOf, coloursOf, INK, PAPER, type Style } from './style';
import type { DrawioCell } from './types';

/** draw.io's icons (a cloud's services, a network's parts), as the nearest of ours. */

/** The provider a set of draw.io's shapes is of, for finding what one stands for. */
const SETS: Array<[RegExp, string]> = [
  [/^mxgraph\.aws|img\/lib\/(clip_art\/)?aws/, 'aws'],
  [/^mxgraph\.gcp|img\/lib\/(clip_art\/)?gcp/, 'google cloud'],
  [/^mxgraph\.(azure|mscae)|img\/lib\/(azure|mscae)/, 'azure'],
  [/^mxgraph\.kubernetes/, 'kubernetes'],
  [/^mxgraph\.(weblogos|networks|cisco\w*|office|citrix\w*|webicons|signs)\b/, ''],
  [/^mxgraph\.eip\.\w*(consumer|activator|store|bus|bridge)$/, 'eip'],
  [/^img\/lib\/|^stencils\//, ''],
];

/**
 * What a word in an icon's name says it's a picture of, for the ones that
 * aren't a product in our library. The first that's in the name.
 */
const BY_WORD: Array<[RegExp, string]> = [
  [/github|gitlab|bitbucket|\bgit\b|codecommit|repos?\b/, 'git-branch'],
  [/polling|schedul|cron|timer|clock/, 'timer'],
  [/event|trigger|activator|webhook/, 'zap'],
  [/firewall|\bwaf\b|shield|guard|security|defender/, 'shield'],
  [/secret|\bkeys?\b|vault|\bkms\b/, 'key'],
  [/certificate|identity|\biam\b|directory|cognito|auth/, 'fingerprint'],
  [/memcache|redis|cache|memory/, 'memory-stick'],
  [/queue|\bsqs\b|kinesis|stream/, 'list-ordered'],
  [/topic|notification|\bsns\b|pub ?sub|alarm/, 'bell'],
  [/warehouse|redshift|bigquery|synapse/, 'warehouse'],
  [/database|\bsql\b|\bdb\b|\brds\b|dynamo|mysql|postgres|mongo|oracle|cosmos|spanner/, 'database'],
  [/ftp|transfer|folder|file ?(share|system)?|\befs\b/, 'folder'],
  [/bucket|blob|storage|archive|glacier|backup|\bs3\b|store\b/, 'archive'],
  [/disks?\b|volume|\bebs\b/, 'hard-drive'],
  [/lambda|functions?\b/, 'lambda'],
  [/docker|container|kubernetes|\beks\b|\becs\b|\baks\b|\bgke\b|registry/, 'container'],
  [/load balanc|balancer|\belb\b|\balb\b/, 'split'],
  [/gateway|proxy|bridge/, 'arrow-right-left'],
  [/router|route|switch|\bhub\b/, 'router'],
  [/\bcdn\b|front ?door|internet|\bdns\b|globe|web ?site|browser/, 'globe'],
  [/wireless|wifi|antenna|radio/, 'radio-tower'],
  [/\bvpc\b|network|subnet|\bvpn\b|\blan\b|\bbus\b/, 'network'],
  [/users\b|group|team|people/, 'users'],
  [/user|person|customer|client|employee|actor/, 'user'],
  [/mobile|phone|tablet|android|ios\b/, 'smartphone'],
  [/laptop|notebook/, 'laptop'],
  [/desktop|\bpc\b|monitor\b|workstation|terminal/, 'monitor'],
  [/email|mail|\bses\b|outlook/, 'mail'],
  [/slack|chat|message|teams|discord/, 'message-square'],
  [/metric|monitoring|cloudwatch|insight|\blogs?\b|observab/, 'activity'],
  [/analytics|chart|report|dashboard|quicksight/, 'chart-column'],
  [/search|elastic|kibana/, 'search'],
  [/machine learning|\bai\b|\bml\b|sagemaker|cognitive|brain/, 'brain-circuit'],
  [/bot\b/, 'bot'],
  [/workflow|step function|logic app|pipeline/, 'workflow'],
  [/credit|payment|billing|stripe|paypal/, 'credit-card'],
  [/shop|cart\b/, 'shopping-cart'],
  [/server|\bvm\b|virtual machine|compute|instance|\bec2\b|rack|mainframe|host/, 'server'],
  [/setting|config|gear|cog/, 'cog'],
  [/cloud/, 'cloud'],
];

/** The style that says which of our icons a cell is the picture of, or has drawn on it. */
export const ICON = 'mavisdrawIcon';

/** The icon each shape has, by its cell, and what's only the picture of one. */
export function ownIcons(cells: readonly DrawioCell[], styled: (cell: DrawioCell) => Style) {
  const icons = new Map<string, string>();
  const pictures = new Set<string>();
  for (const cell of cells) {
    const icon = styled(cell).get(ICON);
    if (!iconById(icon)) continue;
    const isPicture = styled(cell).get('shape') === 'image';
    if (isPicture) pictures.add(cell.id);
    icons.set(isPicture ? cell.parent : cell.id, icon!);
  }
  return { icons, pictures };
}

/** What an icon stands for ("aws simple storage service"), by its style. */
function pictured(style: Style): string | null {
  const shape = style.get('shape') ?? '';
  const image = style.get('image') ?? '';
  const from = shape === 'image' || shape === 'label' ? image : shape;
  const set = SETS.find(([names]) => names.test(from));
  if (!set) return null;
  const of = style.get('resIcon') ?? style.get('prIcon') ?? from;
  const name = of
    .replace(/\.(svg|png)$/i, '')
    .split(/[./]/)
    .pop()!
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .toLowerCase();
  return `${set[1]} ${name}`.trim();
}

/** The icon nearest to what a name says. */
function iconFor(name: string): string {
  return catalogFor(name)?.icon ?? BY_WORD.find(([words]) => words.test(name))?.[1] ?? 'box';
}

/** A cloud's icon, or a network's: the nearest of ours, large, in its colours. */
export function iconLook(style: Style): Partial<MavisElement> | null {
  const name = pictured(style);
  if (name === null) return null;
  const shape = style.get('shape') ?? '';
  // A group's icon is in its corner, a box round the rest
  if (/\.group\w*$|groupCenter/.test(shape)) return null;
  const { fill, stroke } = coloursOf(style);
  const icon = iconFor(name);
  // One in a box (what a message goes to) keeps that
  if (/^mxgraph\.eip\./.test(shape)) return { icon } as Partial<MavisElement>;
  // Drawn on a tile in its colour, or in that colour itself
  const tile = /resourceIcon|productIcon|hexIcon|\.icon2?$/i.test(shape) && fill !== null;
  const ink = shape === 'image' || shape === 'label' ? '#0078d4' : (fill ?? stroke ?? INK);
  return {
    icon,
    strokeWidth: 0,
    ...(tile
      ? {
          backgroundColor: fill,
          fillStyle: 'solid',
          strokeColor: colourOf(style.get('strokeColor'), PAPER) ?? PAPER,
        }
      : { backgroundColor: 'transparent', fillStyle: 'none', strokeColor: ink }),
  } as Partial<MavisElement>;
}

/**
 * AWS's product icons have their name in a strip along the bottom, in its
 * colour: here it's under the icon, in the colour it has off that strip.
 */
export function unstripped(cell: DrawioCell, style: Style): { cell: DrawioCell; style: Style } {
  if (!/\.productIcon$/.test(style.get('shape') ?? '') || !cell.geometry) return { cell, style };
  const { width, height } = cell.geometry;
  return {
    cell: {
      ...cell,
      value: cell.value.replace(/\s+color="[^"]*"|(?<![-\w])color:[^;"]*;?/gi, ''),
      geometry: { ...cell.geometry, height: Math.min(width, height) },
    },
    style: new Map([...style, ['verticalLabelPosition', 'bottom'], ['verticalAlign', 'top']]),
  };
}
