/**
 * The architecture investigator's skills: reading, listing and searching
 * code, finding the repository behind a library or image, reading API
 * contracts, and recording what it established.
 *
 * Everything here is read-only and scoped: the repositories linked to the
 * map, plus (when the person running it allows) their owners' other
 * repositories. Repository content is written by whoever can change those
 * repositories, so nothing the model reads can widen that scope, and a
 * finding is only accepted with evidence from a file it actually read.
 */
import type Anthropic from '@anthropic-ai/sdk';
import { parse } from 'yaml';
import { z } from 'zod';
import { ruleId, type LinkHow, type RepoModel, type TechnologyRule } from '@mavisdraw/compat/repo';
import { GitHubError, type CodeSearchHit } from './githubService.js';

export interface RepoRef {
  owner: string;
  repo: string;
  /** Branch, tag or commit (null: the default branch). */
  ref: string | null;
}

/** GitHub as the investigator sees it (a fake in tests). */
export interface CodeHost {
  files(r: RepoRef): Promise<{ files: string[]; truncated: boolean }>;
  read(r: RepoRef, path: string): Promise<string>;
  /** `query` carries its scope (repo:/org:/user: qualifiers). */
  search(query: string): Promise<CodeSearchHit[]>;
  ownerRepos(owner: string): Promise<Array<{ name: string; description: string | null }>>;
}

/** What one investigation may spend. */
export const LIMITS = {
  /** Model turns. */
  steps: 30,
  /** Distinct files read. */
  reads: 50,
  searches: 12,
  /** find_repository calls. */
  lookups: 8,
  findings: 25,
  /** Lines returned by one read_file call. */
  readLines: 400,
  /** Bytes of one file kept. */
  fileBytes: 300_000,
  /** Paths returned by one list_files call. */
  listEntries: 400,
  searchHits: 20,
} as const;

export interface Evidence {
  repository: string;
  path: string;
  line?: number;
  quote?: string;
}

/** A fact the investigator established, waiting for someone to add it to the map. */
export interface Finding {
  /** The component of the mapped repository it's about (its id). */
  from: string;
  fromName: string;
  relation: LinkHow;
  target: {
    name: string;
    kind: 'service' | 'datastore' | 'cache' | 'queue' | 'external';
    technology?: string;
    detail?: 'database' | 'topic' | 'queue';
    /** The repository behind it ("owner/name"), when found. */
    repository?: string;
    /** When it's another component of the mapped repository: its id. */
    component?: string;
  };
  summary: string;
  evidence: Evidence[];
  confidence: 'high' | 'medium' | 'low';
  /** How to recognise it next time without an investigation. */
  rule?: TechnologyRule;
  status: 'new' | 'accepted' | 'dismissed';
}

// ── Scope ─────────────────────────────────────────────────────────────

const NAME = /^[A-Za-z0-9_.-]{1,100}$/;

/** Which repositories an investigation may read. */
export class InvestigationScope {
  /** Owners whose other repositories may be read (empty: only the linked ones). */
  readonly owners: string[];

  constructor(
    readonly linked: RepoRef[],
    crossRepo: boolean,
  ) {
    this.owners = crossRepo ? Array.from(new Set(linked.map((r) => r.owner.toLowerCase()))) : [];
  }

  get crossRepo(): boolean {
    return this.owners.length > 0;
  }

  /** "owner/name" → the repository, or why it can't be read. */
  resolve(name: string): RepoRef | { error: string } {
    const [owner, repo, ...rest] = name.trim().split('/');
    const dots = (n: string) => /^\.+$/.test(n);
    if (
      !owner ||
      !repo ||
      rest.length ||
      !NAME.test(owner) ||
      !NAME.test(repo) ||
      dots(owner) ||
      dots(repo)
    ) {
      return { error: `"${name}" isn't a repository name (owner/name).` };
    }
    const linked = this.linked.find(
      (r) => `${r.owner}/${r.repo}`.toLowerCase() === `${owner}/${repo}`.toLowerCase(),
    );
    if (linked) return linked;
    if (this.owners.includes(owner.toLowerCase())) return { owner, repo, ref: null };
    return {
      error: this.crossRepo
        ? `${owner}/${repo} isn't in reach: only repositories of ${this.owners.join(', ')} can be read.`
        : `${owner}/${repo} isn't linked to this map, and looking in other repositories is off for this investigation.`,
    };
  }

  /** Where a code search looks: one repository, or everything in reach. */
  searchScope(repository?: string): string | { error: string } {
    if (repository) {
      const r = this.resolve(repository);
      return 'error' in r ? r : `repo:${r.owner}/${r.repo}`;
    }
    return this.crossRepo
      ? this.owners.map((o) => `org:${o}`).join(' ')
      : this.linked.map((r) => `repo:${r.owner}/${r.repo}`).join(' ');
  }

  describe(): string {
    const linked = this.linked.map((r) => `${r.owner}/${r.repo}`).join(', ');
    return this.crossRepo
      ? `${linked} (linked to the map), and any other repository of ${this.owners.join(', ')}`
      : `${linked} (linked to the map) only`;
  }
}

// ── Tool definitions (what the model sees) ────────────────────────────

const repositoryProp = { type: 'string', description: 'owner/name' } as const;

export const TOOL_DEFINITIONS: Anthropic.Beta.BetaTool[] = [
  {
    name: 'list_files',
    description:
      'List the files of a repository, or of one folder in it. Large folders are summarised by subfolder with file counts.',
    input_schema: {
      type: 'object',
      properties: {
        repository: repositoryProp,
        path: { type: 'string', description: 'Folder to list; leave out for the whole repository' },
      },
      required: ['repository'],
      additionalProperties: false,
    },
  },
  {
    name: 'read_file',
    description: `Read a file, with line numbers. At most ${LIMITS.readLines} lines per call: use start_line and end_line for the part you need. Findings can only cite files read with this tool.`,
    input_schema: {
      type: 'object',
      properties: {
        repository: repositoryProp,
        path: { type: 'string' },
        start_line: { type: 'integer', minimum: 1 },
        end_line: { type: 'integer', minimum: 1 },
      },
      required: ['repository', 'path'],
      additionalProperties: false,
    },
  },
  {
    name: 'search_code',
    description:
      'Search code with GitHub code search (default branches only). The query can use qualifiers like filename:, path:, language: and extension:; where it looks is set for you (one repository if you name it, else everything in reach), so leave out repo:, org: and user:.',
    input_schema: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        repository: { ...repositoryProp, description: 'Only this repository (owner/name)' },
      },
      required: ['query'],
      additionalProperties: false,
    },
  },
  {
    name: 'find_repository',
    description:
      'Find which repository in reach publishes a library (npm, PyPI, Maven "group:artifact", Go module), builds an image, or runs at a host name. Returns candidates with why each matched. Only when looking in other repositories is on.',
    input_schema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'The library, image or host name' },
        kind: { type: 'string', enum: ['package', 'image', 'host'] },
      },
      required: ['name', 'kind'],
      additionalProperties: false,
    },
  },
  {
    name: 'read_contracts',
    description:
      'Summarise the API contracts in a repository: OpenAPI/Swagger (endpoints), AsyncAPI (channels and topics), protobuf (gRPC services) and GraphQL schemas. The files it reads count as read for evidence.',
    input_schema: {
      type: 'object',
      properties: { repository: repositoryProp },
      required: ['repository'],
      additionalProperties: false,
    },
  },
  {
    name: 'record_finding',
    description:
      'Record one thing a component of the mapped repository talks to, with evidence from files you read. Use a rule when what identifies it (a library, image, setting or URL scheme) will mean the same thing wherever it appears.',
    input_schema: {
      type: 'object',
      properties: {
        from: { type: 'string', description: 'The component, by its path or name as listed' },
        relation: {
          type: 'string',
          enum: ['calls', 'reads-writes', 'caches', 'publishes', 'consumes', 'uses'],
        },
        target: {
          type: 'object',
          properties: {
            name: {
              type: 'string',
              description: 'What it talks to ("Ledger", "order-placed", "orders")',
            },
            kind: { type: 'string', enum: ['service', 'datastore', 'cache', 'queue', 'external'] },
            technology: {
              type: 'string',
              description:
                'For a database, topic or queue: what it runs on ("PostgreSQL", "Kafka")',
            },
            detail: { type: 'string', enum: ['database', 'topic', 'queue'] },
            repository: { ...repositoryProp, description: 'The repository behind it, when found' },
          },
          required: ['name', 'kind'],
          additionalProperties: false,
        },
        summary: { type: 'string', description: 'One sentence: what it is and how it is used' },
        evidence: {
          type: 'array',
          minItems: 1,
          maxItems: 5,
          items: {
            type: 'object',
            properties: {
              repository: repositoryProp,
              path: { type: 'string' },
              line: { type: 'integer', minimum: 1 },
              quote: {
                type: 'string',
                description: 'A short exact excerpt from that line or near it',
              },
            },
            required: ['repository', 'path'],
            additionalProperties: false,
          },
        },
        confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
        rule: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            kind: { type: 'string', enum: ['datastore', 'cache', 'queue', 'external'] },
            packages: { type: 'array', items: { type: 'string' } },
            images: { type: 'array', items: { type: 'string' } },
            env: { type: 'array', items: { type: 'string' } },
            schemes: { type: 'array', items: { type: 'string' } },
            topicEnv: { type: 'array', items: { type: 'string' } },
          },
          required: ['name', 'kind'],
          additionalProperties: false,
        },
      },
      required: ['from', 'relation', 'target', 'summary', 'evidence', 'confidence'],
      additionalProperties: false,
    },
  },
];

// ── Input validation (the model's arguments are untrusted output) ─────

const repository = z.string().min(1).max(201);
const filePath = z.string().min(1).max(500);
const pattern = z.string().min(1).max(200);
const patterns = z.array(pattern).max(10).optional();

const INPUTS = {
  list_files: z.object({ repository, path: z.string().max(500).optional() }).strict(),
  read_file: z
    .object({
      repository,
      path: filePath,
      start_line: z.number().int().positive().optional(),
      end_line: z.number().int().positive().optional(),
    })
    .strict(),
  search_code: z
    .object({ query: z.string().min(1).max(200), repository: repository.optional() })
    .strict(),
  find_repository: z
    .object({ name: z.string().min(1).max(200), kind: z.enum(['package', 'image', 'host']) })
    .strict(),
  read_contracts: z.object({ repository }).strict(),
  record_finding: z
    .object({
      from: z.string().min(1).max(300),
      relation: z.enum(['calls', 'reads-writes', 'caches', 'publishes', 'consumes', 'uses']),
      target: z
        .object({
          name: z.string().trim().min(1).max(120),
          kind: z.enum(['service', 'datastore', 'cache', 'queue', 'external']),
          technology: z.string().trim().min(1).max(80).optional(),
          detail: z.enum(['database', 'topic', 'queue']).optional(),
          repository: repository.optional(),
        })
        .strict(),
      summary: z.string().trim().min(1).max(400),
      evidence: z
        .array(
          z
            .object({
              repository,
              path: filePath,
              line: z.number().int().positive().optional(),
              quote: z.string().max(300).optional(),
            })
            .strict(),
        )
        .min(1)
        .max(5),
      confidence: z.enum(['high', 'medium', 'low']),
      rule: z
        .object({
          name: z.string().trim().min(1).max(80),
          kind: z.enum(['datastore', 'cache', 'queue', 'external']),
          packages: patterns,
          images: patterns,
          env: patterns,
          schemes: patterns,
          topicEnv: patterns,
        })
        .strict()
        .optional(),
    })
    .strict(),
} as const;

export type ToolName = keyof typeof INPUTS;
export const TOOL_NAMES = Object.keys(INPUTS) as ToolName[];

// ── Running the tools ─────────────────────────────────────────────────

export interface ToolContext {
  host: CodeHost;
  scope: InvestigationScope;
  model: RepoModel;
  /** "owner/name/path" → what read_file (or read_contracts) read. */
  ledger: Map<string, string>;
  counters: { reads: number; searches: number; lookups: number };
  findings: Finding[];
  /** A finding was recorded (index into `findings`), or more evidence added to one. */
  onFinding: (finding: Finding, index: number) => void;
  /** Cached repository file lists and owners' repositories. */
  cache?: {
    files: Map<string, { files: string[]; truncated: boolean }>;
    repos: Map<string, Array<{ name: string; description: string | null }>>;
  };
}

export interface ToolOutcome {
  /** What the model gets back. */
  content: string;
  isError?: boolean;
  /** A line for the person watching ("Reading acme/ledger/README.md"). */
  progress?: string;
}

const fail = (content: string): ToolOutcome => ({ content, isError: true });
const key = (r: RepoRef, path: string) => `${r.owner}/${r.repo}/${path}`.toLowerCase();
const label = (r: RepoRef) => `${r.owner}/${r.repo}`;
const cleanPath = (p: string) =>
  p
    .trim()
    .replace(/^\.?\/+/, '')
    .replace(/\/+$/, '');

export async function runTool(
  name: string,
  input: unknown,
  ctx: ToolContext,
): Promise<ToolOutcome> {
  if (!(name in INPUTS)) return fail(`There's no tool called ${name}.`);
  const parsed = INPUTS[name as ToolName].safeParse(input);
  if (!parsed.success) {
    return fail(
      `Invalid input for ${name}: ${parsed.error.issues
        .slice(0, 3)
        .map((i) => `${i.path.join('.') || 'input'}: ${i.message}`)
        .join('; ')}`,
    );
  }
  ctx.cache ??= { files: new Map(), repos: new Map() };
  try {
    switch (name as ToolName) {
      case 'list_files':
        return await listFiles(parsed.data as z.infer<typeof INPUTS.list_files>, ctx);
      case 'read_file':
        return await readFile(parsed.data as z.infer<typeof INPUTS.read_file>, ctx);
      case 'search_code':
        return await searchCodeTool(parsed.data as z.infer<typeof INPUTS.search_code>, ctx);
      case 'find_repository':
        return await findRepository(parsed.data as z.infer<typeof INPUTS.find_repository>, ctx);
      case 'read_contracts':
        return await readContracts(parsed.data as z.infer<typeof INPUTS.read_contracts>, ctx);
      case 'record_finding':
        return recordFinding(parsed.data as z.infer<typeof INPUTS.record_finding>, ctx);
    }
  } catch (err) {
    if (err instanceof GitHubError) {
      if (err.statusCode === 404) return fail('Not found (or not visible to this GitHub account).');
      if (err.statusCode === 429)
        return fail('GitHub’s rate limit was reached: read files directly, or finish.');
      return fail(`GitHub said: ${err.message}`);
    }
    throw err;
  }
  return fail(`There's no tool called ${name}.`);
}

async function filesOf(r: RepoRef, ctx: ToolContext) {
  const k = label(r).toLowerCase();
  let list = ctx.cache!.files.get(k);
  if (!list) {
    list = await ctx.host.files(r);
    ctx.cache!.files.set(k, list);
  }
  return list;
}

async function listFiles(
  input: { repository: string; path?: string },
  ctx: ToolContext,
): Promise<ToolOutcome> {
  const r = ctx.scope.resolve(input.repository);
  if ('error' in r) return fail(r.error);
  const prefix = cleanPath(input.path ?? '');
  const { files, truncated } = await filesOf(r, ctx);
  const inside = files.filter((f) => !prefix || f.startsWith(`${prefix}/`));
  const progress = `Listing ${label(r)}${prefix ? `/${prefix}` : ''}`;
  if (inside.length === 0) return { content: `Nothing under ${prefix || 'the root'}.`, progress };
  let lines: string[];
  if (inside.length <= LIMITS.listEntries) {
    lines = inside;
  } else {
    // Too many: the next level down, with how many files each folder holds
    const counts = new Map<string, number>();
    for (const f of inside) {
      const rest = prefix ? f.slice(prefix.length + 1) : f;
      const top = rest.includes('/') ? `${rest.split('/')[0]}/` : rest;
      counts.set(top, (counts.get(top) ?? 0) + 1);
    }
    lines = Array.from(counts, ([entry, n]) =>
      entry.endsWith('/')
        ? `${prefix ? `${prefix}/` : ''}${entry} (${n} files)`
        : `${prefix ? `${prefix}/` : ''}${entry}`,
    ).slice(0, LIMITS.listEntries);
  }
  const note = truncated ? '\n(GitHub returned only part of this repository’s file list.)' : '';
  return { content: `${inside.length} files\n${lines.join('\n')}${note}`, progress };
}

async function readFile(
  input: { repository: string; path: string; start_line?: number; end_line?: number },
  ctx: ToolContext,
): Promise<ToolOutcome> {
  const r = ctx.scope.resolve(input.repository);
  if ('error' in r) return fail(r.error);
  const path = cleanPath(input.path);
  const k = key(r, path);
  let text = ctx.ledger.get(k);
  if (text === undefined) {
    if (ctx.counters.reads >= LIMITS.reads) {
      return fail('The file-reading budget is spent: record what you have and finish.');
    }
    ctx.counters.reads++;
    text = (await ctx.host.read(r, path)).slice(0, LIMITS.fileBytes);
    if (text.includes('\u0000')) return fail('That’s a binary file.');
    ctx.ledger.set(k, text);
  }
  const all = text.split('\n');
  const start = Math.min(Math.max(1, input.start_line ?? 1), all.length);
  const end = Math.min(
    all.length,
    input.end_line ?? start + LIMITS.readLines - 1,
    start + LIMITS.readLines - 1,
  );
  const width = String(end).length;
  const body = all
    .slice(start - 1, end)
    .map(
      (line, i) =>
        `${String(start + i).padStart(width)}| ${line.length > 500 ? `${line.slice(0, 500)}…` : line}`,
    )
    .join('\n');
  return {
    content: `${label(r)}/${path} (lines ${start}-${end} of ${all.length})\n${body}`,
    progress: `Reading ${label(r)}/${path}`,
  };
}

/** Qualifiers that would point a search somewhere else. */
const SCOPE_QUALIFIER = /(^|\s)-?(repo|org|user|owner|is|fork|archived):/i;

async function searchCodeTool(
  input: { query: string; repository?: string },
  ctx: ToolContext,
): Promise<ToolOutcome> {
  if (SCOPE_QUALIFIER.test(input.query)) {
    return fail('Leave repo:, org: and user: out of the query: where it looks is set for you.');
  }
  const scope = ctx.scope.searchScope(input.repository);
  if (typeof scope !== 'string') return fail(scope.error);
  if (ctx.counters.searches >= LIMITS.searches) {
    return fail('The search budget is spent: read the files you know about, or finish.');
  }
  ctx.counters.searches++;
  const hits = (await ctx.host.search(`${input.query} ${scope}`))
    // Whatever GitHub answers, only what's in reach is shown
    .filter((h) => !('error' in ctx.scope.resolve(h.repository)))
    .slice(0, LIMITS.searchHits);
  const progress = `Searching ${input.repository ?? (ctx.scope.crossRepo ? ctx.scope.owners.join(', ') : 'the linked repositories')} for “${input.query}”`;
  if (hits.length === 0) return { content: 'No matches.', progress };
  const content = hits
    .map((h) => {
      const fragments = h.fragments
        .slice(0, 2)
        .map((f) => `    ${f.replace(/\s+/g, ' ').trim().slice(0, 300)}`)
        .join('\n');
      return `${h.repository}/${h.path}${fragments ? `\n${fragments}` : ''}`;
    })
    .join('\n');
  return { content, progress };
}

/** "@acme/ledger-client" → "ledger", "registry.acme.io/ledger:4" → "ledger". */
export function stemOf(name: string, kind: 'package' | 'image' | 'host'): string {
  let n = name.trim().toLowerCase();
  if (kind === 'image')
    n =
      n
        .replace(/[:@].*$/, '')
        .split('/')
        .pop() ?? n;
  else if (kind === 'host') n = n.split('.')[0];
  else if (n.includes(':'))
    n = n.split(':')[1] ?? n; // Maven group:artifact
  else n = n.split('/').pop() ?? n; // npm scope, Go module path
  n = n.replace(/^v\d+$/, '');
  return (
    n.replace(
      /[-_.](client|sdk|lib|library|api|service|svc|go|java|py|python|js|ts|node|proto|grpc|core)$/,
      '',
    ) || n
  );
}

async function findRepository(
  input: { name: string; kind: 'package' | 'image' | 'host' },
  ctx: ToolContext,
): Promise<ToolOutcome> {
  if (!ctx.scope.crossRepo) {
    return fail(
      'Looking in other repositories is off for this investigation: only the linked ones can be read.',
    );
  }
  if (ctx.counters.lookups >= LIMITS.lookups) return fail('The lookup budget is spent.');
  ctx.counters.lookups++;
  const progress = `Looking for the repository behind ${input.name}`;
  const stem = stemOf(input.name, input.kind);
  const candidates = new Map<string, string[]>();
  const add = (repo: string, why: string) => {
    const k = repo.toLowerCase();
    const known = Array.from(candidates.keys()).find((c) => c.toLowerCase() === k) ?? repo;
    candidates.set(known, [...(candidates.get(known) ?? []), why]);
  };

  // A Go module path names its repository
  const goPath = /^[^/]+\/([^/]+)\/([^/]+)/.exec(input.name.trim());
  if (input.kind === 'package' && goPath && input.name.includes('.')) {
    const r = ctx.scope.resolve(`${goPath[1]}/${goPath[2]}`);
    if (!('error' in r)) add(label(r), 'the module path names it');
  }

  // Repository names like it
  const descriptions = new Map<string, string | null>();
  for (const owner of ctx.scope.owners) {
    let repos = ctx.cache!.repos.get(owner);
    if (!repos) {
      repos = await ctx.host.ownerRepos(owner);
      ctx.cache!.repos.set(owner, repos);
    }
    for (const r of repos) {
      const n = r.name.toLowerCase();
      const full = `${owner}/${r.name}`;
      descriptions.set(full.toLowerCase(), r.description);
      if (n === stem) add(full, `named "${r.name}"`);
      else if (
        stem.length >= 3 &&
        (n.startsWith(`${stem}-`) || n.endsWith(`-${stem}`) || n.includes(stem))
      ) {
        add(full, `name contains "${stem}"`);
      }
    }
  }

  // Manifests and files that mention it (the one that publishes it among them), if searches remain
  const term =
    input.kind === 'package' && input.name.includes(':')
      ? input.name.split(':')[1]
      : input.kind === 'image'
        ? input.name.replace(/[:@].*$/, '')
        : input.name;
  const where =
    input.kind !== 'package'
      ? ''
      : input.name.includes(':')
        ? ' filename:pom.xml'
        : input.name.includes('/') && !input.name.startsWith('@')
          ? ' filename:go.mod'
          : ' filename:package.json';
  if (ctx.counters.searches < LIMITS.searches && !term.includes('"')) {
    ctx.counters.searches++;
    const scope = ctx.scope.searchScope();
    if (typeof scope === 'string') {
      for (const hit of await ctx.host.search(`"${term}"${where} ${scope}`)) {
        if ('error' in ctx.scope.resolve(hit.repository)) continue;
        add(hit.repository, `mentions it in ${hit.path}`);
      }
    }
  }

  if (candidates.size === 0)
    return { content: `No repository in reach looks like ${input.name}.`, progress };
  const ranked = Array.from(candidates)
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, 6)
    .map(([repo, why]) => {
      const description = descriptions.get(repo.toLowerCase());
      return `${repo}${description ? ` — ${description.slice(0, 160)}` : ''} (${why.join('; ')})`;
    });
  return { content: ranked.join('\n'), progress };
}

const CONTRACT =
  /(^|\/)((openapi|swagger)[^/]*\.(ya?ml|json)|asyncapi[^/]*\.(ya?ml|json)|[^/]+\.proto|[^/]+\.graphqls?)$/i;

async function readContracts(
  input: { repository: string },
  ctx: ToolContext,
): Promise<ToolOutcome> {
  const r = ctx.scope.resolve(input.repository);
  if ('error' in r) return fail(r.error);
  const progress = `Reading the API contracts in ${label(r)}`;
  const { files } = await filesOf(r, ctx);
  const contracts = files
    .filter((f) => CONTRACT.test(f) && !/(^|\/)(node_modules|vendor|third_party)\//.test(f))
    .sort((a, b) => a.split('/').length - b.split('/').length)
    .slice(0, 6);
  if (contracts.length === 0)
    return { content: `No API contracts found in ${label(r)}.`, progress };
  const out: string[] = [];
  for (const path of contracts) {
    const k = key(r, path);
    let text = ctx.ledger.get(k);
    if (text === undefined) {
      if (ctx.counters.reads >= LIMITS.reads) break;
      ctx.counters.reads++;
      text = (await ctx.host.read(r, path)).slice(0, LIMITS.fileBytes);
      ctx.ledger.set(k, text);
    }
    out.push(`## ${label(r)}/${path}\n${digestContract(path, text)}`);
  }
  return { content: out.join('\n\n'), progress };
}

/** A contract's gist: endpoints, channels, RPCs, operations. */
export function digestContract(path: string, text: string): string {
  if (/\.proto$/i.test(path)) {
    const pkg = /^\s*package\s+([\w.]+)\s*;/m.exec(text)?.[1];
    const services = Array.from(text.matchAll(/service\s+(\w+)\s*\{([\s\S]*?)\n\}/g)).map(
      ([, name, body]) =>
        `service ${name}: ${Array.from(body.matchAll(/rpc\s+(\w+)\s*\(/g))
          .map((m) => m[1])
          .slice(0, 30)
          .join(', ')}`,
    );
    return (
      [pkg ? `package ${pkg}` : null, ...services].filter(Boolean).join('\n') || '(no services)'
    );
  }
  if (/\.graphqls?$/i.test(path)) {
    return (
      Array.from(text.matchAll(/type\s+(Query|Mutation|Subscription)\s*\{([\s\S]*?)\}/g))
        .map(
          ([, type, body]) =>
            `${type}: ${Array.from(body.matchAll(/^\s*(\w+)/gm))
              .map((m) => m[1])
              .slice(0, 30)
              .join(', ')}`,
        )
        .join('\n') || '(no operations)'
    );
  }
  let doc: Record<string, unknown>;
  try {
    doc = (parse(text, { maxAliasCount: 20 }) ?? {}) as Record<string, unknown>;
  } catch {
    return '(not valid YAML or JSON)';
  }
  const info = (doc.info ?? {}) as Record<string, unknown>;
  const title = [info.title, info.version].filter(Boolean).join(' ');
  const lines = title ? [title] : [];
  if (typeof info.description === 'string') lines.push(info.description.slice(0, 300));
  if (doc.asyncapi) {
    const channels = (doc.channels ?? {}) as Record<string, Record<string, unknown>>;
    for (const [name, ch] of Object.entries(channels).slice(0, 30)) {
      const ops = ['publish', 'subscribe'].filter((op) => ch && op in ch);
      const address = typeof ch?.address === 'string' ? ` (${ch.address})` : '';
      lines.push(`channel ${name}${address}${ops.length ? `: ${ops.join(', ')}` : ''}`);
    }
    const operations = (doc.operations ?? {}) as Record<string, Record<string, unknown>>;
    for (const [name, op] of Object.entries(operations).slice(0, 30)) {
      lines.push(`operation ${name}: ${String(op?.action ?? '')}`);
    }
  } else {
    const servers = Array.isArray(doc.servers) ? (doc.servers as Array<{ url?: string }>) : [];
    for (const s of servers.slice(0, 5)) if (s?.url) lines.push(`server ${s.url}`);
    const paths = (doc.paths ?? {}) as Record<string, Record<string, { summary?: string }>>;
    for (const [p, methods] of Object.entries(paths).slice(0, 40)) {
      for (const [m, op] of Object.entries(methods ?? {})) {
        if (!['get', 'put', 'post', 'delete', 'patch'].includes(m)) continue;
        lines.push(
          `${m.toUpperCase()} ${p}${op?.summary ? ` — ${String(op.summary).slice(0, 100)}` : ''}`,
        );
      }
    }
  }
  return lines.join('\n') || '(nothing recognisable)';
}

const normalize = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase();

function recordFinding(
  input: z.infer<typeof INPUTS.record_finding>,
  ctx: ToolContext,
): ToolOutcome {
  // The component it's about: by path or by name
  const wanted = input.from.trim().toLowerCase();
  const comp = ctx.model.components.find(
    (c) => c.id.toLowerCase() === wanted || c.name.toLowerCase() === wanted,
  );
  if (!comp) {
    const known = ctx.model.components
      .map((c) => c.id)
      .slice(0, 40)
      .join(', ');
    return fail(
      `"${input.from}" isn't a component of the mapped repository. Components: ${known}.`,
    );
  }
  if (input.target.detail && !input.target.technology) {
    return fail('A database, topic or queue needs its technology (what it runs on).');
  }
  let targetRepo: string | undefined;
  if (input.target.repository) {
    const r = ctx.scope.resolve(input.target.repository);
    if ('error' in r) return fail(r.error);
    targetRepo = label(r);
  }

  // Every piece of evidence: a file read in this investigation, and the quote in it
  const evidence: Evidence[] = [];
  for (const e of input.evidence) {
    const r = ctx.scope.resolve(e.repository);
    if ('error' in r) return fail(r.error);
    const path = cleanPath(e.path);
    const text = ctx.ledger.get(key(r, path));
    if (text === undefined) {
      return fail(
        `${label(r)}/${path} wasn't read in this investigation: read it first (read_file), then cite it.`,
      );
    }
    const lines = text.split('\n');
    if (e.line !== undefined && e.line > lines.length) {
      return fail(`${label(r)}/${path} has ${lines.length} lines, not ${e.line}.`);
    }
    if (e.quote?.trim()) {
      const quote = normalize(e.quote);
      const around =
        e.line !== undefined ? lines.slice(Math.max(0, e.line - 4), e.line + 3).join('\n') : text;
      if (!normalize(around).includes(quote)) {
        return fail(
          `The quote isn't in ${label(r)}/${path}${e.line ? ` near line ${e.line}` : ''}: quote the file exactly.`,
        );
      }
    }
    evidence.push({
      repository: label(r),
      path,
      ...(e.line !== undefined ? { line: e.line } : {}),
      ...(e.quote?.trim() ? { quote: e.quote.trim() } : {}),
    });
  }

  // Calls between this repository's own components
  const targetComponent =
    input.target.kind === 'service'
      ? ctx.model.components.find(
          (c) =>
            c.id !== comp.id &&
            (c.name.toLowerCase() === input.target.name.toLowerCase() ||
              c.id.toLowerCase() === input.target.name.toLowerCase()),
        )
      : undefined;

  const rule: TechnologyRule | undefined = input.rule
    ? {
        id: ruleId(input.rule.name),
        name: input.rule.name,
        kind: input.rule.kind,
        ...(input.rule.packages?.length ? { packages: input.rule.packages } : {}),
        ...(input.rule.images?.length ? { images: input.rule.images } : {}),
        ...(input.rule.env?.length ? { env: input.rule.env } : {}),
        ...(input.rule.schemes?.length ? { schemes: input.rule.schemes } : {}),
        ...(input.rule.topicEnv?.length ? { topicEnv: input.rule.topicEnv } : {}),
      }
    : undefined;

  const finding: Finding = {
    from: comp.id,
    fromName: comp.name,
    relation: input.relation,
    target: {
      name: input.target.name,
      kind: input.target.kind,
      ...(input.target.technology ? { technology: input.target.technology } : {}),
      ...(input.target.detail ? { detail: input.target.detail } : {}),
      ...(targetRepo ? { repository: targetRepo } : {}),
      ...(targetComponent ? { component: targetComponent.id } : {}),
    },
    summary: input.summary,
    evidence,
    confidence: input.confidence,
    ...(rule ? { rule } : {}),
    status: 'new',
  };

  // The same fact again: more evidence for it
  const same = ctx.findings.findIndex(
    (f) =>
      f.from === finding.from &&
      f.relation === finding.relation &&
      f.target.name.toLowerCase() === finding.target.name.toLowerCase(),
  );
  if (same >= 0) {
    const existing = ctx.findings[same];
    for (const e of evidence) {
      if (existing.evidence.length >= 5) break;
      if (
        !existing.evidence.some(
          (x) => x.repository === e.repository && x.path === e.path && x.line === e.line,
        )
      ) {
        existing.evidence.push(e);
      }
    }
    existing.rule ??= rule;
    ctx.onFinding(existing, same);
    return { content: `Already recorded as finding ${same + 1}; the evidence was added.` };
  }
  if (ctx.findings.length >= LIMITS.findings)
    return fail('That’s as many findings as one investigation records: finish now.');
  ctx.findings.push(finding);
  ctx.onFinding(finding, ctx.findings.length - 1);
  return { content: `Recorded finding ${ctx.findings.length}.` };
}
