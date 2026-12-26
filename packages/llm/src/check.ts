import { webAddress } from '@mavisdraw/math';
import { STENCIL_KIND } from './stencils.js';

/**
 * Checking a map written in MavisDraw's Markdown before it's built or
 * uploaded (the draw-map skill's script, the MCP's create_map and
 * propose_map): what in it won't come out as its author meant.
 */

const SHAPE_TYPES = new Set(['rectangle', 'ellipse', 'diamond', 'triangle', 'cylinder', 'queue']);
export interface MarkdownProblem {
  line: number;
  message: string;
}

/**
 * What in a map's Markdown won't come out as meant: unknown types and
 * patterns (they'd be drawn as plain boxes), names used twice (connections
 * go to one of them), connections to names nothing defines (dropped), and
 * portals into levels that aren't written.
 */
export function checkMarkdown(markdown: string): MarkdownProblem[] {
  const problems: MarkdownProblem[] = [];
  const patterns = new Set<string>(Object.keys(STENCIL_KIND));
  const defined = new Map<string, number>();
  const headings = new Set<string>();
  const drills: Array<{ title: string; line: number }> = [];
  const links: Array<{ title: string; line: number }> = [];
  const connections: Array<{ from: string; to: string; line: number }> = [];
  let section: 'elements' | 'connections' | null = null;
  markdown.split('\n').forEach((raw, i) => {
    const line = i + 1;
    const text = raw.trim();
    const heading = /^(#{1,6})\s+(.*)$/.exec(text);
    if (heading) {
      const title = heading[2].trim();
      if (/^elements$/i.test(title)) section = 'elements';
      else if (/^connections$/i.test(title)) section = 'connections';
      else {
        section = null;
        headings.add(title.replace(/^Architecture:\s*/i, ''));
      }
      return;
    }
    if (section === 'elements') {
      const link = /^-\s*link:\s*(.+)$/.exec(text)?.[1].trim();
      if (link) {
        const title = /^"(.+)"$/.exec(link)?.[1];
        if (title !== undefined) links.push({ title, line });
        else if (!webAddress(link)) {
          problems.push({ line, message: `link to ${link}: not a web address (left out)` });
        }
        return;
      }
      const el = /^-\s*\[(\w[\w-]*)\]\s*"([^"]+)"(.*)$/.exec(text);
      if (!el) return;
      const [, type, name, rest] = el;
      if (type === 'frame') {
        problems.push({ line, message: `"${name}": frames aren't drawn from Markdown (left out)` });
        return;
      }
      if (type !== 'portal' && !SHAPE_TYPES.has(type)) {
        problems.push({ line, message: `"${name}": unknown type [${type}] (drawn as a box)` });
      }
      const pattern = /\(pattern:\s*([\w-]+)\)/.exec(rest)?.[1];
      if (pattern && !patterns.has(pattern)) {
        problems.push({
          line,
          message: `"${name}": unknown pattern "${pattern}" (drawn as a plain box); patterns: ${[...patterns].join(', ')}`,
        });
      }
      if (pattern && type !== 'rectangle') {
        problems.push({ line, message: `"${name}": a pattern only applies to [rectangle]` });
      }
      if (defined.has(name)) {
        problems.push({
          line,
          message: `"${name}" is defined twice (also line ${defined.get(name)}): connections can only reach one of them; name them apart`,
        });
      } else {
        defined.set(name, line);
      }
      const drill = /drills into\s*"([^"]+)"/.exec(rest)?.[1];
      if (drill) drills.push({ title: drill, line });
    } else if (section === 'connections') {
      const c = /^-\s*"([^"]+)"\s*(?:-->|---|<-->)(?:\[[^\]]*\])?\s*"([^"]+)"/.exec(text);
      if (c) connections.push({ from: c[1], to: c[2], line });
    }
  });
  for (const c of connections) {
    for (const name of [c.from, c.to]) {
      if (!defined.has(name)) {
        problems.push({
          line: c.line,
          message: `connection to "${name}", which isn't defined (dropped)`,
        });
      }
    }
  }
  for (const d of drills) {
    if (!headings.has(d.title)) {
      problems.push({
        line: d.line,
        message: `drills into "${d.title}", but no "## ${d.title}" section follows`,
      });
    }
  }
  for (const l of links) {
    if (!headings.has(l.title)) {
      problems.push({ line: l.line, message: `link to "${l.title}", which no diagram is called` });
    }
  }
  return problems.sort((a, b) => a.line - b.line);
}
