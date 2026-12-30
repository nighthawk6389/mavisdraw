import { test, expect, type Page } from '@playwright/test';
import { mockAuthAndOpenEditor } from './helpers/auth';
import { keepStylePanelOpen } from './helpers/stylePanel';

test.beforeEach(({ page }) => keepStylePanelOpen(page));

/**
 * Dark mode: follows the system until the person picks one, is remembered,
 * and shows the board dark (inverted, the way Excalidraw does) without
 * changing what's stored.
 */

const isDark = (page: Page) =>
  page.evaluate(() => document.documentElement.classList.contains('dark'));
const background = (page: Page, testId: string) =>
  page.getByTestId(testId).evaluate((el) => getComputedStyle(el).backgroundColor);

test.describe('Dark mode', () => {
  test('follows the system, and the switch in the View menu is remembered', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await mockAuthAndOpenEditor(page);
    expect(await isDark(page)).toBe(true);
    // Panels are dark, and the board is inverted for display
    expect(await background(page, 'toolbar')).toMatch(/^rgba?\(28, 28, 32/);
    const filter = await page
      .locator('canvas.mavis-canvas-layer')
      .first()
      .evaluate((el) => getComputedStyle(el).filter);
    expect(filter).toContain('invert');

    // Picked light (in the View menu): stays light after a reload, whatever the system says
    await page.getByTestId('view-menu-button').click();
    await page.getByTestId('theme-toggle').click();
    await page.keyboard.press('Escape');
    expect(await isDark(page)).toBe(false);
    expect(await background(page, 'toolbar')).toMatch(/^rgba?\(255, 255, 255/);
    await page.reload();
    await expect(page.getByTestId('toolbar')).toBeVisible();
    expect(await isDark(page)).toBe(false);
  });

  test('tooltips stand out in the theme that was picked, not the computer’s', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await mockAuthAndOpenEditor(page);
    const tip = page.getByRole('tooltip');
    const rectangle = page.getByRole('button', { name: 'Rectangle' });
    await rectangle.hover();
    await expect(tip).toHaveCSS('background-color', 'rgb(17, 19, 24)');
    // Dark by the switch, on a computer that's light: a light tooltip on dark panels
    await page.keyboard.press('Shift+Alt+D');
    expect(await isDark(page)).toBe(true);
    await expect(tip).toHaveCSS('background-color', 'rgb(236, 236, 240)');
  });

  test('Shift+Alt+D switches, and shapes keep the colours they were drawn with', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await mockAuthAndOpenEditor(page);
    expect(await isDark(page)).toBe(false);
    const canvas = page.locator('canvas').nth(1);
    const box = (await canvas.boundingBox())!;
    await page.keyboard.press('r');
    await page.mouse.move(box.x + 100, box.y + 100);
    await page.mouse.down();
    await page.mouse.move(box.x + 220, box.y + 180, { steps: 5 });
    await page.mouse.up();

    await page.keyboard.press('Shift+Alt+D');
    expect(await isDark(page)).toBe(true);
    const stroke = await page.evaluate(
      () =>
        (
          window as unknown as {
            __MAVISDRAW__: { getActiveElements: () => Array<{ strokeColor: string }> };
          }
        ).__MAVISDRAW__.getActiveElements()[0].strokeColor,
    );
    expect(stroke).toBe('#1e1e1e');
    await page.keyboard.press('Shift+Alt+D');
    expect(await isDark(page)).toBe(false);
  });

  test('the colour beside its code is the stored one; the swatches show the dark board’s look', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await mockAuthAndOpenEditor(page);
    const b = (await page.locator('canvas').nth(1).boundingBox())!;
    await page.keyboard.press('r');
    await page.mouse.move(b.x + 200, b.y + 200);
    await page.mouse.down();
    await page.mouse.move(b.x + 320, b.y + 260, { steps: 4 });
    await page.mouse.up();
    const style = page.getByTestId('style-panel');
    await style.getByRole('button', { name: 'Background colour: Light blue' }).click();
    const filterOf = (name: string) =>
      style
        .getByRole(name.endsWith('pick any') ? 'textbox' : 'button', { name })
        .evaluate((el) => getComputedStyle(el).filter);
    await expect(style.getByRole('textbox', { name: 'Background colour (hex)' })).toHaveValue(
      '#a5d8ff',
    );
    expect(await filterOf('Background colour: pick any')).toBe('none');
    expect(await filterOf('Background colour: Light blue')).toContain('invert');
  });
});
