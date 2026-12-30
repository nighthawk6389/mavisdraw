/**
 * What a component offers and keeps, from the files that describe them:
 * OpenAPI/Swagger specs (HTTP endpoints), Protocol Buffers (gRPC services),
 * GraphQL schemas, and its tables (SQL migrations and schema dumps, Prisma,
 * Rails' schema.rb). Like manifests, these are descriptions, not source code.
 * Also the framework a component is built on, from its dependencies.
 */
import { parse as parseYaml } from 'yaml';

/** An interface a component offers. */
export interface RepoApi {
  kind: 'http' | 'grpc' | 'graphql';
  /** "Orders API" (an OpenAPI title), "OrderService", "GraphQL API". */
  name: string;
  /** "GET /orders", "CreateOrder", "mutation createOrder" (the first ones). */
  operations: string[];
  /** How many it has in all. */
  count: number;
  /** The file it's described in. */
  source: string;
}

/** Operations kept per interface (the count says how many there are). */
const MAX_OPERATIONS = 40;
/** A file bigger than this isn't read (specs and migrations are small). */
export const MAX_SCHEMA_CHARS = 512 * 1024;

const OPENAPI =
  /^(openapi|swagger)([.-][\w.-]*)?\.(ya?ml|json)$|\.(openapi|swagger)\.(ya?ml|json)$/i;
const GRAPHQL = /(^|\/)[^/]*schema[^/]*\.(graphqls?|gql)$|\.graphqls$/i;
const SQL_DIR = /(^|\/)(migrations?|migrate|schema|sql|db|database|flyway|liquibase)\//i;

/** Files that describe a component's interfaces or tables (read like manifests). */
export function isSchemaFile(path: string): boolean {
  const base = path.split('/').pop() ?? '';
  return (
    OPENAPI.test(base) ||
    /\.proto$/i.test(base) ||
    GRAPHQL.test(path) ||
    (/\.sql$/i.test(base) && (SQL_DIR.test(path) || /^(schema|structure)\.sql$/i.test(base))) ||
    /\.prisma$/i.test(base) ||
    /(^|\/)db\/schema\.rb$/.test(path)
  );
}

const METHODS = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options'];

/** The interfaces a file describes (none if it isn't one, or can't be read). */
export function apisIn(path: string, text: string): RepoApi[] {
  if (text.length > MAX_SCHEMA_CHARS) return [];
  const base = path.split('/').pop() ?? '';
  if (OPENAPI.test(base)) return openApi(path, text);
  if (/\.proto$/i.test(base)) return protoServices(path, text);
  if (GRAPHQL.test(path)) return graphqlSchema(path, text);
  return [];
}

function openApi(path: string, text: string): RepoApi[] {
  let doc: unknown;
  try {
    doc = parseYaml(text, { maxAliasCount: 100, logLevel: 'error' });
  } catch {
    return [];
  }
  if (!doc || typeof doc !== 'object') return [];
  const spec = doc as {
    openapi?: unknown;
    swagger?: unknown;
    info?: { title?: unknown };
    paths?: unknown;
  };
  if (!spec.openapi && !spec.swagger) return [];
  const operations: string[] = [];
  if (spec.paths && typeof spec.paths === 'object') {
    for (const [route, item] of Object.entries(spec.paths as Record<string, unknown>)) {
      if (!item || typeof item !== 'object') continue;
      for (const method of METHODS) {
        if (method in (item as object)) operations.push(`${method.toUpperCase()} ${route}`);
      }
    }
  }
  const title = typeof spec.info?.title === 'string' ? spec.info.title.trim() : '';
  return [
    {
      kind: 'http',
      name: title && title.length <= 40 ? title : 'HTTP API',
      operations: operations.slice(0, MAX_OPERATIONS),
      count: operations.length,
      source: path,
    },
  ];
}

/** Text without comments (// and block), for the brace-counting readers. */
const withoutComments = (text: string) =>
  text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

/** The body of each `<keyword> Name {…}` block, braces balanced. */
function blocks(text: string, opener: RegExp): Array<{ name: string; body: string }> {
  const out: Array<{ name: string; body: string }> = [];
  for (const m of text.matchAll(opener)) {
    let depth = 0;
    const start = (m.index ?? 0) + m[0].length;
    let end = start;
    for (let i = start - 1; i < text.length; i++) {
      if (text[i] === '{') depth++;
      else if (text[i] === '}' && --depth === 0) {
        end = i;
        break;
      }
    }
    out.push({ name: m[1], body: text.slice(start, end) });
  }
  return out;
}

function protoServices(path: string, text: string): RepoApi[] {
  return blocks(withoutComments(text), /\bservice\s+(\w+)\s*\{/g).map(({ name, body }) => {
    const rpcs = Array.from(body.matchAll(/\brpc\s+(\w+)\s*\(/g), (r) => r[1]);
    return {
      kind: 'grpc' as const,
      name,
      operations: rpcs.slice(0, MAX_OPERATIONS),
      count: rpcs.length,
      source: path,
    };
  });
}

function graphqlSchema(path: string, text: string): RepoApi[] {
  const clean = text.replace(/#[^\n]*/g, '').replace(/"""[\s\S]*?"""/g, '');
  const operations: string[] = [];
  for (const [root, word] of [
    ['Query', 'query'],
    ['Mutation', 'mutation'],
    ['Subscription', 'subscription'],
  ] as const) {
    const opener = new RegExp(`\\b(?:extend\\s+)?type\\s+(${root})\\b[^{]*\\{`, 'g');
    for (const { body } of blocks(clean, opener)) {
      for (const f of body.matchAll(/^\s*(\w+)\s*[(:]/gm)) operations.push(`${word} ${f[1]}`);
    }
  }
  if (operations.length === 0) return [];
  return [
    {
      kind: 'graphql',
      name: 'GraphQL API',
      operations: operations.slice(0, MAX_OPERATIONS),
      count: operations.length,
      source: path,
    },
  ];
}

const unquote = (name: string) => {
  const bare = name.replace(/[`"[\]]/g, '');
  return bare.split('.').pop()!.toLowerCase();
};

/**
 * The tables a set of schema files leaves: SQL migrations in order (tables
 * created, dropped and renamed), a schema dump, Prisma models, schema.rb.
 */
export function tablesIn(files: Array<{ path: string; text: string }>): string[] {
  const tables = new Set<string>();
  // A name, maybe quoted, maybe with its schema: orders, "orders", "public"."orders"
  const PART = '[`"\\[]?\\w+[`"\\]]?';
  const NAME = `((?:${PART}\\.)*${PART})`;
  const sorted = [...files].sort((a, b) => a.path.localeCompare(b.path, 'en', { numeric: true }));
  for (const { path, text } of sorted) {
    if (text.length > MAX_SCHEMA_CHARS) continue;
    if (/\.sql$/i.test(path)) {
      const sql = text.replace(/--[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
      const statement = new RegExp(
        `\\b(?:create\\s+(?:temporary\\s+|temp\\s+|unlogged\\s+)?table\\s+(?:if\\s+not\\s+exists\\s+)?${NAME}` +
          `|drop\\s+table\\s+(?:if\\s+exists\\s+)?${NAME}` +
          `|alter\\s+table\\s+(?:if\\s+exists\\s+)?${NAME}\\s+rename\\s+to\\s+${NAME})`,
        'gi',
      );
      for (const m of sql.matchAll(statement)) {
        const isTemp = /^create\s+(temporary|temp)\b/i.test(m[0]);
        if (m[1] && !isTemp) tables.add(unquote(m[1]));
        else if (m[2]) tables.delete(unquote(m[2]));
        else if (m[3] && m[4]) {
          tables.delete(unquote(m[3]));
          tables.add(unquote(m[4]));
        }
      }
    } else if (/\.prisma$/i.test(path)) {
      for (const { name, body } of blocks(text, /^model\s+(\w+)\s*\{/gm)) {
        const mapped = /@@map\(\s*"([^"]+)"\s*\)/.exec(body)?.[1];
        tables.add((mapped ?? name).toLowerCase());
      }
    } else if (/schema\.rb$/.test(path)) {
      for (const m of text.matchAll(/\bcreate_table\s+"([\w.]+)"/g)) tables.add(unquote(m[1]));
    }
  }
  return Array.from(tables).sort();
}

/** gRPC services any server can have, which say nothing of what this one does. */
const EVERY_SERVER = new Set(['Health', 'ServerReflection', 'Channelz']);

/** A service's name as people write it anywhere: "AdService", "ad-service", "adservice" → "ad". */
const bareName = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .replace(/(service|svc|server|api|grpc)+$/, '');

/**
 * Whose each gRPC service is. A .proto file is often copied into everything
 * that calls a service, or kept in a folder of its own: when several hold
 * the same service, it's the one's it is named after (nobody's when none
 * is). `names` are what each could be called.
 */
export function grpcOwners<T>(
  held: Array<{ by: T | null; api: RepoApi }>,
  names: ReadonlyMap<T, string[]>,
): Map<T, RepoApi[]> {
  const services = new Map<string, Array<{ by: T | null; api: RepoApi }>>();
  for (const h of held) {
    if (EVERY_SERVER.has(h.api.name)) continue;
    services.set(h.api.name, [...(services.get(h.api.name) ?? []), h]);
  }
  const owned = new Map<T, RepoApi[]>();
  for (const [name, holders] of services) {
    const alone = holders.length === 1 && holders[0].by !== null;
    const bare = bareName(name);
    const owner = alone
      ? holders[0].by
      : (Array.from(names).find(([, called]) => called.some((n) => bareName(n) === bare))?.[0] ??
        null);
    if (owner === null) continue;
    const { api } = holders.find((h) => h.by === owner) ?? holders[0];
    owned.set(owner, [...(owned.get(owner) ?? []), api]);
  }
  return owned;
}

/** Frameworks by the library that says so, the more telling first. */
const FRAMEWORKS: Array<[string, string]> = [
  ['next', 'Next.js'],
  ['@nestjs/core', 'NestJS'],
  ['@remix-run/node', 'Remix'],
  ['nuxt', 'Nuxt'],
  ['@sveltejs/kit', 'SvelteKit'],
  ['astro', 'Astro'],
  ['fastify', 'Fastify'],
  ['hono', 'Hono'],
  ['koa', 'Koa'],
  ['express', 'Express'],
  ['electron', 'Electron'],
  ['react-native', 'React Native'],
  ['@angular/core', 'Angular'],
  ['vue', 'Vue'],
  ['svelte', 'Svelte'],
  ['react', 'React'],
  ['django', 'Django'],
  ['fastapi', 'FastAPI'],
  ['flask', 'Flask'],
  ['github.com/gin-gonic/gin', 'Gin'],
  ['github.com/labstack/echo', 'Echo'],
  ['github.com/gofiber/fiber', 'Fiber'],
  ['github.com/go-chi/chi', 'chi'],
  ['org.springframework.boot:spring-boot-starter-webflux', 'Spring WebFlux'],
  ['org.springframework.boot:spring-boot-starter-web', 'Spring Boot'],
  ['org.springframework.boot:spring-boot-starter', 'Spring Boot'],
  ['io.quarkus:quarkus-core', 'Quarkus'],
  ['io.micronaut:micronaut-runtime', 'Micronaut'],
  ['actix-web', 'Actix Web'],
  ['axum', 'Axum'],
  ['rocket', 'Rocket'],
  ['microsoft.aspnetcore.app', 'ASP.NET Core'],
  ['rails', 'Ruby on Rails'],
  ['sinatra', 'Sinatra'],
  ['laravel/framework', 'Laravel'],
  ['symfony/framework-bundle', 'Symfony'],
  ['slim/slim', 'Slim'],
  ['phoenix', 'Phoenix'],
];

/** The framework a component is built on, from the libraries it depends on. */
export function frameworkOf(dependencies: string[]): string | null {
  const have = new Set(dependencies.map((d) => d.toLowerCase()));
  // Go modules and Maven artifacts carry versions and suffixes ("…/echo/v4")
  const matches = (lib: string) =>
    have.has(lib) || (/[/:]/.test(lib) && Array.from(have).some((d) => d.startsWith(`${lib}/`)));
  for (const [lib, name] of FRAMEWORKS) if (matches(lib)) return name;
  return null;
}
