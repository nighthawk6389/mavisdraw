import { test, expect } from '@playwright/test';
import { API_URL, apiCreateProject, openProject, registerUser } from './helpers';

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
