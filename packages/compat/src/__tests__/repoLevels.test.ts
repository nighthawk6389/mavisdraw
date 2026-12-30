import { describe, expect, it } from 'vitest';
import type { RepoComponent, RepoModel } from '../repo/analyze';
import { arrangeLevels, MAX_SIDE_BY_SIDE, SHARED_GROUP } from '../repo/levels';
import { componentKey, repoToGraph } from '../repo/map';

const part = (path: string, more: Partial<RepoComponent> = {}): RepoComponent => ({
  id: path,
  name: path.split('/').pop()!,
  path,
  kind: 'library',
  description: null,
  modules: [],
  dependsOn: [],
  uses: [],
  ...more,
});
const many = (n: number, path: (i: number) => string, more?: Partial<RepoComponent>) =>
  Array.from({ length: n }, (_, i) => part(path(i), more));

/** "providers › google" for each component: the titles of the levels it's in. */
const pathsOf = (components: RepoComponent[]) => {
  const { groups, parentOf } = arrangeLevels(components);
  const byId = new Map(groups.map((g) => [g.id, g]));
  return new Map(
    components.map((c) => {
      const path: string[] = [];
      for (let at = parentOf.get(c.id) ?? null; at; at = byId.get(at)!.parent)
        path.unshift(byId.get(at)!.title);
      return [c.id, path.join(' › ')];
    }),
  );
};

describe('the levels of a large repository', () => {
  it('a few of everything stay together at the top', () => {
    const { groups, parentOf, nested } = arrangeLevels([
      part('apps/api', { kind: 'app' }),
      ...many(3, (i) => `packages/p${i}`),
    ]);
    expect(groups).toEqual([]);
    expect(nested).toBe(false);
    expect(new Set(parentOf.values())).toEqual(new Set([null]));
  });

  it('more than a few libraries go behind the apps, in “Shared packages”', () => {
    const paths = pathsOf([part('apps/api', { kind: 'app' }), ...many(9, (i) => `packages/p${i}`)]);
    expect(paths.get('apps/api')).toBe('');
    expect(paths.get('packages/p4')).toBe('Shared packages');
  });

  it('many libraries are nested as their folders are, none side by side with dozens', () => {
    const components = [
      part('web', { kind: 'app' }),
      ...many(20, (i) => `providers/google/g${i}`),
      ...many(8, (i) => `providers/amazon/a${i}`),
      ...many(6, (i) => `sdk/s${i}`),
    ];
    const paths = pathsOf(components);
    expect(paths.get('providers/amazon/a1')).toMatch(/providers › amazon$/);
    expect(paths.get('providers/google/g1')).toMatch(/providers › google$/);
    expect(paths.get('sdk/s1')).toMatch(/sdk$/);
    // Every component is somewhere, once
    expect(paths.size).toBe(components.length);
  });

  it('a folder of very many is split by how they’re named', () => {
    const names = ['auth', 'catalog', 'search', 'scaffolder'].flatMap((n) =>
      Array.from({ length: 12 }, (_, i) => `plugins/${n}-part${i}`),
    );
    const paths = pathsOf(names.map((p) => part(p)));
    expect(paths.get('plugins/auth-part3')).toMatch(/auth$/);
    expect(paths.get('plugins/search-part3')).toMatch(/search$/);
  });

  it('a system’s own services stay side by side, though there are many', () => {
    const paths = pathsOf(many(24, (i) => `src/service${i}`, { kind: 'app' }));
    expect(new Set(paths.values())).toEqual(new Set(['']));
  });

  it('deep and odd paths end: nothing’s lost, and no level is inside itself', () => {
    const deep = many(60, (i) => `${'a/'.repeat(30)}${i % 2 ? 'b/' : ''}x${i}`);
    const { groups, parentOf } = arrangeLevels([...deep, ...many(40, () => 'same')]);
    const byId = new Map(groups.map((g) => [g.id, g]));
    expect(byId.size).toBe(groups.length);
    for (const g of groups) {
      const seen = new Set<string>();
      for (let at: string | null = g.id; at; at = byId.get(at)!.parent) {
        expect(seen.has(at)).toBe(false);
        seen.add(at);
      }
    }
    for (const c of deep) expect(parentOf.has(c.id)).toBe(true);
  });
});

describe('a large repository’s map', () => {
  const modelOf = (components: RepoComponent[], more: Partial<RepoModel> = {}): RepoModel => ({
    name: 'big',
    components,
    resources: [],
    ...more,
  });
  /** What's drawn on the level `id` (null: the top), arrow by arrow. */
  const drawn = (model: RepoModel, id: string | null) => {
    const { graph } = repoToGraph(model);
    const at = (key: string) => graph.subgraphs.get(key)?.parent ?? null;
    return graph.edges
      .filter((e) => !e.layoutOnly && graph.subgraphs.has(e.from) && graph.subgraphs.has(e.to))
      .filter((e) => at(e.from) === id && at(e.to) === id)
      .map((e) => `${e.from}→${e.to}`);
  };

  it('leaves out arrows that follow from others where there are many, and says so', () => {
    // Each uses all those after it: a line of them says as much
    const chain = many(12, (i) => `packages/p${i}`).map((c, i, all) => ({
      ...c,
      dependsOn: all.slice(i + 1).map((d) => d.id),
    }));
    const model = modelOf([part('apps/web', { kind: 'app' }), ...chain]);
    const arrows = drawn(model, SHARED_GROUP);
    expect(arrows).toHaveLength(11);
    expect(arrows).toContain(`${componentKey('packages/p0')}→${componentKey('packages/p1')}`);
    const { graph, notes } = repoToGraph(model);
    const said = Array.from(notes, (id) => graph.nodes.get(id)!.label);
    expect(said.some((t) => t.startsWith('Links that follow from others'))).toBe(true);
    // …but its own level shows all it uses
    const own = componentKey('packages/p0');
    expect(graph.edges.filter((e) => e.from === `${own}__self` && !e.layoutOnly)).toHaveLength(11);
  });

  it('says how many use what nearly all of them use, rather than drawing it', () => {
    const users = many(14, (i) => `packages/p${i}`, { dependsOn: ['packages/core'] });
    const model = modelOf([part('apps/web', { kind: 'app' }), part('packages/core'), ...users]);
    expect(drawn(model, SHARED_GROUP)).toEqual([]);
    const { graph } = repoToGraph(model);
    expect(Array.from(graph.nodes.values(), (n) => n.label)).toContain(
      'Used by 14 others here:\np0, p1, p2, p3, p4, p5, p6, p7, p8, …',
    );
  });

  it('a call or a database is always drawn', () => {
    const users = many(14, (i) => `apps/a${i}`, {
      kind: 'app',
      dependsOn: ['apps/gateway'],
      links: [{ to: 'apps/gateway', how: 'calls', evidence: [] }],
    });
    const model = modelOf([part('apps/gateway', { kind: 'app' }), ...users]);
    const { graph } = repoToGraph(model);
    const calls = graph.edges.filter((e) => e.label === 'calls' && !e.from.includes('__'));
    // (or, for that many, said beside it)
    const said = Array.from(graph.nodes.values(), (n) => n.label);
    expect(calls.length === 14 || said.some((t) => t.startsWith('Used by 14 others here'))).toBe(
      true,
    );
  });

  it('says what’s shared first where there’d be a tangle whatever follows from the rest', () => {
    // Twelve services that call the next few along, and keep things in the same three stores
    const stores = ['kafka', 'postgres', 'redis'];
    const services = many(12, (i) => `apps/a${i}`, { kind: 'app' }).map((c, i, all) => {
      const next = [1, 2, 3].map((k) => all[i + k]?.id).filter((id): id is string => !!id);
      const kept = stores.filter((_, k) => i >= k * 2 && i < k * 2 + 7);
      return {
        ...c,
        dependsOn: next,
        uses: kept,
        links: [
          ...next.map((to) => ({ to, how: 'calls' as const, evidence: [] })),
          ...kept.map((to) => ({ to, how: 'reads-writes' as const, evidence: [] })),
        ],
      };
    });
    const { graph } = repoToGraph(
      modelOf(services, {
        resources: stores.map((id) => ({ id, name: id, kind: 'datastore' as const })),
      }),
    );
    const shown = graph.edges.filter((e) => !e.layoutOnly && !e.from.includes('__'));
    const stored = shown.filter((e) => e.label === 'reads/writes');
    // (30 calls and 21 to the stores: the most shared go until it reads)
    expect(shown.length).toBeLessThanOrEqual(45);
    expect(shown.filter((e) => e.label === 'calls')).toHaveLength(30);
    expect(stored).toHaveLength(14);
    const said = Array.from(graph.nodes.values(), (n) => n.label);
    expect(said.filter((t) => t.startsWith('Used by 7 others here:'))).toHaveLength(1);
  });

  it('a database is on the lowest level that holds all that use it', () => {
    const groups = ['alpha', 'beta', 'gamma'].flatMap((g) =>
      many(8, (i) => `services/${g}/s${i}`, { kind: 'app' }),
    );
    const using = (c: RepoComponent, r: string): RepoComponent => ({
      ...c,
      uses: [...c.uses, r],
      links: [...(c.links ?? []), { to: r, how: 'reads-writes', evidence: [] }],
    });
    const components = groups.map((c) => {
      if (c.path === 'services/alpha/s0' || c.path === 'services/alpha/s1')
        return using(c, 'postgres');
      return c.path === 'services/beta/s0' || c.path === 'services/gamma/s0'
        ? using(c, 'redis')
        : c;
    });
    const { graph } = repoToGraph(
      modelOf(components, {
        resources: [
          { id: 'postgres', name: 'PostgreSQL', kind: 'datastore' },
          { id: 'redis', name: 'Redis', kind: 'cache' },
        ],
      }),
    );
    const alpha = Array.from(graph.subgraphs.values()).find((s) => s.title === 'alpha')!;
    expect(graph.nodes.get('r_postgres')!.subgraph).toBe(alpha.id);
    expect(graph.nodes.get('r_redis')!.subgraph).toBe(alpha.parent);
  });

  it('a component’s own level names the most telling of many, and counts the rest', () => {
    const users = many(40, (i) => `packages/p${i}`, { dependsOn: ['packages/core'] });
    const { graph, neighbours, selves } = repoToGraph(modelOf([part('packages/core'), ...users]));
    const level = componentKey('packages/core');
    const here = Array.from(graph.nodes.values()).filter((n) => n.subgraph === level);
    expect(here.filter((n) => neighbours.has(n.id))).toHaveLength(12);
    expect(here.some((n) => /^29 more\np\d+, .*, …$/.test(n.label))).toBe(true);
    expect(selves.has(`${level}__self`)).toBe(true);
  });

  it('levels hold no more side by side than can be read, whatever its size', () => {
    const model = modelOf([
      ...many(6, (i) => `apps/a${i}`, { kind: 'app' }),
      ...many(90, (i) => `plugins/${'abcdef'[i % 6]}/x${i}`),
      ...many(90, (i) => `packages/${['core', 'cli', 'backend'][i % 3]}-y${i}`),
    ]);
    const { graph } = repoToGraph(model);
    const on = new Map<string | null, number>();
    for (const s of graph.subgraphs.values()) on.set(s.parent, (on.get(s.parent) ?? 0) + 1);
    expect(on.get(null)!).toBeLessThanOrEqual(MAX_SIDE_BY_SIDE);
    expect(Math.max(...on.values())).toBeLessThanOrEqual(35);
  });
});
