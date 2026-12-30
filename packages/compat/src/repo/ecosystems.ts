/**
 * The libraries a component depends on, from whichever build files it has:
 * package.json, requirements*.txt, pyproject.toml, setup.py, Pipfile, go.mod,
 * pom.xml, build.gradle(.kts), Cargo.toml, *.csproj, Gemfile, composer.json,
 * mix.exs. Names are as the topology rules write them: npm/PyPI/crate/NuGet/gem
 * names, Go module paths, Maven "group:artifact". Line-based and linear in the
 * input (these files come from pull requests too).
 */

const MAX_LINE = 4000;

/** Lines of a file, skipping absurdly long ones. */
const linesOf = (text: string) => text.split('\n').filter((l) => l.length <= MAX_LINE);

/** Build files that list a component's dependencies (besides package.json). */
export function isDependencyFile(base: string): boolean {
  return (
    /^requirements([-_.][\w.-]+)?\.txt$/.test(base) ||
    base === 'pyproject.toml' ||
    base === 'setup.py' ||
    base === 'Pipfile' ||
    base === 'go.mod' ||
    base === 'pom.xml' ||
    base === 'build.gradle' ||
    base === 'build.gradle.kts' ||
    base === 'Cargo.toml' ||
    base === 'Gemfile' ||
    base === 'composer.json' ||
    base === 'mix.exs' ||
    base.endsWith('.csproj')
  );
}

/** Dependency names in one build file (by its file name). */
export function dependenciesIn(base: string, text: string): string[] {
  if (base === 'package.json') return packageJsonDeps(text);
  if (/^requirements/.test(base)) return requirementsDeps(text);
  if (base === 'pyproject.toml') return pyprojectDeps(text);
  if (base === 'go.mod') return goModDeps(text);
  if (base === 'pom.xml') return pomDeps(text);
  if (base.startsWith('build.gradle')) return gradleDeps(text);
  if (base === 'Cargo.toml') return cargoDeps(text);
  if (base.endsWith('.csproj')) return csprojDeps(text);
  if (base === 'Gemfile') return named(text, /^\s*gem\s*\(?\s*["']([\w.-]+)["']/);
  if (base === 'mix.exs') return named(text, /^\s*\{:(\w+),/);
  if (base === 'setup.py') return setupPyDeps(text);
  if (base === 'Pipfile') return pipfileDeps(text);
  if (base === 'composer.json') return composerDeps(text);
  return [];
}

/** What `line` matches, one a line at most (`gem 'pg'`, `{:postgrex, "~> 0.17"}`). */
function named(text: string, line: RegExp): string[] {
  return linesOf(text).flatMap((l) => line.exec(l)?.[1].toLowerCase() ?? []);
}

/** `install_requires=["celery>=5", 'psycopg2']`. */
function setupPyDeps(text: string): string[] {
  const at = text.indexOf('install_requires');
  if (at < 0) return [];
  const open = text.indexOf('[', at);
  const close = open < 0 ? -1 : text.indexOf(']', open);
  // (extras in names, "psycopg[binary]", end the list early: what's before still counts)
  if (close < 0) return [];
  const list = text.slice(open, Math.min(close, open + 20_000));
  return Array.from(list.matchAll(/["']([A-Za-z0-9][\w.-]*)/g), (m) => m[1].toLowerCase());
}

/** Keys of `[packages]`. */
function pipfileDeps(text: string): string[] {
  const out: string[] = [];
  let inPackages = false;
  for (const raw of linesOf(text)) {
    const line = raw.trim();
    if (line.startsWith('[')) {
      inPackages = line === '[packages]';
      continue;
    }
    const m = inPackages && /^"?([A-Za-z0-9][\w.-]*)"?\s*=/.exec(line);
    if (m) out.push(m[1].toLowerCase());
  }
  return out;
}

/** `"require": {"predis/predis": "^2.0"}` (not PHP itself or its extensions). */
function composerDeps(text: string): string[] {
  try {
    const { require } = JSON.parse(text) as { require?: Record<string, string> };
    return Object.keys(require ?? {})
      .filter((name) => name.includes('/'))
      .map((name) => name.toLowerCase());
  } catch {
    return [];
  }
}

function packageJsonDeps(text: string): string[] {
  try {
    const pkg = JSON.parse(text) as Record<string, Record<string, string> | undefined>;
    return [
      ...Object.keys(pkg.dependencies ?? {}),
      ...Object.keys(pkg.peerDependencies ?? {}),
      ...Object.keys(pkg.optionalDependencies ?? {}),
    ];
  } catch {
    return [];
  }
}

/** "kafka-python==2.0", "psycopg[binary]>=3", "-r base.txt" (skipped). */
function requirementsDeps(text: string): string[] {
  const out: string[] = [];
  for (const raw of linesOf(text)) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || line.startsWith('-')) continue;
    const m = /^([A-Za-z0-9][A-Za-z0-9._-]*)/.exec(line);
    if (m) out.push(m[1].toLowerCase());
  }
  return out;
}

/** PEP 621 `dependencies = [...]` and Poetry's `[tool.poetry.dependencies]`. */
function pyprojectDeps(text: string): string[] {
  const out: string[] = [];
  let section = '';
  let inList = false;
  for (const raw of linesOf(text)) {
    const line = raw.trim();
    if (line.startsWith('[')) {
      section = line;
      inList = false;
      continue;
    }
    if (section === '[project]') {
      if (/^dependencies\s*=\s*\[/.test(line)) inList = true;
      if (inList) {
        for (const q of line.matchAll(/["']([A-Za-z0-9][A-Za-z0-9._-]*)/g))
          out.push(q[1].toLowerCase());
        if (line.includes(']')) inList = false;
      }
    } else if (/^\[tool\.poetry(\.group\.[\w-]+)?\.dependencies\]$/.test(section)) {
      const m = /^([A-Za-z0-9][A-Za-z0-9._-]*)\s*=/.exec(line);
      if (m && m[1] !== 'python') out.push(m[1].toLowerCase());
    }
  }
  return out;
}

/** `require ( github.com/x/y v1 )` and single-line `require x v1`; not what others need (`// indirect`). */
function goModDeps(text: string): string[] {
  const out: string[] = [];
  let inBlock = false;
  for (const raw of linesOf(text)) {
    const line = raw.trim();
    if (line.endsWith('// indirect')) continue;
    if (/^require\s*\($/.test(line)) {
      inBlock = true;
      continue;
    }
    if (inBlock && line === ')') {
      inBlock = false;
      continue;
    }
    const m = inBlock ? /^([^\s/]+\/\S+)\s/.exec(line) : /^require\s+(\S+)\s/.exec(line);
    if (m) out.push(m[1].toLowerCase());
  }
  return out;
}

/** `<dependency><groupId>g</groupId><artifactId>a</artifactId>` → "g:a". */
function pomDeps(text: string): string[] {
  const out: string[] = [];
  const blocks = text.split('<dependency>').slice(1, 500);
  for (const block of blocks) {
    const end = block.indexOf('</dependency>');
    const body = end >= 0 ? block.slice(0, end) : block.slice(0, 2000);
    const g = /<groupId>\s*([\w.-]+)\s*<\/groupId>/.exec(body)?.[1];
    const a = /<artifactId>\s*([\w.-]+)\s*<\/artifactId>/.exec(body)?.[1];
    if (g && a) out.push(`${g}:${a}`.toLowerCase());
  }
  return out;
}

/** `implementation("g:a:v")`, `implementation 'g:a:v'`, `group: 'g', name: 'a'`. */
function gradleDeps(text: string): string[] {
  const out: string[] = [];
  for (const line of linesOf(text)) {
    for (const m of line.matchAll(/["']([\w.-]+):([\w.-]+)(:[^"']*)?["']/g)) {
      out.push(`${m[1]}:${m[2]}`.toLowerCase());
    }
    const g = /group\s*[:=]\s*["']([\w.-]+)["']/.exec(line)?.[1];
    const n = /name\s*[:=]\s*["']([\w.-]+)["']/.exec(line)?.[1];
    if (g && n) out.push(`${g}:${n}`.toLowerCase());
  }
  return out;
}

/** Keys of `[dependencies]` (and `[dependencies.x]` tables). */
function cargoDeps(text: string): string[] {
  const out: string[] = [];
  let inDeps = false;
  for (const raw of linesOf(text)) {
    const line = raw.trim();
    if (line.startsWith('[')) {
      const table = /^\[(?:target\.[^\]]+\.)?dependencies(?:\.([\w-]+))?\]$/.exec(line);
      inDeps = !!table && !table[1];
      if (table?.[1]) out.push(table[1].toLowerCase());
      continue;
    }
    if (!inDeps) continue;
    const m = /^([A-Za-z0-9_-]+)\s*=/.exec(line);
    if (m) out.push(m[1].toLowerCase());
  }
  return out;
}

/** `<PackageReference Include="Confluent.Kafka" ...>`. */
function csprojDeps(text: string): string[] {
  const out: string[] = [];
  for (const line of linesOf(text)) {
    for (const m of line.matchAll(/<PackageReference\s+Include="([\w.-]+)"/g)) {
      out.push(m[1].toLowerCase());
    }
  }
  return out;
}

/**
 * A Maven project's own groupId (its parent's when it inherits one), so
 * libraries from the same group can be told apart from everyone else's.
 */
export function groupIn(text: string): string | undefined {
  const parent = /<parent>([\s\S]{0,4000}?)<\/parent>/.exec(text);
  const own = text
    .replace(/<parent>[\s\S]{0,4000}?<\/parent>/, '')
    .split(/<(?:dependencies|dependencyManagement|build|profiles)>/)[0];
  const group = /<groupId>\s*([\w.-]+)\s*<\/groupId>/;
  return group.exec(own)?.[1] ?? (parent ? group.exec(parent[1])?.[1] : undefined);
}

/** A component's name from its build file, when it has one. */
export function nameIn(base: string, text: string): string | undefined {
  if (base === 'pom.xml') {
    // The project's own artifactId: the first one outside <parent>
    const withoutParent = text.replace(/<parent>[\s\S]{0,4000}?<\/parent>/, '');
    return /<artifactId>\s*([\w.-]+)\s*<\/artifactId>/.exec(withoutParent)?.[1];
  }
  if (base.endsWith('.csproj')) return base.replace(/\.csproj$/, '');
  if (base === 'mix.exs') return /\bapp:\s*:(\w+)/.exec(text)?.[1];
  if (base === 'composer.json') {
    try {
      const { name } = JSON.parse(text) as { name?: unknown };
      return typeof name === 'string' ? name.split('/').pop() : undefined;
    } catch {
      return undefined;
    }
  }
  return undefined;
}
