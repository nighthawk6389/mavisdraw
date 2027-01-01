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

  test('a board picked while the search is still looking stays picked', async ({ page }) => {
    await mockAuthAndOpenEditor(page);
    await page.route('**/api/miro**', (route) =>
      json(route, { connection: { person: 'Sam', team: null }, signIn: false }),
    );
    const other = { ...BOARD, id: 'uXjVOther123=', name: 'Retro' };
    let answer = () => {};
    const asked = new Promise<void>((resolve) => {
      void page.route('**/api/miro/boards?*', async (route) => {
        const query = new URL(route.request().url()).searchParams.get('query');
        if (query === 'r') {
          // (Held until they've picked one)
          const held = new Promise<void>((go) => (answer = go));
          resolve();
          await held;
        }
        return json(route, { boards: query === 'road' ? [BOARD] : [BOARD, other] });
      });
    });

    const dialog = await openFromImport(page);
    const roadmap = dialog.getByRole('button', { name: 'Roadmap' });
    const list = dialog.getByRole('list', { name: 'Boards' });
    await expect(list.getByRole('listitem')).toHaveCount(2);
    await dialog.getByLabel('Board link or name').fill('r');
    await asked;
    await roadmap.click();
    answer();
    // (Found, it's no longer dimmed)
    await expect(list).not.toHaveClass(/opacity/);
    await expect(roadmap).toHaveAttribute('aria-pressed', 'true');
    await expect(dialog.getByRole('button', { name: 'Import board' })).toBeEnabled();

    // One that what's typed next doesn't find isn't
    await dialog.getByRole('button', { name: 'Retro' }).click();
    await dialog.getByLabel('Board link or name').fill('road');
    await expect(list.getByRole('listitem')).toHaveCount(1);
    await expect(dialog.getByRole('button', { name: 'Import board' })).toBeDisabled();
  });

  test('stopped, what was searched for and chosen is still there', async ({ page }) => {
    await mockAuthAndOpenEditor(page);
    await page.route('**/api/miro**', (route) =>
      json(route, { connection: { person: 'Sam', team: null }, signIn: false }),
    );
    const lists: (string | null)[] = [];
    let busy = 1;
    await page.route('**/api/miro/boards**', async (route) => {
      const { pathname, searchParams } = new URL(route.request().url());
      if (!pathname.endsWith('/boards')) {
        // The board never comes: Miro wants to be left alone
        return json(route, { error: 'Miro asks for a pause.', retryAfter: 30 }, 429);
      }
      lists.push(searchParams.get('query'));
      // (So it does when the boards are looked up, once)
      if (busy-- > 0) return json(route, { error: 'Miro asks for a pause.', retryAfter: 1 }, 429);
      return json(route, { boards: [BOARD] });
    });

    const dialog = await openFromImport(page);
    const roadmap = dialog.getByRole('button', { name: 'Roadmap' });
    await expect(roadmap).toBeVisible();
    await dialog.getByLabel('Board link or name').fill('road');
    await roadmap.click();
    await dialog.getByRole('button', { name: 'Import board' }).click();
    await expect(dialog.getByRole('progressbar')).toBeVisible();
    await expect(dialog).toContainText('Miro asked for a short pause');
    await expect(roadmap).toBeHidden();
    const asked = lists.length;

    await dialog.getByRole('button', { name: 'Stop' }).click();
    await expect(dialog.getByRole('progressbar')).toHaveCount(0);
    await expect(dialog.getByLabel('Board link or name')).toHaveValue('road');
    await expect(roadmap).toHaveAttribute('aria-pressed', 'true');
    await expect(dialog.getByRole('button', { name: 'Import board' })).toBeEnabled();
    await expect(dialog.getByRole('alert')).toHaveCount(0);
    // (Nothing looked up again for it)
    expect(lists.slice(asked).filter((query) => query !== 'road')).toEqual([]);
  });

  test('a board that can’t be read says why, and another can be chosen', async ({ page }) => {
    await mockAuthAndOpenEditor(page);
    await page.route('**/api/miro**', (route) =>
      json(route, { connection: { person: 'Sam', team: null }, signIn: false }),
    );
    let refused = () => {};
    const afterwards = new Promise<void>((resolve) => (refused = resolve));
    await page.route('**/api/miro/boards**', async (route) => {
      const { pathname } = new URL(route.request().url());
      if (pathname.endsWith('/boards')) return json(route, { boards: [BOARD] });
      if (pathname.endsWith('/items')) return json(route, { error: 'You may not.' }, 403);
      // (The rest of it is answered when it's over already)
      await afterwards;
      return json(route, { data: [{ id: '1' }], cursor: null, total: 1 }).catch(() => {});
    });
    const dialog = await openFromImport(page);
    await dialog.getByRole('button', { name: 'Roadmap' }).click();
    await dialog.getByRole('button', { name: 'Import board' }).click();
    await expect(dialog.getByRole('alert')).toContainText('You may not.');
    refused();
    await page.waitForTimeout(300);
    await expect(dialog.getByRole('progressbar')).toHaveCount(0);
    await expect(dialog.getByRole('button', { name: 'Roadmap' })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Import board' })).toBeEnabled();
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
