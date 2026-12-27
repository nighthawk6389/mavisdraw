import { describe, it, expect } from 'vitest';
import { analyzeRepo } from '../repo/analyze';
import { CHECK_FORMAT, checkPayload, localSnapshot, repoFromRemote } from '../repo/local';

describe('the repository a git remote points at', () => {
  it.each([
    ['https://github.com/acme/shop.git', 'acme/shop'],
    ['https://github.com/acme/shop', 'acme/shop'],
    ['https://ghe.acme.io/platform/ledger-api.git/', 'platform/ledger-api'],
    ['git@github.com:acme/shop.git', 'acme/shop'],
    ['ssh://git@github.com:22/acme/shop.git', 'acme/shop'],
    ['https://token@github.com/acme/shop.git', 'acme/shop'],
  ])('%s', (url, expected) => {
    const r = repoFromRemote(url);
    expect(r && `${r.owner}/${r.repo}`).toBe(expected);
  });

  it.each(['', 'not a url', 'file:///home/me/shop', 'https://github.com/acme', 'git@host:'])(
    'nothing from %j',
    (url) => {
      expect(repoFromRemote(url)).toBeNull();
    },
  );
});

/** A checkout in memory: paths to contents (null: listed by git, but deleted). */
function checkout(files: Record<string, string | null>, extra = {}) {
  const reads: string[] = [];
  return {
    reads,
    value: {
      name: 'shop-checkout',
      files: Object.keys(files),
      size: (p: string) => (files[p] == null ? null : files[p]!.length),
      read: (p: string) => {
        reads.push(p);
        return files[p] ?? '';
      },
      ...extra,
    },
  };
}

const pkg = (o: Record<string, unknown>) => JSON.stringify(o);
const SHOP = {
  'package.json': pkg({ name: 'shop', private: true, workspaces: ['apps/*'] }),
  'apps/api/package.json': pkg({
    name: '@shop/api',
    scripts: { start: 'node .' },
    dependencies: { pg: '^8', kafkajs: '^2' },
  }),
  'apps/api/.env.example':
    'DATABASE_URL=postgres://db:5432/orders\nORDERS_PRODUCER_TOPIC=order-placed\n',
  'apps/api/.env': 'DATABASE_URL=postgres://admin:hunter2@prod-db:5432/orders\n',
  'apps/api/src/index.ts': 'export const secret = "source code";',
  'apps/site/package.json': pkg({ name: '@shop/site', dependencies: { react: '^19' } }),
  'apps/site/src/index.ts': 'export const other = 1;',
  'node_modules/pg/package.json': pkg({ name: 'pg' }),
};

describe('a checkout, as the analyzer sees it', () => {
  it('reads manifests, and code only where a broker is used; never .env or node_modules', () => {
    const c = checkout(SHOP);
    const payload = checkPayload(c.value);
    expect(c.reads.sort()).toEqual([
      'apps/api/.env.example',
      'apps/api/package.json',
      // It uses Kafka: its code may name topics
      'apps/api/src/index.ts',
      'apps/site/package.json',
      'package.json',
    ]);
    // What it read never leaves the computer
    expect(JSON.stringify(payload)).not.toContain('hunter2');
    expect(JSON.stringify(payload)).not.toContain('source code');
  });

  it('finds what the app would: the same model as analyzing the files directly', () => {
    const payload = checkPayload(checkout(SHOP, { remote: 'git@github.com:acme/shop.git' }).value);
    const direct = analyzeRepo({
      name: 'shop',
      owner: 'acme',
      files: Object.keys(SHOP).filter((f) => !f.startsWith('node_modules/')),
      read: (p) => (p.endsWith('.env') ? undefined : SHOP[p as keyof typeof SHOP]),
    });
    expect(payload.model).toEqual(direct);
    const api = payload.model.components.find((c) => c.id === 'apps/api')!;
    expect(api.links?.map((l) => `${l.how} ${l.to}`).sort()).toEqual([
      'publishes kafka/order-placed',
      'reads-writes postgres/orders',
    ]);
  });

  it('says where it came from', () => {
    const payload = checkPayload(
      checkout(SHOP, {
        remote: 'https://github.com/acme/shop.git',
        ref: 'add-invoices',
        commit: 'abc1234',
        dirty: true,
      }).value,
    );
    expect(payload).toMatchObject({
      format: CHECK_FORMAT,
      repository: 'acme/shop',
      folder: 'shop-checkout',
      ref: 'add-invoices',
      commit: 'abc1234',
      dirty: true,
      problems: [],
    });
    // Without a remote: the folder's name, and no repository
    const local = checkPayload(checkout(SHOP).value);
    expect(local.repository).toBeNull();
    expect(local.model.name).toBe('shop-checkout');
  });

  it('leaves out files git lists but that are gone, and manifests too big to be ones', () => {
    const big = pkg({ name: '@shop/huge', description: 'x'.repeat(300 * 1024) });
    const c = checkout({
      ...SHOP,
      'apps/legacy/package.json': null,
      'apps/legacy/src/main.ts': null,
      'apps/huge/package.json': big,
    });
    const snapshot = localSnapshot(c.value);
    expect(snapshot.files).not.toContain('apps/legacy/package.json');
    expect(snapshot.read('apps/huge/package.json')).toBeUndefined();
    expect(snapshot.read('apps/site/src/index.ts')).toBeUndefined();
    expect(c.reads).not.toContain('apps/huge/package.json');
  });

  it('says which of its own rules it had to skip', () => {
    const payload = checkPayload(
      checkout({
        ...SHOP,
        '.mavisdraw/topology.yml': 'technologies:\n  - id: acmebus\n    kind: teleporter\n',
      }).value,
    );
    expect(payload.problems.length).toBeGreaterThan(0);
    expect(payload.problems[0]).toContain('.mavisdraw/topology.yml');
  });
});
