import { describe, it, expect } from 'vitest';
import type { MavisDrawScene, MavisElement } from '@mavisdraw/types';
import { buildProjectModel } from '@mavisdraw/llm';
import { analyzeRepo, type RepoModel } from '@mavisdraw/compat/repo';
import type { RepoSource } from '../db/schema.js';
import {
  checkCode,
  CodeCheckError,
  describeCheck,
  repoModelSchema,
  type CodeCheckResult,
} from '../services/codeCheck.js';
import { arrow, box, diagram, portal } from './fixtures/scene.js';

// ── A repository when its map was made, and a checkout of it now ───────

const pkg = (o: Record<string, unknown>) => JSON.stringify(o);
const files = (contents: Record<string, string>, name = 'shop', owner = 'acme') =>
  analyzeRepo({
    name,
    owner,
    files: Object.keys(contents),
    read: (p) => contents[p],
  });

const THEN = {
  'package.json': pkg({ name: 'shop', private: true, workspaces: ['apps/*', 'packages/*'] }),
  'apps/api/package.json': pkg({
    name: '@shop/api',
    scripts: { start: 'node .' },
    dependencies: { '@shop/core': 'workspace:*', pg: '^8' },
  }),
  'apps/api/.env.example': 'DATABASE_URL=postgres://db:5432/orders\n',
  'packages/core/package.json': pkg({ name: '@shop/core' }),
};
const NOW = {
  ...THEN,
  'apps/api/package.json': pkg({
    name: '@shop/api',
    scripts: { start: 'node .' },
    dependencies: { '@shop/core': 'workspace:*', pg: '^8', kafkajs: '^2' },
  }),
  'apps/api/.env.example':
    'DATABASE_URL=postgres://db:5432/orders\nORDERS_PRODUCER_TOPIC=order-placed\n',
  'apps/billing/package.json': pkg({ name: '@shop/billing', scripts: { start: 'node .' } }),
};
const then = files(THEN);
const now = files(NOW);

const source = (model: RepoModel, extra: Partial<RepoSource> = {}): RepoSource => ({
  kind: 'github',
  label: 'acme/shop@main',
  owner: 'acme',
  repo: 'shop',
  ref: 'main',
  model,
  generatedAt: '2026-11-02T10:00:00.000Z',
  generatedBy: 'u1',
  ...extra,
});

/** The map made from THEN: api and core, linked to their folders; the orders database. */
function mapScene(extra: MavisElement[] = []): MavisDrawScene {
  return {
    rootDiagramId: 'root',
    diagrams: [
      diagram('root', 'Shop'),
      diagram('api-d', 'api', 'root'),
      diagram('core-d', 'core', 'root'),
    ],
    elements: [
      portal('api', 'api', 'api-d', 'apps/api'),
      portal('core', 'core', 'core-d', 'packages/core'),
      ...box('db', 'orders (PostgreSQL database)'),
      arrow('a1', 'api', 'core'),
      arrow('a2', 'api', 'db'),
      ...extra,
    ] as MavisElement[],
  };
}

const check = (
  scene: MavisDrawScene,
  checkout: { repository: string | null; ref?: string | null; model: RepoModel },
  src: RepoSource | null = source(then),
) =>
  checkCode({
    project: { id: 'p1', name: 'Shop Map' },
    source: src,
    scene,
    model: buildProjectModel(scene, { components: [], relationships: [] }, { repo: 'acme/shop' }),
    checkout,
  });

const report = (result: CodeCheckResult) =>
  describeCheck(result, {
    projectName: 'Shop Map',
    checkout: { ref: 'add-billing', commit: 'abc1234', dirty: true },
    level: 'Shop',
    canPropose: true,
  });

describe('checking a checkout against its map', () => {
  it('lists what changed and isn’t drawn yet, with where the code says so', () => {
    const result = check(mapScene(), { repository: 'acme/shop', ref: 'add-billing', model: now });
    const behind = result.impact.changes.filter((c) => !c.onMap).map((c) => c.text);
    expect(behind).toEqual(
      expect.arrayContaining([
        'New app in the code: billing (apps/billing)',
        'api now publishes to order-placed (Kafka topic)',
      ]),
    );
    const text = report(result);
    expect(text).toContain(
      'Checked acme/shop at add-billing @ abc1234 (with uncommitted changes) against "Shop Map", made from acme/shop@main on 2026-11-02.',
    );
    expect(text).toContain(
      'api now publishes to order-placed (Kafka topic) — seen in apps/api/.env.example: ORDERS_PRODUCER_TOPIC',
    );
    expect(text).toContain('New app in the code: billing (apps/billing) — seen in apps/billing/');
    expect(text).toContain('To file it for review, call check_code again with propose: true');
  });

  it('works out the update the map needs, as a pull request check would', () => {
    const result = check(mapScene(), { repository: 'acme/shop', ref: 'add-billing', model: now });
    const proposal = result.impact.proposal!;
    expect(proposal.diagramId).toBe('root');
    expect(proposal.built.description).toBe('acme/shop (add-billing): the architecture changed');
    const added = proposal.built.changes.flatMap((c) => (c.action === 'add' ? [c.label] : []));
    expect(added.sort()).toEqual(['billing', 'order-placed (Kafka topic)']);
    expect(proposal.built.connections).toContainEqual(
      expect.objectContaining({
        fromLabel: 'api',
        toLabel: 'order-placed (Kafka topic)',
        label: 'publishes',
      }),
    );
    expect(report(result)).toContain(
      'The update the map needs, on "Shop": add billing, order-placed (Kafka topic); connect api → order-placed (Kafka topic) "publishes".',
    );
  });

  it('takes the agent’s words for what the update is', () => {
    const result = checkCode({
      project: { id: 'p1', name: 'Shop Map' },
      source: source(then),
      scene: mapScene(),
      model: buildProjectModel(mapScene(), { components: [], relationships: [] }),
      checkout: { repository: 'acme/shop', model: now },
      description: 'Billing is split out of the API; the API announces orders on Kafka.',
    });
    expect(result.impact.proposal?.built.description).toBe(
      'Billing is split out of the API; the API announces orders on Kafka.',
    );
  });

  it('says so when the map already shows the changes', () => {
    const drawn = mapScene([
      portal('billing', 'billing', 'billing-d', 'apps/billing'),
      ...box('topic', 'order-placed (Kafka topic)'),
      arrow('a3', 'api', 'topic'),
    ] as MavisElement[]);
    const result = check(drawn, { repository: 'acme/shop', model: now });
    expect(result.impact.changes.every((c) => c.onMap)).toBe(true);
    expect(result.impact.proposal).toBeNull();
    const text = report(result);
    expect(text).toContain('Already on the map (2):');
    expect(text).toContain('The map shows everything that changed in the code.');
    expect(text).not.toContain('propose: true');
  });

  it('a component’s own level, drawn with the same components, changes nothing', () => {
    // As a generated map draws it: api on its level, with the database it uses
    const same = (el: MavisElement, componentId: string) => ({ ...el, componentId });
    const plain = mapScene();
    const scene = mapScene();
    scene.elements = scene.elements.map((el) =>
      el.id === 'api' ? same(el, 'c-api') : el.id === 'db' ? same(el, 'c-db') : el,
    );
    scene.elements.push(
      ...box('api-self', 'api', 'api-d').map((el) => (el.type === 'text' ? el : same(el, 'c-api'))),
      ...box('api-db', 'orders (PostgreSQL database)', 'api-d').map((el) =>
        el.type === 'text' ? el : same(el, 'c-db'),
      ),
      { ...arrow('a9', 'api-self', 'api-db', 'api-d') },
    );
    const before = check(plain, { repository: 'acme/shop', model: now });
    const after = check(scene, { repository: 'acme/shop', model: now });
    expect(after.impact.changes).toEqual(before.impact.changes);
    expect(after.impact.proposal?.diagramId).toBe('root');
    expect(after.impact.proposal?.built.connections).toEqual(
      before.impact.proposal?.built.connections,
    );
  });

  it('says so when nothing changed', () => {
    const result = check(mapScene(), { repository: 'acme/shop', model: then });
    expect(result.drift).toEqual([]);
    expect(report(result)).toContain(
      'Nothing in the architecture changed since the map was made from the code.',
    );
  });

  it('a read-only connection is told to tell the person instead', () => {
    const result = check(mapScene(), { repository: 'acme/shop', model: now });
    const text = describeCheck(result, {
      projectName: 'Shop Map',
      checkout: {},
      level: 'Shop',
      canPropose: false,
    });
    expect(text).not.toContain('propose: true');
    expect(text).toContain('This connection is read-only');
  });

  it('a map not made from code has nothing to compare with', () => {
    expect(() => check(mapScene(), { repository: 'acme/shop', model: now }, null)).toThrow(
      CodeCheckError,
    );
    expect(() => check(mapScene(), { repository: 'acme/shop', model: now }, null)).toThrow(
      /Code → Map a repository/,
    );
  });

  it('refuses another repository’s checkout, but checks a fork', () => {
    expect(() => check(mapScene(), { repository: 'acme/warehouse', model: now })).toThrow(
      /made from acme\/shop, and this checkout is acme\/warehouse/,
    );
    const fork = check(mapScene(), { repository: 'someone/shop', model: now });
    expect(fork.note).toBe('This checkout is someone/shop; the map was made from acme/shop.');
    expect(report(fork)).toContain('This checkout is someone/shop');
  });

  it('a map made from a folder is compared by what was in it', () => {
    const result = check(
      mapScene(),
      { repository: null, model: now },
      source(then, { kind: 'folder', label: 'shop', owner: undefined, repo: undefined }),
    );
    expect(result.repo).toBe('shop');
    expect(result.impact.changes.some((c) => !c.onMap)).toBe(true);
  });
});

describe('a map of several repositories', () => {
  const ORDERS = {
    'package.json': pkg({
      name: 'orders',
      scripts: { start: 'node .' },
      dependencies: { kafkajs: '^2' },
    }),
    '.env.example': 'ORDERS_PRODUCER_TOPIC=order-placed\n',
  };
  const BILLING_THEN = {
    'package.json': pkg({ name: 'billing', scripts: { start: 'node .' } }),
  };
  const BILLING_NOW = {
    'package.json': pkg({
      name: 'billing',
      scripts: { start: 'node .' },
      dependencies: { kafkajs: '^2' },
    }),
    '.env.example': 'BILLING_CONSUMER_TOPIC=order-placed\n',
  };
  const set = source(files(ORDERS, 'orders'), {
    label: 'acme/orders, acme/billing',
    owner: 'acme',
    repo: 'orders',
    repos: [
      { owner: 'acme', repo: 'orders' },
      { owner: 'acme', repo: 'billing' },
    ],
    repoModels: {
      'acme/orders': files(ORDERS, 'orders'),
      'acme/billing': files(BILLING_THEN, 'billing'),
    },
  });
  const scene = (): MavisDrawScene => ({
    rootDiagramId: 'root',
    diagrams: [diagram('root', 'Acme')],
    elements: [] as MavisElement[],
  });

  it('checks the repository the checkout is, among the others as the map saw them', () => {
    const result = check(
      scene(),
      { repository: 'acme/billing', model: files(BILLING_NOW, 'billing') },
      set,
    );
    expect(result.repo).toBe('acme/billing');
    expect(result.impact.changes.map((c) => c.text)).toContain(
      'billing now consumes order-placed (Kafka topic)',
    );
  });

  it('asks which one it is when it can’t tell', () => {
    expect(() =>
      check(scene(), { repository: 'acme/warehouse', model: files(BILLING_NOW, 'billing') }, set),
    ).toThrow(/several repositories \(acme\/orders, acme\/billing\).*Pass repository/);
    // Without a remote: by the folder's name
    const byName = check(scene(), { repository: null, model: files(BILLING_NOW, 'billing') }, set);
    expect(byName.repo).toBe('acme/billing');
  });
});

describe('what an agent may send', () => {
  it('takes the analyzer’s model as it is', () => {
    expect(repoModelSchema.parse(JSON.parse(JSON.stringify(now)))).toEqual(now);
  });

  it('refuses one that isn’t, or is too big', () => {
    expect(repoModelSchema.safeParse({ name: 'x', components: 'all of them' }).success).toBe(false);
    const huge = {
      ...now,
      components: Array.from({ length: 2001 }, (_, i) => ({ ...now.components[0], id: `c${i}` })),
    };
    expect(repoModelSchema.safeParse(huge).success).toBe(false);
    const longEvidence = {
      ...now,
      components: [
        {
          ...now.components[0],
          links: [{ to: 'x', how: 'calls', evidence: Array(21).fill('file') }],
        },
      ],
    };
    expect(repoModelSchema.safeParse(longEvidence).success).toBe(false);
  });
});

describe('a checkout too large to read all of', () => {
  it('calls nothing gone that only an unread file showed, and says so', () => {
    const partly = analyzeRepo({
      name: 'shop',
      owner: 'acme',
      files: Object.keys(THEN),
      read: (p) =>
        p === 'apps/api/.env.example' ? undefined : (THEN as Record<string, string>)[p],
    });
    const result = checkCode({
      project: { id: 'p1', name: 'Shop Map' },
      source: source(then),
      scene: mapScene(),
      model: buildProjectModel(mapScene(), undefined),
      checkout: {
        repository: 'acme/shop',
        model: repoModelSchema.parse(JSON.parse(JSON.stringify(partly))) as RepoModel,
      },
    });
    expect(result.drift).toEqual([]);
    expect(result.note).toContain('too large, or too many, to read');
  });
});
