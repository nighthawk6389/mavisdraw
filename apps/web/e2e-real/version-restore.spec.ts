import { test, expect, type APIRequestContext, type Page } from '@playwright/test';
import { as, createProject, expectJson, signUp, type Person } from './api';
import {
  apiCreateProject,
  getActiveElements,
  openProject,
  registerUser,
  screenCenterOf,
} from './helpers';
import { fromMore } from '../e2e/helpers/topBar';

/**
 * Restoring a version: a look at it first, and the systems nested in the
 * diagram going back with it, so that the levels still match.
 */

const base = {
  angle: 0,
  strokeColor: '#1e1e1e',
  backgroundColor: 'transparent',
  fillStyle: 'solid',
  strokeWidth: 2,
  roughness: 0,
  opacity: 100,
  groupIds: [],
  boundElements: [],
  layerId: null,
  isLocked: false,
  isDeleted: false,
  link: null,
  createdBy: 'local',
  updatedAt: 1,
  version: 1,
};
const words = (id: string, diagramId: string, text: string, version = 1) => ({
  ...base,
  id,
  diagramId,
  version,
  type: 'text',
  x: 100,
  y: 100,
  width: 160,
  height: 25,
  text,
  fontSize: 20,
  fontFamily: 'sans-serif',
  textAlign: 'left',
  verticalAlign: 'top',
  containerId: null,
});
const system = (id: string, diagramId: string, targetDiagramId: string, label: string, v = 1) => ({
  ...base,
  id,
  diagramId,
  version: v,
  type: 'portal',
  x: 100,
  y: 200,
  width: 240,
  height: 140,
  targetDiagramId,
  label,
  portalStyle: 'card',
});

type Api = ReturnType<typeof as>;
const put = (c: Api, id: string, elements: unknown[]) =>
  expectJson(c.put(`/api/diagrams/${id}`, { elements }), 200);
const textsIn = async (c: Api, id: string) =>
  (
    await expectJson<{ diagram: { elements: Array<Record<string, unknown>> } }>(
      c.get(`/api/diagrams/${id}`),
      200,
    )
  ).diagram.elements
    .filter((e) => !e.isDeleted)
    .map((e) => e.text ?? e.label);

/** A map with Payments in it, and the Ledger in that. */
async function nestedMap(c: Api, projectId: string, root: string) {
  const id = `${root}-pay`;
  const inner = `${root}-ledger`;
  await expectJson(
    c.post('/api/diagrams', { id, projectId, parentDiagramId: root, title: 'Payments' }),
    201,
  );
  await expectJson(
    c.post('/api/diagrams', { id: inner, projectId, parentDiagramId: id, title: 'Ledger' }),
    201,
  );
  await put(c, root, [words('r1', root, 'Shop'), system('r2', root, id, 'Payments')]);
  await put(c, id, [words('p1', id, 'Card gateway'), system('p2', id, inner, 'Ledger')]);
  await put(c, inner, [words('l1', inner, 'Entries')]);
  return { payments: id, ledger: inner };
}

interface Saved {
  snapshot: { id: string };
}
interface Row {
  id: string;
  label: string;
  trigger: string;
  levelCount: number;
}
const versions = async (c: Api, id: string) =>
  (await expectJson<{ snapshots: Row[] }>(c.get(`/api/diagrams/${id}/snapshots`), 200)).snapshots;

test.describe('restoring over REST', () => {
  let c: Api;
  let root: string;
  let levels: { payments: string; ledger: string };
  let good: string;

  test.beforeEach(async ({ request }: { request: APIRequestContext }) => {
    const owner: Person = await signUp(request, 'Owner');
    const project = await createProject(request, owner, 'Nested');
    c = as(request, owner);
    root = project.rootDiagramId;
    levels = await nestedMap(c, project.id, root);
    good = (await expectJson<Saved>(c.post(`/api/diagrams/${root}/save`, { label: 'Good' }), 201))
      .snapshot.id;
    // Since: everything was rewritten, at every level
    await put(c, root, [words('r9', root, 'Oops')]);
    await put(c, levels.payments, [words('p9', levels.payments, 'Oops')]);
    await put(c, levels.ledger, [words('l9', levels.ledger, 'Oops')]);
  });

  test('a version holds the levels nested in it, and they go back together', async () => {
    const detail = await expectJson<{ snapshot: { levels: Array<Record<string, string>> } }>(
      c.get(`/api/diagrams/${root}/snapshots/${good}`),
      200,
    );
    expect(detail.snapshot.levels.map((l) => [l.diagramId, l.title])).toEqual([
      [levels.payments, 'Payments'],
      [levels.ledger, 'Ledger'],
    ]);
    expect((await versions(c, root))[0]).toMatchObject({ label: 'Good', levelCount: 2 });

    const { restored } = await expectJson<{ restored: string[] }>(
      c.post(`/api/diagrams/${root}/snapshots/${good}/restore`),
      200,
    );
    expect(restored).toEqual([root, levels.payments, levels.ledger]);
    expect(await textsIn(c, root)).toEqual(['Shop', 'Payments']);
    expect(await textsIn(c, levels.payments)).toEqual(['Card gateway', 'Ledger']);
    expect(await textsIn(c, levels.ledger)).toEqual(['Entries']);

    // What was there is a version of all of them too (the levels nothing
    // opened any more included), so the restore can be undone
    const backup = (await versions(c, root)).find((v) => v.label === 'Before restoring “Good”')!;
    expect(backup.levelCount).toBe(2);
    await expectJson(c.post(`/api/diagrams/${root}/snapshots/${backup.id}/restore`), 200);
    for (const id of [root, levels.payments, levels.ledger]) {
      expect(await textsIn(c, id)).toEqual(['Oops']);
    }
  });

  test('or alone, when that’s asked for', async () => {
    await expectJson(
      c.post(`/api/diagrams/${root}/snapshots/${good}/restore`, { nested: false }),
      200,
    );
    expect(await textsIn(c, root)).toEqual(['Shop', 'Payments']);
    expect(await textsIn(c, levels.payments)).toEqual(['Oops']);
  });

  test('an automatic version is of the one diagram, and a deleted system isn’t saved', async () => {
    await expectJson(c.post(`/api/diagrams/${root}/save`, { trigger: 'auto' }), 201);
    await expectJson(c.post(`/api/diagrams/${root}/save`, { label: 'Without Payments' }), 201);
    const [without, auto] = await versions(c, root);
    expect(auto).toMatchObject({ trigger: 'auto', levelCount: 0 });
    expect(without).toMatchObject({ label: 'Without Payments', levelCount: 0 });
  });
});

const labels = async (page: Page) =>
  (await getActiveElements(page)).map((e) => (e as Record<string, unknown>).text ?? e.type).sort();

async function openPayments(page: Page) {
  const card = (await getActiveElements(page)).find((e) => e.type === 'portal')!;
  const at = await screenCenterOf(page, card);
  await page.mouse.dblclick(at.x, at.y);
}

test('look at a version, inside its systems too, then restore it with them', async ({
  page,
  context,
}) => {
  const user = await registerUser(context, 'Restorer');
  const project = await apiCreateProject(context.request, user, 'Time Machine');
  const c = as(context.request, { token: user.accessToken } as Person);
  const root = project.rootDiagramId;
  const { payments } = await nestedMap(c, project.id, root);
  await expectJson(c.post(`/api/diagrams/${root}/save`, { label: 'Launch' }), 201);
  await put(c, root, [
    words('r1', root, 'Shop v2', 2),
    system('r2', root, payments, 'Payments', 2),
  ]);
  await put(c, payments, [words('p1', payments, 'Rewritten', 2)]);

  await openProject(page, 'Time Machine');
  await expect.poll(() => labels(page)).toEqual(['Shop v2', 'portal']);
  // Open Payments once, so that this tab has its contents as they are now
  await openPayments(page);
  await expect.poll(() => labels(page)).toEqual(['Rewritten']);
  await page.getByRole('button', { name: 'Time Machine' }).first().click();
  await expect.poll(() => labels(page)).toEqual(['Shop v2', 'portal']);

  await fromMore(page, 'Version history');
  const entry = page.getByTestId('version-entry').filter({ hasText: 'Launch' });
  await expect(entry).toContainText('2 nested');
  await entry.getByRole('button', { name: 'Launch' }).click();

  // As it was: this level, then inside Payments
  const preview = page.getByRole('dialog', { name: 'Launch' });
  const picture = preview.getByTestId('version-picture');
  await expect(picture.locator('svg text', { hasText: /^Shop$/ })).toBeVisible();
  await picture.getByRole('button', { name: 'Look inside Payments' }).click();
  await expect(picture.locator('svg text', { hasText: 'Card gateway' })).toBeVisible();
  await preview.getByRole('navigation').getByRole('button', { name: 'Launch' }).click();
  // Nothing has changed by looking
  expect(await labels(page)).toEqual(['Shop v2', 'portal']);

  await expect(preview.getByLabel('Also restore the 2 diagrams nested in it')).toBeChecked();
  await preview.getByRole('button', { name: 'Restore this version' }).click();
  await expect(preview).toHaveCount(0);
  await expect.poll(() => labels(page)).toEqual(['Shop', 'portal']);
  // …and inside
  await openPayments(page);
  await expect.poll(() => labels(page)).toEqual(['Card gateway', 'portal']);
});
