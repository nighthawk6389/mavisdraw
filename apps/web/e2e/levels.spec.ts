import { test, expect, type Page } from '@playwright/test';
import { mockAuthAndOpenEditor } from './helpers/auth';

/** A map's levels: listed, named, added and deleted from the list, the path and the canvas alike. */

type El = { id: string; type: string; label?: string; targetDiagramId?: string };
const cards = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __MAVISDRAW__: { getActiveElements: () => El[] } }).__MAVISDRAW__
      .getActiveElements()
      .filter((el) => el.type === 'portal')
      .map((el) => el.label),
  );
const tree = (page: Page) => page.getByTestId('diagram-tree-sidebar');
const row = (page: Page, name: string) => tree(page).getByRole('treeitem', { name, exact: true });
const path = (page: Page) => page.getByTestId('breadcrumb');
const cardName = (page: Page) => page.getByRole('textbox', { name: 'Name', exact: true });

/** Draw a nested system at a spot and name it. */
async function drawSystem(page: Page, name: string, x = 300, y = 200) {
  await page.keyboard.press('o');
  const box = (await page.locator('canvas').last().boundingBox())!;
  await page.mouse.move(box.x + x, box.y + y);
  await page.mouse.down();
  await page.mouse.move(box.x + x + 220, box.y + y + 140, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.type(name);
  await page.keyboard.press('Enter');
  await expect.poll(() => cards(page)).toContain(name);
}
/** Into the level of the one card on this one. */
async function openCard(page: Page, x = 300, y = 200) {
  const box = (await page.locator('canvas').last().boundingBox())!;
  const before = await path(page).innerText();
  await page.keyboard.press('Escape');
  await page.mouse.dblclick(box.x + x + 110, box.y + y + 70);
  await expect.poll(() => path(page).innerText()).not.toBe(before);
}

test.beforeEach(async ({ page }) => {
  await mockAuthAndOpenEditor(page);
});

test('a name typed on a nested system is its level’s: in the list, and in the path inside', async ({
  page,
}) => {
  await drawSystem(page, 'Payments');
  await page.keyboard.press('Alt+1');
  await expect(row(page, 'Payments')).toBeVisible();
  await row(page, 'Payments').click();
  await expect(path(page)).toContainText('Payments');
});

test('renamed in the list or the path, the card on the canvas follows', async ({ page }) => {
  await drawSystem(page, 'Payments');
  await page.keyboard.press('Alt+1');
  await row(page, 'Payments').hover();
  await page.getByRole('button', { name: 'Actions for Payments' }).click();
  await page.getByRole('menuitem', { name: 'Rename' }).click();
  await page.keyboard.type('Billing');
  await page.keyboard.press('Enter');
  await expect(row(page, 'Billing')).toBeVisible();
  await expect.poll(() => cards(page)).toEqual(['Billing']);

  // Inside it, by clicking its name in the path
  await row(page, 'Billing').click();
  await path(page).getByRole('button', { name: 'Billing' }).click();
  await page.keyboard.type('Invoices');
  await page.keyboard.press('Enter');
  await expect(row(page, 'Invoices')).toBeVisible();
  // Escape there keeps the name
  await path(page).getByRole('button', { name: 'Invoices' }).click();
  await page.keyboard.type('Oops');
  await page.keyboard.press('Escape');
  await expect(path(page).getByRole('button', { name: 'Invoices' })).toBeVisible();
  await page.keyboard.press('Control+ArrowUp');
  await expect.poll(() => cards(page)).toEqual(['Invoices']);
});

test('a new one from the list is drawn, with its name ready to type', async ({ page }) => {
  await page.keyboard.press('Alt+1');
  await tree(page).getByRole('button', { name: 'Add nested diagram' }).click();
  await expect(cardName(page)).toBeFocused();
  await page.keyboard.type('Search');
  await page.keyboard.press('Enter');
  await expect(row(page, 'Search')).toBeVisible();
  await expect.poll(() => cards(page)).toEqual(['Search']);
});

test('deleted in the list, its card goes too; Undo brings both back', async ({ page }) => {
  await drawSystem(page, 'Payments');
  await page.keyboard.press('Alt+1');
  // With its level open: that's left first
  await row(page, 'Payments').click();
  await expect(path(page)).toContainText('Payments');
  await row(page, 'Payments').press('Delete');
  await expect(row(page, 'Payments')).toHaveCount(0);
  await expect(path(page)).not.toContainText('Payments');
  expect(await cards(page)).toEqual([]);
  await page.getByRole('button', { name: 'Undo' }).last().click();
  await expect(row(page, 'Payments')).toBeVisible();
  await expect.poll(() => cards(page)).toEqual(['Payments']);
});

test('the list works from the keyboard', async ({ page }) => {
  await drawSystem(page, 'Payments');
  await drawSystem(page, 'Search', 600, 200);
  await page.keyboard.press('Alt+1');
  const top = tree(page).getByRole('treeitem').first();
  await top.focus();
  await page.keyboard.press('ArrowDown');
  await expect(row(page, 'Payments')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(row(page, 'Search')).toBeFocused();
  // Left goes to the one it's in, and folds that
  await page.keyboard.press('ArrowLeft');
  await expect(top).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(row(page, 'Payments')).toHaveCount(0);
  await page.keyboard.press('ArrowRight');
  await expect(row(page, 'Payments')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(path(page)).toContainText('Payments');
});

test('deep down, the path keeps the top and the last two, the rest in a menu', async ({ page }) => {
  for (const name of ['Region', 'Zone', 'Cluster', 'Node']) {
    await drawSystem(page, name);
    await openCard(page);
  }
  await expect(path(page)).toContainText('Cluster');
  await expect(path(page)).toContainText('Node');
  await expect(path(page)).not.toContainText('Region');
  await path(page).getByRole('button', { name: '2 more levels' }).click();
  await page.getByRole('menuitem', { name: 'Region' }).click();
  await expect(path(page)).toContainText('Region');
  await expect(path(page)).not.toContainText('Zone');
});
