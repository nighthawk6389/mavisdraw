import { test, expect, type Page } from '@playwright/test';
import { mockAuthAndOpenEditor, mockSignedIn, TEST_DIAGRAM, TEST_PROJECT } from './helpers/auth';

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
const mod = process.platform === 'darwin' ? 'Meta' : 'Control';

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
    const exportButton = page.getByRole('button', { name: 'Export', exact: true });
    await expect(exportButton).toHaveAttribute('data-tip', /^Export {2}· {2}(Ctrl|⌘)/);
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
    for (const [button, name, closeLabel] of [
      ['History', 'Version history', 'Close version history'],
      ['AI chat', 'AI chat', 'Close AI chat'],
    ] as const) {
      await page.getByRole('button', { name: button, exact: true }).click();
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
    await page.getByRole('button', { name: 'Export', exact: true }).click();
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
    const options = await list.getByRole('option').count();
    for (let i = 0; i < options; i++)
      await expect(list.getByRole('option').nth(i)).toBeInViewport();

    // Escape closes the list; the dialog stays, the dropdown keeps focus
    await page.keyboard.press('Escape');
    await expect(list).toHaveCount(0);
    await expect(dialog).toBeVisible();
    await expect(format).toBeFocused();

    // From the keyboard: arrows and Enter, and typing a name
    await page.keyboard.press('ArrowDown');
    await expect(list).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(format).toHaveText('SVG Image');
    await page.keyboard.press('d');
    await page.keyboard.press('Enter');
    await expect(format).toHaveText('draw.io (.drawio)');
  });
});

test.describe('Small screens', () => {
  test('at 1024×600 every tool and the top bar fit; the rest is under More', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 600 });
    await mockAuthAndOpenEditor(page);
    const viewButton = page.getByTestId('view-menu-button');
    await expect(viewButton).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('button', { name: 'Account' })).toBeInViewport({ ratio: 1 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(overflow).toBeLessThanOrEqual(1024);
    await page.getByRole('button', { name: 'More' }).click();
    await page.getByRole('menuitem', { name: /Export/ }).click();
    await expect(page.getByRole('dialog', { name: 'Export' })).toBeVisible();
  });
});

test.describe('The diagram tree', () => {
  test('opens by itself for a project with several diagrams', async ({ page }) => {
    await mockSignedIn(page);
    await page.route(`**/api/projects/${TEST_PROJECT.id}/diagrams`, (route) =>
      route.fulfill({
        status: 200,
        json: {
          diagrams: [
            TEST_DIAGRAM,
            {
              ...TEST_DIAGRAM,
              id: 'payments',
              parentDiagramId: TEST_DIAGRAM.id,
              title: 'Payments',
            },
          ],
        },
      }),
    );
    await page.goto('/');
    await page.locator('text=Test Project').click();
    await expect(page.getByTestId('diagram-tree-sidebar')).toBeVisible();
  });
});

test.describe('Commands and shortcuts', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuthAndOpenEditor(page);
  });

  test('? shows every shortcut; the palette offers editing commands too', async ({ page }) => {
    await page.keyboard.press('?');
    const sheet = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByText('Flip horizontally, vertically')).toBeVisible();
    // Keys go to the sheet, not to the tools
    await page.keyboard.press('r');
    await expect(page.getByRole('button', { name: 'Select · Alt+drag to lasso' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);

    await drawBox(page, 100, 100);
    await drawBox(page, 300, 100);
    await page.keyboard.press(`${mod}+a`);
    await page.keyboard.press(`${mod}+k`);
    const input = page.getByRole('combobox', { name: 'Search shapes, diagrams and commands' });
    await input.fill('group');
    await expect(page.getByRole('option', { name: /Group \(selection\)/ })).toBeVisible();
    await page.keyboard.press('Enter');
    const [a, b] = await hooks(page, (h) =>
      h.getActiveElements().map((e) => (e as unknown as { groupIds: string[] }).groupIds),
    );
    expect(a.length).toBe(1);
    expect(b).toEqual(a);
    await page.keyboard.press(`${mod}+k`);
    await input.fill('shortcuts');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible();
  });

  test('what’s typed while the palette is still loading isn’t lost to the tools', async ({
    page,
  }) => {
    // A fresh page whose palette code arrives slowly
    await page.route('**/src/components/command/CommandPalette.tsx*', async (route) => {
      await new Promise((r) => setTimeout(r, 1500));
      await route.continue();
    });
    await page.reload();
    await page.waitForSelector('canvas', { state: 'visible' });
    await page.keyboard.press(`${mod}+k`);
    await page.keyboard.type('zoom', { delay: 40 });
    const input = page.getByRole('combobox', { name: 'Search shapes, diagrams and commands' });
    await expect(input).toHaveValue('zoom', { timeout: 5000 });
    await expect(page.getByRole('button', { name: 'Select · Alt+drag to lasso' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  test('Enter pressed while the palette is still loading runs what was typed', async ({ page }) => {
    await page.route('**/src/components/command/CommandPalette.tsx*', async (route) => {
      await new Promise((r) => setTimeout(r, 1500));
      await route.continue();
    });
    await page.reload();
    await page.waitForSelector('canvas', { state: 'visible' });
    await page.keyboard.press(`${mod}+k`);
    await page.keyboard.type('keyboard shortcuts', { delay: 20 });
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible({
      timeout: 5000,
    });
    await expect(page.getByRole('dialog', { name: 'Command palette' })).toHaveCount(0);
  });

  test('Shift+H flips an arrow; Ctrl/Cmd+Shift+V pastes in place', async ({ page }) => {
    await page.keyboard.press('a');
    const b = await canvasBox(page);
    await page.mouse.move(b.x + 200, b.y + 200);
    await page.mouse.down();
    await page.mouse.move(b.x + 400, b.y + 260, { steps: 4 });
    await page.mouse.up();
    const [arrow] = await shapes(page);
    const [, end] = arrow.points!;
    expect(end[0]).toBeGreaterThan(0);
    await page.keyboard.press('Shift+H');
    const [flipped] = await shapes(page);
    expect(flipped.points![1][0]).toBeCloseTo(-end[0]);
    // Its arrowhead now points left: the end is left of the start
    expect(flipped.x + flipped.points![1][0]).toBeLessThan(flipped.x);

    await drawBox(page, 500, 300);
    const [, box] = await shapes(page);
    await page.keyboard.press(`${mod}+c`);
    await page.keyboard.press(`${mod}+Shift+v`);
    await expect.poll(async () => (await shapes(page)).length).toBe(3);
    const copy = (await shapes(page))[2];
    expect(copy.x).toBe(box.x);
    expect(copy.y).toBe(box.y);
  });

  test('Ctrl/Cmd+Alt+C and V copy one shape’s look onto another', async ({ page }) => {
    await drawBox(page, 100, 100);
    await page
      .getByTestId('style-panel')
      .getByRole('button', { name: 'Stroke colour: Blue' })
      .click();
    await page.keyboard.press(`${mod}+Alt+c`);
    // The next box takes the last style; set it back to show the paste
    await drawBox(page, 400, 100);
    await page
      .getByTestId('style-panel')
      .getByRole('button', { name: 'Stroke colour: Black' })
      .click();
    expect((await shapes(page))[1].strokeColor).toBe('#1e1e1e');
    await page.keyboard.press(`${mod}+Alt+v`);
    await expect.poll(async () => (await shapes(page))[1].strokeColor).toBe('#1971c2');
  });
});

test.describe('Context menu', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuthAndOpenEditor(page);
  });

  test('nothing can scroll the canvas out from under the pointer: not a menu, a label, or the browser', async ({
    page,
  }) => {
    const before = await canvasBox(page);
    // Whatever asks (focus, find-in-page, scrollIntoView), the canvas's
    // containers don't scroll: they clip
    const scrolled = () =>
      page.evaluate(() => {
        let total = 0;
        for (let el = document.querySelector('canvas')?.parentElement; el; el = el.parentElement) {
          total += el.scrollLeft + el.scrollTop;
        }
        return total;
      });
    expect(
      await page.evaluate(() => {
        for (let el = document.querySelector('canvas')?.parentElement; el; el = el.parentElement) {
          el.scrollLeft = 60;
          el.scrollTop = 60;
        }
        return 0;
      }),
    ).toBe(0);
    expect(await scrolled()).toBe(0);
    expect(await canvasBox(page)).toEqual(before);

    // On a shape: the long menu, moved to fit, animating in
    await drawBox(page, 230, 210);
    await page.mouse.click(before.x + 290, before.y + 240, { button: 'right' });
    const menu = page.getByRole('menu', { name: 'Canvas actions' });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('menuitem').first()).toBeFocused();
    await page.waitForTimeout(250);
    expect(await scrolled()).toBe(0);
    expect(await canvasBox(page)).toEqual(before);
    await page.keyboard.press('Escape');

    // A label typed at the right edge
    await drawBox(page, before.width - 140, 200);
    await page.keyboard.press('Enter');
    await page.keyboard.type('A label at the very edge of the canvas');
    expect(await scrolled()).toBe(0);
    expect(await canvasBox(page)).toEqual(before);
  });

  test('Shift+F10 opens it from the keyboard, on the selection', async ({ page }) => {
    await drawBox(page, 200, 200);
    await page.keyboard.press('Shift+F10');
    const menu = page.getByRole('menu', { name: 'Canvas actions' });
    await expect(menu).toBeVisible();
    const first = menu.getByRole('menuitem').first();
    await expect(first).toBeFocused();
    // Opened from the keyboard: the focused item is highlighted
    const highlighted = await first.evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(highlighted).not.toBe('rgba(0, 0, 0, 0)');
    await expect(menu.getByRole('menuitem', { name: /Flip horizontally/ })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
  });

  test('opened with the mouse, no item looks keyboard-focused', async ({ page }) => {
    const b = await canvasBox(page);
    await page.mouse.click(b.x + 300, b.y + 300, { button: 'right' });
    const menu = page.getByRole('menu', { name: 'Canvas actions' });
    await expect(menu).toBeVisible();
    // Away from the menu, so hover doesn't highlight anything either
    const first = menu.getByRole('menuitem').first();
    const background = await first.evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(background).toBe('rgba(0, 0, 0, 0)');
  });
});

test.describe('Previews', () => {
  test('the template gallery shows a picture of each map', async ({ page }) => {
    await mockAuthAndOpenEditor(page);
    await page
      .getByTestId('empty-canvas-hint')
      .getByRole('button', { name: 'Use a template' })
      .click();
    const dialog = page.getByRole('dialog', { name: 'Insert a template' });
    const cards = dialog.getByRole('radio');
    const previews = dialog.getByTestId('template-preview');
    await expect(previews).toHaveCount(await cards.count(), { timeout: 15000 });
    for (const img of await previews.all()) {
      expect(await img.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    }
  });
});
