import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('../db/client.js', () => ({ db: {} }));
const { getRepoSnapshot } = await import('../services/githubService.js');
const { isManifest, isRelevantPath, isSchemaFile } = await import('@mavisdraw/compat/repo');

afterEach(() => vi.unstubAllGlobals());

describe('GitHub repo snapshot', () => {
  it('lists the tree in one call and fetches only manifests', async () => {
    const calls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        calls.push(url);
        if (url.includes('/git/trees/')) {
          return Response.json({
            truncated: false,
            tree: [
              { path: 'package.json', type: 'blob' },
              { path: 'apps/api/package.json', type: 'blob' },
              { path: 'apps/api/src/index.ts', type: 'blob' },
              { path: 'apps', type: 'tree' },
              { path: 'node_modules/x/package.json', type: 'blob' },
              { path: 'docker-compose.yml', type: 'blob' },
            ],
          });
        }
        const path = decodeURIComponent(url.split('/contents/')[1].split('?')[0]);
        return Response.json({
          content: Buffer.from(`content of ${path}`).toString('base64'),
          encoding: 'base64',
          size: 1,
        });
      }),
    );

    const snap = await getRepoSnapshot('token', 'acme', 'shop', 'main', isManifest, isRelevantPath);
    expect(snap.files).toEqual([
      'package.json',
      'apps/api/package.json',
      'apps/api/src/index.ts',
      'docker-compose.yml',
    ]);
    expect(Object.keys(snap.manifests).sort()).toEqual([
      'apps/api/package.json',
      'docker-compose.yml',
      'package.json',
    ]);
    expect(snap.manifests['package.json']).toBe('content of package.json');
    // 1 tree call + 3 manifests; source files and node_modules never fetched
    expect(calls).toHaveLength(4);
    expect(calls.some((c) => c.includes('index.ts'))).toBe(false);
  });

  it('reads the files describing interfaces and tables too, after the manifests', async () => {
    const tree = [
      ...Array.from({ length: 205 }, (_, i) => `apps/a${i}/package.json`),
      'apps/a0/openapi.yaml',
      ...Array.from({ length: 70 }, (_, i) => `apps/a0/migrations/${1000 + i}_step.sql`),
      'apps/a0/src/routes.ts',
    ];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('/git/trees/')) {
          return Response.json({
            truncated: false,
            tree: tree.map((path) => ({ path, type: 'blob' })),
          });
        }
        return Response.json({ content: Buffer.from('x').toString('base64'), encoding: 'base64' });
      }),
    );
    const snap = await getRepoSnapshot(
      'token',
      'acme',
      'shop',
      'main',
      isManifest,
      isRelevantPath,
      null,
      isSchemaFile,
    );
    const read = Object.keys(snap.manifests);
    // Manifests first, as many as before: describing files never take their place
    expect(read.filter((p) => p.endsWith('package.json'))).toHaveLength(200);
    expect(read).toContain('apps/a0/openapi.yaml');
    expect(read.filter((p) => p.endsWith('.sql'))).toHaveLength(59);
    expect(read).not.toContain('apps/a0/src/routes.ts');
  });
});
