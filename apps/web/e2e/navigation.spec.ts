import { test, expect, type Page } from '@playwright/test';
import { mockAuthAndOpenEditor, collectErrors } from './helpers/auth';

// ─── Helpers ───────────────────────────────────────────────────

function toolbarButton(page: Page, titlePrefix: string) {
  return page.getByTestId('toolbar').locator(`button[aria-label^="${titlePrefix}"]`);
}

async function drawRectangle(page: Page) {
  await toolbarButton(page, 'Rectangle').click();
  const canvas = page.locator('canvas').last();
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + 200, box.y + 200);
  await page.mouse.down();
  await page.mouse.move(box.x + 400, box.y + 350, { steps: 5 });
  await page.mouse.up();
}

// ─── Console Error Monitoring ──────────────────────────────────
//
// These tests would have caught the React error 185 (Maximum update
// depth exceeded) because they fail on ANY uncaught error or React
// error that appears in the browser console.

test.describe('Runtime Error Detection', () => {
  test('page loads without console errors', async ({ page }) => {
    const errors = collectErrors(page);

    await mockAuthAndOpenEditor(page);
    await page.waitForTimeout(1000);

    expect(errors, 'Expected no console errors on page load').toEqual([]);
  });

  test('no errors after basic canvas interaction', async ({ page }) => {
    const errors = collectErrors(page);

    await mockAuthAndOpenEditor(page);

    await drawRectangle(page);
    await page.waitForTimeout(500);

    expect(errors, 'Expected no console errors after drawing').toEqual([]);
  });

  test('no errors when toggling all panels', async ({ page }) => {
    const errors = collectErrors(page);

    await mockAuthAndOpenEditor(page);

    // Toggle diagram tree
    await toolbarButton(page, 'Diagram tree').click();
    await page.waitForTimeout(300);

    // Toggle the style and layer panels (in the View menu)
    await page.getByTestId('view-menu-button').click();
    await page.getByRole('menuitemcheckbox', { name: 'Style panel' }).click();
    await page.waitForTimeout(300);
    await page.getByRole('menuitemcheckbox', { name: 'Layer panel' }).click();
    await page.waitForTimeout(300);

    expect(errors, 'Expected no console errors after toggling panels').toEqual([]);
  });
});

// ─── Diagram Tree Sidebar ──────────────────────────────────────

test.describe('Diagram Tree Sidebar', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuthAndOpenEditor(page);
    // A project with one diagram opens without it: the room goes to the canvas
    await expect(page.getByTestId('diagram-tree-sidebar')).toHaveCount(0);
    await toolbarButton(page, 'Diagram tree').click();
  });

  test('the diagram tree button and Alt+1 show and hide the sidebar', async ({ page }) => {
    const sidebar = page.getByTestId('diagram-tree-sidebar');
    await expect(sidebar).toBeVisible();
    await toolbarButton(page, 'Diagram tree').click();
    await expect(sidebar).not.toBeVisible();
    await page.keyboard.press('Alt+1');
    await expect(sidebar).toBeVisible();
    await page.keyboard.press('Alt+1');
    await expect(sidebar).not.toBeVisible();
  });

  test('sidebar shows "Diagrams" header', async ({ page }) => {
    const header = page.getByTestId('diagram-tree-sidebar').locator('text=Diagrams');
    await expect(header).toBeVisible();
  });

  test('sidebar shows root diagram node', async ({ page }) => {
    const rootNode = page.getByTestId('tree-node-root-diagram');
    await expect(rootNode).toBeVisible();
    await expect(rootNode).toContainText('Root Diagram');
  });

  test('root diagram node is highlighted as active', async ({ page }) => {
    const rootNode = page.getByTestId('tree-node-root-diagram');
    await expect(rootNode).toHaveAttribute('aria-current', 'page');
  });

  test('closing sidebar via X button hides it', async ({ page }) => {
    const sidebar = page.getByTestId('diagram-tree-sidebar');
    await expect(sidebar).toBeVisible();

    const closeBtn = sidebar.getByRole('button', { name: 'Close the diagram tree' });
    await closeBtn.click();
    await expect(sidebar).not.toBeVisible();
  });

  test('toggling sidebar off and on preserves root node', async ({ page }) => {
    await expect(page.getByTestId('tree-node-root-diagram')).toBeVisible();

    // Close
    await toolbarButton(page, 'Diagram tree').click();
    await expect(page.getByTestId('diagram-tree-sidebar')).not.toBeVisible();

    // Re-open
    await toolbarButton(page, 'Diagram tree').click();
    await expect(page.getByTestId('tree-node-root-diagram')).toBeVisible();
  });
});

// ─── Breadcrumb Navigation ─────────────────────────────────────

test.describe('Breadcrumb Navigation', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuthAndOpenEditor(page);
  });

  test('breadcrumb is visible', async ({ page }) => {
    const breadcrumb = page.getByTestId('breadcrumb');
    await expect(breadcrumb).toBeVisible();
  });

  test('breadcrumb shows root diagram title', async ({ page }) => {
    const breadcrumb = page.getByTestId('breadcrumb');
    await expect(breadcrumb).toContainText('Root Diagram');
  });

  test('breadcrumb at root has no separator', async ({ page }) => {
    const breadcrumb = page.getByTestId('breadcrumb');
    const separators = breadcrumb.locator('text=›');
    await expect(separators).toHaveCount(0);
  });
});

// ─── Portal Creation + Navigation ──────────────────────────────

test.describe('Portal and Drill-down', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuthAndOpenEditor(page);
  });

  test('drawing a portal creates a child diagram in the tree', async ({ page }) => {
    // Draw a portal element
    await toolbarButton(page, 'Nested diagram').click();
    const canvas = page.locator('canvas').last();
    const box = (await canvas.boundingBox())!;

    await page.mouse.move(box.x + 200, box.y + 200);
    await page.mouse.down();
    await page.mouse.move(box.x + 350, box.y + 300, { steps: 5 });
    await page.mouse.up();

    // The new child diagram is in the tree (opening it doesn't move the canvas
    // while drawing: it stays as it was until opened)
    const sidebar = page.getByTestId('diagram-tree-sidebar');
    await expect(sidebar).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Alt+1');
    await expect(sidebar).toBeVisible();

    // Root should now have a child (the expand arrow indicates children)
    const rootNode = page.getByTestId('tree-node-root-diagram');
    await expect(rootNode).toBeVisible();

    // There should be more than one tree node now (root + child)
    const treeNodes = sidebar.locator('[data-testid^="tree-node-"]');
    await expect(treeNodes).toHaveCount(2);
  });

  test('no errors after drawing a portal', async ({ page }) => {
    const errors = collectErrors(page);

    await toolbarButton(page, 'Nested diagram').click();
    const canvas = page.locator('canvas').last();
    const box = (await canvas.boundingBox())!;

    await page.mouse.move(box.x + 200, box.y + 200);
    await page.mouse.down();
    await page.mouse.move(box.x + 350, box.y + 300, { steps: 5 });
    await page.mouse.up();

    await page.waitForTimeout(500);
    expect(errors, 'Expected no errors after portal creation').toEqual([]);
  });
});

// ─── Opening a level while the last one is still zooming out ───

interface EditorHook {
  getViewport: () => { zoom: number; scrollX: number; scrollY: number };
  getActiveDiagramId: () => string;
  getActiveElements: () => {
    type: string;
    x: number;
    y: number;
    width: number;
    height: number;
  }[];
}

test('a nested diagram opens while the view is still zooming out of the one just left', async ({
  page,
}) => {
  // Animations take ten times as long once `slow` is on, so the test is
  // surely in the middle of one
  await page.addInitScript(() => {
    const w = window as unknown as { slow?: number };
    const now = performance.now.bind(performance);
    const slowed = (t: number) => (w.slow === undefined ? t : w.slow + (t - w.slow) / 10);
    performance.now = () => slowed(now());
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (fn) => raf((t) => fn(slowed(t)));
  });
  const hook = <T>(read: (h: EditorHook) => T) =>
    page.evaluate<T>(`(${read.toString()})(window.__MAVISDRAW__)` as unknown as string);
  const view = () => hook((h) => h.getViewport());
  const level = () => hook((h) => h.getActiveDiagramId());
  const openPortal = async () => {
    const box = (await page.locator('canvas').last().boundingBox())!;
    const at = await hook((h) => {
      const v = h.getViewport();
      const p = h.getActiveElements().find((e) => e.type === 'portal')!;
      return {
        x: (p.x + p.width / 2) * v.zoom + v.scrollX,
        y: (p.y + p.height / 2) * v.zoom + v.scrollY,
      };
    });
    await page.mouse.dblclick(box.x + at.x, box.y + at.y);
  };
  const goUp = () => page.getByTestId('breadcrumb').getByRole('button').first().click();

  await mockAuthAndOpenEditor(page);
  await page.keyboard.press('o');
  const box = (await page.locator('canvas').last().boundingBox())!;
  await page.mouse.move(box.x + 200, box.y + 200);
  await page.mouse.down();
  await page.mouse.move(box.x + 400, box.y + 320, { steps: 5 });
  await page.mouse.up();
  await page.keyboard.press('Escape');
  const root = await level();
  const resting = await view();
  await openPortal();
  await expect.poll(level).not.toBe(root);
  const nested = await level();

  await page.evaluate(() => {
    (window as unknown as { slow: number }).slow = performance.now();
  });
  await goUp();
  await expect.poll(level).toBe(root);
  expect((await view()).zoom).not.toBeCloseTo(resting.zoom, 2); // on its way
  await openPortal();
  await expect.poll(level, { timeout: 10_000 }).toBe(nested);

  // And what's kept for the level left in passing is where it was heading
  await goUp();
  // (There to stay: it's looked at while the move is only beginning, too)
  let still = 0;
  await expect
    .poll(
      async () => {
        const now = await view();
        still = JSON.stringify(now) === JSON.stringify(resting) ? still + 1 : 0;
        return still;
      },
      { timeout: 10_000, intervals: [100] },
    )
    .toBeGreaterThan(3);
});
