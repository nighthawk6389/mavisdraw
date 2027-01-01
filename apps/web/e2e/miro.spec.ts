import { test, expect, type Page, type Route } from '@playwright/test';
import { mockAuthAndOpenEditor } from './helpers/auth';
import { hook } from './helpers/canvas';
import { fromMore } from './helpers/topBar';

/**
 * Import from Miro, where the server has no Miro app to sign in with, or
 * can't be reached. (Whole boards, and signing in: e2e-real/miro.spec.ts.)
 */

const BOARD = { id: 'uXjVNwXbyXg=', name: 'Roadmap', team: 'Payments', modifiedAt: null };
const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

const elements = (page: Page) => hook(page, (h) => h.getActiveElements().map((el) => ({ ...el })));
const dialogOf = (page: Page) => page.getByRole('dialog', { name: 'Import from Miro' });

async function openFromImport(page: Page) {
  await fromMore(page, /Import/);
  await page.getByRole('button', { name: 'From Miro…' }).click();
  await expect(dialogOf(page)).toBeVisible();
  return dialogOf(page);
}

test.describe('Import from Miro', () => {
  test('a token is all a server without a Miro app needs', async ({ page }) => {
    await mockAuthAndOpenEditor(page);
    let token: string | null = null;
    await page.route('**/api/miro**', (route) => json(route, { connection: null, signIn: false }));
    await page.route('**/api/miro/**', async (route) => {
      const path = new URL(route.request().url()).pathname.replace(/^.*\/api\/miro/, '');
      if (path === '/token') {
        ({ token } = route.request().postDataJSON() as { token: string });
        return json(route, { connection: { person: 'Sam', team: null } });
      }
      if (path === '/boards') return json(route, { boards: [BOARD] });
      const items = [
        {
          id: '1',
          type: 'sticky_note',
          data: { content: '<p>Ship it</p>' },
          style: { fillColor: 'cyan' },
          position: { x: 0, y: 0 },
          geometry: { width: 199, height: 199 },
        },
      ];
      return json(route, { data: path.endsWith('/items') ? items : [], cursor: null, total: 1 });
    });

    const dialog = await openFromImport(page);
    await expect(dialog.getByRole('button', { name: /Sign in/ })).toHaveCount(0);
    await expect(dialog.getByRole('link', { name: 'Your apps' })).toHaveAttribute(
      'href',
      'https://miro.com/app/settings/user-profile/apps',
    );
    await dialog.getByLabel('Miro access token').fill('  a-token-from-miro ');
    await page.keyboard.press('Enter');
    await expect(dialog.getByText('Connected as Sam')).toBeVisible();
    expect(token).toBe('a-token-from-miro');

    await dialog.getByRole('button', { name: 'Roadmap' }).click();
    await dialog.getByRole('button', { name: 'Import board' }).click();
    // Nothing stayed behind: nothing more to say
    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId('toast')).toContainText('Imported 1 shape');
    const notes = (await elements(page)).filter((el) => el.type === 'rectangle');
    expect(notes).toMatchObject([{ stencil: 'sticky-note', backgroundColor: '#67c6c0' }]);

    await page.getByTestId('toast').getByRole('button', { name: 'Undo' }).click();
    await expect.poll(async () => (await elements(page)).length).toBe(0);
  });

  test('says when the server can’t be asked, and asks again', async ({ page }) => {
    await mockAuthAndOpenEditor(page);
    let up = false;
    await page.route('**/api/miro**', (route) =>
      up ? json(route, { connection: null, signIn: true }) : route.abort(),
    );
    const dialog = await openFromImport(page);
    await expect(dialog).toContainText('Couldn’t check whether Miro is connected');
    up = true;
    await dialog.getByRole('button', { name: 'Try again' }).click();
    await expect(dialog.getByRole('button', { name: 'Sign in with Miro' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  });
});
