import { test, expect, type Page } from '@playwright/test';
import { mockAuthAndOpenEditor } from './helpers/auth';

/** The small toolbar by the selection: the common changes, one click away. */

interface El {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  backgroundColor: string;
  fillStyle: string;
  strokeColor: string;
  strokeWidth: number;
  strokeStyle: string;
  stencil?: string;
  text?: string;
  fontSize?: number;
  textAlign?: string;
  verticalAlign?: string;
  fontFamily?: string;
  routingMode?: string;
  startArrowhead?: string;
  endArrowhead?: string;
  isDeleted: boolean;
}

const elements = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __MAVISDRAW__: { getActiveElements: () => unknown[] } };
    return w.__MAVISDRAW__.getActiveElements() as El[];
  });

const canvas = (page: Page) => page.locator('canvas').last();
const toolbar = (page: Page) => page.getByTestId('selection-toolbar');

async function draw(page: Page, key: string, from: [number, number], to: [number, number]) {
  const b = (await canvas(page).boundingBox())!;
  await page.keyboard.press(key);
  await page.mouse.move(b.x + from[0], b.y + from[1]);
  await page.mouse.down();
  await page.mouse.move(b.x + to[0], b.y + to[1], { steps: 5 });
  await page.mouse.up();
}

test.describe('The toolbar by the selection', () => {
  test.beforeEach(({ page }) => mockAuthAndOpenEditor(page));

  test('sits above what’s selected, clear of it, and moves with it', async ({ page }) => {
    await draw(page, 'r', [500, 300], [660, 380]);
    await expect(toolbar(page)).toBeVisible();
    // The full style panel waits to be asked for
    await expect(page.getByTestId('style-panel')).toHaveCount(0);
    const b = (await canvas(page).boundingBox())!;
    const bar = (await toolbar(page).boundingBox())!;
    expect(bar.y + bar.height).toBeLessThan(b.y + 300);
    expect(Math.abs(bar.x + bar.width / 2 - (b.x + 580))).toBeLessThan(3);

    // Out of the way while dragging, back beside it after
    await page.mouse.move(b.x + 580, b.y + 340);
    await page.mouse.down();
    await page.mouse.move(b.x + 640, b.y + 400, { steps: 5 });
    await expect(toolbar(page)).toHaveCount(0);
    await page.mouse.up();
    await expect(toolbar(page)).toBeVisible();
    await expect
      .poll(async () => Math.round((await toolbar(page).boundingBox())!.x - bar.x))
      .toBeGreaterThan(50);

    await page.keyboard.press('Escape');
    await expect(toolbar(page)).toHaveCount(0);
  });

  test('changes the fill and the line, one undo each', async ({ page }) => {
    await draw(page, 'r', [500, 300], [660, 380]);
    await toolbar(page).getByRole('button', { name: 'Fill colour', exact: true }).click();
    await page.getByRole('button', { name: 'Fill colour: Light green' }).click();
    await toolbar(page).getByRole('button', { name: 'Line colour', exact: true }).click();
    await page.getByRole('button', { name: 'Line colour: Red' }).click();
    let [box] = await elements(page);
    expect(box).toMatchObject({
      backgroundColor: '#b2f2bb',
      fillStyle: 'solid',
      strokeColor: '#e03131',
    });
    // Escape puts the palette away and leaves the selection
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('selection-palette')).toHaveCount(0);
    await expect(toolbar(page)).toBeVisible();

    await page.keyboard.press('Control+z');
    [box] = await elements(page);
    expect(box.strokeColor).not.toBe('#e03131');
    expect(box.backgroundColor).toBe('#b2f2bb');
  });

  test('a connector gets its route there', async ({ page }) => {
    await draw(page, 'a', [400, 300], [700, 420]);
    await toolbar(page).getByRole('combobox', { name: 'Route' }).click();
    await page.getByRole('option', { name: 'Elbow' }).click();
    expect((await elements(page))[0].routingMode).toBe('elbow');
  });

  test('a line’s width and style are with its colour', async ({ page }) => {
    await draw(page, 'r', [500, 300], [660, 380]);
    await toolbar(page).getByRole('button', { name: 'Line colour', exact: true }).click();
    const palette = page.getByTestId('selection-palette');
    await palette.getByRole('button', { name: 'Extra bold' }).click();
    await palette.getByRole('button', { name: 'Dashed line' }).click();
    expect((await elements(page))[0]).toMatchObject({ strokeWidth: 6, strokeStyle: 'dashed' });
    await page.keyboard.press('Control+z');
    expect((await elements(page))[0]).toMatchObject({ strokeWidth: 6, strokeStyle: 'solid' });
  });

  test('switches a shape for another, words and arrows and all', async ({ page }) => {
    await draw(page, 'r', [500, 300], [660, 380]);
    await page.keyboard.type('Orders');
    await page.keyboard.press('Escape');
    await toolbar(page).getByRole('button', { name: 'Change shape' }).click();
    const shapes = page.getByTestId('selection-shape');
    await shapes.getByPlaceholder(/^Search/).fill('hexa');
    await shapes.getByRole('button', { name: 'Hexagon' }).click();
    await expect(shapes).toHaveCount(0);
    let all = await elements(page);
    expect(all.find((e) => e.type !== 'text')).toMatchObject({ stencil: 'hexagon', width: 160 });
    expect(all.find((e) => e.type === 'text')!.text).toBe('Orders');

    await page.keyboard.press('Control+z');
    all = await elements(page);
    expect(all.find((e) => e.type !== 'text')!.stencil ?? null).toBeNull();
  });

  test('an arrow’s ends: any head, on either end, and swapped', async ({ page }) => {
    await draw(page, 'a', [400, 300], [700, 420]);
    await toolbar(page).getByRole('button', { name: 'Arrowheads' }).click();
    const heads = page.getByTestId('selection-heads');
    await heads.getByRole('button', { name: 'Start arrowhead: Outlined diamond' }).click();
    await heads.getByRole('button', { name: 'End arrowhead: Zero or many' }).click();
    expect((await elements(page))[0]).toMatchObject({
      startArrowhead: 'diamond-outline',
      endArrowhead: 'zero-or-many',
    });
    await heads.getByRole('button', { name: 'Swap ends' }).click();
    expect((await elements(page))[0]).toMatchObject({
      startArrowhead: 'zero-or-many',
      endArrowhead: 'diamond-outline',
    });
    await page.keyboard.press('Control+z');
    expect((await elements(page))[0].startArrowhead).toBe('diamond-outline');
  });

  test('words: any size, their place, colour and font', async ({ page }) => {
    await draw(page, 'r', [500, 300], [760, 440]);
    await page.keyboard.type('Orders');
    await page.keyboard.press('Escape');
    const label = async () => (await elements(page)).find((e) => e.type === 'text')!;
    const box = async () => (await elements(page)).find((e) => e.type !== 'text')!;
    const ink = (await box()).strokeColor;

    await toolbar(page).getByRole('button', { name: 'Text size' }).click();
    const size = page.getByRole('textbox', { name: 'Text size in pixels' });
    await size.fill('33');
    await size.press('Enter');
    expect((await label()).fontSize).toBe(33);
    await page
      .getByTestId('selection-size')
      .getByRole('button', { name: /^Small/ })
      .click();
    expect((await label()).fontSize).toBe(14);

    await toolbar(page).getByRole('button', { name: 'Text format' }).click();
    const text = page.getByTestId('text-format-popover');
    await text.getByRole('button', { name: 'Align text right' }).click();
    await text.getByRole('button', { name: 'Text at the top' }).click();
    await text.getByRole('button', { name: 'Text colour: Red' }).click();
    await text.getByRole('combobox', { name: 'Font' }).click();
    await page.getByRole('option', { name: 'Monospace' }).click();
    expect(await label()).toMatchObject({
      textAlign: 'right',
      verticalAlign: 'top',
      strokeColor: '#e03131',
      fontFamily: 'monospace',
    });
    // The words, not the box around them, and not the next one drawn
    expect((await box()).strokeColor).toBe(ink);
  });

  test('lines several up', async ({ page }) => {
    await draw(page, 'r', [400, 300], [500, 360]);
    await draw(page, 'r', [560, 420], [660, 480]);
    await page.keyboard.press('Control+a');
    await toolbar(page).getByRole('button', { name: 'Arrange' }).click();
    const arrange = page.getByTestId('selection-arrange');
    await expect(arrange.getByRole('button', { name: /^Equal gaps/ })).toHaveCount(0);
    await arrange.getByRole('button', { name: /^Align left/ }).click();
    const [a, b] = await elements(page);
    expect(a.x).toBe(b.x);
  });

  test('its menus open where there’s room, and leave the shape in sight', async ({ page }) => {
    // Up by the tools, against the top
    await draw(page, 'r', [120, 110], [280, 200]);
    await toolbar(page).getByRole('button', { name: 'Line colour', exact: true }).click();
    const tools = (await page.getByRole('toolbar', { name: 'Tools' }).boundingBox())!;
    const bar = (await toolbar(page).boundingBox())!;
    expect(bar.x).toBeGreaterThan(tools.x + tools.width);
    const b = (await canvas(page).boundingBox())!;
    const palette = page.getByTestId('selection-palette');
    await expect.poll(async () => (await palette.boundingBox())!.x).toBeGreaterThan(b.x + 280);
    const open = (await palette.boundingBox())!;
    expect(open.y).toBeGreaterThan(bar.y + bar.height);
    expect(open.y + open.height).toBeLessThan(b.y + b.height);
  });

  test('opens the style panel, and it stays open next time', async ({ page }) => {
    await draw(page, 'r', [500, 300], [660, 380]);
    await toolbar(page).getByRole('button', { name: 'All styles' }).click();
    await expect(page.getByTestId('style-panel')).toBeVisible();
    await page.reload();
    await draw(page, 'r', [500, 300], [660, 380]);
    await expect(page.getByTestId('style-panel')).toBeVisible();
    await page.getByRole('button', { name: 'Close style panel' }).click();
    await expect(page.getByTestId('style-panel')).toHaveCount(0);
    await expect(toolbar(page)).toBeVisible();
  });

  test('has the rest in a menu, and deletes', async ({ page }) => {
    await draw(page, 'r', [500, 300], [660, 380]);
    await toolbar(page).getByRole('button', { name: 'More actions' }).click();
    await page.getByRole('menuitem', { name: /^Lock/ }).click();
    // Locked: all there is to do is unlock it
    await expect(toolbar(page).getByRole('button', { name: 'Fill colour' })).toHaveCount(0);
    await toolbar(page).getByRole('button', { name: 'Unlock' }).click();
    await toolbar(page).getByRole('button', { name: 'Delete' }).click();
    expect((await elements(page)).filter((e) => !e.isDeleted)).toHaveLength(0);
    await expect(toolbar(page)).toHaveCount(0);
  });

  test('stays beside the component’s panel, which comes after it', async ({ page }) => {
    // A small laptop, and a shape near the right
    await page.setViewportSize({ width: 1280, height: 720 });
    await draw(page, 'r', [900, 160], [1140, 230]);
    await page.keyboard.type('Payments');
    await page.keyboard.press('Escape');
    const panel = page.getByTestId('component-panel');
    const b = (await canvas(page).boundingBox())!;
    await page.mouse.click(b.x + 400, b.y + 500);
    await expect(panel).toHaveCount(0);
    await page.mouse.click(b.x + 920, b.y + 170);
    await expect(panel).toBeVisible();
    await expect
      .poll(async () => {
        const [bar, beside] = [(await toolbar(page).boundingBox())!, (await panel.boundingBox())!];
        // (Level with it, so one has to give way)
        expect(bar.y).toBeLessThan(beside.y + beside.height);
        return bar.x + bar.width <= beside.x;
      })
      .toBe(true);
  });

  test('a new shape’s details wait until it’s clicked, and make way for the next one', async ({
    page,
  }) => {
    const panel = page.getByTestId('component-panel');
    await draw(page, 'r', [400, 160], [560, 230]);
    await page.keyboard.type('Payments');
    await page.keyboard.press('Escape');
    // (Long enough for the words to reach the drawing, and the panel to come)
    await page.waitForTimeout(700);
    await expect(panel).toHaveCount(0);
    const b = (await canvas(page).boundingBox())!;
    await page.mouse.click(b.x + 420, b.y + 170);
    await expect(panel).toBeVisible();
    // A drawing tool in hand: the canvas is clear, up to its right edge
    await page.keyboard.press('n');
    await expect(panel).toHaveCount(0);
    await page.keyboard.press('v');
    await expect(panel).toBeVisible();
  });

  test('leaves the shapes a short arrow joins in sight', async ({ page }) => {
    await draw(page, 'r', [400, 300], [540, 400]);
    await draw(page, 'r', [620, 300], [760, 400]);
    await draw(page, 'a', [540, 350], [620, 350]);
    await expect
      .poll(async () => (await elements(page)).filter((e) => e.type === 'arrow').length)
      .toBe(1);
    await expect(toolbar(page).getByRole('button', { name: 'Arrowheads' })).toBeVisible();
    const b = (await canvas(page).boundingBox())!;
    const bar = (await toolbar(page).boundingBox())!;
    expect(bar.y + bar.height <= b.y + 300 || bar.y >= b.y + 400).toBe(true);
  });

  test('fits on a phone', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await draw(page, 'r', [200, 560], [320, 620]);
    await expect(toolbar(page)).toBeVisible();
    const bar = (await toolbar(page).boundingBox())!;
    // Above the tools, not under them
    const tools = (await page.getByTestId('toolbar').boundingBox())!;
    expect(bar.y + bar.height).toBeLessThanOrEqual(tools.y);
    expect(bar.x).toBeGreaterThanOrEqual(0);
    expect(bar.x + bar.width).toBeLessThanOrEqual(390);
    // So does what opens from it
    await toolbar(page).getByRole('button', { name: 'Change shape' }).click();
    const shapes = (await page.getByTestId('selection-shape').boundingBox())!;
    expect(shapes.x).toBeGreaterThanOrEqual(0);
    expect(shapes.x + shapes.width).toBeLessThanOrEqual(390);
  });
});
