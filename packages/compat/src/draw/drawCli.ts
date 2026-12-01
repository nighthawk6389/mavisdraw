/**
 * The draw-map skill's script: a map written in MavisDraw's Markdown in, a
 * laid-out .mavisdraw file out, and a report of what in it will read badly
 * (connectors that cross, hubs, loose shapes, names that don't match), so
 * the map can be fixed before anyone opens it.
 *
 *   node build.mjs map.md [--out map.mavisdraw] [--direction auto|TB|LR]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { deserializeScene } from '@mavisdraw/llm';
import {
  layoutReport,
  layoutScene,
  type LayoutDirection,
  type LevelReport,
} from '@mavisdraw/export/layout';
import { searchStencils } from '@mavisdraw/export/stencils';

const SHAPE_TYPES = new Set(['rectangle', 'ellipse', 'diamond', 'triangle', 'cylinder', 'queue']);
/** More than this many shapes on one level reads as a wall: group some behind a portal. */
const CROWDED = 12;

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
  const patterns = new Set<string>(searchStencils('').map((s) => s.id));
  const defined = new Map<string, number>();
  const headings = new Set<string>();
  const drills: Array<{ title: string; line: number }> = [];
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
      const el = /^-\s*\[(\w[\w-]*)\]\s*"([^"]+)"(.*)$/.exec(text);
      if (!el) return;
      const [, type, name, rest] = el;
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
  return problems.sort((a, b) => a.line - b.line);
}

/** The report, as text for whoever wrote the map to act on. */
export function describeReport(levels: LevelReport[], problems: MarkdownProblem[]): string {
  const out: string[] = [];
  for (const p of problems) out.push(`problem (line ${p.line}): ${p.message}`);
  for (const level of levels) {
    out.push(
      `level "${level.title}": ${level.shapes} shapes, ${level.connectors} connectors, ` +
        `${level.crossings.length} crossing${level.crossings.length === 1 ? '' : 's'}`,
    );
    for (const [a, b] of level.crossings.slice(0, 6)) out.push(`  crossing: ${a}  ×  ${b}`);
    if (level.crossings.length > 6) out.push(`  …and ${level.crossings.length - 6} more`);
    if (level.shapes > CROWDED) {
      out.push(`  crowded: more than ${CROWDED} shapes; group related ones behind a [portal]`);
    }
    const hub = level.busiest[0];
    if (hub && hub.connectors > 6) {
      out.push(
        `  hub: "${hub.name}" has ${hub.connectors} connectors; consider splitting what it does`,
      );
    }
    if (level.unconnected.length > 0) {
      out.push(`  unconnected: ${level.unconnected.map((n) => `"${n}"`).join(', ')}`);
    }
  }
  return out.join('\n');
}

function main(argv: string[]): number {
  const args = argv.slice(2);
  const input = args.find((a) => !a.startsWith('--') && !isFlagValue(args, a));
  if (!input) {
    console.error('usage: node build.mjs map.md [--out map.mavisdraw] [--direction auto|TB|LR]');
    return 2;
  }
  const out = valueOf(args, '--out') ?? input.replace(/\.(md|markdown|txt)$/i, '') + '.mavisdraw';
  const asked = (valueOf(args, '--direction') ?? 'auto').toUpperCase();
  if (!['AUTO', 'TB', 'LR', 'BT', 'RL'].includes(asked)) {
    console.error(`--direction must be auto, TB or LR (got ${asked})`);
    return 2;
  }
  const direction = asked === 'AUTO' ? 'auto' : (asked as LayoutDirection);
  const markdown = readFileSync(input, 'utf8');
  const problems = checkMarkdown(markdown);
  const scene = layoutScene(deserializeScene(markdown), { direction });
  const file = {
    type: 'mavisdraw',
    version: 1,
    appVersion: '0.1.0',
    exportedAt: Date.now(),
    scene,
  };
  writeFileSync(out, JSON.stringify(file, null, 2) + '\n');
  console.log(`wrote ${out}`);
  console.log(describeReport(layoutReport(scene), problems));
  return 0;
}

function valueOf(args: string[], flag: string): string | undefined {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : undefined;
}

function isFlagValue(args: string[], arg: string): boolean {
  const i = args.indexOf(arg);
  return i > 0 && args[i - 1].startsWith('--');
}

if (process.argv[1] && /build\.mjs$|drawCli\.ts$/.test(process.argv[1])) {
  process.exitCode = main(process.argv);
}
