import { test, expect, type Page } from '@playwright/test';
import { mockAuthAndOpenEditor, collectErrors } from './helpers/auth';
import { keepStylePanelOpen } from './helpers/stylePanel';

test.beforeEach(({ page }) => keepStylePanelOpen(page));

interface El {
  id: string;
  type: string;
  stencil?: string;
  icon?: string;
  strokeColor: string;
  text?: string;
  containerId?: string | null;
}

const elements = (page: Page) =>
  page.evaluate(() =>
    (
      window as unknown as { __MAVISDRAW__: { getActiveElements: () => El[] } }
    ).__MAVISDRAW__.getActiveElements(),
  );

async function clickCanvas(page: Page, x: number, y: number) {
  const box = (await page.locator('canvas').last().boundingBox())!;
  await page.mouse.click(box.x + x, box.y + y);
}

test.describe('Shapes and icons for architecture', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuthAndOpenEditor(page);
  });

  test('datastores and queues are tools of their own (B, U)', async ({ page }) => {
    const errors = collectErrors(page);
    await page.keyboard.press('b');
    await clickCanvas(page, 250, 200);
    await page.keyboard.press('u');
    await clickCanvas(page, 500, 200);
    await expect
      .poll(async () => (await elements(page)).map((e) => e.type).sort())
      .toEqual(['cylinder', 'queue']);
    expect(errors).toEqual([]);
  });

  test('the library puts a cloud service on the canvas, with its icon, label and colour', async ({
    page,
  }) => {
    await page.getByTestId('library-button').click();
    const panel = page.getByTestId('library-panel');
    await expect(panel).toBeVisible();
    await panel.getByRole('searchbox', { name: 'Search the library' }).fill('s3');
    await expect(panel.getByTestId('library-item').first()).toHaveAttribute('data-entry', 'aws-s3');
    await panel.getByTestId('library-item').first().click();
    await expect.poll(async () => (await elements(page)).length).toBe(2);
    const all = await elements(page);
    const shape = all.find((e) => e.type !== 'text')!;
    // Drawn as object storage (a bucket says it all: no icon on top)
    expect(shape).toMatchObject({
      type: 'rectangle',
      stencil: 'object-store',
      strokeColor: '#c2410c',
    });
    expect(shape.icon).toBeUndefined();
    expect(all.find((e) => e.containerId === shape.id)?.text).toBe('S3');

    // A provider at a time; Enter adds the first match; Escape closes
    await panel.getByRole('button', { name: 'Kubernetes' }).click();
    const search = panel.getByRole('searchbox', { name: 'Search the library' });
    await search.fill('pod');
    await search.press('Enter');
    await expect
      .poll(async () => (await elements(page)).filter((e) => e.icon === 'box').length)
      .toBe(1);
    await search.fill('postgres');
    await expect(panel.getByTestId('library-item')).toHaveCount(0); // not a Kubernetes thing
    await panel.getByRole('button', { name: 'All' }).click();
    await expect(panel.getByTestId('library-item').first()).toHaveAttribute(
      'data-entry',
      'generic-database',
    );
    await search.press('Escape');
    await expect(panel).toHaveCount(0);
  });

  test('any shape can take an icon from the style panel, and lose it again', async ({ page }) => {
    await page.keyboard.press('r');
    await clickCanvas(page, 300, 250);
    // A grid of the icons themselves, searchable by name
    const picker = page.getByTestId('icon-picker');
    await expect(picker).toHaveAccessibleName('Icon: none');
    await picker.click();
    const grid = page.getByRole('group', { name: 'Choose an icon' });
    await expect(grid.getByRole('button').nth(5)).toBeVisible();
    await grid.getByRole('searchbox', { name: 'Search icons' }).fill('datab');
    await grid.getByRole('button', { name: 'Database' }).click();
    await expect(grid).toHaveCount(0);
    await expect
      .poll(async () => (await elements(page)).find((e) => e.type === 'rectangle')?.icon)
      .toBe('database');
    await expect(picker).toHaveAccessibleName('Icon: Database');
    await picker.click();
    await page.getByRole('button', { name: 'No icon' }).click();
    await expect
      .poll(async () => (await elements(page)).find((e) => e.type === 'rectangle')?.icon)
      .toBe('');
  });

  test('a long label goes below a shape’s icon, the shape growing to hold it; a short one stays put', async ({
    page,
  }) => {
    await page.keyboard.press('r');
    await clickCanvas(page, 300, 250);
    await page.keyboard.type('Payments service gateway');
    await page.keyboard.press('Escape');
    const state = () =>
      page.evaluate(async () => {
        const { useElementsStore } = await import('/src/stores/elementsStore.ts');
        const { boundTextBox } = await import('/src/stores/elementBindings.ts');
        const els = Array.from(useElementsStore.getState().elements.values()).filter(
          (e) => !e.isDeleted,
        );
        const shape = els.find((e) => e.type === 'rectangle')!;
        const label = els.find((e) => e.type === 'text')!;
        return {
          height: shape.height,
          labelTop: label.y,
          boxTop: boundTextBox(shape).y,
          labelBottom: label.y + label.height,
          shapeBottom: shape.y + shape.height,
        };
      });
    const before = await state();
    expect(before.labelTop).toBe(before.boxTop);

    // An icon in its corner: the words go below it, and the box grows to hold them
    await page.getByTestId('icon-picker').click();
    const grid = page.getByRole('group', { name: 'Choose an icon' });
    await grid.getByRole('searchbox', { name: 'Search icons' }).fill('datab');
    await grid.getByRole('button', { name: 'Database' }).click();
    await expect.poll(async () => (await state()).height).toBeGreaterThan(before.height);
    const after = await state();
    expect(after.labelTop).toBeGreaterThan(after.boxTop + 10);
    expect(after.labelBottom).toBeLessThanOrEqual(after.shapeBottom);

    // Renamed to something short: back in the middle, clear of the icon
    const centre = await page.evaluate(async () => {
      const { useElementsStore } = await import('/src/stores/elementsStore.ts');
      const shape = Array.from(useElementsStore.getState().elements.values()).find(
        (e) => e.type === 'rectangle' && !e.isDeleted,
      )!;
      return { x: shape.x + shape.width / 2, y: shape.y + shape.height / 2 };
    });
    await clickCanvas(page, centre.x, centre.y);
    await page.keyboard.press('Enter');
    await page.keyboard.press('Control+a');
    await page.keyboard.type('API');
    await page.keyboard.press('Escape');
    await expect.poll(async () => (await state()).labelTop).toBe((await state()).boxTop);
  });

  test('a library item dragged onto the canvas lands where it’s dropped', async ({ page }) => {
    await page.getByTestId('library-button').click();
    const panel = page.getByTestId('library-panel');
    await panel.getByRole('searchbox', { name: 'Search the library' }).fill('s3');
    const item = panel.getByTestId('library-item').first();
    await expect(item).toHaveAttribute('data-entry', 'aws-s3');
    const canvas = page.locator('canvas').last();
    const b = (await canvas.boundingBox())!;
    await item.dragTo(canvas, { targetPosition: { x: 300, y: 350 } });
    await expect.poll(async () => (await elements(page)).length).toBe(2);
    const shape = (await elements(page)).find((e) => e.type !== 'text')! as unknown as {
      x: number;
      y: number;
      width: number;
      height: number;
    };
    const vp = await page.evaluate(() =>
      (
        window as unknown as {
          __MAVISDRAW__: { getViewport: () => { zoom: number; scrollX: number; scrollY: number } };
        }
      ).__MAVISDRAW__.getViewport(),
    );
    // Centred on the drop point
    const cx = (shape.x + shape.width / 2) * vp.zoom + vp.scrollX;
    const cy = (shape.y + shape.height / 2) * vp.zoom + vp.scrollY;
    expect(Math.abs(cx - 300)).toBeLessThan(30);
    expect(Math.abs(cy - 350)).toBeLessThan(30);
    expect(b.width).toBeGreaterThan(0);
  });
});
