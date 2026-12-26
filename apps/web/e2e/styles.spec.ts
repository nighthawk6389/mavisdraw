import { test, expect, type Page } from '@playwright/test';
import { mockAuthAndOpenEditor } from './helpers/auth';
import { keepStylePanelOpen } from './helpers/stylePanel';

type El = {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  groupIds: string[];
  strokeColor: string;
  backgroundColor: string;
  fillStyle: string;
  strokeWidth: number;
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
async function drawBox(page: Page, x: number, y: number, w = 120, h = 60) {
  await page.keyboard.press('r');
  const b = await canvasBox(page);
  await page.mouse.move(b.x + x, b.y + y);
  await page.mouse.down();
  await page.mouse.move(b.x + x + w, b.y + y + h, { steps: 4 });
  await page.mouse.up();
}

test.describe('Styles', () => {
  test.beforeEach(async ({ page }) => {
    await keepStylePanelOpen(page);
    await mockAuthAndOpenEditor(page);
  });

  test('a background colour fills a shape that had none', async ({ page }) => {
    await drawBox(page, 200, 200);
    const [box] = await shapes(page);
    expect(box.backgroundColor).toBe('transparent');
    const style = page.getByTestId('style-panel');
    await style.getByRole('button', { name: 'Background colour: Light blue' }).click();
    const [filled] = await shapes(page);
    expect(filled.backgroundColor).toBe('#a5d8ff');
    expect(filled.fillStyle).not.toBe('none');
  });

  test('the next shape gets the last style picked, and the panel can set it before drawing', async ({
    page,
  }) => {
    await drawBox(page, 100, 100);
    const style = page.getByTestId('style-panel');
    await style.getByRole('button', { name: 'Stroke colour: Red' }).click();
    await page.keyboard.press('Escape');

    // Nothing selected, rectangle tool on: the panel styles the next one
    await page.keyboard.press('r');
    await expect(page.getByTestId('next-shape-style')).toHaveText(
      'For the next rectangle you draw',
    );
    await style.getByRole('button', { name: 'Background colour: Light green' }).click();
    // Picking doesn't drop the tool
    await drawBox(page, 400, 100);
    const all = await shapes(page);
    expect(all).toHaveLength(2);
    expect(all[1]).toMatchObject({ strokeColor: '#e03131', backgroundColor: '#b2f2bb' });
    // ...and the first box kept its own look
    expect(all[0].backgroundColor).toBe('transparent');
  });

  test('Alt+A lines shapes up on the left; a whole group moves as one', async ({ page }) => {
    await drawBox(page, 100, 100);
    await drawBox(page, 300, 200);
    await page.keyboard.press(`${mod}+a`);
    await page.keyboard.press(`${mod}+g`);
    await page.keyboard.press('Escape');
    await drawBox(page, 400, 350);

    const before = await shapes(page);
    await page.keyboard.press(`${mod}+a`);
    await page.keyboard.press('Alt+KeyD');
    const after = await shapes(page);
    // The group kept its layout (both moved the same distance)
    expect(after[1].x - after[0].x).toBeCloseTo(before[1].x - before[0].x);
    expect(after[0].y).toBe(before[0].y);
    // Right edges: the group's (its second box) and the lone box line up
    expect(after[1].x + after[1].width).toBeCloseTo(after[2].x + after[2].width);

    await page.keyboard.press('Alt+KeyA');
    const left = await shapes(page);
    expect(left[0].x).toBeCloseTo(left[2].x);
    expect(left[1].x - left[0].x).toBeCloseTo(before[1].x - before[0].x);

    // One undo puts it back as it was after the first alignment
    await page.keyboard.press(`${mod}+z`);
    expect((await shapes(page))[2].x).toBeCloseTo(after[2].x);
  });

  test('the Arrange buttons are at the top of the panel for several shapes', async ({ page }) => {
    await drawBox(page, 100, 100);
    await drawBox(page, 300, 250);
    await page.keyboard.press(`${mod}+a`);
    const style = page.getByTestId('style-panel');
    const arrange = style.getByRole('group', { name: 'Arrange' });
    await expect(arrange).toBeVisible();
    await arrange.getByRole('button', { name: /Align top/ }).click();
    const [a, b] = await shapes(page);
    expect(a.y).toBe(b.y);
  });

  test('arrow routing and heads picked before drawing show, and the next arrow gets them', async ({
    page,
  }) => {
    await page.keyboard.press('a');
    const style = page.getByTestId('style-panel');
    await expect(style.getByTestId('next-shape-style')).toBeVisible();
    // What a new arrow gets, as it is: straight, with an arrowhead at its end
    await expect(style.getByRole('button', { name: 'Straight' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const endTriangle = style.getByRole('button', { name: 'End arrowhead: Triangle' });
    await expect(style.getByRole('button', { name: 'End arrowhead: Arrow' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await style.getByRole('button', { name: 'Elbow' }).click();
    await endTriangle.click();
    await expect(style.getByRole('button', { name: 'Elbow' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(endTriangle).toHaveAttribute('aria-pressed', 'true');

    const b = await canvasBox(page);
    await page.mouse.move(b.x + 200, b.y + 300);
    await page.mouse.down();
    await page.mouse.move(b.x + 500, b.y + 400, { steps: 6 });
    await page.mouse.up();
    const drawn = (await hooks(page, (h) =>
      h.getActiveElements().find((e) => e.type === 'arrow'),
    )) as unknown as { routingMode: string; endArrowhead: string };
    expect(drawn.routingMode).toBe('elbow');
    expect(drawn.endArrowhead).toBe('triangle');
  });

  test('shapes that differ show as mixed, not as a default neither has', async ({ page }) => {
    const style = page.getByTestId('style-panel');
    await drawBox(page, 200, 200);
    await style.getByRole('button', { name: 'Stroke colour: Red' }).click();
    await style.getByRole('button', { name: 'Extra bold' }).click();
    await drawBox(page, 400, 200);
    await style.getByRole('button', { name: 'Stroke colour: Blue' }).click();
    await style.getByRole('button', { name: 'Thin' }).click();
    await page.keyboard.press(`${mod}+a`);
    for (const name of [
      'Stroke colour: Black',
      'Stroke colour: Red',
      'Stroke colour: Blue',
      'Normal',
      'Thin',
      'Extra bold',
    ]) {
      await expect(style.getByRole('button', { name, exact: true })).toHaveAttribute(
        'aria-pressed',
        'false',
      );
    }
    await expect(style.getByRole('textbox', { name: 'Stroke colour (hex)' })).toHaveAttribute(
      'placeholder',
      'Mixed',
    );
  });

  test('the hex and size fields apply on Enter, only what makes sense, and hand back the keyboard', async ({
    page,
  }) => {
    await drawBox(page, 200, 200);
    await page.keyboard.press('Enter');
    await page.keyboard.type('Label');
    await page.keyboard.press('Escape');
    const style = page.getByTestId('style-panel');
    const hex = style.getByRole('textbox', { name: 'Stroke colour (hex)' });
    const stroke = async () => (await shapes(page))[0].strokeColor;
    const before = await stroke();

    // Typing doesn't apply anything yet; nonsense goes back to what it was
    await hex.fill('banana');
    expect(await stroke()).toBe(before);
    await hex.press('Enter');
    expect(await stroke()).toBe(before);
    await expect(hex).toHaveValue(before);
    // A colour does, and the keyboard goes back to the canvas
    await hex.fill('e03131');
    await hex.press('Enter');
    expect(await stroke()).toBe('#e03131');
    expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe('INPUT');

    // A size applies whole and within bounds, on Enter
    const size = style.getByRole('textbox', { name: 'Font size' });
    const labelSize = () =>
      hooks(
        page,
        (h) =>
          (h.getActiveElements().find((e) => e.type === 'text') as unknown as { fontSize: number })
            .fontSize,
      );
    const was = await labelSize();
    await size.fill('3');
    expect(await labelSize()).toBe(was);
    await size.press('Enter');
    expect(await labelSize()).toBe(8);
    await size.fill('32');
    await size.press('Escape');
    expect(await labelSize()).toBe(8);
    // Ctrl+Z goes to the drawing, not the field
    await page.keyboard.press(`${mod}+z`);
    expect(await labelSize()).toBe(was);
  });

  test('a shape’s label can have its own colour', async ({ page }) => {
    await drawBox(page, 200, 200);
    await page.keyboard.press('Enter');
    await page.keyboard.type('Payments');
    await page.keyboard.press('Escape');
    const style = page.getByTestId('style-panel');
    await style.getByRole('button', { name: 'Background colour: Light blue' }).click();
    await style.getByRole('button', { name: 'Text colour: Blue' }).click();
    const els = (await hooks(page, (h) => h.getActiveElements())) as El[];
    const label = els.find((e) => e.type === 'text')!;
    const box = els.find((e) => e.type === 'rectangle')!;
    expect(label.strokeColor).toBe('#1971c2');
    // The shape's outline is its own
    expect(box.strokeColor).toBe('#1e1e1e');
    await expect(style.getByRole('button', { name: 'Text colour: Blue' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    // ...and the next shape's outline isn't changed by it
    await page.keyboard.press('Escape');
    await drawBox(page, 400, 200);
    const next = ((await shapes(page)) as El[]).find((e) => e.x > 350)!;
    expect(next.strokeColor).toBe('#1e1e1e');
  });

  test('Hachure and Cross draw lines across a shape in the clean look, not a solid fill', async ({
    page,
  }) => {
    await drawBox(page, 200, 200, 160, 100);
    const style = page.getByTestId('style-panel');
    await style.getByRole('button', { name: 'Background colour: Light blue' }).click();
    // The colours across the middle of the box, as drawn
    const colours = () =>
      page.evaluate(() => {
        const canvas = document.querySelectorAll('canvas')[0] as HTMLCanvasElement;
        const ctx = canvas.getContext('2d')!;
        const box = canvas.getBoundingClientRect();
        const scale = canvas.width / box.width;
        const row = ctx.getImageData(
          Math.round(230 * scale),
          Math.round(250 * scale),
          Math.round(100 * scale),
          1,
        ).data;
        const seen = new Set<string>();
        for (let i = 0; i < row.length; i += 4) {
          // Blue-ish (the fill) or not (the canvas between the lines)
          seen.add(row[i] < 200 && row[i + 2] > 200 ? 'fill' : 'paper');
        }
        return Array.from(seen).sort();
      });
    await expect.poll(colours).toEqual(['fill']);
    await style.getByRole('button', { name: 'Hachure' }).click();
    await expect.poll(colours).toEqual(['fill', 'paper']);
    await style.getByRole('button', { name: 'Cross' }).click();
    await expect.poll(colours).toEqual(['fill', 'paper']);
  });

  test('a box can be drawn as an ellipse, a diamond or a triangle, keeping its label and links; and rounded', async ({
    page,
  }) => {
    await drawBox(page, 200, 200, 140, 70);
    await page.keyboard.type('Is the user signed in?');
    await page.keyboard.press('Escape');
    await drawBox(page, 500, 200, 140, 70);
    // A connector from the first to the second
    const b = await canvasBox(page);
    await page.keyboard.press('a');
    await page.mouse.move(b.x + 270, b.y + 235);
    await page.mouse.down();
    await page.mouse.move(b.x + 570, b.y + 235, { steps: 6 });
    await page.mouse.up();
    await page.keyboard.press('Escape');
    // The first box, selected
    await page.mouse.click(b.x + 205, b.y + 205);
    const style = page.getByTestId('style-panel');

    // Rounded corners, then square again
    await style.getByRole('button', { name: 'Rounded' }).click();
    const first = async () =>
      (
        (await hooks(page, (h) => h.getActiveElements())) as unknown as Array<
          El & { roundness?: number; type: string }
        >
      ).find((e) => e.type !== 'text' && e.type !== 'arrow' && e.x < 400)!;
    expect((await first()).roundness).toBeGreaterThan(0);
    await expect(style.getByRole('button', { name: 'Rounded' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    // Drawn as a diamond: still labelled and connected, tall enough for its label
    await page.getByTestId('pattern-picker').click();
    const tiles = page.getByRole('group', { name: 'Shapes' });
    await tiles.getByRole('button', { name: 'Diamond', exact: true }).click();
    const diamond = await first();
    expect(diamond.type).toBe('diamond');
    expect(diamond.height).toBeGreaterThan(70);
    const els = (await hooks(page, (h) => h.getActiveElements())) as unknown as Array<{
      type: string;
      text?: string;
      containerId?: string;
      startBinding?: { elementId: string } | null;
    }>;
    expect(els.find((e) => e.type === 'text')?.containerId).toBe(diamond.id);
    expect(els.find((e) => e.type === 'arrow')?.startBinding?.elementId).toBe(diamond.id);
    await expect(page.getByTestId('pattern-picker')).toHaveAccessibleName('Drawn as: Diamond');

    // ...and a triangle
    await page.getByTestId('pattern-picker').click();
    await tiles.getByRole('button', { name: 'Triangle', exact: true }).click();
    expect((await first()).type).toBe('triangle');

    // Flipped top to bottom it points down (a half turn); again, up
    await page.keyboard.press('Shift+V');
    expect(((await first()) as { angle?: number }).angle).toBeCloseTo(Math.PI);
    await page.keyboard.press('Shift+V');
    expect(((await first()) as { angle?: number }).angle ?? 0).toBeCloseTo(0);
  });

  test('a locked shape keeps its look and its words until it’s unlocked', async ({ page }) => {
    await drawBox(page, 200, 200);
    await page.keyboard.type('Payments');
    await page.keyboard.press('Escape');
    await page.keyboard.press(`${mod}+Shift+l`);
    const style = page.getByTestId('style-panel');
    await expect(style.getByTestId('locked-note')).toBeVisible();
    await expect(style.getByRole('button', { name: 'Stroke colour: Red' })).toHaveCount(0);
    // Typing, Enter and a double-click don't edit its label
    await page.keyboard.type('xyz');
    await page.keyboard.press('Enter');
    const b = await canvasBox(page);
    await page.mouse.dblclick(b.x + 260, b.y + 230);
    await expect(page.getByRole('textbox', { name: 'Text', exact: true })).toHaveCount(0);
    const label = async () =>
      (
        (await hooks(page, (h) => h.getActiveElements())) as unknown as Array<{
          type: string;
          text?: string;
        }>
      ).find((e) => e.type === 'text')?.text;
    expect(await label()).toBe('Payments');
    // Unlocked from the panel: styles again
    await style.getByRole('button', { name: 'Unlock' }).click();
    await style.getByRole('button', { name: 'Stroke colour: Red' }).click();
    expect(((await shapes(page)) as El[])[0].strokeColor).toBe('#e03131');
  });
});
