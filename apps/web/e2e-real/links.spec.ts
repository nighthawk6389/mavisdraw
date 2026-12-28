import { readFile } from 'node:fs/promises';
import { test, expect, type Page } from '@playwright/test';
import {
  API_URL,
  apiCreateProject,
  dragOnCanvas,
  getActiveElements,
  interactiveCanvas,
  openProject,
  registerUser,
  shareLink,
  twoPeople,
  waitForSaved,
} from './helpers';
import { pdfLinks } from '../e2e/helpers/pdf';
import { choose } from '../e2e/helpers/select';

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

test('a component’s links from its panel are in the published map and in files too', async ({
  page,
  context,
}) => {
  await context.route('https://runbooks.example/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>Runbook</title>' }),
  );
  const user = await registerUser(context, 'Publisher');
  const project = await apiCreateProject(context.request, user, 'Runbook Shop');
  await openProject(page, 'Runbook Shop');
  await page.keyboard.press('r');
  await dragOnCanvas(page, { x: 200, y: 200 }, { x: 400, y: 300 });
  await page.keyboard.type('API');
  await page.keyboard.press('Escape');
  await linkSelected(page, 'runbooks.example/api');
  await waitForSaved(page);
  const box = (await getActiveElements(page)).find((el) => el.type === 'rectangle')!;
  const headers = { Authorization: `Bearer ${user.accessToken}` };
  const saved = await context.request.put(
    `${API_URL}/api/projects/${project.id}/model/components/${box.componentId ?? box.id}`,
    {
      headers,
      data: {
        name: 'API',
        links: [
          { label: 'On call', url: 'https://runbooks.example/oncall' },
          { label: 'Dashboard', url: 'https://runbooks.example/dash?a=(1)' },
        ],
      },
    },
  );
  expect(saved.ok(), await saved.text()).toBe(true);
  await page.reload();
  await expect(badge(page)).toHaveAccessibleName('3 links');

  // Files: a badge for each, side by side
  const exported = async (format: string) => {
    await page.keyboard.press('Control+Shift+E');
    const dialog = page.getByRole('dialog', { name: 'Export' });
    await choose(page.getByTestId('export-format'), format);
    const download = page.waitForEvent('download');
    await dialog.getByRole('button', { name: 'Export', exact: true }).click();
    return readFile(await (await download).path());
  };
  const all = [
    'https://runbooks.example/api',
    'https://runbooks.example/oncall',
    'https://runbooks.example/dash?a=(1)',
  ];
  const svg = (await exported('SVG Image')).toString();
  expect([...svg.matchAll(/<a [^>]*href="([^"]+)"/g)].map((m) => m[1])).toEqual(all);
  expect(pdfLinks(await exported('PDF Document'))).toEqual(all);
  // One link a shape, where that's all there is: its own
  const mermaid = (await exported('Mermaid (.mmd)')).toString();
  expect(mermaid).toContain('href "https://runbooks.example/api"');

  // Published from the Share dialog: they're listed from one badge
  await page.getByRole('button', { name: 'Share' }).click();
  await page.getByRole('button', { name: 'Publish an embed' }).click();
  const choice = page.getByRole('checkbox', { name: /links in components’ panels/ });
  await expect(choice).toBeChecked();
  const section = page.getByTestId('embed-section');
  await section.getByRole('tab', { name: 'Link' }).click();
  const viewerUrl = (await section.getByTestId('embed-snippet').textContent())!.trim();

  const viewer = await context.newPage();
  await viewer.goto(viewerUrl);
  const links = viewer.getByRole('button', { name: /^3 links: / });
  const list = viewer.locator('.link-list a');
  await links.click();
  await expect(list).toHaveText(['runbooks.example/api', 'On call', 'Dashboard']);
  await expect(links).toHaveAttribute('aria-expanded', 'true');
  const popup = context.waitForEvent('page');
  await list.nth(1).click();
  await expect(await popup).toHaveURL('https://runbooks.example/oncall');
  await expect(list).toHaveCount(0);
  await viewer.bringToFront();
  // From the keyboard; Escape closes the list, and only that
  await links.focus();
  await viewer.keyboard.press('Enter');
  await expect(list.first()).toBeFocused();
  await viewer.keyboard.press('Escape');
  await expect(list).toHaveCount(0);
  await expect(links).toBeFocused();
  // Pressing beside it closes it too
  await links.click();
  await expect(list).toHaveCount(3);
  await viewer.locator('.canvas').click({ position: { x: 20, y: 20 } });
  await expect(list).toHaveCount(0);
  if (process.env.SHOT) {
    await links.click();
    await viewer.screenshot({ path: process.env.SHOT });
  }

  // Kept to the shape's own, the address stays what it was
  await page.bringToFront();
  await choice.uncheck();
  await expect(choice).toBeEnabled();
  await viewer.goto(viewerUrl);
  await expect(viewer.getByRole('link', { name: 'Open runbooks.example/api' })).toBeVisible();
  await expect(links).toHaveCount(0);
  await page.reload();
  await page.getByRole('button', { name: 'Share' }).click();
  await expect(choice).not.toBeChecked();

  // Someone given a link to look sees what's in the editor
  const token = await shareLink(context, user, project.id, 'viewer');
  await viewer.goto(`/embed.html?share=${token}`);
  await expect(links).toBeVisible();
  await viewer.close();
});

test('a link to a shape opens the map on it: from an address, and in the published map', async ({
  page,
  context,
}) => {
  const user = await registerUser(context, 'Pointer');
  const project = await apiCreateProject(context.request, user, 'Pointed Shop');
  await openProject(page, 'Pointed Shop');
  await page.keyboard.press('r');
  await dragOnCanvas(page, { x: 200, y: 200 }, { x: 360, y: 280 });
  await page.keyboard.type('API');
  await page.keyboard.press('Escape');
  await page.keyboard.press('r');
  await dragOnCanvas(page, { x: 700, y: 400 }, { x: 860, y: 480 });
  await page.keyboard.type('Ledger');
  await page.keyboard.press('Escape');
  const elements = await getActiveElements(page);
  const ledger = elements.filter((el) => el.type === 'rectangle').at(-1)!;
  // The other one, by its edge
  const canvas = (await interactiveCanvas(page).boundingBox())!;
  await page.mouse.click(canvas.x + 280, canvas.y + 201);
  await page.keyboard.press('Control+Alt+k');
  await linkBox(page).fill('Ledger');
  await page.getByRole('option', { name: /^Ledger/ }).click();
  await waitForSaved(page);

  await page.goto(`/p/${project.id}?shape=${ledger.id}`);
  const toolbar = page.getByRole('toolbar', { name: 'Selection' });
  await expect(toolbar).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/p/${project.id}$`));

  const res = await context.request.post(`${API_URL}/api/projects/${project.id}/embed`, {
    headers: { Authorization: `Bearer ${user.accessToken}` },
    data: {},
  });
  const { embed } = (await res.json()) as { embed: { token: string } };
  await page.goto(`/embed.html?t=${embed.token}`);
  await page.locator('a.link[data-shape]').click();
  await expect(page.locator('.pointed-out')).toHaveCount(1);
  // In the middle of the view
  const at = (await page.getByText('Ledger', { exact: true }).boundingBox())!;
  const view = page.viewportSize()!;
  expect(Math.abs(at.x + at.width / 2 - view.width / 2)).toBeLessThan(20);
  expect(Math.abs(at.y + at.height / 2 - view.height / 2)).toBeLessThan(60);
});
