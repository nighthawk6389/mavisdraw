import { test, expect } from '@playwright/test';
import { mockSignedIn, TEST_PROJECT, TEST_USER } from './helpers/auth';

const card = (page: import('@playwright/test').Page, name: string) =>
  page.getByTestId('project-card').filter({ hasText: name });

test.describe('The dashboard', () => {
  test('a card can be renamed and duplicated, and says when it was edited', async ({ page }) => {
    await mockSignedIn(page);
    const hourAgo = new Date(Date.now() - 61 * 60_000).toISOString();
    await page.route('**/api/projects', (route) =>
      route.fulfill({ json: { projects: [{ ...TEST_PROJECT, updatedAt: hourAgo }] } }),
    );
    await page.route(`**/api/projects/${TEST_PROJECT.id}`, (route) => {
      const changes = route.request().postDataJSON() as object;
      return route.fulfill({ json: { project: { ...TEST_PROJECT, ...changes } } });
    });
    await page.route(`**/api/projects/${TEST_PROJECT.id}/duplicate`, (route) =>
      route.fulfill({
        status: 201,
        json: { project: { ...TEST_PROJECT, id: 'copy', name: 'Payments (copy)' } },
      }),
    );
    await page.goto('/');
    await expect(card(page, TEST_PROJECT.name)).toContainText(/Edited (1 hour ago|yesterday)/);

    page.once('dialog', (d) => void d.accept('Payments'));
    await page.getByRole('button', { name: `Actions for ${TEST_PROJECT.name}` }).click();
    await page.getByRole('menuitem', { name: 'Rename…' }).click();
    await expect(card(page, 'Payments')).toBeVisible();

    await page.getByRole('button', { name: 'Actions for Payments' }).click();
    await page.getByRole('menuitem', { name: 'Duplicate' }).click();
    await expect(card(page, 'Payments (copy)')).toBeVisible();
    await expect(page.getByTestId('project-card')).toHaveCount(2);
  });

  test('a project doesn’t need a name to be created', async ({ page }) => {
    await mockSignedIn(page);
    let name = '';
    await page.route('**/api/projects', (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      name = (route.request().postDataJSON() as { name: string }).name;
      return route.fulfill({ status: 201, json: { project: TEST_PROJECT } });
    });
    await page.goto('/');
    await page.getByRole('button', { name: 'New Project' }).click();
    await page.getByRole('button', { name: 'Create', exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/p/${TEST_PROJECT.id}`));
    expect(name).toBe('Untitled map');
  });

  test('a new account sees ways in first, with pictures; confirming its email waits below', async ({
    page,
  }) => {
    await mockSignedIn(page);
    await page.route('**/api/projects', (route) => route.fulfill({ json: { projects: [] } }));
    await page.route('**/api/auth/me', (route) =>
      route.fulfill({ json: { user: { ...TEST_USER, emailVerified: false } } }),
    );
    await page.goto('/');
    const welcome = page.getByTestId('welcome');
    await expect(welcome.locator('img')).toHaveCount(2);
    const note = page.getByTestId('confirm-email-banner');
    await expect(note).toContainText('We sent a link to');
    const [w, n] = [(await welcome.boundingBox())!, (await note.boundingBox())!];
    expect(n.y).toBeGreaterThan(w.y + w.height - 1);
  });

  test('the shortcuts fit the window', async ({ page }) => {
    await mockSignedIn(page);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto(`/p/${TEST_PROJECT.id}`);
    await expect(page.locator('canvas').last()).toBeVisible();
    await page.keyboard.press('?');
    const dialog = page.getByTestId('shortcuts-dialog');
    await expect(dialog.locator('kbd').first()).toBeVisible();
    const box = (await dialog.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(720);
  });
});
