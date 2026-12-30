import { test, expect } from '@playwright/test';
import { API_URL, apiCreateProject, apiListDiagrams, registerUser, runSql } from './helpers';

/** View-only share links open without an account: to look, and nothing else. */

async function ownerWithMap(context: import('@playwright/test').BrowserContext, name: string) {
  const owner = await registerUser(context, 'Link Owner');
  const project = await apiCreateProject(context.request, owner, name);
  const page = await context.newPage();
  await page.goto(`/p/${project.id}`);
  await expect(page.locator('canvas').last()).toBeVisible();
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData(
      'text/plain',
      'flowchart LR\n  web[Web App] --> api\n  subgraph platform [Platform]\n    api[API] --> db[(Orders DB)]\n  end',
    );
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }));
  });
  await expect
    .poll(async () => (await apiListDiagrams(context.request, owner, project.id)).length)
    .toBe(2);
  const link = async (role: 'viewer' | 'editor') => {
    const res = await context.request.post(`${API_URL}/api/projects/${project.id}/share`, {
      headers: { Authorization: `Bearer ${owner.accessToken}` },
      data: { role },
    });
    expect(res.status()).toBe(201);
    return ((await res.json()) as { share: { id: string; shareToken: string } }).share;
  };
  return { owner, project, page, link };
}

test('a view link opens the map without an account; revoking it ends that', async ({
  context,
  browser,
}) => {
  const { owner, project, page, link } = await ownerWithMap(context, 'Shared Map');

  // The dialog says who can use it
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  await expect(page.getByTestId('share-link-hint')).toContainText('without an account');
  const { id, shareToken } = await link('viewer');

  const visitorCtx = await browser.newContext();
  const visitor = await visitorCtx.newPage();
  await visitor.goto(`/share/${shareToken}`);
  await expect(visitor.getByTestId('shared-map')).toBeVisible();
  await expect(visitor.getByText('View only', { exact: true })).toBeVisible();
  const map = visitor.frameLocator('iframe');
  await expect(map.locator('svg text', { hasText: 'Web App' })).toBeVisible();
  await expect(map.getByRole('navigation')).toContainText('Shared Map');
  // No editor, and no way into one that skips signing in
  await expect(visitor.locator('canvas')).toHaveCount(0);
  await expect(map.getByRole('link')).toHaveCount(0);

  // Nested systems open
  await map.getByRole('button', { name: 'Look inside Platform' }).press('Enter');
  await expect(map.getByRole('navigation')).toContainText('Platform');
  await expect(map.locator('svg text', { hasText: 'Orders DB' })).toBeVisible();

  // Nobody joined
  const listed = await context.request.get(`${API_URL}/api/projects/${project.id}/permissions`, {
    headers: { Authorization: `Bearer ${owner.accessToken}` },
  });
  const { permissions } = (await listed.json()) as { permissions: Array<{ userId: unknown }> };
  expect(permissions.filter((p) => p.userId)).toEqual([]);

  // Revoked: the open page stops showing it, and the link is dead
  const revoked = await context.request.delete(`${API_URL}/api/permissions/${id}`, {
    headers: { Authorization: `Bearer ${owner.accessToken}` },
  });
  expect(revoked.ok()).toBe(true);
  await visitor.frames()[1].evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(map.getByText('This link no longer works.')).toBeVisible();
  await expect(map.locator('svg')).toHaveCount(0);
  await visitor.reload();
  await expect(visitor.getByRole('alert')).toContainText('This link no longer works');
  await visitorCtx.close();
});

test('the token opens reading of that map, and nothing else', async ({ context, playwright }) => {
  const { owner, project, link } = await ownerWithMap(context, 'Guarded Map');
  const other = await apiCreateProject(context.request, owner, 'Private Map');
  const view = await link('viewer');
  const edit = await link('editor');
  const anon = await playwright.request.newContext({ baseURL: API_URL });

  const seen = await anon.get(`/api/share/${view.shareToken}`);
  expect(seen.status()).toBe(200);
  expect(seen.headers()['cache-control']).toBe('no-store');
  const body = await seen.text();
  // Its name and levels: not its id, nor anything about people
  expect(Object.keys(JSON.parse(body) as object).sort()).toEqual([
    'diagrams',
    'project',
    'rootDiagramId',
  ]);
  expect((JSON.parse(body) as { project: object }).project).toEqual({ name: 'Guarded Map' });
  expect(body).not.toContain(owner.email);
  expect(body).not.toContain(project.id);
  const root = await anon.get(`/api/share/${view.shareToken}/diagrams/${project.rootDiagramId}`);
  expect(root.status()).toBe(200);
  expect(await root.text()).not.toContain(owner.email);

  // Another project's diagram, through this link
  const across = `/api/share/${view.shareToken}/diagrams/${other.rootDiagramId}`;
  expect((await anon.get(across)).status()).toBe(404);

  // The token signs nobody in: joining, reading and writing through the rest
  // of the API still take an account
  const bearer = { Authorization: `Bearer ${view.shareToken}` };
  for (const headers of [{}, bearer]) {
    expect((await anon.post(`/api/share/${view.shareToken}`, { headers })).status()).toBe(401);
    for (const path of [
      `/api/projects/${project.id}`,
      `/api/projects/${project.id}/comments`,
      `/api/projects/${project.id}/permissions`,
      `/api/diagrams/${project.rootDiagramId}`,
    ]) {
      expect((await anon.get(path, { headers })).status(), path).toBe(401);
    }
    const write = await anon.put(`/api/diagrams/${project.rootDiagramId}`, {
      headers,
      data: { elements: [] },
    });
    expect(write.status()).toBe(401);
  }

  // A link that lets people edit gives nothing away before they sign in
  for (const path of ['', `/diagrams/${project.rootDiagramId}`]) {
    const refused = await anon.get(`/api/share/${edit.shareToken}${path}`);
    expect(refused.status()).toBe(403);
    expect(await refused.text()).not.toContain('Guarded Map');
  }

  // Past its expiry
  runSql(
    `update project_permissions set expires_at = now() - interval '1 minute' where share_token = $1`,
    [view.shareToken],
  );
  for (const path of ['', `/diagrams/${project.rootDiagramId}`]) {
    const late = await anon.get(`/api/share/${view.shareToken}${path}`);
    expect(late.status()).toBe(410);
    expect(await late.text()).not.toContain('Guarded Map');
  }
  // Made up
  expect((await anon.get(`/api/share/${'x'.repeat(32)}`)).status()).toBe(404);
  await anon.dispose();
});

test('an edit link asks for an account, and a view link’s visitor can sign in to join', async ({
  context,
  browser,
}) => {
  const { project, link } = await ownerWithMap(context, 'Joinable Map');
  const edit = await link('editor');
  const view = await link('viewer');

  const visitorCtx = await browser.newContext();
  const visitor = await visitorCtx.newPage();
  await visitor.goto(`/share/${edit.shareToken}`);
  await expect(visitor.getByText('Someone shared a map with you')).toBeVisible();

  await visitor.goto(`/share/${view.shareToken}`);
  await visitor.getByRole('button', { name: 'Sign in' }).click();
  await expect(visitor.getByText('Someone shared a map with you')).toBeVisible();
  // Back returns to looking
  await visitor.goBack();
  await expect(visitor.getByTestId('shared-map')).toBeVisible();

  await registerUser(visitorCtx, 'Came To Look');
  await visitor.goto(`/share/${view.shareToken}`);
  await expect(visitor).toHaveURL(new RegExp(`/p/${project.id}`));
  await visitorCtx.close();
});

test('on a phone, a view link’s map fits and pinches', async ({ context, browser }) => {
  const { link } = await ownerWithMap(context, 'Pocket Map');
  const { shareToken } = await link('viewer');
  const phoneCtx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const phone = await phoneCtx.newPage();
  await phone.goto(`/share/${shareToken}`);
  const map = phone.frameLocator('iframe');
  const shape = map.locator('svg text', { hasText: 'Web App' });
  await expect(shape).toBeVisible();
  const overflow = await phone.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);

  const width = async () => (await shape.boundingBox())!.width;
  const before = await width();
  const cdp = await phoneCtx.newCDPSession(phone);
  const fingers = (gap: number) => [
    { x: 195, y: 450 - gap, id: 1 },
    { x: 195, y: 450 + gap, id: 2 },
  ];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers(40) });
  for (const gap of [50, 65, 80]) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: fingers(gap) });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(async () => (await width()) / before).toBeGreaterThan(1.7);
  await phoneCtx.close();
});
