/**
 * The check-map skill's script: prints the architecture of the checkout it's
 * run in, as JSON, for the agent to send to MavisDraw's check_code tool.
 *
 *   node analyze.mjs [folder]
 *
 * Bundled (with everything it needs) into
 * plugins/mavisdraw/skills/check-map/scripts/analyze.mjs by
 * `pnpm --filter @mavisdraw/compat run build:skill`. Reads the file list,
 * manifests, and the code of services that use a message broker (for the names
 * of topics and queues), never `.env`; prints no code, sends nothing anywhere.
 */
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { isRelevantPath } from './analyze.js';
import { checkPayload } from './local.js';

const git = (cwd: string, args: string[]): string | null => {
  try {
    return execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      maxBuffer: 256 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    return null;
  }
};

/** Files in a folder that isn't a git repository, without what the analyzer skips. */
function walk(root: string, dir = '', out: string[] = []): string[] {
  for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
    const path = dir ? `${dir}/${entry.name}` : entry.name;
    if (!isRelevantPath(path)) continue;
    if (entry.isDirectory()) walk(root, path, out);
    else if (entry.isFile()) out.push(path);
  }
  return out;
}

function main(): void {
  const arg = process.argv[2];
  if (arg === '--help' || arg === '-h') {
    process.stdout.write('Usage: node analyze.mjs [folder]\n');
    return;
  }
  const start = resolve(arg ?? '.');
  // From anywhere inside a repository: its root
  const top = git(start, ['rev-parse', '--show-toplevel'])?.trim();
  const root = top || start;
  const listed = top
    ? git(root, ['ls-files', '--cached', '--others', '--exclude-standard', '-z'])
    : null;
  const files = listed !== null ? listed.split('\0').filter(Boolean) : walk(root);
  const size = (path: string) => {
    try {
      const s = statSync(join(root, path));
      return s.isFile() ? s.size : null;
    } catch {
      return null;
    }
  };
  const ref = top ? git(root, ['rev-parse', '--abbrev-ref', 'HEAD'])?.trim() : null;
  const payload = checkPayload({
    name: basename(root),
    files,
    size,
    read: (path) => readFileSync(join(root, path), 'utf8'),
    remote: top ? (git(root, ['remote', 'get-url', 'origin'])?.trim() ?? null) : null,
    ref: ref && ref !== 'HEAD' ? ref : null,
    commit: top ? (git(root, ['rev-parse', '--short', 'HEAD'])?.trim() ?? null) : null,
    dirty: top ? (git(root, ['status', '--porcelain'])?.trim() ?? '') !== '' : false,
  });
  process.stdout.write(`${JSON.stringify(payload)}\n`);
  const { components, resources } = payload.model;
  process.stderr.write(
    `${payload.repository ?? payload.folder}: ${components.length} components, ${resources.length} databases, topics and services, ${payload.leads.length} leads\n`,
  );
}

main();
