import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import {
  API_URL,
  registerUser,
  apiCreateProject,
  openProject,
  dragOnCanvas,
  getActiveElements,
  screenCenterOf,
  twoPeople,
  type TestUser,
} from './helpers';

async function shareProject(
  context: BrowserContext,
  owner: TestUser,
  projectId: string,
  role: 'viewer' | 'editor',
): Promise<string> {
  const res = await context.request.post(`${API_URL}/api/projects/${projectId}/share`, {
    headers: { Authorization: `Bearer ${owner.accessToken}` },
    data: { role },
  });
  expect(res.status(), await res.text()).toBe(201);
  return ((await res.json()) as { share: { shareToken: string } }).share.shareToken;
}

async function joinProject(context: BrowserContext, user: TestUser, token: string) {
  const res = await context.request.post(`${API_URL}/api/share/${token}`, {
    headers: { Authorization: `Bearer ${user.accessToken}` },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
}

async function connected(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(() =>
        (
          window as unknown as { __MAVISDRAW__?: { getConnectionStatus?: () => string } }
        ).__MAVISDRAW__?.getConnectionStatus?.(),
      ),
    )
    .toBe('connected');
}

test.describe('Real-time collaboration', () => {
  test('two editors see each other’s shapes live', async ({ browser }) => {
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();

    const alice = await registerUser(ctxA, 'Alice');
    const bob = await registerUser(ctxB, 'Bob');
    const project = await apiCreateProject(ctxA.request, alice, 'Shared Board');
    await joinProject(ctxB, bob, await shareProject(ctxA, alice, project.id, 'editor'));

    await openProject(pageA, 'Shared Board');
    await openProject(pageB, 'Shared Board');
    await connected(pageA);
    await connected(pageB);

    await pageA.keyboard.press('r');
    await dragOnCanvas(pageA, { x: 150, y: 150 }, { x: 300, y: 250 });
    await expect
      .poll(async () => (await getActiveElements(pageB)).map((e) => e.type))
      .toEqual(['rectangle']);

    await pageB.keyboard.press('e');
    await dragOnCanvas(pageB, { x: 400, y: 150 }, { x: 500, y: 250 });
    await expect
      .poll(async () => (await getActiveElements(pageA)).map((e) => e.type).sort())
      .toEqual(['ellipse', 'rectangle']);

    await ctxA.close();
    await ctxB.close();
  });

  test('undoing a shape a teammate has written in leaves none of it, and redo brings it all back', async ({
    browser,
  }) => {
    const { ctxA, ctxB, a, b } = await twoPeople(browser, 'editor');
    await a.keyboard.press('r');
    await dragOnCanvas(a, { x: 200, y: 200 }, { x: 380, y: 300 });
    await a.keyboard.press('Escape');
    await expect.poll(async () => (await getActiveElements(b)).length).toBe(1);
    const [box] = await getActiveElements(b);
    const centre = await screenCenterOf(b, box);
    await b.mouse.dblclick(centre.x, centre.y);
    await b.keyboard.type('Payments');
    await b.keyboard.press('Escape');
    const texts = async (page: Page) =>
      (await getActiveElements(page)).map((el) => (el.type === 'text' ? el.text : el.type)).sort();
    await expect.poll(() => texts(a)).toEqual(['Payments', 'rectangle']);

    await a.keyboard.press('Control+z');
    for (const page of [a, b]) await expect.poll(() => texts(page)).toEqual([]);
    await a.keyboard.press('Control+Shift+z');
    for (const page of [a, b]) {
      await expect.poll(() => texts(page)).toEqual(['Payments', 'rectangle']);
    }
    await ctxA.close();
    await ctxB.close();
  });

  test('words appear for the others as they’re typed, with who is typing; a shape deleted meanwhile can be put back', async ({
    browser,
  }) => {
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();
    const ana = await registerUser(ctxA, 'Ana');
    const ben = await registerUser(ctxB, 'Ben');
    const project = await apiCreateProject(ctxA.request, ana, 'Typing Board');
    await joinProject(ctxB, ben, await shareProject(ctxA, ana, project.id, 'editor'));
    await openProject(pageA, 'Typing Board');
    await openProject(pageB, 'Typing Board');
    await connected(pageA);
    await connected(pageB);

    // While Ana is still drawing it, Ben sees the shape take form
    const peopleOn = (page: Page) =>
      page.evaluate(() =>
        (
          window as unknown as {
            __MAVISDRAW__: {
              getPeople: () => Array<{
                name: string;
                editingElementId: string | null;
                drawing: string | null;
              }>;
            };
          }
        ).__MAVISDRAW__.getPeople(),
      );
    await pageA.keyboard.press('r');
    const canvasA = (await pageA.locator('canvas').nth(1).boundingBox())!;
    await pageA.mouse.move(canvasA.x + 150, canvasA.y + 150);
    await pageA.mouse.down();
    await pageA.mouse.move(canvasA.x + 260, canvasA.y + 220, { steps: 6 });
    await expect
      .poll(async () => (await peopleOn(pageB)).find((p) => p.name === 'Ana')?.drawing)
      .toBe('rectangle');
    await pageA.mouse.move(canvasA.x + 330, canvasA.y + 250, { steps: 4 });
    await pageA.mouse.up();
    await expect
      .poll(async () => (await peopleOn(pageB)).find((p) => p.name === 'Ana')?.drawing ?? null)
      .toBeNull();
    let box!: Awaited<ReturnType<typeof getActiveElements>>[number];
    await expect
      .poll(async () => {
        box = (await getActiveElements(pageB)).find((e) => e.type === 'rectangle')!;
        return !!box;
      })
      .toBe(true);
    const labelOn = async (page: Page) =>
      (await getActiveElements(page)).find((e) => e.type === 'text' && e.containerId === box.id)
        ?.text ?? null;
    const people = (page: Page) =>
      page.evaluate(() =>
        (
          window as unknown as {
            __MAVISDRAW__: {
              getPeople: () => Array<{ name: string; editingElementId: string | null }>;
            };
          }
        ).__MAVISDRAW__.getPeople(),
      );

    // Ana types without finishing: Ben sees the words, and that Ana is typing there
    await pageA.keyboard.press('Enter');
    await pageA.keyboard.type('Hello wor');
    await expect.poll(() => labelOn(pageB)).toBe('Hello wor');
    await expect
      .poll(async () => (await people(pageB)).find((p) => p.name === 'Ana')?.editingElementId)
      .toBe(box.id);
    // Done: no longer typing; the label and its typing are one undo step
    await pageA.keyboard.type('ld');
    await pageA.keyboard.press('Escape');
    await expect.poll(() => labelOn(pageB)).toBe('Hello world');
    await expect
      .poll(async () => (await people(pageB)).find((p) => p.name === 'Ana')?.editingElementId)
      .toBeNull();
    await pageA.keyboard.press('Escape');
    await pageA.keyboard.press('Control+z');
    await expect.poll(() => labelOn(pageB)).toBeNull();
    await pageA.keyboard.press('Control+Shift+z');
    await expect.poll(() => labelOn(pageB)).toBe('Hello world');

    // Ana edits it again; meanwhile Ben deletes the box
    const centre = await screenCenterOf(pageA, box);
    await pageA.mouse.dblclick(centre.x, centre.y);
    const editorA = pageA.getByRole('textbox', { name: 'Text', exact: true });
    await expect(editorA).toBeVisible();
    await pageA.keyboard.press('End');
    await pageA.keyboard.type(' again');
    await expect.poll(() => labelOn(pageB)).toBe('Hello world again');
    const centreB = await screenCenterOf(pageB, box);
    await pageB.mouse.click(centreB.x, centreB.y);
    await pageB.keyboard.press('Delete');
    // Ana's editor closes rather than floating over nothing, and says why
    await expect(editorA).toHaveCount(0);
    const notice = pageA
      .getByTestId('toast')
      .filter({ hasText: 'deleted this while you were typing' });
    await expect(notice).toBeVisible();
    await notice.getByRole('button', { name: 'Restore' }).click();
    // Back for both, with what Ana typed
    await expect
      .poll(async () => (await getActiveElements(pageB)).some((e) => e.id === box.id))
      .toBe(true);
    await expect.poll(() => labelOn(pageB)).toBe('Hello world again');

    await ctxA.close();
    await ctxB.close();
  });
});
