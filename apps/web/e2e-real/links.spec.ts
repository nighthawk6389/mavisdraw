import { test, expect, type Page } from '@playwright/test';
import {
  API_URL,
  apiCreateProject,
  dragOnCanvas,
  getActiveElements,
  interactiveCanvas,
  openProject,
  registerUser,
  twoPeople,
  waitForSaved,
} from './helpers';

/** Links on shapes are kept, reach teammates and viewers, and work in what's published. */

const linkBox = (page: Page) => page.getByRole('combobox', { name: 'Link' });
const badge = (page: Page) => page.getByTestId('link-badge');

async function linkSelected(page: Page, text: string) {
  await page.getByRole('button', { name: /^(Add|Edit) link$/ }).click();
  await linkBox(page).fill(text);
  await page.keyboard.press('Enter');
  await expect(linkBox(page)).toHaveCount(0);
}

test('a link reaches someone who can only look, and goes when it is removed', async ({
  browser,
}) => {
  const { a, b, ctxA, ctxB } = await twoPeople(browser, 'viewer');
  await a.keyboard.press('r');
  await dragOnCanvas(a, { x: 300, y: 250 }, { x: 500, y: 350 });
  await linkSelected(a, 'https://runbooks.example/api');
  await expect(badge(b)).toHaveAttribute('href', 'https://runbooks.example/api');

  await a.getByRole('button', { name: 'Edit link' }).click();
  await a.getByRole('button', { name: 'Remove link' }).click();
  await expect(badge(b)).toHaveCount(0);
  await waitForSaved(a);
  await a.reload();
  await expect(a.locator('canvas').first()).toBeVisible();
  await expect.poll(async () => (await getActiveElements(a)).length).toBe(1);
  await expect(badge(a)).toHaveCount(0);
  await ctxA.close();
  await ctxB.close();
});

test('links are kept, and open pages and levels in the published map', async ({
  page,
  context,
}) => {
  await context.route('https://runbooks.example/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>Runbook</title>' }),
  );
  const user = await registerUser(context, 'Linker');
  const project = await apiCreateProject(context.request, user, 'Linked Shop');
  await openProject(page, 'Linked Shop');
  await page.keyboard.press('r');
  await dragOnCanvas(page, { x: 200, y: 200 }, { x: 360, y: 280 });
  await linkSelected(page, 'runbooks.example/api');
  await page.keyboard.press('o');
  await dragOnCanvas(page, { x: 650, y: 200 }, { x: 870, y: 330 });
  await page.keyboard.press('r');
  await dragOnCanvas(page, { x: 200, y: 400 }, { x: 360, y: 480 });
  await page.keyboard.press('Control+Alt+k');
  await page.getByRole('option').first().click();
  await waitForSaved(page);

  await page.reload();
  await expect(badge(page)).toHaveCount(2);

  const res = await context.request.post(`${API_URL}/api/projects/${project.id}/embed`, {
    headers: { Authorization: `Bearer ${user.accessToken}` },
    data: {},
  });
  expect(res.ok()).toBe(true);
  const { embed } = (await res.json()) as { embed: { token: string } };
  // A README's picture has nothing to click
  const svg = await (await context.request.get(`${API_URL}/api/embed/${embed.token}/svg`)).text();
  expect(svg).not.toContain('<a ');

  await page.goto(`/embed.html?t=${embed.token}`);
  const web = page.getByRole('link', { name: 'Open runbooks.example/api' });
  const pages: string[] = [];
  context.on('page', (p) => pages.push(p.url()));
  const popup = context.waitForEvent('page');
  await web.click();
  await expect(await popup).toHaveURL('https://runbooks.example/api');
  // Once, not once per way a browser reports a click
  await page.waitForTimeout(300);
  expect(pages).toHaveLength(1);

  await page.bringToFront();
  await page.locator('a.link[data-diagram]').click();
  await expect(page.locator('.crumbs [aria-current]')).not.toHaveText('Linked Shop');
  await expect(page.locator('.crumbs button')).toHaveText('Linked Shop');
  await expect(interactiveCanvas(page)).toHaveCount(0);
});
