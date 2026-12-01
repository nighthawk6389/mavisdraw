/**
 * Bundles the check-map skill's script (src/repo/skillCli.ts and everything
 * it imports) into one file the plugin ships, runnable with plain Node.
 * Readable on purpose: people can see what runs on their computer.
 *
 *   node scripts/build-skill.mjs          write it
 *   node scripts/build-skill.mjs --check  fail if the committed one is stale
 */
import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const packageDir = resolve(here, '..');
export const SKILL_SCRIPT = resolve(
  packageDir,
  '../../plugins/mavisdraw/skills/check-map/scripts/analyze.mjs',
);

/** The draw-map skill's script: Markdown in, a laid-out .mavisdraw file out. */
export const DRAW_SCRIPT = resolve(
  packageDir,
  '../../plugins/mavisdraw/skills/draw-map/scripts/build.mjs',
);

/**
 * The draw-map script's bundle. The other packages are bundled from their
 * sources (not their builds), so it's the same however they were built.
 */
export async function bundleDrawScript() {
  const result = await build({
    absWorkingDir: packageDir,
    entryPoints: ['src/draw/drawCli.ts'],
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node18',
    write: false,
    legalComments: 'inline',
    logLevel: 'silent',
    alias: {
      '@mavisdraw/llm': resolve(packageDir, '../llm/src/index.ts'),
      '@mavisdraw/export/layout': resolve(packageDir, '../export/src/layoutScene.ts'),
      '@mavisdraw/export/stencils': resolve(packageDir, '../export/src/stencils.ts'),
    },
    banner: {
      js: [
        '#!/usr/bin/env node',
        '// MavisDraw draw-map: lays out a map written in MavisDraw Markdown as a .mavisdraw file.',
        '// Generated from packages/compat/src/draw/drawCli.ts; do not edit by hand',
        '// (pnpm --filter @mavisdraw/compat run build:skill).',
        "import { createRequire as __createRequire } from 'node:module';",
        'const require = __createRequire(import.meta.url);',
      ].join('\n'),
    },
  });
  return result.outputFiles[0].text;
}

/** The bundle's text (the same for the same sources, wherever it's built). */
export async function bundleSkillScript() {
  const result = await build({
    absWorkingDir: packageDir,
    entryPoints: ['src/repo/skillCli.ts'],
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node18',
    write: false,
    legalComments: 'inline',
    logLevel: 'silent',
    banner: {
      js: [
        '#!/usr/bin/env node',
        '// MavisDraw check-map: prints the architecture of the checkout it runs in.',
        '// Generated from packages/compat/src/repo/skillCli.ts; do not edit by hand',
        '// (pnpm --filter @mavisdraw/compat run build:skill).',
        // The YAML parser is CommonJS and requires Node's own modules
        "import { createRequire as __createRequire } from 'node:module';",
        'const require = __createRequire(import.meta.url);',
      ].join('\n'),
    },
  });
  return result.outputFiles[0].text;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const [path, text] of [
    [SKILL_SCRIPT, await bundleSkillScript()],
    [DRAW_SCRIPT, await bundleDrawScript()],
  ]) {
    if (process.argv.includes('--check')) {
      let current = '';
      try {
        current = readFileSync(path, 'utf8');
      } catch {
        /* missing: stale */
      }
      if (current !== text) {
        console.error(
          `${path} is out of date: run pnpm --filter @mavisdraw/compat run build:skill`,
        );
        process.exit(1);
      }
    } else {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, text);
      console.log(`wrote ${path} (${Math.round(text.length / 1024)} KB)`);
    }
  }
}
