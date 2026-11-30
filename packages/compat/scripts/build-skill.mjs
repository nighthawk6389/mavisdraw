/**
 * Bundles the check-map skill's script (src/repo/skillCli.ts and everything
 * it imports) into one file the plugin ships, runnable with plain Node.
 * Readable on purpose: people can see what runs on their computer.
 *
 *   node scripts/build-skill.mjs          write it
 *   node scripts/build-skill.mjs --check  fail if the committed one is stale
 */
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const packageDir = resolve(here, '..');
export const SKILL_SCRIPT = resolve(
  packageDir,
  '../../plugins/mavisdraw/skills/check-map/scripts/analyze.mjs',
);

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
  const text = await bundleSkillScript();
  if (process.argv.includes('--check')) {
    let current = '';
    try {
      current = readFileSync(SKILL_SCRIPT, 'utf8');
    } catch {
      /* missing: stale */
    }
    if (current !== text) {
      console.error(
        `${SKILL_SCRIPT} is out of date: run pnpm --filter @mavisdraw/compat run build:skill`,
      );
      process.exit(1);
    }
  } else {
    writeFileSync(SKILL_SCRIPT, text);
    console.log(`wrote ${SKILL_SCRIPT} (${Math.round(text.length / 1024)} KB)`);
  }
}
