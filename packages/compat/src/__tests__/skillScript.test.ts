// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
// @ts-expect-error: a plain .mjs build script, without types
import { bundleSkillScript, SKILL_SCRIPT } from '../../scripts/build-skill.mjs';
import { analyzeRepo } from '../repo/analyze';
import type { CheckPayload } from '../repo/local';

/**
 * The script the check-map skill runs is a bundle committed in
 * plugins/mavisdraw: it must be built from these sources, and do on a real
 * checkout what the app does.
 */

describe('the check-map skill’s script', () => {
  it('is up to date with the analyzer (pnpm --filter @mavisdraw/compat run build:skill)', async () => {
    const built: string = await bundleSkillScript();
    expect(readFileSync(SKILL_SCRIPT, 'utf8') === built).toBe(true);
  }, 30_000);

  describe('on a git checkout', () => {
    let repo: string;
    const write = (path: string, text: string) => {
      mkdirSync(dirname(join(repo, path)), { recursive: true });
      writeFileSync(join(repo, path), text);
    };
    const git = (...args: string[]) =>
      execFileSync('git', args, { cwd: repo, stdio: ['ignore', 'pipe', 'ignore'] }).toString();
    const run = (cwd: string) =>
      JSON.parse(
        execFileSync(process.execPath, [SKILL_SCRIPT], {
          cwd,
          stdio: ['ignore', 'pipe', 'ignore'],
        }).toString(),
      ) as CheckPayload;

    const FILES: Record<string, string> = {
      'package.json': JSON.stringify({ name: 'shop', private: true, workspaces: ['apps/*'] }),
      'apps/api/package.json': JSON.stringify({
        name: '@shop/api',
        scripts: { start: 'node .' },
        dependencies: { pg: '^8' },
      }),
      'apps/api/src/index.ts': 'export {};',
      'apps/old/package.json': JSON.stringify({ name: '@shop/old', scripts: { start: 'node .' } }),
      '.gitignore': 'secrets/\n',
    };

    beforeAll(() => {
      repo = mkdtempSync(join(tmpdir(), 'mavisdraw-skill-'));
      for (const [path, text] of Object.entries(FILES)) write(path, text);
      git('init', '-q', '-b', 'main');
      git('remote', 'add', 'origin', 'git@github.com:acme/shop.git');
      git('add', '-A');
      git('-c', 'user.email=t@example.com', '-c', 'user.name=t', 'commit', '-q', '-m', 'init');
      // Work in progress: a new service not committed yet, one removed, an
      // ignored folder, and a .env with a secret in it
      write(
        'apps/billing/package.json',
        JSON.stringify({ name: '@shop/billing', scripts: { start: 'node .' } }),
      );
      write('apps/billing/.env', 'STRIPE_KEY=sk_live_hunter2\n');
      write('secrets/package.json', JSON.stringify({ name: 'not-ours' }));
      rmSync(join(repo, 'apps/old'), { recursive: true });
    });
    afterAll(() => rmSync(repo, { recursive: true, force: true }));

    it('analyzes the working tree as it is, from anywhere inside it', () => {
      const payload = run(join(repo, 'apps/api/src'));
      expect(payload).toMatchObject({
        repository: 'acme/shop',
        ref: 'main',
        dirty: true,
      });
      expect(payload.commit).toMatch(/^[0-9a-f]{7,}$/);
      expect(payload.model.components.map((c) => c.id).sort()).toEqual([
        'apps/api',
        'apps/billing',
      ]);
      expect(JSON.stringify(payload)).not.toContain('hunter2');
    });

    it('finds what the analyzer finds from the same files', () => {
      // In git's order (tracked, then new), without what's been deleted
      const files = git('ls-files', '--cached', '--others', '--exclude-standard')
        .split('\n')
        .filter((f) => f && !f.startsWith('apps/old/'));
      expect(files).toContain('apps/billing/package.json');
      const contents = new Map(files.map((f) => [f, readFileSync(join(repo, f), 'utf8')]));
      const direct = analyzeRepo({
        name: 'shop',
        owner: 'acme',
        files,
        read: (p) => contents.get(p),
      });
      expect(run(repo).model).toEqual(direct);
    });
  });
});
