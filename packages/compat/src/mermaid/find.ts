import { markdownWords } from '@mavisdraw/math';

/** A Mermaid diagram in a text, and what it's about there. */
export interface FoundMermaid {
  text: string;
  /** The heading it's under in a document, and which one it is there: `Data flow (2)`. */
  heading?: string;
}

const FENCE = /^((?:[ \t]*>)*[ \t]*)(`{3,}|~{3,}|:{3,})[ \t]*([\w-]*)/;
const HEADING = /^[ \t]{0,3}#{1,6}[ \t]+(.+?)[ \t]*#*[ \t]*$/;
/** The line another diagram starts on in a file of several. */
const STARTS =
  /^(?:(?:graph|flowchart(?:-elk)?)[ \t]+(?:TB|TD|BT|LR|RL)|sequenceDiagram|classDiagram(?:-v2)?|erDiagram|stateDiagram(?:-v2)?)[ \t]*;?[ \t]*$/;

/**
 * The Mermaid diagrams in a text: those of a document (a README, a design),
 * each in a fence of its own, or of a file with one after another. A text
 * with neither is taken to be one.
 */
export function mermaidDiagrams(text: string): FoundMermaid[] {
  const lines = text.split(/\r?\n/);
  const found = fenced(lines);
  return found.length > 0 ? found : oneAfterAnother(lines);
}

function fenced(lines: string[]): FoundMermaid[] {
  const found: FoundMermaid[] = [];
  let heading = '';
  let here = 0;
  let open: { mark: string; before: string; mermaid: boolean; from: number } | null = null;
  // (One left open goes on to the end)
  [...lines, null].forEach((line, i) => {
    const fence = FENCE.exec(line ?? '');
    if (open) {
      const { mark, before, mermaid, from } = open;
      const closes = line === null || (fence && !fence[3] && fence[2].startsWith(mark));
      if (!closes) return;
      open = null;
      if (!mermaid) return;
      here++;
      const inside = lines.slice(from, i).map((l) => (l.startsWith(before) ? l.slice(before.length) : l)); // prettier-ignore
      const title = here > 1 ? `${heading} (${here})` : heading;
      found.push({ text: inside.join('\n'), ...(heading ? { heading: title } : {}) });
      return;
    }
    if (fence?.[3]) {
      const mermaid = fence[3].toLowerCase() === 'mermaid';
      // (A fence of colons is Azure's for a diagram, and other documents' for other things)
      if (mermaid || fence[2][0] !== ':') {
        open = { mark: fence[2], before: fence[1], mermaid, from: i + 1 };
      }
      return;
    }
    if (fence && fence[2][0] !== ':') {
      open = { mark: fence[2], before: fence[1], mermaid: false, from: i + 1 };
      return;
    }
    const said = HEADING.exec(line ?? '')?.[1];
    if (!said) return;
    heading = markdownWords(said).text;
    here = 0;
  });
  return found;
}

function oneAfterAnother(lines: string[]): FoundMermaid[] {
  const starts = lines.flatMap((line, i) => (STARTS.test(line) ? [i] : []));
  const from = starts.map((at, n) => (n === 0 ? 0 : startOf(lines, at)));
  if (from.length < 2) return [{ text: lines.join('\n') }];
  return from.map((at, n) => ({ text: lines.slice(at, from[n + 1]).join('\n') }));
}

/** Where a diagram's settings and comments start, above the line it starts on. */
function startOf(lines: string[], at: number): number {
  let from = at;
  while (from > 0 && /^\s*(?:%%.*)?$/.test(lines[from - 1])) from--;
  if (lines[from - 1]?.trim() !== '---') return from;
  const opens = lines.lastIndexOf('---', from - 2);
  return opens < 0 ? from : opens;
}

/** Mermaid's other kinds of diagram, which there's no reader for, by the word they start with. */
const OTHER_KINDS: Record<string, string> = {
  gantt: 'Gantt charts',
  pie: 'pie charts',
  mindmap: 'mind maps',
  timeline: 'timelines',
  journey: 'user journeys',
  gitgraph: 'Git graphs',
  quadrantchart: 'quadrant charts',
  requirementdiagram: 'requirement diagrams',
  c4context: 'C4 diagrams',
  c4container: 'C4 diagrams',
  c4component: 'C4 diagrams',
  c4dynamic: 'C4 diagrams',
  c4deployment: 'C4 diagrams',
  'sankey-beta': 'Sankey diagrams',
  sankey: 'Sankey diagrams',
  'xychart-beta': 'XY charts',
  xychart: 'XY charts',
  'block-beta': 'block diagrams',
  block: 'block diagrams',
  'packet-beta': 'packet diagrams',
  packet: 'packet diagrams',
  'architecture-beta': 'architecture diagrams',
  architecture: 'architecture diagrams',
  kanban: 'Kanban boards',
  'radar-beta': 'radar charts',
  'treemap-beta': 'treemaps',
  treemap: 'treemaps',
  zenuml: 'ZenUML diagrams',
};

/** What kind a diagram is that there's no reader for (`Gantt charts`), or null. */
export function otherMermaidKind(text: string): string | null {
  const first = text
    .replace(/^\s*---[^\S\n]*\n[\s\S]*?\n[^\S\n]*---[^\S\n]*\n/, '')
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line && !line.startsWith('%%'));
  const word = /^[\w-]+/.exec(first ?? '')?.[0].toLowerCase() ?? '';
  return Object.hasOwn(OTHER_KINDS, word) ? OTHER_KINDS[word] : null;
}
