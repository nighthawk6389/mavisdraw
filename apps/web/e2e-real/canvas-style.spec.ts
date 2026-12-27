import { test, expect } from '@playwright/test';
import {
  API_URL,
  apiCreateProject,
  dragOnCanvas,
  openProject,
  registerUser,
  waitForSaved,
} from './helpers';

/** Each person's canvas look follows them: chosen on one device, there on the next. */

test('the board look is saved to the account and comes back on another device', async ({
  browser,
}) => {
  const laptop = await browser.newContext();
  const user = await registerUser(laptop, 'Board Person');
  await apiCreateProject(laptop.request, user, 'Looks');
  const page = await laptop.newPage();
  await openProject(page, 'Looks');
  await page.getByTestId('view-menu-button').click();
  await page.getByTestId('board-look-toggle').click();
  await expect(page.getByTestId('board-look-toggle')).toHaveAttribute('aria-checked', 'true');

  const me = async () =>
    (
      (await (
        await laptop.request.get(`${API_URL}/api/auth/me`, {
          headers: { Authorization: `Bearer ${user.accessToken}` },
        })
      ).json()) as { user: { preferences: { canvasStyle?: string } } }
    ).user.preferences;
  await expect.poll(me).toEqual({ canvasStyle: 'board' });

  // Another browser, nothing remembered in it: the account's look
  const desktop = await browser.newContext();
  const login = await desktop.request.post(`${API_URL}/api/auth/login`, {
    data: { email: user.email, password: user.password },
  });
  expect(login.ok()).toBe(true);
  const other = await desktop.newPage();
  await openProject(other, 'Looks');
  await other.getByTestId('view-menu-button').click();
  await expect(other.getByTestId('board-look-toggle')).toHaveAttribute('aria-checked', 'true');

  // Only known preferences are kept
  const bad = await desktop.request.patch(`${API_URL}/api/auth/me/preferences`, {
    headers: { Authorization: `Bearer ${user.accessToken}` },
    data: { canvasStyle: 'neon', admin: true },
  });
  expect(bad.status()).toBe(400);
  await expect.poll(me).toEqual({ canvasStyle: 'board' });

  await laptop.close();
  await desktop.close();
});

test('a map is shared, embedded and pictured in the look of whoever publishes it, or another', async ({
  page,
  context,
  browser,
}) => {
  const user = await registerUser(context, 'Board Publisher');
  await apiCreateProject(context.request, user, 'Board Map');
  await openProject(page, 'Board Map');
  await page.getByTestId('view-menu-button').click();
  await page.getByTestId('board-look-toggle').click();
  await page.keyboard.press('Escape');
  await page.keyboard.press('r');
  await dragOnCanvas(page, { x: 300, y: 250 }, { x: 500, y: 350 });
  await page.keyboard.type('API');
  await page.keyboard.press('Escape');
  await waitForSaved(page);

  await page.getByRole('button', { name: 'Share' }).click();
  await page.getByRole('button', { name: 'Create Link' }).click();
  const shared = page.locator('input[value*="/share/"]');
  await expect(shared).toHaveValue(/\/share\/[^?]+\?look=board$/);
  const sharedUrl = await shared.inputValue();
  await page.getByRole('button', { name: 'Publish an embed' }).click();
  const section = page.getByTestId('embed-section');
  await section.getByRole('tab', { name: 'GitHub README' }).click();
  const readme = (await section.getByTestId('embed-snippet').textContent())!;
  const image = /<img [^>]*src="([^"]+)"/.exec(readme)![1];

  const anon = await browser.newContext();
  const picture = await (await anon.request.get(image)).text();
  expect(picture).toContain('#f1f3f6');
  expect(picture).toContain('mavisdraw-card-shadow');
  const visitor = await anon.newPage();
  await visitor.goto(sharedUrl);
  const map = visitor.frameLocator('iframe');
  await expect(map.locator('svg text', { hasText: 'API' })).toBeVisible();
  await expect(map.locator('.canvas')).toHaveCSS('background-color', 'rgb(241, 243, 246)');

  // Paper, for these readers
  await section.getByRole('combobox', { name: 'Look for visitors' }).click();
  await page.getByRole('option', { name: 'Paper look' }).click();
  await expect(section.getByTestId('embed-snippet')).not.toContainText('look=board');
  const plain = await (await anon.request.get(image.replace('?look=board', ''))).text();
  expect(plain).not.toContain('#f1f3f6');
  await anon.close();
});
