/**
 * How one repository's parts are put together, where the build says so
 * rather than a package's name: a Gradle build's modules, a .NET project's
 * references, what a .NET Aspire host starts, and the commands and services
 * of a Go module. Line-based and linear in the input (these files come from
 * pull requests too).
 */

const MAX_LINE = 4000;
const linesOf = (text: string) => text.split('\n').filter((l) => l.length <= MAX_LINE);

/** `a/b/../c` → `a/c`, from `base` ('.' for the top). */
export function normalizePath(base: string, rel: string): string {
  const parts = (base === '.' ? [] : base.split('/')).concat(rel.split('/'));
  const out: string[] = [];
  for (const p of parts) {
    if (!p || p === '.') continue;
    if (p === '..') out.pop();
    else out.push(p);
  }
  return out.length ? out.join('/') : '.';
}

// ── Gradle ────────────────────────────────────────────────────────────

export const isGradleSettings = (path: string) => /(^|\/)settings\.gradle(\.kts)?$/.test(path);

/** `// …` to the end, except in a URL. */
const withoutComment = (line: string) => line.replace(/(^|[^:])\/\/.*$/, '$1');

/**
 * The modules a `settings.gradle` includes: their Gradle path
 * (":connect:api") and the folder each is in, from the settings file's own.
 */
export function gradleModules(text: string): Map<string, string> {
  const modules = new Map<string, string>();
  let including = false;
  let brackets = 0;
  for (const raw of linesOf(text)) {
    const line = withoutComment(raw).trim();
    const moved =
      /project\s*\(\s*["']:?([^"']+)["']\s*\)\.projectDir\s*=\s*.*?["']([^"']+)["']/.exec(line);
    if (moved) {
      modules.set(`:${moved[1]}`, normalizePath('.', moved[2]));
      continue;
    }
    if (/^include\b/.test(line)) {
      including = true;
      brackets = 0;
    }
    if (!including) continue;
    for (const [, name] of line.matchAll(/["']:?([\w.:/-]+)["']/g)) {
      if (modules.size < 2000) modules.set(`:${name}`, normalizePath('.', name.replace(/:/g, '/')));
    }
    // It goes on while lines end in a comma, or its brackets are open
    for (const c of line) brackets += c === '(' ? 1 : c === ')' ? -1 : 0;
    including = brackets > 0 || line.endsWith(',') || line === 'include';
  }
  return modules;
}

/** Configurations that aren't what the module runs on. */
const GRADLE_TEST = /^\s*(test|androidTest|jmh|integrationTest|functionalTest|benchmark)\w*\b/i;

/** The modules a line of a build file depends on: `api project(':x')`, `projects.x.y`. */
function gradleProjectsIn(line: string): string[] {
  if (GRADLE_TEST.test(line)) return [];
  const out = Array.from(
    line.matchAll(/\bproject\s*\(\s*(?:path\s*[:=]\s*)?["']:?([\w.:/-]+)["']/g),
    (m) => `:${m[1]}`,
  );
  // Type-safe accessors: projects.coreData.api → ":core-data:api"
  for (const [, path] of line.matchAll(/\(\s*projects\.([A-Za-z][\w.]*)/g)) {
    out.push(
      `:${path
        .split('.')
        .filter((part) => part !== 'dependencyProject')
        .map((part) => part.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase())
        .join(':')}`,
    );
  }
  return out;
}

/** The modules a module's own build file depends on (Gradle paths). */
export function gradleProjectDeps(text: string): string[] {
  return linesOf(text).flatMap((line) => gradleProjectsIn(withoutComment(line)));
}

/** The part of a root build file about each module: `project(':x') { … }` → its lines. */
export function gradleProjectBlocks(text: string): Map<string, string> {
  const blocks = new Map<string, string>();
  let name: string | null = null;
  let body: string[] = [];
  let depth = 0;
  for (const raw of linesOf(text)) {
    const line = withoutComment(raw);
    if (name === null) {
      const start = /^\s*project\s*\(\s*["']:?([^"']+)["']\s*\)\s*\{/.exec(line);
      if (!start) continue;
      name = `:${start[1]}`;
      body = [];
      depth = 0;
    } else {
      body.push(line);
    }
    for (const c of line) {
      if (c === '{') depth++;
      else if (c === '}') depth--;
    }
    if (depth <= 0) {
      blocks.set(name, `${blocks.get(name) ?? ''}\n${body.join('\n')}`);
      name = null;
    }
  }
  return blocks;
}

// ── .NET ──────────────────────────────────────────────────────────────

/** The projects a .csproj references, as paths from its folder. */
export function projectReferences(text: string): string[] {
  return linesOf(text).flatMap((line) =>
    Array.from(line.matchAll(/<ProjectReference\s+Include="([^"]+)"/g), (m) =>
      m[1].replace(/\\/g, '/'),
    ),
  );
}

/** Whether a .csproj is something that runs (a website, a worker, a program), not a library. */
export const runsOnDotnet = (text: string): boolean =>
  /\bSdk="Microsoft\.NET\.Sdk\.(Web|Worker|BlazorWebAssembly)"/.test(text) ||
  /<OutputType>\s*(Exe|WinExe)\s*<\/OutputType>/i.test(text);

/** Whether a .csproj is a .NET Aspire host: it starts the others, and isn't one of them. */
export const isAspireHostProject = (text: string): boolean =>
  /Aspire\.AppHost\.Sdk|<IsAspireHost>\s*true|"Aspire\.Hosting\.AppHost"/i.test(text);

/** The code of a .NET Aspire host, which says what runs and what it's joined to. */
export const isAspireHost = (path: string): boolean =>
  /(^|\/)(AppHost\.cs|[^/]*AppHost\/(Program|AppHost)\.cs)$/.test(path);

/** What an Aspire host adds: a project of the repository, or a database, cache or broker. */
export interface AspirePart {
  name: string;
  /** For a project: its name with dots as underscores ("Basket_API"). */
  project?: string;
  /** For a project given by where it is: its folder, from the host's ("../Basket.API"). */
  folder?: string;
  /** Something else that runs with them: a proxy, a container. */
  runs?: boolean;
  /** For infrastructure: the topology rule it is ("postgres"). */
  technology?: string;
  /** The database's name, for one on a server. */
  database?: string;
  /** The names of the parts it's given. */
  references: string[];
}

const ASPIRE: Array<[RegExp, string]> = [
  [/^(Azure)?Postgres|^AzurePostgresFlexible/, 'postgres'],
  [/^(Azure)?SqlServer|^AzureSql/, 'sqlserver'],
  [/^MySql/, 'mysql'],
  [/^MongoDB/, 'mongodb'],
  [/^(AzureManaged)?(Redis|Valkey|Garnet)|^AzureRedis/, 'redis'],
  [/^RabbitMQ/, 'rabbitmq'],
  [/^Kafka/, 'kafka'],
  [/^Nats/, 'nats'],
  [/^AzureServiceBus/, 'servicebus'],
  [/^Elasticsearch/, 'elasticsearch'],
  [/^AzureOpenAI|^OpenAI/, 'openai'],
];

/** Statements of an Aspire host that are looked at. */
const MAX_STATEMENTS = 2000;

/** What a .NET Aspire host's code starts, and what it gives each. */
export function aspireParts(text: string): AspirePart[] {
  const parts = new Map<string, AspirePart>(); // variable → part
  const unnamed: AspirePart[] = [];
  // (each statement ends at a semicolon; strings here are names, without any)
  const statements = text
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1')
    .split(';')
    .slice(0, MAX_STATEMENTS);
  for (const raw of statements) {
    if (raw.length > 20_000) continue;
    const statement = raw.replace(/\s+/g, ' ').trim();
    const variable = /(?:var|\w+(?:<[^>]*>)?) (\w+) = /.exec(statement)?.[1];
    // Whatever's handed to it: `.WithReference(redis)`, `.WithEnvironment("Url", api)`
    const given = Array.from(statement.matchAll(/[(,] ?(\w+)(?=[,)])/g), (m) => m[1]);
    const added = /(\w+)\s*\.Add(\w+?)(?:<([^>]*)>)?\(\s*"([^"]+)"(?:\s*,\s*"([^"]+)")?/.exec(
      statement,
    );
    if (added) {
      const [, on, what, generic, name, second] = added;
      const part: AspirePart = { name, references: given };
      const project = /Projects\.(\w+)/.exec(generic ?? '')?.[1];
      if (project) part.project = project;
      else if (second && /[/\\]/.test(second)) {
        // (the project's file, or its folder)
        part.folder = second.replace(/\\/g, '/').replace(/\/[^/]+\.csproj$/, '');
      } else if (what === 'Database') {
        const server = parts.get(on);
        if (server?.technology) part.technology = server.technology;
        part.database = second ?? name;
      } else {
        const technology = ASPIRE.find(([type]) => type.test(what))?.[1];
        if (technology) part.technology = technology;
        else if (/^(Yarp|Container|NpmApp|NodeApp|ViteApp|PythonApp|Executable)$/.test(what))
          part.runs = true;
      }
      if (variable) parts.set(variable, part);
      else unnamed.push(part);
      continue;
    }
    // Its address under a name of its own: `var url = api.GetEndpoint("http")`
    const later = /^(?:.*? = )?(\w+)\s*\./.exec(statement)?.[1];
    const part = later ? parts.get(later) : undefined;
    if (!part) continue;
    if (variable && /\.GetEndpoint\(/.test(statement)) parts.set(variable, part);
    // Given more to work with, further on: `basketApi.WithReference(redis)`
    else if (/^\w+\s*\.With(Reference|Environment)\(/.test(statement))
      part.references.push(...given);
  }
  const nameOf = (variable: string) => parts.get(variable)?.name;
  return Array.from(new Set([...parts.values(), ...unnamed]), (part) => ({
    ...part,
    references: Array.from(
      new Set(part.references.map(nameOf).filter((n): n is string => !!n && n !== part.name)),
    ),
  }));
}

// ── Go ────────────────────────────────────────────────────────────────

/** Commands that help with the work rather than being part of what runs. */
const GO_TOOL =
  /^(gen|gen[-_].*|gen(?!eral)[a-z]+|.*[-_]gen|.*(check|checker|verifier|lint|linter)|import[-_].*|tools?|hack|migrate[-_].*|dev|debug|go?template|prune[-_].*|.*imports)$/;

/**
 * What a Go module runs, when it's more than one thing: the commands in its
 * `cmd/` folder and the services in its `service(s)/`. Folders (from the
 * repository's root); none when there's only one, which is the module itself.
 */
export function goPrograms(files: string[], module: string): string[] {
  const prefix = module === '.' ? '' : `${module}/`;
  const found = new Set<string>();
  for (const f of files) {
    if (!f.startsWith(prefix) || !f.endsWith('.go') || f.endsWith('_test.go')) continue;
    const [top, name, ...rest] = f.slice(prefix.length).split('/');
    // (a command's own folder holds its main file; a service's, whatever it's made of)
    const program = top === 'cmd' ? rest.length === 1 : /^services?$/.test(top) && rest.length > 0;
    if (program && name && !GO_TOOL.test(name)) found.add(`${prefix}${top}/${name}`);
  }
  return found.size > 1 ? Array.from(found).sort() : [];
}
