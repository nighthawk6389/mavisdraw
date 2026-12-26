import { test, expect, type APIRequestContext } from '@playwright/test';
import {
  API_URL,
  apiCreateProject,
  apiGetDiagram,
  apiListDiagrams,
  registerUser,
  type TestUser,
} from './helpers';

const as = (request: APIRequestContext, user: TestUser) => {
  const headers = { Authorization: `Bearer ${user.accessToken}` };
  return {
    get: (path: string) => request.get(`${API_URL}${path}`, { headers }),
    post: (path: string, data?: unknown) =>
      request.post(`${API_URL}${path}`, { headers, data: data ?? {} }),
  };
};

const names = (diagram?: { elements: Array<Record<string, unknown>> }) =>
  (diagram?.elements ?? []).map((e) => e.label ?? e.text).filter(Boolean);

test('a copy of a project is a whole map of its own', async ({ page, context, browser }) => {
  const owner = await registerUser(context, 'Copy Owner');
  const project = await apiCreateProject(context.request, owner, 'Original');
  const mine = as(context.request, owner);

  // Drawn in the browser: a system with something inside it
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
  const root = async (id: string) =>
    names((await apiGetDiagram(context.request, owner, id)).diagram);
  await expect.poll(() => root(project.rootDiagramId)).toContain('Platform');
  const added = await mine.post(`/api/projects/${project.id}/model/components`, {
    name: 'Billing',
    kind: 'service',
    owner: 'Payments team',
  });
  expect(added.status(), await added.text()).toBe(201);

  // From its card
  await page.goto('/');
  await page.getByRole('button', { name: 'Actions for Original' }).click();
  await page.getByRole('menuitem', { name: 'Duplicate' }).click();
  await expect(
    page.getByTestId('project-card').filter({ hasText: 'Original (copy)' }),
  ).toBeVisible();

  const { projects } = (await (await mine.get('/api/projects')).json()) as {
    projects: Array<{ id: string; name: string; rootDiagramId: string }>;
  };
  const copy = projects.find((p) => p.name === 'Original (copy)')!;
  expect(copy.id).not.toBe(project.id);
  const levels = await apiListDiagrams(context.request, owner, copy.id);
  expect(levels).toHaveLength(2);
  const originals = await apiListDiagrams(context.request, owner, project.id);
  expect(levels.map((d) => d.id)).not.toEqual(expect.arrayContaining([originals[0].id]));
  // The system opens into the copy's own level, not the original's
  const top = (await apiGetDiagram(context.request, owner, copy.rootDiagramId)).diagram!;
  const portal = top.elements.find((e) => e.type === 'portal')!;
  const inside = levels.find((d) => d.id !== copy.rootDiagramId)!;
  expect(portal.targetDiagramId).toBe(inside.id);
  expect(names((await apiGetDiagram(context.request, owner, inside.id)).diagram)).toContain(
    'Orders DB',
  );
  // What's recorded about its components comes along
  expect(await (await mine.get(`/api/projects/${copy.id}/model`)).text()).toContain(
    'Payments team',
  );

  // Only for people who can open it
  const strangerCtx = await browser.newContext();
  const stranger = await registerUser(strangerCtx, 'Copy Stranger');
  const refused = await as(strangerCtx.request, stranger).post(
    `/api/projects/${project.id}/duplicate`,
  );
  expect(refused.status()).toBe(404);
  await strangerCtx.close();
});
