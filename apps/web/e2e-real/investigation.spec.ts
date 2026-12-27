import { test, expect, type Page } from '@playwright/test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GITHUB_URL } from '../playwright.real.config';
import {
  API_URL,
  apiCreateProject,
  connectGitHub,
  getActiveElements,
  openProject,
  registerUser,
} from './helpers';
import { fromMore } from '../e2e/helpers/topBar';

const here = path.dirname(fileURLToPath(import.meta.url));

/** Every file under a fixture folder: path → contents. */
function readTree(dir: string, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    const rel = prefix ? `${prefix}/${name}` : name;
    if (statSync(full).isDirectory()) Object.assign(out, readTree(full, rel));
    else out[rel] = readFileSync(full, 'utf8');
  }
  return out;
}

async function openCodeDialog(page: Page) {
  await fromMore(page, 'Map a repository…');
  await expect(page.getByTestId('repo-dialog')).toBeVisible();
}

test('AI investigates what the analyzer couldn’t explain, cites the code, and teaches the repository', async ({
  page,
  context,
}) => {
  // An organization on GitHub: the mapped repository, another team's service, and more
  const org = `acme-${Date.now().toString(36)}`;
  const shop = readTree(path.join(here, 'fixtures', 'investigation-shop'));
  const repo = (name: string, files: Record<string, string>, description: string | null = null) =>
    context.request.post(`${GITHUB_URL}/__test/repo`, {
      data: {
        repo: `${org}/${name}`,
        description,
        trees: { main: Object.keys(files), HEAD: Object.keys(files) },
        contents: { main: files, HEAD: files },
      },
    });
  expect((await repo('shop', shop)).status()).toBe(200);
  await repo(
    'ledger',
    {
      'README.md':
        '# Ledger\n\nDouble-entry accounting for every team: entries, balances, audits.\n',
      'packages/client/package.json': JSON.stringify({ name: '@acme/ledger-client' }, null, 2),
    },
    'Accounting service',
  );
  await repo('payroll', { 'README.md': '# Payroll\n' });

  // The map, generated from the same code and linked to the repository on GitHub
  const user = await registerUser(context, 'Platform Lead');
  const project = await apiCreateProject(context.request, user, 'Shop');
  await openProject(page, 'Shop');
  await openCodeDialog(page);
  await page
    .getByTestId('repo-folder-input')
    .setInputFiles(path.join(here, 'fixtures', 'investigation-shop'));
  await expect(
    page.getByTestId('toast').filter({ hasText: 'Mapped investigation-shop' }),
  ).toBeVisible();
  const auth = { Authorization: `Bearer ${user.accessToken}` };
  const { project: saved } = (await (
    await context.request.get(`${API_URL}/api/projects/${project.id}`, { headers: auth })
  ).json()) as { project: { repoSource: { model: unknown } } };
  const connectionId = await connectGitHub(context.request, user);
  const linked = await context.request.put(`${API_URL}/api/projects/${project.id}/repo`, {
    headers: auth,
    data: {
      kind: 'github',
      label: `${org}/shop@main`,
      owner: org,
      repo: 'shop',
      ref: 'main',
      connectionId,
      model: saved.repoSource.model,
    },
  });
  expect(linked.status(), await linked.text()).toBe(200);
  await page.reload();
  await openCodeDialog(page);
  const panel = page.getByTestId('investigation');
  await expect(panel).toContainText('Investigate with AI');

  // ── Only the linked repository: the library's own repository is out of reach
  await panel.getByLabel(`Also look in ${org}’s other repositories`).uncheck();
  await panel.getByRole('button', { name: 'Investigate' }).click();
  await expect(panel.getByTestId('investigation-summary')).toContainText(
    'Couldn’t find the repository behind @acme/ledger-client.',
  );
  await expect(panel.getByTestId('finding')).toHaveCount(0);

  // ── Across the organization: it finds the service behind the library
  await panel.getByLabel(`Also look in ${org}’s other repositories`).check();
  await panel.getByRole('button', { name: 'Investigate again' }).click();
  const finding = panel.getByTestId('finding');
  await expect(finding).toHaveCount(1);
  await expect(finding).toContainText('billing calls Ledger');
  await expect(finding.getByRole('link', { name: `${org}/ledger`, exact: true })).toHaveAttribute(
    'href',
    `${GITHUB_URL}/${org}/ledger`,
  );
  // Its evidence: where billing uses the library, and the library's own README
  await expect(
    finding.getByRole('link', { name: 'services/billing/package.json:5' }),
  ).toHaveAttribute('href', `${GITHUB_URL}/${org}/shop/blob/HEAD/services/billing/package.json#L5`);
  await expect(finding).toContainText('"@acme/ledger-client": "^3.1.0",');
  await expect(finding.getByRole('link', { name: `${org}/ledger/README.md:1` })).toBeVisible();
  await expect(panel.getByTestId('investigation-summary')).toContainText(
    `services/billing calls ${org}/ledger through @acme/ledger-client`,
  );

  // Add it to the map: Ledger, and an arrow saying billing calls it
  await finding.getByRole('button', { name: 'Add to map' }).click();
  await expect(finding).toContainText('On the map ✓');
  const els = await getActiveElements(page);
  const labelOf = (id: string) => els.find((e) => e.type === 'text' && e.containerId === id)?.text;
  const ledgerNode = els.find(
    (e) => e.type !== 'text' && e.type !== 'arrow' && labelOf(e.id) === 'Ledger',
  );
  const billing = els.find((e) => e.type === 'portal' && e.label === 'billing');
  expect(ledgerNode).toBeTruthy();
  const arrow = els.find(
    (e) =>
      e.type === 'arrow' &&
      (e.startBinding as { elementId?: string } | null)?.elementId === billing?.id &&
      (e.endBinding as { elementId?: string } | null)?.elementId === ledgerNode?.id,
  );
  expect(arrow && labelOf(arrow.id)).toBe('calls');
  // Its box opens the repository it was found in
  await expect
    .poll(async () => (await getActiveElements(page)).find((e) => e.id === ledgerNode!.id)?.link)
    .toBe(`${GITHUB_URL}/${org}/ledger`);

  // Teach the repository: a pull request adding the rule to .mavisdraw/topology.yml
  await expect(page.getByTestId('investigation-rules')).toContainText(
    `Teach ${org}/shop to recognise Ledger`,
  );
  await page.getByRole('button', { name: 'Open a pull request' }).click();
  await expect(page.getByRole('link', { name: 'View the pull request' })).toHaveAttribute(
    'href',
    new RegExp(`/${org}/shop/pull/\\d+$`),
  );
  const { pulls } = (await (
    await context.request.get(`${GITHUB_URL}/__test/pulls?repo=${org}/shop`)
  ).json()) as {
    pulls: Array<{ title: string; base: string; head: string; files: Record<string, string> }>;
  };
  expect(pulls).toHaveLength(1);
  expect(pulls[0]).toMatchObject({ title: 'Teach MavisDraw to recognise Ledger', base: 'main' });
  expect(pulls[0].head).toMatch(/^mavisdraw\/topology-/);
  const rules = pulls[0].files['.mavisdraw/topology.yml'];
  expect(rules).toContain('# How MavisDraw recognises technology');
  expect(rules).toMatch(
    /- id: ledger\n\s+name: Ledger\n\s+kind: external\n\s+packages:\n\s+- "?@acme\/ledger-client"?/,
  );

  // Kept with the project: after a reload it's still there, already on the map
  await page.reload();
  await openCodeDialog(page);
  await expect(page.getByTestId('finding')).toContainText('On the map ✓');
});
