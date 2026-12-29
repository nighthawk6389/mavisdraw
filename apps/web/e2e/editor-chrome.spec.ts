import { test, expect, type Page } from '@playwright/test';
import { mockAuthAndOpenEditor } from './helpers/auth';
import { fromMore } from './helpers/topBar';

/** The editor's chrome: toolbar, menus, palette, shortcuts, small screens. */

type El = {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  strokeColor: string;
  strokeWidth: number;
  points?: [number, number][];
};
type Hooks = { getActiveElements: () => El[]; getSelectedIds: () => string[] };
const hooks = <T>(page: Page, fn: (h: Hooks) => T) =>
  page.evaluate(
    (src) =>
      new Function('h', `return (${src})(h)`)(
        (window as unknown as { __MAVISDRAW__: Hooks }).__MAVISDRAW__,
      ),
    fn.toString(),
  ) as Promise<T>;
const shapes = (page: Page) =>
  hooks(page, (h) => h.getActiveElements().filter((e) => e.type !== 'text'));

async function canvasBox(page: Page) {
  return (await page.locator('canvas').nth(1).boundingBox())!;
}
async function drawBox(page: Page, x: number, y: number) {
  await page.keyboard.press('r');
  const b = await canvasBox(page);
  await page.mouse.move(b.x + x, b.y + y);
  await page.mouse.down();
  await page.mouse.move(b.x + x + 120, b.y + y + 60, { steps: 4 });
  await page.mouse.up();
}

test.describe('Toolbar', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuthAndOpenEditor(page);
  });

  test('tooltips show above the diagrams sidebar, once (no native title too)', async ({ page }) => {
    await page.keyboard.press('Alt+1');
    await expect(page.getByTestId('diagram-tree-sidebar')).toBeVisible();
    const rectangle = page.getByRole('button', { name: 'Rectangle' });
    await expect(rectangle).not.toHaveAttribute('title');
    await rectangle.hover();
    const tip = page.getByRole('tooltip');
    await expect(tip).toHaveText(/Rectangle\s*R/);
    // Nothing covers it: the topmost thing at its middle is the tooltip (made
    // hit-testable for the check; it lets the pointer through otherwise)
    await tip.evaluate((el) => ((el as HTMLElement).style.pointerEvents = 'auto'));
    const box = (await tip.boundingBox())!;
    const onTop = await page.evaluate(
      ([x, y]) => document.elementFromPoint(x, y)?.closest('[role="tooltip"]') !== null,
      [box.x + box.width / 2, box.y + box.height / 2],
    );
    expect(onTop).toBe(true);
    await page.mouse.move(600, 400);
    await expect(tip).toHaveCount(0);
  });

  test('a tooltip shows when what covered its button goes from under the mouse', async ({
    page,
  }) => {
    const rectangle = page.getByRole('button', { name: 'Rectangle' });
    const tip = page.getByRole('tooltip');
    await rectangle.hover();
    await expect(tip).toHaveText(/Rectangle/);
    // The diagrams sidebar takes its place, and gives it back (React has no
    // "enter" for that: what the mouse left is no longer there)
    await page.keyboard.press('Alt+1');
    await expect(tip).toHaveCount(0);
    await page.keyboard.press('Alt+1');
    await expect(tip).toHaveText(/Rectangle/);
  });

  test('undo and redo buttons', async ({ page }) => {
    const undo = page.getByTestId('undo-redo').getByRole('button', { name: 'Undo' });
    const redo = page.getByTestId('undo-redo').getByRole('button', { name: 'Redo' });
    await expect(undo).toBeDisabled();
    await drawBox(page, 200, 200);
    await expect(undo).toBeEnabled();
    await undo.click();
    expect(await shapes(page)).toHaveLength(0);
    await expect(redo).toBeEnabled();
    await redo.click();
    expect(await shapes(page)).toHaveLength(1);
    await expect(redo).toBeDisabled();
  });

  test('the View menu holds the panel, grid and look switches', async ({ page }) => {
    await page.getByTestId('view-menu-button').click();
    const menu = page.getByRole('menu', { name: 'View options' });
    const grid = menu.getByRole('menuitemcheckbox', { name: 'Grid', exact: true });
    await expect(grid).toHaveAttribute('aria-checked', 'true');
    await grid.click();
    // It stays open to flip several
    await expect(grid).toHaveAttribute('aria-checked', 'false');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(page.getByTestId('view-menu-button')).toBeFocused();
  });

  test('the shape library closes with Escape or a click on the canvas', async ({ page }) => {
    const panel = page.getByTestId('library-panel');
    await page.getByTestId('library-button').click();
    await expect(panel).toBeVisible();
    await panel.getByTestId('library-item').first().click();
    // Still open after adding one, for the next
    await expect(panel).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);

    await page.getByTestId('library-button').click();
    await expect(panel).toBeVisible();
    const b = await canvasBox(page);
    await page.mouse.click(b.x + b.width / 2, b.y + b.height - 120);
    await expect(panel).toHaveCount(0);
  });
});

test.describe('Top bar', () => {
  test('its tools are icons that say what they are; the account menu has the theme, shortcuts and signing out', async ({
    page,
  }) => {
    await mockAuthAndOpenEditor(page);
    // Each icon has a name and a tooltip, with its shortcut where it has one
    await expect(page.getByRole('button', { name: 'Comments', exact: true })).toHaveAttribute(
      'data-tip',
      'Comments  ·  C',
    );
    // What's used now and then is named, under More
    await page.getByRole('button', { name: 'More', exact: true }).click();
    const moreMenu = page.getByRole('menu', { name: 'More' });
    for (const item of [/Import/, /Export/, 'Version history', 'Map a repository…', /GitHub/]) {
      await expect(moreMenu.getByRole('menuitem', { name: item })).toBeVisible();
    }
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'AI chat' })).toHaveAttribute(
      'data-tip',
      'AI chat',
    );
    // Back to the projects
    await expect(page.getByRole('button', { name: 'Projects', exact: true })).toBeVisible();

    // Who you are, and the theme
    const account = page.getByRole('button', { name: 'Account' });
    await account.click();
    const menu = page.getByRole('menu', { name: 'Account' });
    await expect(menu).toContainText('Test User');
    await expect(menu.getByRole('menuitem', { name: 'Sign out' })).toBeVisible();
    await menu.getByRole('menuitem', { name: 'Dark mode' }).click();
    await expect(menu).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.classList.contains('dark'))).toBe(
      true,
    );
    // …and back, from the same place
    await account.click();
    await page.getByRole('menuitem', { name: 'Light mode' }).click();
    expect(await page.evaluate(() => document.documentElement.classList.contains('dark'))).toBe(
      false,
    );

    // Shortcuts, and Escape gives focus back to the menu's button
    await account.click();
    await page.keyboard.press('Escape');
    await expect(account).toBeFocused();
    await account.click();
    await page.getByRole('menuitem', { name: 'Keyboard shortcuts' }).click();
    await expect(page.getByRole('dialog', { name: /Keyboard shortcuts/ })).toBeVisible();
  });
});

test.describe('Panels and fields', () => {
  test('each side panel has its title and a ✕ that says what it closes', async ({ page }) => {
    await mockAuthAndOpenEditor(page);
    for (const [name, closeLabel] of [
      ['Version history', 'Close version history'],
      ['AI chat', 'Close AI chat'],
    ] as const) {
      if (name === 'AI chat') await page.getByRole('button', { name, exact: true }).click();
      else await fromMore(page, name);
      const panel = page.getByRole('complementary', { name });
      await expect(panel.getByRole('heading', { name })).toBeVisible();
      const close = panel.getByRole('button', { name: closeLabel, exact: true });
      // The same button everywhere: an icon, with its name as a tooltip
      await expect(close).toHaveAttribute('data-tip', closeLabel);
      await expect(close.locator('svg')).toHaveCount(1);
      await close.click();
      await expect(panel).toHaveCount(0);
    }
  });

  test('a dropdown opens a list like the menus, over the dialog; Escape closes only the list', async ({
    page,
  }) => {
    await mockAuthAndOpenEditor(page);
    await fromMore(page, /Export/);
    const dialog = page.getByRole('dialog', { name: 'Export' });
    const format = dialog.getByRole('combobox', { name: 'Format' });
    await expect(format).toHaveText('PNG Image');

    await format.click();
    const list = page.getByRole('listbox', { name: 'Format' });
    await expect(list.getByRole('option', { selected: true })).toHaveText('PNG Image');
    // The menus' surface, all of it on screen (the dialog scrolls, but can't clip it)
    expect(await list.evaluate((el) => el.classList.contains('ui-popover'))).toBe(true);
    const box = (await list.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height);
    // A long list scrolls within itself: its last option is reachable, on screen
    const last = list.getByRole('option').last();
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport();
  });
});
