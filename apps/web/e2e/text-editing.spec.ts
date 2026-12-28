import { test, expect, type Page } from '@playwright/test';
import { mockAuthAndOpenEditor } from './helpers/auth';

type El = {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  text?: string;
  containerId?: string | null;
};
type Hooks = { getActiveElements: () => El[]; getSelectedIds: () => string[] };
const state = (page: Page) =>
  page.evaluate(() => {
    const h = (window as unknown as { __MAVISDRAW__: Hooks }).__MAVISDRAW__;
    return { elements: h.getActiveElements(), selected: h.getSelectedIds() };
  });

async function canvasBox(page: Page) {
  return (await page.locator('canvas').nth(1).boundingBox())!;
}

async function drawBox(page: Page, from: [number, number], to: [number, number]) {
  const b = await canvasBox(page);
  await page.keyboard.press('r');
  await page.mouse.move(b.x + from[0], b.y + from[1]);
  await page.mouse.down();
  await page.mouse.move(b.x + to[0], b.y + to[1], { steps: 5 });
  await page.mouse.up();
  await page.keyboard.press('Escape');
  return (await state(page)).elements.find((e) => e.type === 'rectangle')!;
}

const editor = (page: Page) => page.getByRole('textbox', { name: 'Text', exact: true });

test.describe('Editing text', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuthAndOpenEditor(page);
  });

  test('Enter adds a line; Escape finishes; a long label makes its box grow', async ({ page }) => {
    const box = await drawBox(page, [200, 200], [320, 260]);
    const b = await canvasBox(page);
    await page.mouse.dblclick(b.x + 260, b.y + 230);
    await expect(editor(page)).toBeVisible();
    // The editor sits in the middle of the box, as the label is drawn
    const frame = (await editor(page).boundingBox())!;
    expect(Math.abs(frame.y + frame.height / 2 - (b.y + 230))).toBeLessThan(6);

    await page.keyboard.type('Payments');
    await page.keyboard.press('Enter');
    await page.keyboard.type('service that talks to every bank we work with');
    await expect(editor(page)).toBeVisible(); // still editing
    await page.keyboard.press('Escape');
    await expect(editor(page)).toHaveCount(0);

    const { elements, selected } = await state(page);
    const label = elements.find((e) => e.type === 'text')!;
    expect(label.text).toBe('Payments\nservice that talks to every bank we work with');
    const grown = elements.find((e) => e.id === box.id)!;
    expect(grown.height).toBeGreaterThan(box.height);
    // About its centre: the label didn't jump
    expect(grown.y + grown.height / 2).toBeCloseTo(box.y + box.height / 2, 0);
    // The box is what's selected, not its label
    expect(selected).toEqual([box.id]);
  });

  test('double-clicking empty canvas starts text there, and typing goes into it', async ({
    page,
  }) => {
    const b = await canvasBox(page);
    await page.mouse.dblclick(b.x + 400, b.y + 300);
    await expect(editor(page)).toBeVisible();
    // Letters that are also tool shortcuts (r, d, e…) are typed, not tools
    await page.keyboard.type('redo');
    await page.keyboard.press('Escape');
    const text = (await state(page)).elements.find((e) => e.type === 'text')!;
    expect(text.text).toBe('redo');
    expect(text.x).toBeCloseTo(400, -1);
  });

  test('the Text tool on a shape edits its label instead of adding text on top', async ({
    page,
  }) => {
    const box = await drawBox(page, [200, 200], [320, 260]);
    const b = await canvasBox(page);
    await page.keyboard.press('t');
    await page.mouse.click(b.x + 260, b.y + 230);
    await page.keyboard.type('API');
    await page.keyboard.press('Escape');
    const texts = (await state(page)).elements.filter((e) => e.type === 'text');
    expect(texts).toHaveLength(1);
    expect(texts[0].containerId).toBe(box.id);
  });

  test('pasting brings in the words, not another page’s formatting', async ({ page }) => {
    const b = await canvasBox(page);
    await page.mouse.dblclick(b.x + 400, b.y + 300);
    await expect(editor(page)).toBeVisible();
    await editor(page).evaluate((el) => {
      const data = new DataTransfer();
      data.setData('text/html', '<b style="font-size:48px;color:red">Big</b>');
      data.setData('text/plain', 'Big');
      el.dispatchEvent(
        new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
      );
    });
    expect(await editor(page).innerHTML()).not.toContain('<b');
    await page.keyboard.press('Escape');
    expect((await state(page)).elements.find((e) => e.type === 'text')!.text).toBe('Big');
  });

  test('Enter while an input method is composing is left to it', async ({ page }) => {
    const b = await canvasBox(page);
    await page.mouse.dblclick(b.x + 400, b.y + 300);
    await page.keyboard.type('nihon');
    await editor(page).evaluate((el) =>
      el.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Enter',
          isComposing: true,
          bubbles: true,
          cancelable: true,
        }),
      ),
    );
    await expect(editor(page)).toBeVisible();
    // Ctrl/Cmd+Enter finishes too
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Enter' : 'Control+Enter');
    await expect(editor(page)).toHaveCount(0);
  });

  test('a turned box’s label is written, and stays, turned with it', async ({ page }) => {
    await page.keyboard.press('r');
    const area = (await page.locator('canvas').last().boundingBox())!;
    await page.mouse.move(area.x + 300, area.y + 200);
    await page.mouse.down();
    await page.mouse.move(area.x + 500, area.y + 300, { steps: 4 });
    await page.mouse.up();
    // By the handle off its bottom left corner, 45° about its middle
    const [cx, cy] = [area.x + 400, area.y + 250];
    const [dx, dy] = [-120, 70];
    const turn = Math.SQRT1_2;
    await page.keyboard.down('Shift');
    await page.mouse.move(cx + dx, cy + dy);
    await page.mouse.down();
    await page.mouse.move(cx + (dx - dy) * turn, cy + (dx + dy) * turn, { steps: 6 });
    await page.mouse.up();
    await page.keyboard.up('Shift');
    await page.keyboard.type('Checkout');
    const frame = page.getByTestId('text-editor-frame');
    await expect(frame).toHaveCSS('transform', /^matrix\(0\.707/);
    const box = (await frame.boundingBox())!;
    expect(Math.abs(box.x + box.width / 2 - cx)).toBeLessThan(2);
    expect(Math.abs(box.y + box.height / 2 - cy)).toBeLessThan(2);
    await page.keyboard.press('Escape');
    const label = (await state(page)).elements.find((e) => e.type === 'text') as El & {
      angle: number;
    };
    expect(label.text).toBe('Checkout');
    expect(label.angle).toBeCloseTo(Math.PI / 4, 5);
  });

  test('a URL breaks to stay inside its box, and the box can’t be shrunk below its label', async ({
    page,
  }) => {
    const box = await drawBox(page, [200, 200], [320, 260]);
    const b = await canvasBox(page);
    await page.mouse.dblclick(b.x + 260, b.y + 230);
    await expect(editor(page)).toBeVisible();
    await page.keyboard.type('https://api.example.com/v1/authentication/tokens/refresh');
    await page.keyboard.press('Escape');
    await expect(editor(page)).toHaveCount(0);
    // Broken over several lines inside the box, which grew taller to hold them
    let grown = (await state(page)).elements.find((e) => e.id === box.id)!;
    expect(grown.width).toBe(box.width);
    expect(grown.height).toBeGreaterThan(box.height + 20);

    // Its bottom-right handle dragged up past the label: it stops at the label's height
    const tall = grown.height;
    await page.mouse.move(b.x + grown.x + grown.width + 4, b.y + grown.y + grown.height + 4);
    await page.mouse.down();
    await page.mouse.move(b.x + grown.x + grown.width + 4, b.y + grown.y + 10, { steps: 6 });
    await page.mouse.up();
    grown = (await state(page)).elements.find((e) => e.id === box.id)!;
    expect(grown.height).toBeGreaterThan(tall - 2);
  });

  test('rewording a label is written as it’s typed, and undone in one step', async ({ page }) => {
    const box = await drawBox(page, [200, 200], [340, 270]);
    const b = await canvasBox(page);
    await page.mouse.dblclick(b.x + 270, b.y + 235);
    await page.keyboard.type('Payments');
    await page.keyboard.press('Escape');
    const label = async () =>
      (await state(page)).elements.find((e) => e.type === 'text' && e.containerId === box.id)?.text;
    expect(await label()).toBe('Payments');

    // Reworded: the drawing has the words before the editor closes
    await page.keyboard.press('Escape');
    await page.mouse.dblclick(b.x + 270, b.y + 235);
    await expect(editor(page)).toBeVisible();
    await page.keyboard.press('Control+a');
    await page.keyboard.type('Billing');
    await expect.poll(label).toBe('Billing');
    await expect(editor(page)).toBeVisible();
    await page.keyboard.press('Escape');
    expect(await label()).toBe('Billing');
    // One undo puts the old words back
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+z');
    expect(await label()).toBe('Payments');
  });

  test('narrowing a text box from its side wraps it; a diamond grows both ways for a long label', async ({
    page,
  }) => {
    const b = await canvasBox(page);
    // Free text, double-clicked onto empty canvas
    await page.mouse.dblclick(b.x + 200, b.y + 150);
    await expect(editor(page)).toBeVisible();
    await page.keyboard.type('Authentication service handles login');
    await page.keyboard.press('Escape');
    const textEl = async () =>
      (await state(page)).elements.find((e) => e.type === 'text' && !e.containerId) as El & {
        fontSize: number;
      };
    const before = await textEl();
    // Its right side handle, dragged in to half the width
    const right = { x: b.x + before.x + before.width + 4, y: b.y + before.y + before.height / 2 };
    await page.mouse.move(right.x, right.y);
    await page.mouse.down();
    await page.mouse.move(right.x - before.width / 2, right.y, { steps: 6 });
    await page.mouse.up();
    const after = await textEl();
    expect(after.fontSize).toBe(before.fontSize);
    expect(after.width).toBeLessThan(before.width * 0.6);
    expect(after.height).toBeGreaterThan(before.height * 1.5);

    // A diamond with a long label: wider and taller, its proportions kept
    await page.keyboard.press('Escape');
    await page.keyboard.press('d');
    await page.mouse.move(b.x + 200, b.y + 300);
    await page.mouse.down();
    await page.mouse.move(b.x + 340, b.y + 420, { steps: 5 });
    await page.mouse.up();
    await page.keyboard.press('Enter');
    await page.keyboard.type('Is the user signed in to their account?');
    await page.keyboard.press('Escape');
    const diamond = (await state(page)).elements.find((e) => e.type === 'diamond')!;
    expect(diamond.width).toBeGreaterThan(140);
    expect(diamond.width / diamond.height).toBeCloseTo(140 / 120, 1);
  });
});
