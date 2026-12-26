import { test, expect, type Page } from '@playwright/test';
import { mockAuthAndOpenEditor } from './helpers/auth';
import { keepStylePanelOpen } from './helpers/stylePanel';

test.beforeEach(({ page }) => keepStylePanelOpen(page));

/**
 * Each person's look: paper (ink on white) or board (cards on a grey
 * board). Only how the canvas is drawn for them changes; the map keeps the
 * colours people picked.
 */

type El = { id: string; type: string; strokeColor: string; backgroundColor: string };
const els = (page: Page) =>
  page.evaluate(() =>
    (
      window as unknown as { __MAVISDRAW__: { getActiveElements: () => El[] } }
    ).__MAVISDRAW__.getActiveElements(),
  );

/** The colour the static canvas shows at a point of the page. */
const pixel = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([px, py]) => {
      const canvas = document.querySelectorAll('canvas')[0] as HTMLCanvasElement;
      const rect = canvas.getBoundingClientRect();
      const ratio = canvas.width / rect.width;
      const [r, g, b, a] = canvas
        .getContext('2d')!
        .getImageData((px - rect.left) * ratio, (py - rect.top) * ratio, 1, 1).data;
      return { r, g, b, a };
    },
    [x, y],
  );

test.describe('Canvas look', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuthAndOpenEditor(page);
  });

  test('the board look draws a grey board and sticky-note colours, the map keeps its own', async ({
    page,
  }) => {
    let saved: unknown = null;
    await page.route('**/api/auth/me/preferences', async (route) => {
      saved = route.request().postDataJSON();
      await route.fulfill({ status: 200, json: { user: {} } });
    });
    const box = (await page.locator('canvas').last().boundingBox())!;
    // A box filled light yellow from the palette
    await page.keyboard.press('r');
    await page.mouse.move(box.x + 300, box.y + 200);
    await page.mouse.down();
    await page.mouse.move(box.x + 460, box.y + 300, { steps: 4 });
    await page.mouse.up();
    await page.getByRole('button', { name: 'Background colour: Light yellow' }).click();
    const [shape] = await els(page);
    expect(shape.backgroundColor).toBe('#ffec99');

    // Paper: white, the fill as picked
    const empty = { x: box.x + box.width - 80, y: box.y + box.height - 160 };
    expect(await pixel(page, empty.x, empty.y)).toMatchObject({ r: 255, g: 255, b: 255, a: 255 });
    expect(await pixel(page, box.x + 380, box.y + 250)).toMatchObject({ r: 255, g: 236, b: 153 });

    await page.getByTestId('view-menu-button').click();
    await page.getByTestId('board-look-toggle').click();
    await expect(page.getByTestId('board-look-toggle')).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('Escape');

    // The board's grey, and the yellow as a sticky note
    await expect
      .poll(() => pixel(page, empty.x, empty.y))
      .toMatchObject({ r: 241, g: 243, b: 246, a: 255 });
    await expect
      .poll(() => pixel(page, box.x + 380, box.y + 250))
      .toMatchObject({ r: 255, g: 249, b: 177 });
    // The swatch shows it the board's way; what's stored hasn't changed
    await expect(page.getByRole('button', { name: 'Background colour: Light yellow' })).toHaveCSS(
      'background-color',
      'rgb(255, 249, 177)',
    );
    expect((await els(page))[0]).toMatchObject({
      strokeColor: '#1e1e1e',
      backgroundColor: '#ffec99',
    });

    // Saved to the account, and remembered in this browser
    expect(saved).toEqual({ canvasStyle: 'board' });
    expect(await page.evaluate(() => localStorage.getItem('mavisdraw:canvas-style'))).toBe('board');
    // Pictures come out in it unless another is picked
    await page.keyboard.press('Control+Shift+e');
    const look = page.getByTestId('export-look');
    await page.getByTestId('export-format').click();
    await page.getByRole('option', { name: 'PNG Image' }).click();
    await expect(look).toContainText('Board (as you see it)');
  });

  test('the look is per person: it survives a reload, and paper is the default', async ({
    page,
  }) => {
    await page.route('**/api/auth/me/preferences', (route) =>
      route.fulfill({ status: 200, json: { user: {} } }),
    );
    await page.keyboard.press('ControlOrMeta+k');
    await page.getByLabel('Search shapes, diagrams and commands').fill('board look');
    await page.getByRole('option', { name: /Toggle board look/ }).click();
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('mavisdraw:canvas-style')))
      .toBe('board');
    await page.reload();
    await expect(page.locator('canvas').first()).toBeVisible();
    await page.getByTestId('view-menu-button').click();
    await expect(page.getByTestId('board-look-toggle')).toHaveAttribute('aria-checked', 'true');
    await page.getByTestId('board-look-toggle').click();
    await expect(page.getByTestId('board-look-toggle')).toHaveAttribute('aria-checked', 'false');
  });
});
