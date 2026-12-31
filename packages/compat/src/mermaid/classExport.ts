import type {
  Arrowhead,
  LinearElement,
  MavisElement,
  PortalElement,
  RectangleElement,
  TableElement,
  TextElement,
  TextRun,
} from '@mavisdraw/types';
import {
  cellKey,
  isTable,
  lineRanges,
  rangeFormat,
  sliceRuns,
  tableLayout,
  textRuns,
  webLink,
} from '@mavisdraw/math';
import { hexColour } from '../html';
import { lineWords } from './lineWords';
import { unusedNames } from './unused';

/**
 * A diagram of classes as Mermaid's own kind for those (`classDiagram`):
 * tables of one column, whose title is a class's name over what it has and
 * does, joined by what they are to each other.
 */

/** A class as it's written: what kind it is, its name, and a line for each thing in it. */
interface ClassBox {
  stereotypes: string[];
  name: string;
  members: { text: string; sign: '' | '$' | '*' }[];
}

const STEREOTYPE = /^(?:«|<<)\s*(.+?)\s*(?:»|>>)$/;

function classOf(table: TableElement): ClassBox | null {
  const { rows, columns } = tableLayout(table);
  if (columns.length !== 1 || !rows[0]?.header) return null;
  const cells = rows.map((row) => table.cells[cellKey(row.id, columns[0].id)] ?? { text: '' });
  const title = cells[0].text.split('\n').map((line) => line.trim());
  const kinds = title.map((line) => STEREOTYPE.exec(line)?.[1]);
  const name = title.filter((line, i) => line && !kinds[i]).join(' ');
  if (!name) return null;
  const members = cells.slice(1).flatMap((cell) => {
    const runs = textRuns(cell);
    return lineRanges(cell.text).flatMap(({ from, to }) => {
      const text = cell.text.slice(from, to).trim();
      return text ? [{ text, sign: signOf(sliceRuns(runs, from, to)) }] : [];
    });
  });
  return { stereotypes: kinds.filter((kind) => kind !== undefined), name, members };
}

/** Static is underlined, abstract in italics. */
function signOf(runs: TextRun[]): '' | '$' | '*' {
  const { underline, italic } = rangeFormat(runs);
  return underline ? '$' : italic ? '*' : '';
}

/** Whether a line is what a class has or does, rather than any list's. */
const isMember = (text: string) =>
  /^[+#~-]\s?[\p{L}_$]/u.test(text) || /^[^\s(]+\(.*\)(?:\s*:.*)?$/.test(text);

/** Types of a type as Mermaid has them: `List<int>` is `List~int~`. */
function tildes(text: string): string {
  const arrows = text.replace(/([-=])>/g, '$1#gt;');
  for (let now = arrows; ;) {
    const next = now.replace(/([\p{L}\p{N}_$])<([^<>]*)>/gu, '$1~$2~');
    if (next === now) return now.replace(/</g, '#lt;').replace(/>/g, '#gt;');
    now = next;
  }
}

/** A line in a class. What it gives back comes after its brackets, with no colon. */
function memberLine({ text, sign }: ClassBox['members'][number]): string {
  const said = tildes(text.replace(/#/g, (mark, at: number) => (at === 0 ? mark : '#35;')))
    .replace(/\{/g, '#123;')
    .replace(/\}/g, '#125;')
    .replace(/%%/g, '#37;#37;');
  const call = /^(.*\))\s*:\s*(.+)$/.exec(said);
  return call ? `${call[1]}${sign} ${call[2]}` : `${said}${sign}`;
}

/** Words at the start of one of Mermaid's own statements. */
const RESERVED =
  /^(?:class|namespace|note|style|click|link|callback|call|href|direction|classDef|cssClass|classDiagram|title|hide|acc(?:Title|Descr))$/i;

const SIGNS: Partial<Record<Arrowhead, [string, string]>> = {
  'triangle-outline': ['<|', '|>'],
  diamond: ['*', '*'],
  'diamond-outline': ['o', 'o'],
  arrow: ['<', '>'],
  triangle: ['<', '>'],
};
/** What only classes are joined by. */
const OF_CLASSES = new Set<Arrowhead>(['triangle-outline', 'diamond', 'diamond-outline']);

const COUNT = /^(?:\d+|\*|[nm])(?:\.\.(?:\d+|\*|[nm]))?$/;

/** How many there are of each, and the words between: `1 buys *` (class.ts puts them so). */
function countsIn(label: string): { from: string; words: string; to: string } {
  const words = label.split(/ +/);
  const from = words.length > 1 && COUNT.test(words[0]) ? words.shift()! : '';
  const to = words.length > 1 && COUNT.test(words.at(-1)!) ? words.pop()! : '';
  const said = words.join(' ');
  if (to && !from && said === 'from') return { from: to, words: '', to: '' };
  return { from, words: to && said === 'to' ? '' : said, to };
}

const isArrow = (el: MavisElement): el is LinearElement =>
  el.type === 'arrow' || el.type === 'line';
/** A note: one of the sticky ones, or a small box of the colour a pasted diagram's are. */
const isNote = (el: MavisElement) =>
  el.type === 'rectangle' &&
  ((el as RectangleElement).stencil === 'sticky-note' ||
    hexColour(el.backgroundColor) === '#fff9db');
const quoted = (text: string) => `"${lineWords(text).replace(/"/g, '#quot;')}"`;

/** The diagram and those in it as a `classDiagram`, when all there is on it are classes. Null for any other. */
export function exportClasses(
  rootDiagramId: string,
  live: (diagramId: string) => MavisElement[],
  isPart: (el: MavisElement) => boolean,
  direction: string,
): string | null {
  const lines: string[] = [];
  const notes: string[] = [];
  const relations: string[] = [];
  const looks: string[] = [];
  const idOf = new Map<string, string>();
  const used = new Set<string>();
  const unused = unusedNames(used);
  const visited = new Set<string>();
  let evidence = false;

  const named = (name: string) => {
    const id = /^([\p{L}_][\p{L}\p{N}_]*)((?:<.*>)?)$/u.exec(name);
    const base = id?.[1] ?? name.replace(/`/g, "'");
    const unique = unused(base);
    used.add(unique);
    const written = id && !RESERVED.test(unique) ? unique : `\`${unique}\``;
    const type = unique === base && id?.[2] ? tildes(name).slice(base.length) : '';
    return { written, declared: `${written}${type}${unique === base ? '' : `[${quoted(name)}]`}` };
  };

  const writeLevel = (diagramId: string, indent: string): boolean => {
    visited.add(diagramId);
    const elements = live(diagramId);
    const byId = new Map(elements.map((el) => [el.id, el]));
    const labels = new Map<string, string>();
    for (const el of elements) {
      const { containerId, text } = el as TextElement;
      if (el.type === 'text' && containerId) labels.set(containerId, text.trim());
    }
    const arrows = elements.filter(isArrow);
    const shapes = elements
      .filter((el) => isPart(el) || isNote(el))
      .sort((a, b) => a.y - b.y || a.x - b.x);
    for (const el of shapes) {
      if (el.type === 'portal') {
        const { label, targetDiagramId } = el as PortalElement;
        const id = named((label || 'Nested').replace(/[^\p{L}\p{N}_]+/gu, '_')).written;
        const title = id === label ? '' : `[${quoted(label || 'Nested diagram')}]`;
        lines.push(`${indent}namespace ${id}${title} {`);
        if (targetDiagramId && !visited.has(targetDiagramId)) {
          if (!writeLevel(targetDiagramId, `${indent}  `)) return false;
        }
        lines.push(`${indent}}`);
        continue;
      }
      if (isNote(el)) continue;
      const box = isTable(el) ? classOf(el) : null;
      if (!box) return false;
      if (box.stereotypes.length > 0 || box.members.some(({ text }) => isMember(text))) {
        evidence = true;
      }
      const { written, declared } = named(box.name);
      idOf.set(el.id, written);
      const inside = [
        ...box.stereotypes.map((kind) => `<<${kind.replace(/[<>{}]/g, '')}>>`),
        ...box.members.map(memberLine),
      ];
      if (inside.length === 0) lines.push(`${indent}class ${declared}`);
      else {
        lines.push(`${indent}class ${declared} {`);
        lines.push(...inside.map((line) => `${indent}  ${line}`), `${indent}}`);
      }
      const url = webLink(el.link);
      if (url) looks.push(`  link ${written} "${url.replace(/"/g, '%22')}"`);
      const fill = el.fillStyle !== 'none' && hexColour(el.backgroundColor);
      if (fill) looks.push(`  style ${written} fill:${fill},stroke:${hexColour(el.strokeColor)}`);
    }

    for (const el of shapes) {
      const said = labels.get(el.id);
      if (!isNote(el) || !said) continue;
      const line = arrows.find(({ startBinding, endBinding }) =>
        [startBinding, endBinding].some((end) => end?.elementId === el.id),
      );
      const ends = [line?.startBinding, line?.endBinding].map((end) =>
        idOf.get(end?.elementId ?? ''),
      );
      const about = ends.find(Boolean);
      notes.push(`  note ${about ? `for ${about} ` : ''}${quoted(said)}`);
    }

    for (const arrow of arrows) {
      const heads = [arrow.startArrowhead ?? 'none', arrow.endArrowhead ?? 'none'] as const;
      const ends = [arrow.startBinding, arrow.endBinding].map((end) =>
        byId.get(end?.elementId ?? ''),
      );
      // (No line of Mermaid's goes to a namespace: a flowchart's can)
      if (ends.some((el) => el?.type === 'portal')) return false;
      const ids = ends.map((el, i) => {
        // Words at a circle on the end of a line: an interface
        const isInterface = el?.type === 'text' && heads[i] === 'circle';
        if (el && isInterface && !idOf.has(el.id)) {
          idOf.set(el.id, named((el as TextElement).text.trim().replace(/\s+/g, ' ')).written);
        }
        return el && idOf.get(el.id);
      });
      if (!ids[0] || !ids[1]) continue;
      if (heads.some((head) => OF_CLASSES.has(head))) evidence = true;
      const [start, end] = heads.map((head, i) =>
        ends[i]!.type === 'text' ? '()' : (SIGNS[head]?.[i] ?? ''),
      );
      const by = `${start}${arrow.strokeStyle === 'solid' ? '--' : '..'}${end}`;
      const { from, words, to } = countsIn((labels.get(arrow.id) ?? '').replace(/\s+/g, ' '));
      relations.push(
        `  ${[ids[0], from && `"${from}"`, by, to && `"${to}"`, ids[1]].filter(Boolean).join(' ')}` +
          (words ? ` : ${lineWords(words)}` : ''),
      );
    }
    return true;
  };
  if (!writeLevel(rootDiagramId, '  ') || !evidence) return null;

  return [
    'classDiagram',
    `  direction ${direction}`,
    ...lines,
    ...relations,
    ...notes,
    ...looks,
    '',
  ].join('\n');
}
