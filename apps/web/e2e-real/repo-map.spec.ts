import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  API_URL,
  GITHUB_URL,
  apiCreateProject,
  apiGetDiagram,
  apiListDiagrams,
  getActiveElements,
  openProject,
  registerUser,
  screenCenterOf,
  waitForSaved,
} from './helpers';
import { fromMore } from '../e2e/helpers/topBar';

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = (name: string) => path.join(here, 'fixtures', name);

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

/** The zoom into or out of a level is over. */
async function viewIsStill(page: Page) {
  const view = () =>
    page.evaluate(() =>
      JSON.stringify(
        (
          window as unknown as { __MAVISDRAW__: { getViewport: () => unknown } }
        ).__MAVISDRAW__.getViewport(),
      ),
    );
  let last = '';
  await expect
    .poll(
      async () => {
        const [was, now] = [last, await view()];
        last = now;
        return now === was;
      },
      { intervals: [150] },
    )
    .toBe(true);
}

async function openCodeDialog(page: Page) {
  await fromMore(page, 'Map a repository…');
  await expect(page.getByTestId('repo-dialog')).toBeVisible();
}

test('a generated map is saved at once: a quick reload finds nothing to recover', async ({
  page,
  context,
}) => {
  const user = await registerUser(context, 'Quick Reloader');
  const project = await apiCreateProject(context.request, user, 'Quick Map');
  await openProject(page, 'Quick Map');
  await openCodeDialog(page);
  await page.getByTestId('repo-folder-input').setInputFiles(fixture('shop-v1'));
  await expect(page.getByTestId('toast').filter({ hasText: 'Mapped shop-v1' })).toBeVisible();

  // Every level is on the server within a second (not after the autosave pause)
  await expect
    .poll(
      async () => {
        const levels = await apiListDiagrams(context.request, user, project.id);
        const counts = await Promise.all(
          levels.map(
            async (d) =>
              ((await apiGetDiagram(context.request, user, d.id)).diagram?.elements ?? []).length,
          ),
        );
        return levels.length > 1 && counts.every((n) => n > 0);
      },
      { timeout: 1000, intervals: [100] },
    )
    .toBe(true);
  await page.reload();
  await expect(page.locator('canvas').first()).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(page.getByTestId('toast').filter({ hasText: 'Recovered' })).toHaveCount(0);
});

test('looking round a new map leaves it as it was: nobody else changed it, and it’s the same reloaded', async ({
  page,
  context,
}) => {
  const user = await registerUser(context, 'Looker Round');
  await apiCreateProject(context.request, user, 'Looked At');
  await openProject(page, 'Looked At');
  await openCodeDialog(page);
  await page.getByTestId('repo-folder-input').setInputFiles(fixture('shop-v1'));
  await expect(page.getByTestId('toast').filter({ hasText: 'Mapped shop-v1' })).toBeVisible();
  const drawn = async () =>
    (await getActiveElements(page))
      .map((e) => [e.id, e.type, e.x, e.y, e.elbowTurns ?? null, e.version])
      .sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  const before = await drawn();
  expect(before.some(([, type]) => type === 'arrow')).toBe(true);

  // Into two of its levels and back, while it's still being saved
  for (const label of ['api', 'storefront']) {
    await viewIsStill(page);
    const card = (await getActiveElements(page)).find((e) => e.label === label)!;
    const at = await screenCenterOf(page, card);
    await page.mouse.dblclick(at.x, at.y);
    await expect
      .poll(async () => (await getActiveElements(page)).some((e) => e.id === before[0][0]))
      .toBe(false);
    await page.keyboard.press('Alt+ArrowUp');
    await expect
      .poll(async () => (await getActiveElements(page)).some((e) => e.id === before[0][0]))
      .toBe(true);
  }
  expect(await drawn()).toEqual(before);
  await waitForSaved(page);
  await expect(page.getByTestId('toast').filter({ hasText: 'Teammates changed' })).toHaveCount(0);

  await page.reload();
  await expect(page.locator('canvas').first()).toBeVisible();
  await expect.poll(drawn).toEqual(before);
});

test('a repository becomes a nested map, and the map is kept in line with the code', async ({
  page,
  context,
}) => {
  const user = await registerUser(context, 'Architect');
  const project = await apiCreateProject(context.request, user, 'Shop Architecture');
  await openProject(page, 'Shop Architecture');

  // ── Generate from a folder ────────────────────────────────────────
  await openCodeDialog(page);
  await page.getByTestId('repo-folder-input').setInputFiles(fixture('shop-v1'));
  await expect(page.getByTestId('toast').filter({ hasText: 'Mapped shop-v1' })).toContainText(
    '5 components, 3 data stores and services',
  );

  const top = await getActiveElements(page);
  expect(labels(top)).toEqual([
    'PostgreSQL',
    'Redis',
    'Stripe',
    '⧉ api',
    '⧉ api-client',
    '⧉ core',
    '⧉ storefront',
    '⧉ ui',
  ]);
  // Each is drawn as what it is: a database, a cache, an outside system (with a card)
  const shapeOf = (label: string) => {
    const text = top.find((e) => e.type === 'text' && e.text === label)!;
    return top.find((e) => e.id === text.containerId)!;
  };
  // (Drawn as one, a database needs no picture of one on it)
  expect(shapeOf('PostgreSQL')).toMatchObject({ type: 'cylinder' });
  expect(shapeOf('PostgreSQL').icon).toBeUndefined();
  expect(shapeOf('Redis')).toMatchObject({ type: 'rectangle', stencil: 'cache' });
  expect(shapeOf('Stripe')).toMatchObject({
    type: 'rectangle',
    stencil: 'external-system',
    icon: 'credit-card',
  });
  const api = top.find((e) => e.type === 'portal' && e.label === 'api')!;
  expect(api.codePath).toBe('apps/api');
  const arrowLabels = top
    .filter((e) => e.type === 'text' && top.find((a) => a.id === e.containerId)?.type === 'arrow')
    .map((e) => e.text);
  expect(arrowLabels).toEqual(expect.arrayContaining(['reads/writes', 'caches', 'calls']));

  // Each component is a level of its own: drill into the API. It shows the API in
  // context: what it offers (its OpenAPI spec), what it uses (as above), its tables,
  // and a note on what it is and where its code is
  const c = await screenCenterOf(page, api);
  await page.mouse.dblclick(c.x, c.y);
  await expect
    .poll(async () => labels(await getActiveElements(page)))
    .toEqual([
      'PostgreSQL',
      'Redis',
      'Shop API\n4 endpoints: /orders, /payments',
      'Stripe',
      'api',
      'core',
    ]);
  const inside = await getActiveElements(page);
  // (a long line is wrapped)
  const notes = inside
    .filter((e) => e.type === 'text' && !e.containerId)
    .map((e) => (e.text as string).replace(/,\n/g, ', '));
  expect(notes).toEqual(
    expect.arrayContaining([
      'Orders and payments API\nFastify · apps/api\nCode: routes (2 files), db (1 file), services (1 file)',
      'Tables: orders, payments',
    ]),
  );
  // The API in there, and the database, are the same components as on the level above
  const shapeIn = (els: El[], label: string) => {
    const text = els.find((e) => e.type === 'text' && e.text === label)!;
    return els.find((e) => e.id === text.containerId)!;
  };
  expect(shapeIn(inside, 'api').componentId).toBe(api.componentId);
  expect(shapeIn(inside, 'PostgreSQL').componentId).toBe(shapeOf('PostgreSQL').componentId);
  expect(api.componentId).toBeTruthy();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Alt+ArrowUp');

  // The link to the code is saved with the project
  const saved = await context.request.get(`${API_URL}/api/projects/${project.id}`, {
    headers: { Authorization: `Bearer ${user.accessToken}` },
  });
  const { project: p } = (await saved.json()) as {
    project: { repoSource: { label: string; model: { components: unknown[] } } };
  };
  expect(p.repoSource.label).toBe('shop-v1');
  expect(p.repoSource.model.components).toHaveLength(5);

  // ── Later: the code moved on ──────────────────────────────────────
  await openCodeDialog(page);
  await expect(page.getByTestId('repo-linked')).toContainText('Mapped from shop-v1');
  await page.getByTestId('repo-folder-input').setInputFiles(fixture('shop-v2'));
  const items = page.getByTestId('drift-item');
  await expect(items).toHaveCount(4);
  await expect(items.nth(0)).toContainText('New package in the code: billing (packages/billing)');
  await expect(items.nth(1)).toContainText('api-client is gone from the code');
  await expect(items.nth(2)).toContainText('api now depends on billing');
  await expect(items.nth(3)).toContainText('api now calls Anthropic API');
  await expect(page.getByRole('button', { name: /^Code · 4 changes/ })).toBeVisible();

  // Fix each one from the list
  await items.nth(0).getByRole('button', { name: 'Add to map' }).click();
  await expect(items.nth(0)).toContainText('Done ✓');
  await items.nth(1).getByRole('button', { name: 'Remove from map' }).click();
  await expect(items.nth(1)).toContainText('Done ✓');
  await items.nth(2).getByRole('button', { name: 'Connect' }).click();
  await expect(items.nth(2)).toContainText('Done ✓');
  await items.nth(3).getByRole('button', { name: 'Connect' }).click();
  await expect(items.nth(3)).toContainText('Done ✓');

  const now = await getActiveElements(page);
  expect(labels(now)).toEqual([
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
  const billing = now.find((e) => e.type === 'portal' && e.label === 'billing')!;
  expect(billing.codePath).toBe('packages/billing');
  const apiNow = now.find((e) => e.type === 'portal' && e.label === 'api')!;
  const binds = (e: El, key: 'startBinding' | 'endBinding') =>
    (e[key] as { elementId?: string } | null)?.elementId;
  expect(
    now.some(
      (e) =>
        e.type === 'arrow' &&
        binds(e, 'startBinding') === apiNow.id &&
        binds(e, 'endBinding') === billing.id,
    ),
  ).toBe(true);

  // The API's own level shows what it now uses and calls, as the same components
  const apiCenter = await screenCenterOf(page, apiNow);
  await page.getByRole('button', { name: 'Close' }).click();
  await page.mouse.dblclick(apiCenter.x, apiCenter.y);
  await expect
    .poll(async () => labels(await getActiveElements(page)))
    .toEqual(expect.arrayContaining(['Anthropic API', 'billing', 'api']));
  await page.keyboard.press('Escape');
  await page.keyboard.press('Alt+ArrowUp');
  await openCodeDialog(page);
  await page.getByTestId('repo-folder-input').setInputFiles(fixture('shop-v2'));
  await expect(items).toHaveCount(4);

  // Accept: the map is the new baseline, nothing left to fix
  await page.getByRole('button', { name: 'Mark map as up to date' }).click();
  await expect(
    page.getByTestId('toast').filter({ hasText: 'up to date with the code' }),
  ).toBeVisible();
  // Nothing left to fix: the button that says so is gone
  await expect(page.getByRole('button', { name: /^Code · / })).toHaveCount(0);
  await page.getByRole('button', { name: 'Close' }).click();
  await openCodeDialog(page);
  await page.getByTestId('repo-folder-input').setInputFiles(fixture('shop-v2'));
  await expect(
    page.getByTestId('toast').filter({ hasText: 'The map matches the code' }),
  ).toBeVisible();
});

test('services are drawn with the databases, caches, topics and queues they use', async ({
  page,
  context,
}) => {
  const user = await registerUser(context, 'Platform');
  const project = await apiCreateProject(context.request, user, 'Shop Services');
  await openProject(page, 'Shop Services');

  // Three services in Go, Java and Python, wired up in docker-compose
  await openCodeDialog(page);
  await expect(page.getByRole('dialog')).toContainText(
    'the code of services that use a message broker, for the names of their topics',
  );
  await page.getByTestId('repo-folder-input').setInputFiles(fixture('services-v1'));
  await expect(page.getByTestId('toast').filter({ hasText: 'Mapped services-v1' })).toContainText(
    '3 components, 6 data stores and services',
  );

  const top = await getActiveElements(page);
  expect(labels(top)).toEqual([
    'Redis',
    'Stripe',
    'invoices (RabbitMQ queue)',
    'order-placed (Kafka topic)',
    'orders (PostgreSQL database)',
    'payments (PostgreSQL database)',
    '⧉ billing',
    '⧉ orders',
    '⧉ payments',
  ]);
  const shapeOf = (els: El[], label: string) => {
    const text = els.find((e) => e.type === 'text' && e.text === label)!;
    return els.find((e) => e.id === text.containerId)!;
  };
  // A Kafka topic is an event stream (Kafka keeps a log), a database a database
  expect(shapeOf(top, 'order-placed (Kafka topic)')).toMatchObject({
    type: 'rectangle',
    stencil: 'event-log',
  });
  expect(shapeOf(top, 'orders (PostgreSQL database)')).toMatchObject({
    type: 'cylinder',
    strokeColor: '#1971c2',
  });
  expect(shapeOf(top, 'Redis')).toMatchObject({ type: 'rectangle', stencil: 'cache' });

  // Arrows say what each service does with what it uses; a consumer's comes from the topic
  const portal = (els: El[], name: string) =>
    els.find((e) => e.type === 'portal' && e.label === name)!;
  const binds = (e: El, key: 'startBinding' | 'endBinding') =>
    (e[key] as { elementId?: string } | null)?.elementId;
  const arrowLabel = (els: El[], from: El, to: El) => {
    const arrow = els.find(
      (e) =>
        e.type === 'arrow' &&
        binds(e, 'startBinding') === from.id &&
        binds(e, 'endBinding') === to.id,
    );
    return arrow ? els.find((e) => e.type === 'text' && e.containerId === arrow.id)?.text : null;
  };
  const topic = shapeOf(top, 'order-placed (Kafka topic)');
  expect(arrowLabel(top, portal(top, 'orders'), topic)).toBe('publishes');
  expect(arrowLabel(top, topic, portal(top, 'billing'))).toBe('consumed by');
  expect(arrowLabel(top, portal(top, 'orders'), shapeOf(top, 'Redis'))).toBe('caches');
  expect(arrowLabel(top, portal(top, 'orders'), portal(top, 'payments'))).toBe('calls');
  expect(arrowLabel(top, portal(top, 'billing'), shapeOf(top, 'invoices (RabbitMQ queue)'))).toBe(
    'publishes',
  );

  // The password in the connection string went nowhere
  const saved = await context.request.get(`${API_URL}/api/projects/${project.id}`, {
    headers: { Authorization: `Bearer ${user.accessToken}` },
  });
  expect(await saved.text()).not.toContain('s3cret');

  // ── Later: payments consumes the topic too, billing uses an in-house ledger
  // and publishes to a topic only its Python code names
  await openCodeDialog(page);
  await page.getByTestId('repo-folder-input').setInputFiles(fixture('services-v2'));
  const items = page.getByTestId('drift-item');
  await expect(items).toHaveCount(3);
  await expect(items.nth(0)).toContainText('billing now publishes to invoice-raised (Kafka topic)');
  await expect(items.nth(1)).toContainText('billing now reads and writes Ledger');
  await expect(items.nth(2)).toContainText('payments now consumes order-placed (Kafka topic)');
  // The rules file taught it Ledger, and says what it skipped
  await expect(
    page.getByTestId('toast').filter({ hasText: '.mavisdraw/topology.yml: technologies[1]' }),
  ).toBeVisible();

  await items.nth(0).getByRole('button', { name: 'Connect' }).click();
  await expect(items.nth(0)).toContainText('Done ✓');
  for (const n of [1, 2]) {
    await items.nth(n).getByRole('button', { name: 'Connect' }).click();
    await expect(items.nth(n)).toContainText('Done ✓');
  }

  const now = await getActiveElements(page);
  expect(labels(now)).toContain('Ledger');
  expect(shapeOf(now, 'Ledger')).toMatchObject({ type: 'cylinder', strokeColor: '#1971c2' });
  expect(arrowLabel(now, portal(now, 'billing'), shapeOf(now, 'Ledger'))).toBe('reads/writes');
  expect(arrowLabel(now, shapeOf(now, 'order-placed (Kafka topic)'), portal(now, 'payments'))).toBe(
    'consumed by',
  );
  const raised = shapeOf(now, 'invoice-raised (Kafka topic)');
  expect(raised).toMatchObject({ stencil: 'event-log' });
  expect(arrowLabel(now, portal(now, 'billing'), raised)).toBe('publishes');
});

test('services deployed with a Helm chart and Terraform are mapped with what they use', async ({
  page,
  context,
}) => {
  const user = await registerUser(context, 'Deployer');
  await apiCreateProject(context.request, user, 'Platform');
  await openProject(page, 'Platform');
  await openCodeDialog(page);
  await expect(page.getByRole('dialog')).toContainText('Kubernetes, Helm, Terraform');
  await page.getByTestId('repo-folder-input').setInputFiles(fixture('platform'));
  await expect(page.getByTestId('toast').filter({ hasText: 'Mapped platform' })).toContainText(
    '2 components',
  );

  // The queue is named without the environment it's deployed to
  const top = await getActiveElements(page);
  expect(labels(top)).toEqual([
    'DynamoDB',
    'order-placed (Kafka topic)',
    'orders (PostgreSQL database)',
    'platform-refunds (Amazon SQS queue)',
    '⧉ invoices',
    '⧉ orders',
  ]);
  const idOf = (label: string) =>
    top.find((e) => e.type === 'portal' && e.label === label)?.id ??
    top.find((e) => e.type === 'text' && e.text === label)?.containerId;
  const end = (e: El, key: 'startBinding' | 'endBinding') =>
    (e[key] as { elementId?: string } | null)?.elementId;
  const joined = (from: string, to: string) =>
    top.some(
      (e) =>
        e.type === 'arrow' &&
        end(e, 'startBinding') === idOf(from) &&
        end(e, 'endBinding') === idOf(to),
    );
  // From the chart's values, and from the Terraform event source mapping
  expect(joined('orders', 'order-placed (Kafka topic)')).toBe(true);
  expect(joined('orders', 'orders (PostgreSQL database)')).toBe(true);
  expect(joined('platform-refunds (Amazon SQS queue)', 'invoices')).toBe(true);
  expect(joined('invoices', 'DynamoDB')).toBe(true);
});

test('nothing is called gone when the file that shows it is too large to read', async ({
  page,
  context,
}, testInfo) => {
  const user = await registerUser(context, 'Big Repo');
  await apiCreateProject(context.request, user, 'Big Repo');
  await openProject(page, 'Big Repo');
  await openCodeDialog(page);
  await page.getByTestId('repo-folder-input').setInputFiles(fixture('services-v1'));
  await expect(page.getByTestId('toast').filter({ hasText: 'Mapped services-v1' })).toBeVisible();

  // The same code, with a compose file that has grown past what's read
  const grown = testInfo.outputPath('services-v1');
  fs.cpSync(fixture('services-v1'), grown, { recursive: true });
  fs.appendFileSync(path.join(grown, 'docker-compose.yml'), '# more\n'.repeat(50_000));
  await openCodeDialog(page);
  await page.getByTestId('repo-folder-input').setInputFiles(grown);
  await expect(
    page.getByTestId('toast').filter({ hasText: 'The map matches the code that could be read.' }),
  ).toBeVisible();
  await expect(page.getByTestId('repo-unread')).toContainText('isn’t reported as gone');
  await expect(page.getByTestId('drift-item')).toHaveCount(0);
});

test('a new person maps a GitHub repository: connects where it’s asked for, finds it, maps it', async ({
  page,
  context,
}) => {
  const org = `acme-${Date.now().toString(36)}`;
  const files = {
    'package.json': JSON.stringify({ name: 'shop', workspaces: ['apps/*'] }),
    'apps/web/package.json': JSON.stringify({ name: 'web', dependencies: { api: 'workspace:*' } }),
    'apps/api/package.json': JSON.stringify({ name: 'api', dependencies: { pg: '^8' } }),
  };
  for (const name of ['shop', 'website']) {
    const res = await context.request.post(`${GITHUB_URL}/__test/repo`, {
      data: {
        repo: `${org}/${name}`,
        trees: { HEAD: Object.keys(files), main: Object.keys(files) },
        contents: { HEAD: files, main: files },
      },
    });
    expect(res.status()).toBe(200);
  }
  await registerUser(context, 'First Map');
  await page.goto('/');
  await page
    .getByTestId('welcome')
    .getByRole('button', { name: /Map a repository/ })
    .click();
  const dialog = page.getByTestId('repo-dialog');
  await expect(dialog).toBeVisible();

  // Connected right there (this server knows one GitHub, the company's own)
  await dialog.getByRole('button', { name: `Connect ${new URL(GITHUB_URL).host}` }).click();
  const picker = dialog.getByTestId('repo-picker');
  await expect(picker).toBeVisible({ timeout: 15_000 });

  // One that isn't there can be named; ours is found by a part of its name
  const find = picker.getByRole('searchbox', { name: 'Find a repository' });
  const map = dialog.getByRole('button', { name: 'Map it' });
  await find.fill('https://github.com/someone/else/tree/main');
  await expect(picker.getByRole('option')).toHaveText(/someone\/else/);
  await find.fill(org.slice(2));
  await expect(picker.getByRole('option')).toHaveCount(2);
  await expect(map).toBeDisabled();
  await picker
    .getByRole('option', { name: `${org}/shop` })
    .getByRole('button')
    .click();
  await map.click();
  await expect(page.getByTestId('toast').filter({ hasText: `Mapped ${org}/shop` })).toBeVisible({
    timeout: 15_000,
  });
  expect(labels(await getActiveElements(page))).toEqual(expect.arrayContaining(['⧉ api', '⧉ web']));

  // After a reload a nested system's panel still knows the account
  await page.reload();
  await expect(page.locator('canvas').first()).toBeVisible();
  await expect.poll(async () => (await getActiveElements(page)).length).toBeGreaterThan(2);
  const api = (await getActiveElements(page)).find((e) => e.label === 'api')!;
  const at = await screenCenterOf(page, api);
  await page.mouse.click(at.x, at.y);
  await expect(page.getByRole('button', { name: 'Browse the code' })).toBeVisible();
});
