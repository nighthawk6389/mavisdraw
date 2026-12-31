import { test, expect, type Page } from '@playwright/test';
import { mockAuthAndOpenEditor } from './helpers/auth';

/** What nested systems and frames are called: written in place, with formats. */

type Run = { text: string; bold?: boolean; italic?: boolean; color?: string; highlight?: string };
type El = {
  id: string;
  type: string;
  label?: string;
  name?: string;
  runs?: Run[];
  strokeColor: string;
};
const elements = (page: Page) =>
  page.evaluate(() =>
    (
      window as unknown as { __MAVISDRAW__: { getActiveElements: () => El[] } }
    ).__MAVISDRAW__.getActiveElements(),
  );
const the = async (page: Page, type: string) =>
  (await elements(page)).find((el) => el.type === type)!;
const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
const portalName = (page: Page) =>
  page
    .locator('.mavis-canvas-editor')
    .and(page.getByRole('textbox', { name: 'Name', exact: true }));
const frameName = (page: Page) => page.getByRole('textbox', { name: 'Frame name' });
const bar = (page: Page) => page.getByTestId('text-format-bar');

async function at(page: Page, x: number, y: number) {
  const box = (await page.locator('canvas').last().boundingBox())!;
  return [box.x + x, box.y + y] as const;
}
async function draw(page: Page, key: string, from: [number, number], to: [number, number]) {
  await page.keyboard.press(key);
  await page.mouse.move(...(await at(page, ...from)));
  await page.mouse.down();
  await page.mouse.move(...(await at(page, ...to)), { steps: 4 });
  await page.mouse.up();
}
async function shot(page: Page, name: string) {
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/${name}.png` });
}

test.beforeEach(async ({ page }) => {
  await mockAuthAndOpenEditor(page);
});

test('F2 renames a nested system in place, with formats; Enter keeps it, Escape does not', async ({
  page,
}) => {
  await draw(page, 'o', [300, 200], [560, 380]);
  await expect.poll(async () => (await the(page, 'portal'))?.type).toBe('portal');
  await page.keyboard.press('F2');
  await expect(portalName(page)).toBeFocused();
  // All of it is selected: typing replaces it
  await page.keyboard.type('Payments ');
  // A name is in bold to start with; no lists or links in one
  await expect(bar(page).getByRole('button', { name: 'Bold' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(bar(page).getByRole('button', { name: 'Bulleted list' })).toHaveCount(0);
  await expect(bar(page).getByRole('button', { name: 'Link' })).toHaveCount(0);
  await page.keyboard.press(`${mod}+b`);
  await page.keyboard.press(`${mod}+i`);
  await page.keyboard.type('v2');
  await shot(page, 'portal-writing');
  await page.keyboard.press('Enter');
  await expect(portalName(page)).toHaveCount(0);
  const named = {
    label: 'Payments v2',
    runs: [{ text: 'Payments ' }, { text: 'v2', bold: false, italic: true }],
  };
  expect(await the(page, 'portal')).toMatchObject(named);
  await shot(page, 'portal-named');

  // Escape leaves it as it was, formats too, and so does emptying it
  await page.keyboard.press('F2');
  await page.keyboard.type('Oops');
  await page.waitForTimeout(250); // (what's typed has reached the drawing)
  await page.keyboard.press('Escape');
  await expect(portalName(page)).toHaveCount(0);
  expect(await the(page, 'portal')).toMatchObject(named);
  await page.keyboard.press('F2');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Enter');
  expect(await the(page, 'portal')).toMatchObject(named);

  // One undo step
  await page.keyboard.press(`${mod}+z`);
  expect((await the(page, 'portal')).label).not.toBe('Payments v2');
  expect((await the(page, 'portal')).runs).toBeUndefined();
});

test('typing on a selected nested system names it; the menu has Rename', async ({ page }) => {
  await draw(page, 'o', [300, 200], [560, 380]);
  await expect.poll(async () => (await the(page, 'portal'))?.type).toBe('portal');
  await page.keyboard.type('Billing');
  await expect(portalName(page)).toHaveText('Billing');
  await page.keyboard.press('Enter');
  expect(await the(page, 'portal')).toMatchObject({ label: 'Billing' });

  await page.mouse.click(...(await at(page, 430, 330)), { button: 'right' });
  await page.getByRole('menuitem', { name: /^Rename/ }).click();
  await expect(portalName(page)).toBeFocused();
  // On one line, however it's pasted
  await page.keyboard.insertText('Invoices\nand refunds');
  await page.keyboard.press('Enter');
  expect(await the(page, 'portal')).toMatchObject({ label: 'Invoices and refunds' });
});

test('names take formats and colours from the toolbar and the panel', async ({ page }) => {
  await draw(page, 'o', [300, 200], [560, 380]);
  await expect.poll(async () => (await the(page, 'portal'))?.type).toBe('portal');
  const outline = (await the(page, 'portal')).strokeColor;
  await page.getByTestId('selection-toolbar').getByRole('button', { name: 'Text format' }).click();
  const popover = page.getByTestId('text-format-popover');
  await expect(popover.getByRole('button', { name: 'Bulleted list' })).toHaveCount(0);
  await expect(popover.getByRole('combobox', { name: 'Font' })).toHaveCount(0);
  await popover.getByRole('button', { name: 'Italic' }).click();
  await popover.getByRole('group', { name: 'Highlight' }).getByRole('button').nth(1).click();
  await shot(page, 'portal-toolbar');
  const [run, ...others] = (await the(page, 'portal')).runs!;
  expect(others).toEqual([]);
  expect(run).toMatchObject({ italic: true });
  expect(run.highlight).toMatch(/^#/);

  // The words in a colour of their own: the outline stays as it is
  await popover.getByRole('button', { name: 'Text colour: Red' }).click();
  const coloured = await the(page, 'portal');
  expect(coloured.strokeColor).toBe(outline);
  expect(coloured.runs![0].color).toMatch(/^#/);
  await shot(page, 'portal-coloured');

  // The panel has the same, and nothing about a size or a place it can't have
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'All styles' }).click();
  const panel = page.getByTestId('style-panel');
  await panel.getByRole('button', { name: 'Italic' }).click();
  expect((await the(page, 'portal')).runs![0].italic).toBeUndefined();
  await expect(panel.getByLabel('Font size')).toHaveCount(0);
  await expect(panel.getByRole('group', { name: 'Alignment' })).toHaveCount(0);
  await shot(page, 'portal-panel');
});

test("a frame's name is written and formatted where it's drawn, at any zoom", async ({ page }) => {
  await draw(page, 'f', [250, 200], [650, 450]);
  await expect(frameName(page)).toBeFocused();
  await page.keyboard.type('Orders ');
  await page.keyboard.press(`${mod}+b`);
  await page.keyboard.type('live');
  await shot(page, 'frame-writing');
  await page.keyboard.press('Enter');
  expect(await the(page, 'frame')).toMatchObject({
    name: 'Orders live',
    runs: [{ text: 'Orders ' }, { text: 'live', bold: true }],
  });
  await shot(page, 'frame-named');
  // Naming what was just drawn is part of drawing it
  await page.keyboard.press(`${mod}+z`);
  await expect.poll(async () => (await elements(page)).length).toBe(0);
  await page.keyboard.press(`${mod}+Shift+z`);
  expect(await the(page, 'frame')).toMatchObject({ name: 'Orders live' });

  // The same size on the screen when zoomed out, on the same line
  await page.mouse.click(...(await at(page, 270, 187)));
  await page.keyboard.press('F2');
  const before = (await frameName(page).boundingBox())!;
  await page.keyboard.press('Escape');
  await page.keyboard.press(`${mod}+-`);
  await page.waitForTimeout(400);
  await page.keyboard.press('F2');
  await shot(page, 'frame-zoomed');
  const after = (await frameName(page).boundingBox())!;
  expect(after.height).toBeCloseTo(before.height, 0);
  expect(after.width).toBeCloseTo(before.width, 0);
});

test('the first name typed is kept on Escape, as a shape’s first label is', async ({ page }) => {
  await draw(page, 'o', [300, 200], [560, 380]);
  await expect.poll(async () => (await the(page, 'portal'))?.type).toBe('portal');
  await page.keyboard.type('Billing');
  await page.keyboard.press('Escape');
  expect(await the(page, 'portal')).toMatchObject({ label: 'Billing' });

  await draw(page, 'f', [620, 200], [900, 420]);
  await expect(frameName(page)).toBeFocused();
  await page.keyboard.type('Edge');
  await page.keyboard.press('Escape');
  expect(await the(page, 'frame')).toMatchObject({ name: 'Edge' });
});
