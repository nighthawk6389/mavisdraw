import { test, expect, type Page } from '@playwright/test';
import { apiCreateProject, dragOnCanvas, getActiveElements, registerUser } from './helpers';

const typesOn = async (page: Page) => (await getActiveElements(page)).map((e) => e.type);

/**
 * Hold back the first answer for a diagram's contents, until `release`.
 * `landed` resolves once the page has had it.
 */
async function holdFirstLoad(page: Page, diagramId: string) {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  let landed = () => {};
  const done = new Promise<void>((resolve) => (landed = resolve));
  let asked = () => {};
  const started = new Promise<void>((resolve) => (asked = resolve));
  let first = true;
  await page.route(`**/api/diagrams/${diagramId}`, async (route) => {
    if (route.request().method() !== 'GET' || !first) return route.continue();
    first = false;
    const response = await route.fetch();
    asked();
    await held;
    await route.fulfill({ response });
    landed();
  });
  return { release: () => release(), started, landed: done };
}

test('a map still loading when it was left never replaces the one opened since', async ({
  page,
  context,
}) => {
  const user = await registerUser(context, 'Mind Changer');
  const first = await apiCreateProject(context.request, user, 'First Map');
  await apiCreateProject(context.request, user, 'Second Map');
  const slow = await holdFirstLoad(page, first.rootDiagramId!);
  await page.goto('/');
  await page.getByText('First Map', { exact: true }).click();
  await slow.started;
  await page.goBack();
  await page.getByText('Second Map', { exact: true }).click();
  await expect(page.locator('canvas').first()).toBeVisible();
  await page.keyboard.press('e');
  await dragOnCanvas(page, { x: 200, y: 200 }, { x: 360, y: 280 });
  await expect.poll(() => typesOn(page)).toEqual(['ellipse']);

  slow.release();
  await slow.landed;
  await page.waitForTimeout(500);
  expect(await typesOn(page)).toEqual(['ellipse']);
  await expect(page.getByRole('navigation', { name: 'Where you are' })).toContainText('Second Map');
});

test('a shortcut pressed the moment the canvas shows is taken', async ({ page, context }) => {
  // In the page: pressed as the canvas appears, sooner than a test's own key could be
  await page.addInitScript(() => {
    const watch = new MutationObserver(() => {
      if (!document.querySelector('[role="application"], canvas')) return;
      watch.disconnect();
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', bubbles: true }));
    });
    watch.observe(document, { subtree: true, childList: true });
  });
  const user = await registerUser(context, 'Quick Fingers');
  const project = await apiCreateProject(context.request, user, 'Quick Start');
  await page.goto(`/p/${project.id}`);
  await expect(page.getByRole('button', { name: 'Rectangle', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});
