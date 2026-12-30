import type { TableElement } from '@mavisdraw/types';
import {
  isMarkdownTableAt,
  markdownTableAt,
  markdownWords,
  webAddress,
  webLink,
} from '@mavisdraw/math';
import { readConnection, readInCell, type WrittenInCell } from './deserialize.js';
import { readName } from './labelMarkdown.js';
import { readWrittenLink } from './serialize.js';
import { STENCIL_KIND } from './stencils.js';
import { IS_LOOK, LOOK_HELP, looksOn, missingTrack, readLook } from './tableLooks.js';
import { gridFrom, leftOut } from './tables.js';

/**
 * Checking a map written in MavisDraw's Markdown before it's built or
 * uploaded (the draw-map skill's script, the MCP's create_map and
 * propose_map): what in it won't come out as its author meant.
 */

const SHAPE_TYPES = new Set([
  'rectangle',
  'ellipse',
  'diamond',
  'triangle',
  'cylinder',
  'queue',
  'table',
  'text',
]);
const LOOK_UNDER = 'how a table looks goes under a [table] and its rows';
const LINKED_WORDS = /\[([^[\]]+)\]\(([^\s()]+)\)/g;

export interface MarkdownProblem {
  line: number;
  message: string;
}

/**
 * What in a map's Markdown won't come out as meant: unknown types and
 * patterns (they'd be drawn as plain boxes), names used twice on a level
 * (connections go to one of them), connections to names nothing defines, or
 * between shapes on different levels (dropped), and portals into levels that
 * aren't written.
 *
 * `outside`: whether a link goes to a diagram of the map this is part of.
 */
export function checkMarkdown(
  markdown: string,
  outside?: (to: { title: string; shape?: string }) => boolean,
): MarkdownProblem[] {
  const problems: MarkdownProblem[] = [];
  const patterns = new Set<string>(Object.keys(STENCIL_KIND));
  /** Names and where they're defined, for each level (section). */
  const levels: Array<Map<string, number>> = [new Map()];
  const headings = new Set<string>();
  const drills: Array<{ title: string; line: number }> = [];
  const links: Array<{ title: string; shape?: string; line: number }> = [];
  /** Which levels a title is of (two can have the same). */
  const titled = new Map<string, number[]>();
  const connections: Array<{ from: string; to: string; line: number; level: number }> = [];
  /** What each table's cells say, for each level. */
  const tables: Array<Map<string, Set<string>>> = [new Map()];
  const rowEnds: Array<{ table: string; row: string; line: number; level: number }> = [];
  const inCells: Array<WrittenInCell & { table: string; line: number; level: number }> = [];
  /** How many rows and columns each has (its row of titles counts when it says something). */
  const sizes: Array<Map<string, [rows: number, columns: number]>> = [new Map()];
  /** The rows and columns of the table above, for what's said of how they look. */
  let lastGrid: TableElement | null = null;
  let lastTable: string | null = null;
  /** The element above that can't say anything under its name. */
  let textless: string | null = null;
  let section: 'elements' | 'connections' | null = null;
  let begun = false;
  const lines = markdown.split('\n');
  lines.forEach((raw, i) => {
    const line = i + 1;
    const text = raw.trim();
    begun ||= text.startsWith('- ');
    const heading = /^(#{1,6})\s+(.*)$/.exec(text);
    if (heading) {
      const title = heading[2].trim();
      const first = !begun;
      begun = true;
      if (/^elements$/i.test(title)) section = 'elements';
      else if (/^connections$/i.test(title)) section = 'connections';
      else {
        section = null;
        // (The map's own title starts no level: the top one's there)
        if (!/^Architecture:/i.test(title) && !first) {
          levels.push(new Map());
          tables.push(new Map());
          sizes.push(new Map());
        }
        lastTable = null;
        const name = title.replace(/^Architecture:\s*/i, '');
        headings.add(name);
        titled.set(name, [...(titled.get(name) ?? []), levels.length - 1]);
      }
      return;
    }
    const link = section && /^-\s*link:\s*(.+)$/.exec(text)?.[1].trim();
    if (link) {
      const to = readWrittenLink(link);
      if (to) links.push({ ...to, line });
      else if (!webAddress(link)) {
        problems.push({ line, message: `link to ${link}: not a web address (left out)` });
      }
      return;
    }
    // Words that link somewhere: only to the web
    for (const [, words, to] of section ? text.matchAll(LINKED_WORDS) : []) {
      if (webLink(to)) continue;
      const message = `"${words}" links to ${to}: not a web address, as https://… (left out)`;
      problems.push({ line, message });
    }
    if (section === 'elements' && /^-\s*text:/.test(text)) {
      if (textless) problems.push({ line, message: `${textless} (left out)` });
      return;
    }
    if (section === 'elements' && IS_LOOK.test(text)) {
      const read = readLook(text);
      const wrong = read ? read.problems : [LOOK_HELP];
      if (!lastTable) problems.push({ line, message: `${LOOK_UNDER} (left out)` });
      else {
        for (const message of wrong) problems.push({ line, message: `${message} (left out)` });
        const missing = read?.look && lastGrid ? looksOn(lastGrid, [read.look]).missing : [];
        for (const track of missing) {
          const message = `"${lastTable}" has no ${missingTrack(track)} (left out)`;
          problems.push({ line, message });
        }
      }
      return;
    }
    const inCell = section === 'elements' ? readInCell(text) : null;
    if (inCell) {
      if (lastTable) inCells.push({ ...inCell, table: lastTable, line, level: levels.length - 1 });
      else problems.push({ line, message: '"in" goes under a [table] and its rows (left out)' });
      return;
    }
    if (section === 'elements') {
      const el = /^-\s*\[(\w[\w-]*)\]\s*"([^"]+)"(.*)$/.exec(text);
      if (!el) return;
      const [, type, written, rest] = el;
      const name = readName(written);
      lastTable = type === 'table' ? name : null;
      lastGrid = null;
      textless =
        type === 'portal'
          ? `"${name}" is a system, which has no room for text under its name`
          : type === 'table'
            ? `"${name}" is a table: text goes in its cells`
            : null;
      if (type === 'frame') {
        problems.push({ line, message: `"${name}": frames aren't drawn from Markdown (left out)` });
        return;
      }
      if (type !== 'portal' && !SHAPE_TYPES.has(type)) {
        problems.push({ line, message: `"${name}": unknown type [${type}] (drawn as a box)` });
      }
      if (type === 'table') {
        // (A link can come between it and its rows)
        let next = i + 1;
        while (/^\s*(-\s*link:.*)?$/.test(lines[next] ?? '-')) next += 1;
        const written = markdownTableAt(lines, next);
        const rows = written?.rows ?? [];
        const missing = written && leftOut(written);
        if (missing) {
          problems.push({ line, message: `"${name}": ${missing}; the rest is left out` });
        }
        let n = 0;
        if (written && !missing) {
          lastGrid = gridFrom(rows, written.aligned, () => `${++n}`) as TableElement;
        }
        const words = rows.flat().map((w) => readName(w));
        tables[levels.length - 1].set(name, new Set(words));
        const titled = rows[0]?.some((w) => markdownWords(w).text.trim());
        sizes[levels.length - 1].set(name, [rows.length - (titled ? 0 : 1), rows[0]?.length ?? 0]);
        if (!isMarkdownTableAt(lines, next)) {
          problems.push({
            line,
            message: `"${name}": no rows (write them as a Markdown table on the lines under it)`,
          });
        }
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
      const defined = levels[levels.length - 1];
      if (defined.has(name)) {
        problems.push({
          line,
          message: `"${name}" is defined twice on this level (also line ${defined.get(name)}): connections can only reach one of them; name them apart`,
        });
      } else {
        defined.set(name, line);
      }
      const drill = /drills into\s*"([^"]+)"/.exec(rest)?.[1];
      if (drill) drills.push({ title: drill, line });
    } else if (section === 'connections') {
      const c = readConnection(text);
      if (!c) return;
      const level = levels.length - 1;
      connections.push({ from: c.fromLabel, to: c.toLabel, line, level });
      if (c.fromRow) rowEnds.push({ table: c.fromLabel, row: c.fromRow, line, level });
      if (c.toRow) rowEnds.push({ table: c.toLabel, row: c.toRow, line, level });
    }
  });
  for (const c of connections) {
    const names = [c.from, c.to];
    if (names.every((n) => levels[c.level].has(n))) continue;
    // Written under another level than the one they're both on: drawn there
    if (levels.some((level) => names.every((n) => level.has(n)))) continue;
    const undefinedNames = names.filter((n) => !levels.some((level) => level.has(n)));
    for (const name of undefinedNames) {
      problems.push({
        line: c.line,
        message: `connection to "${name}", which isn't defined (dropped)`,
      });
    }
    if (undefinedNames.length === 0) {
      const away = names.find((n) => !levels[c.level].has(n))!;
      problems.push({
        line: c.line,
        message: `connection to "${away}", which is on another level (dropped): connect the system it's in, or add "${away}" to this level's Elements too`,
      });
    }
  }
  for (const { table, row, line, level } of rowEnds) {
    const at = levels[level].has(table) ? level : levels.findIndex((names) => names.has(table));
    if (at < 0 || tables[at].get(table)?.has(row)) continue;
    const why = tables[at].has(table) ? `has no row called "${row}"` : 'is not a table';
    problems.push({
      line,
      message: `connection to "${table}" › "${row}": "${table}" ${why} (joined to it as a whole)`,
    });
  }
  for (const { table, row, column, names, line, level } of inCells) {
    const [rows, columns] = sizes[level].get(table)!;
    for (const [what, said, count] of [
      ['row', row, rows],
      ['column', column, columns],
    ] as const) {
      const known =
        typeof said === 'number' ? said >= 1 && said <= count : tables[level].get(table)!.has(said);
      if (known) continue;
      const called = typeof said === 'number' ? `${what} ${said}` : `${what} called "${said}"`;
      problems.push({ line, message: `"${table}" has no ${called} (what's in it goes beside it)` });
    }
    for (const name of names.filter((n) => !levels[level].has(n))) {
      problems.push({
        line,
        message: `"${name}" isn't defined on this level, so it's in no cell of "${table}"`,
      });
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
      if (outside?.(l)) continue;
      problems.push({ line: l.line, message: `link to "${l.title}", which no diagram is called` });
    } else if (l.shape && !titled.get(l.title)!.some((level) => levels[level].has(l.shape!))) {
      problems.push({
        line: l.line,
        message: `link to "${l.shape}", which isn't on "${l.title}" (it goes to the diagram)`,
      });
    }
  }
  return problems.sort((a, b) => a.line - b.line);
}
