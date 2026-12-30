import { test, expect, type Page } from '@playwright/test';
import { mockAuthAndOpenEditor, collectErrors } from './helpers/auth';

function toolButton(page: Page, titlePrefix: string) {
  return page.getByTestId('toolbar').locator(`button[aria-label^="${titlePrefix}"]`);
}

function getCanvasBox(page: Page) {
  return page.locator('canvas').last().boundingBox();
}

/** Read the current viewport state from the app's exposed test hook. */
function getViewport(page: Page) {
  return page.evaluate(() =>
    (
      window as unknown as {
        __MAVISDRAW_GET_VIEWPORT__: () => { zoom: number; scrollX: number; scrollY: number };
      }
    ).__MAVISDRAW_GET_VIEWPORT__(),
  );
}

// ─── Scroll-to-Zoom (Miro-style) ────────────────────────────────

test.describe('Scroll-to-Zoom', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuthAndOpenEditor(page);
  });

  test('scroll down zooms out', async ({ page }) => {
    const box = (await getCanvasBox(page))!;
    const centerX = box.x + box.width / 2;
    const centerY = box.y + box.height / 2;

    const before = await getViewport(page);
    await page.mouse.move(centerX, centerY);
    await page.mouse.wheel(0, 100);
    await page.waitForTimeout(100);

    const after = await getViewport(page);
    expect(after.zoom).toBeLessThan(before.zoom);
  });

  test('scroll up zooms in', async ({ page }) => {
    const box = (await getCanvasBox(page))!;
    const centerX = box.x + box.width / 2;
    const centerY = box.y + box.height / 2;

    const before = await getViewport(page);
    await page.mouse.move(centerX, centerY);
    await page.mouse.wheel(0, -100);
    await page.waitForTimeout(100);

    const after = await getViewport(page);
    expect(after.zoom).toBeGreaterThan(before.zoom);
  });

  test('multiple scroll steps compound the zoom', async ({ page }) => {
    const box = (await getCanvasBox(page))!;
    const centerX = box.x + box.width / 2;
    const centerY = box.y + box.height / 2;

    await page.mouse.move(centerX, centerY);

    // Zoom in 3 times
    await page.mouse.wheel(0, -100);
    await page.waitForTimeout(50);
    await page.mouse.wheel(0, -100);
    await page.waitForTimeout(50);
    await page.mouse.wheel(0, -100);
    await page.waitForTimeout(100);

    const after = await getViewport(page);
    // 1.1^3 ≈ 1.331
    expect(after.zoom).toBeCloseTo(1.331, 1);
  });

  test('ctrl+scroll uses fine-grained zoom (trackpad pinch)', async ({ page }) => {
    const box = (await getCanvasBox(page))!;
    const centerX = box.x + box.width / 2;
    const centerY = box.y + box.height / 2;

    const before = await getViewport(page);
    await page.mouse.move(centerX, centerY);

    // A trackpad pinch: many small ctrl+wheel deltas zoom smoothly
    await page.keyboard.down('Control');
    for (let i = 0; i < 10; i++) await page.mouse.wheel(0, 3);
    await page.keyboard.up('Control');
    await page.waitForTimeout(100);

    const pinched = await getViewport(page);
    expect(pinched.zoom).toBeLessThan(before.zoom);
    // e^(−0.03) per event, ten times ≈ 0.74
    expect(pinched.zoom / before.zoom).toBeCloseTo(Math.exp(-0.3), 1);

    // Ctrl + one mouse wheel notch is one 10% step (it used to halve the zoom)
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, 100);
    await page.keyboard.up('Control');
    await page.waitForTimeout(100);
    const notched = await getViewport(page);
    expect(notched.zoom / pinched.zoom).toBeCloseTo(0.9, 2);
  });

  test('zoom does not produce console errors', async ({ page }) => {
    const errors = collectErrors(page);
    const box = (await getCanvasBox(page))!;
    const centerX = box.x + box.width / 2;
    const centerY = box.y + box.height / 2;

    await page.mouse.move(centerX, centerY);
    await page.mouse.wheel(0, -100);
    await page.mouse.wheel(0, 100);

    await page.waitForTimeout(300);
    expect(errors).toEqual([]);
  });

  test('canvas remains functional after zooming', async ({ page }) => {
    const box = (await getCanvasBox(page))!;
    const centerX = box.x + box.width / 2;
    const centerY = box.y + box.height / 2;

    // Zoom in
    await page.mouse.move(centerX, centerY);
    await page.mouse.wheel(0, -100);
    await page.waitForTimeout(100);

    // Create a rectangle after zooming
    await toolButton(page, 'Rectangle').click();
    await page.mouse.move(box.x + 200, box.y + 200);
    await page.mouse.down();
    await page.mouse.move(box.x + 400, box.y + 350, { steps: 5 });
    await page.mouse.up();

    // Tool should reset to select (element was created successfully)
    await expect(toolButton(page, 'Select')).toHaveAttribute('aria-pressed', 'true');
  });
});

// ─── Right-Click Pan (Miro-style) ───────────────────────────────

test.describe('Right-Click Pan', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuthAndOpenEditor(page);
  });

  test('right-click drag pans the canvas', async ({ page }) => {
    const box = (await getCanvasBox(page))!;
    const startX = box.x + box.width / 2;
    const startY = box.y + box.height / 2;

    const before = await getViewport(page);

    // Right-click drag
    await page.mouse.move(startX, startY);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(startX + 150, startY + 100, { steps: 5 });
    await page.mouse.up({ button: 'right' });
    await page.waitForTimeout(100);

    const after = await getViewport(page);
    // scrollX should increase by ~150, scrollY by ~100
    expect(after.scrollX).toBeGreaterThan(before.scrollX + 100);
    expect(after.scrollY).toBeGreaterThan(before.scrollY + 50);
  });

  test('right-click pan does not change zoom', async ({ page }) => {
    const box = (await getCanvasBox(page))!;
    const startX = box.x + box.width / 2;
    const startY = box.y + box.height / 2;

    const before = await getViewport(page);

    await page.mouse.move(startX, startY);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(startX + 200, startY + 100, { steps: 5 });
    await page.mouse.up({ button: 'right' });
    await page.waitForTimeout(100);

    const after = await getViewport(page);
    expect(after.zoom).toBe(before.zoom);
  });

  test('right-click pan does not create elements', async ({ page }) => {
    const errors = collectErrors(page);

    // Switch to rectangle tool first
    await toolButton(page, 'Rectangle').click();

    const box = (await getCanvasBox(page))!;
    const startX = box.x + box.width / 2;
    const startY = box.y + box.height / 2;

    // Right-click drag — should pan, not create a rectangle
    await page.mouse.move(startX, startY);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(startX + 150, startY + 100, { steps: 5 });
    await page.mouse.up({ button: 'right' });
    await page.waitForTimeout(100);

    // Rectangle tool should still be active (no creation happened)
    await expect(toolButton(page, 'Rectangle')).toHaveAttribute('aria-pressed', 'true');

    expect(errors).toEqual([]);
  });

  test('right-click drag pans without opening a context menu', async ({ page }) => {
    const box = (await getCanvasBox(page))!;
    const startX = box.x + box.width / 2;
    const startY = box.y + box.height / 2;

    await page.mouse.move(startX, startY);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(startX + 120, startY + 80, { steps: 5 });
    await page.mouse.up({ button: 'right' });
    await page.waitForTimeout(200);

    await expect(page.locator('[role="menu"]')).toHaveCount(0);
  });

  test('right-click without dragging opens the canvas context menu', async ({ page }) => {
    const box = (await getCanvasBox(page))!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' });
    const menu = page.getByRole('menu', { name: 'Canvas actions' });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('menuitem', { name: /Zoom to fit/ })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
  });

  test('right-click pan does not produce errors', async ({ page }) => {
    const errors = collectErrors(page);
    const box = (await getCanvasBox(page))!;
    const startX = box.x + box.width / 2;
    const startY = box.y + box.height / 2;

    await page.mouse.move(startX, startY);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(startX + 200, startY + 150, { steps: 10 });
    await page.mouse.up({ button: 'right' });

    await page.waitForTimeout(300);
    expect(errors).toEqual([]);
  });

  test('canvas remains functional after right-click pan', async ({ page }) => {
    const box = (await getCanvasBox(page))!;
    const startX = box.x + box.width / 2;
    const startY = box.y + box.height / 2;

    // Pan with right-click
    await page.mouse.move(startX, startY);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(startX + 100, startY + 100, { steps: 5 });
    await page.mouse.up({ button: 'right' });
    await page.waitForTimeout(100);

    // Create a rectangle after panning
    await toolButton(page, 'Rectangle').click();
    await page.mouse.move(box.x + 200, box.y + 200);
    await page.mouse.down();
    await page.mouse.move(box.x + 400, box.y + 350, { steps: 5 });
    await page.mouse.up();

    await expect(toolButton(page, 'Select')).toHaveAttribute('aria-pressed', 'true');
  });
});

// ─── Combined Zoom + Pan ────────────────────────────────────────

test.describe('Combined Zoom and Pan', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuthAndOpenEditor(page);
  });

  test('zoom then pan moves viewport correctly', async ({ page }) => {
    const box = (await getCanvasBox(page))!;
    const centerX = box.x + box.width / 2;
    const centerY = box.y + box.height / 2;

    // Zoom in
    await page.mouse.move(centerX, centerY);
    await page.mouse.wheel(0, -100);
    await page.waitForTimeout(100);

    const afterZoom = await getViewport(page);

    // Pan with right-click
    await page.mouse.move(centerX, centerY);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(centerX + 100, centerY + 50, { steps: 5 });
    await page.mouse.up({ button: 'right' });
    await page.waitForTimeout(100);

    const afterPan = await getViewport(page);

    // Zoom should not change during pan
    expect(afterPan.zoom).toBe(afterZoom.zoom);
    // Scroll should have changed
    expect(afterPan.scrollX).not.toBe(afterZoom.scrollX);
    expect(afterPan.scrollY).not.toBe(afterZoom.scrollY);
  });

  test('pan then zoom preserves zoom centering', async ({ page }) => {
    const errors = collectErrors(page);
    const box = (await getCanvasBox(page))!;
    const centerX = box.x + box.width / 2;
    const centerY = box.y + box.height / 2;

    // Pan first
    await page.mouse.move(centerX, centerY);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(centerX + 200, centerY + 100, { steps: 5 });
    await page.mouse.up({ button: 'right' });
    await page.waitForTimeout(100);

    // Then zoom
    await page.mouse.move(centerX, centerY);
    await page.mouse.wheel(0, -100);
    await page.waitForTimeout(100);

    const final = await getViewport(page);
    expect(final.zoom).toBeGreaterThan(1);

    await page.waitForTimeout(200);
    expect(errors).toEqual([]);
  });

  test('element creation works after zoom and pan', async ({ page }) => {
    const errors = collectErrors(page);
    const box = (await getCanvasBox(page))!;
    const centerX = box.x + box.width / 2;
    const centerY = box.y + box.height / 2;

    // Zoom in
    await page.mouse.move(centerX, centerY);
    await page.mouse.wheel(0, -100);
    await page.waitForTimeout(50);

    // Pan
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(centerX - 100, centerY - 50, { steps: 3 });
    await page.mouse.up({ button: 'right' });
    await page.waitForTimeout(50);

    // Create a rectangle
    await toolButton(page, 'Rectangle').click();
    await page.mouse.move(box.x + 200, box.y + 200);
    await page.mouse.down();
    await page.mouse.move(box.x + 350, box.y + 300, { steps: 5 });
    await page.mouse.up();

    await expect(toolButton(page, 'Select')).toHaveAttribute('aria-pressed', 'true');

    await page.waitForTimeout(200);
    expect(errors).toEqual([]);
  });
});

// ─── Zoom to fit ─────────────────────────────────────────────────

test.describe('Zoom to fit', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuthAndOpenEditor(page);
  });

  test('frames a map where its shapes are now, not where its lines used to run', async ({
    page,
  }) => {
    const box = (await getCanvasBox(page))!;
    await page.locator('#import-file-input').setInputFiles({
      name: 'map.md',
      mimeType: 'text/markdown',
      buffer: Buffer.from(
        [
          '# Architecture: Moved',
          '### Elements',
          '- [rectangle] "One"',
          '- [rectangle] "Two"',
          '- [rectangle] "Three"',
          '### Connections',
          '- "One" -->[reads and writes] "Two"',
          '- "One" -->[reads and writes] "Three"',
        ].join('\n\n'),
      ),
    });
    await expect(page.getByTestId('toast').filter({ hasText: 'Imported' })).toBeVisible();
    await page.keyboard.press('Escape');
    /** The shapes' own edges on screen. */
    const edges = () =>
      page.evaluate(() => {
        const { getActiveElements, getViewport } = (
          window as unknown as {
            __MAVISDRAW__: {
              getActiveElements: () => { type: string; x: number; width: number }[];
              getViewport: () => { zoom: number; scrollX: number };
            };
          }
        ).__MAVISDRAW__;
        const { zoom, scrollX } = getViewport();
        const shapes = getActiveElements().filter((e) => e.type === 'rectangle');
        return {
          left: Math.min(...shapes.map((e) => e.x)) * zoom + scrollX,
          right: Math.max(...shapes.map((e) => e.x + e.width)) * zoom + scrollX,
        };
      });
    await page.keyboard.press('Shift+1');
    await page.waitForTimeout(500);

    // “One” goes from the left of the others to their right
    const from = box.x + (await edges()).left + 60;
    const row = box.y + box.height / 2;
    await page.mouse.move(from, row);
    await page.mouse.down();
    await page.mouse.move(box.x + (await edges()).right + 300, row, { steps: 8 });
    await page.mouse.up();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Shift+1');
    await page.waitForTimeout(500);
    // What's drawn (ink, not the grid's dots) has as much room on the right as beside the tools
    const drawn = await page.evaluate(() => {
      const canvas = document.querySelector('canvas')!;
      const { data, width, height } = canvas
        .getContext('2d')!
        .getImageData(0, 0, canvas.width, canvas.height);
      const columns = Array.from({ length: width }, (_, x) => x).filter((x) => {
        for (let y = 0; y < height; y++) {
          const i = (y * width + x) * 4;
          if (data[i + 3] > 200 && data[i] < 90) return true;
        }
        return false;
      });
      const ratio = width / canvas.getBoundingClientRect().width;
      return { left: columns[0] / ratio, right: columns[columns.length - 1] / ratio };
    });
    const tools = (await page.getByTestId('toolbar').boundingBox())!;
    const before = drawn.left - (tools.x + tools.width - box.x);
    const after = box.width - drawn.right;
    expect(Math.abs(before - after)).toBeLessThan(30);
  });

  test('frames what’s drawn clear of the tools, never closer than 150%', async ({ page }) => {
    const box = (await getCanvasBox(page))!;
    // One small box, drawn far to the left
    await page.keyboard.press('r');
    await page.mouse.move(box.x + 90, box.y + 300);
    await page.mouse.down();
    await page.mouse.move(box.x + 170, box.y + 340, { steps: 4 });
    await page.mouse.up();
    await page.keyboard.press('Escape');
    await page.mouse.click(box.x + box.width - 200, box.y + 120);

    await page.keyboard.press('Shift+1');
    const vp = await getViewport(page);
    // A small box isn't blown up to fill the screen
    expect(vp.zoom).toBeLessThanOrEqual(1.5);
    // …and it sits beside the tools, not under them
    const shape = await page.evaluate(
      () =>
        (
          window as unknown as {
            __MAVISDRAW__: { getActiveElements: () => Array<{ type: string }> };
          }
        ).__MAVISDRAW__
          .getActiveElements()
          .find((e: { type: string }) => e.type === 'rectangle') as {
          x: number;
          width: number;
        },
    );
    const tools = (await page.getByTestId('toolbar').boundingBox())!;
    const left = box.x + shape.x * vp.zoom + vp.scrollX;
    expect(left).toBeGreaterThan(tools.x + tools.width);
  });
});
