import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { API_URL, apiCreateProject, getActiveElements, openProject, registerUser } from './helpers';
import { fromMore } from '../e2e/helpers/topBar';

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = (name: string) => path.join(here, 'fixtures', name);
/** The script the MavisDraw plugin's check-map skill runs (plugins/mavisdraw). */
const SKILL_SCRIPT = path.resolve(
  here,
  '../../../plugins/mavisdraw/skills/check-map/scripts/analyze.mjs',
);

type El = Awaited<ReturnType<typeof getActiveElements>>[number];
const labels = (els: El[]) => {
  const text = new Map(
    els.filter((e) => e.type === 'text').map((e) => [e.containerId as string, e.text as string]),
  );
  return els
    .filter((e) => e.type !== 'text' && e.type !== 'arrow')
    .map((e) => (e.type === 'portal' ? `⧉ ${e.label}` : text.get(e.id)))
    .sort();
};

/**
 * What the check-map skill does, step by step, without the model in between:
 * the script reads a checkout, an agent passes what it printed to check_code,
 * and proposes the update, which a person applies in the editor.
 */
test('a checkout is checked against its map, and the update it needs is proposed and applied', async ({
  page,
  context,
}) => {
  const user = await registerUser(context, 'Skill User');
  await apiCreateProject(context.request, user, 'Shop Architecture');

  // The map, made from the code as it was (shop-v1)
  await openProject(page, 'Shop Architecture');
  await fromMore(page, 'Map a repository…');
  await page.getByTestId('repo-folder-input').setInputFiles(fixture('shop-v1'));
  await expect(page.getByTestId('toast').filter({ hasText: 'Mapped shop-v1' })).toBeVisible();
  await expect(page.getByTestId('repo-dialog')).toBeHidden();

  // A checkout where the code has moved on (shop-v2), as the skill's script sees it
  const work = mkdtempSync(path.join(tmpdir(), 'check-map-'));
  try {
    const repo = path.join(work, 'shop');
    cpSync(fixture('shop-v2'), repo, { recursive: true });
    const git = (...args: string[]) =>
      execFileSync('git', ['-c', 'user.email=e2e@example.com', '-c', 'user.name=e2e', ...args], {
        cwd: repo,
        stdio: 'ignore',
      });
    git('init', '-q', '-b', 'add-billing');
    git('add', '-A');
    git('commit', '-q', '-m', 'billing');
    const payload = JSON.parse(
      execFileSync(process.execPath, [SKILL_SCRIPT], {
        cwd: path.join(repo, 'apps/api'),
        stdio: ['ignore', 'pipe', 'ignore'],
      }).toString(),
    ) as Record<string, unknown> & { model: unknown };
    expect(payload).toMatchObject({
      format: 1,
      repository: null,
      folder: 'shop',
      ref: 'add-billing',
      dirty: false,
    });

    // The agent, connected with a token
    const created = await context.request.post(`${API_URL}/api/tokens`, {
      headers: { Authorization: `Bearer ${user.accessToken}` },
      data: { name: 'Claude Code (check-map)' },
    });
    const { token } = (await created.json()) as { token: string };
    const agent = new Client({ name: 'e2e-skill', version: '1.0.0' });
    await agent.connect(
      new StreamableHTTPClientTransport(new URL(`${API_URL}/api/mcp`), {
        requestInit: { headers: { Authorization: `Bearer ${token}` } },
      }),
    );
    const call = async (name: string, args: Record<string, unknown> = {}) => {
      const r = (await agent.callTool({ name, arguments: args })) as {
        content: Array<{ text: string }>;
        isError?: boolean;
      };
      return { text: r.content.map((c) => c.text).join('\n'), isError: !!r.isError };
    };

    // It finds the map by what it was made from…
    expect((await call('list_projects')).text).toContain('**Shop Architecture** — id');
    expect((await call('list_projects')).text).toContain('generated from the folder "shop-v1"');

    // …and checks the checkout against it
    const args = {
      project: 'Shop Architecture',
      model: payload.model,
      ref: payload.ref,
      commit: payload.commit,
      dirty: payload.dirty,
      format: payload.format,
    };
    const checked = await call('check_code', args);
    expect(checked.isError, checked.text).toBe(false);
    expect(checked.text).toContain('Not on the map yet (4):');
    expect(checked.text).toContain(
      'New package in the code: billing (packages/billing) — seen in packages/billing/',
    );
    expect(checked.text).toContain('api-client is gone from the code (packages/api-client)');
    expect(checked.text).toContain('api now depends on billing');
    expect(checked.text).toContain('api now calls Anthropic API — seen in apps/api/package.json');
    expect(checked.text).toContain('The update the map needs, on "Shop Architecture"');

    // Proposing needs words for the reviewer
    const bare = await call('check_code', { ...args, propose: true });
    expect(bare.isError).toBe(true);
    const proposed = await call('check_code', {
      ...args,
      propose: true,
      description: 'Invoicing moved into a billing package; the API drafts invoices with Claude.',
    });
    expect(proposed.isError, proposed.text).toBe(false);
    expect(proposed.text).toContain('Proposed (id');

    // The person reviews it in the editor and applies it
    const button = page.getByRole('button', { name: 'Proposals · 1' });
    await expect(button).toBeVisible({ timeout: 10_000 });
    await button.click();
    const card = page.getByTestId('proposal');
    await expect(card).toContainText('Invoicing moved into a billing package');
    await expect(card).toContainText('Claude Code (check-map) · code check of shop-v1');
    // Gone from the code: it goes from storefront's level too, where it stands in
    await expect(card).toContainText('Remove "api-client" everywhere it’s drawn');
    await card.getByRole('button', { name: 'Apply' }).click();
    await expect(page.getByTestId('toast').filter({ hasText: 'Applied' })).toBeVisible();
    await expect
      .poll(async () => labels(await getActiveElements(page)))
      .toEqual([
        'Anthropic API',
        'PostgreSQL',
        'Redis',
        'Stripe',
        '⧉ api',
        '⧉ billing',
        '⧉ core',
        '⧉ storefront',
        '⧉ ui',
      ]);

    // Checked again, the map shows it all
    const again = await call('check_code', args);
    expect(again.text).toContain('The map shows everything that changed in the code.');
    expect(again.text).not.toContain('Not on the map yet');
    await agent.close();
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});
