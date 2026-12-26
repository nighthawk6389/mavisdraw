import { test, expect, type Page } from '@playwright/test';
import { mockAuthAndOpenEditor } from './helpers/auth';

/** Bold, italic and lists: while writing, and on what's selected. */

type Run = { text: string; bold?: boolean; italic?: boolean };
type El = { id: string; type: string; text?: string; runs?: Run[]; height: number };
const elements = (page: Page) =>
  page.evaluate(() =>
    (
      window as unknown as { __MAVISDRAW__: { getActiveElements: () => El[] } }
    ).__MAVISDRAW__.getActiveElements(),
  );
const label = async (page: Page) => (await elements(page)).find((el) => el.type === 'text');
const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
const editor = (page: Page) => page.getByRole('textbox', { name: 'Text', exact: true });
const bar = (page: Page) => page.getByTestId('text-format-bar');

async function draw(page: Page, key: string, from: [number, number], to: [number, number]) {
  const b = (await page.locator('canvas').last().boundingBox())!;
  await page.keyboard.press(key);
  await page.mouse.move(b.x + from[0], b.y + from[1]);
  await page.mouse.down();
  await page.mouse.move(b.x + to[0], b.y + to[1], { steps: 4 });
  await page.mouse.up();
}

async function finish(page: Page) {
  await page.keyboard.press('Escape');
  await expect(editor(page)).toHaveCount(0);
}

test.describe('writing', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuthAndOpenEditor(page);
    await draw(page, 'r', [300, 250], [560, 400]);
    await page.keyboard.press('Enter');
    await expect(editor(page)).toBeFocused();
  });

  test('words are made bold as they are typed, and other words by their button', async ({
    page,
  }) => {
    await page.keyboard.type('Orders ');
    await page.keyboard.press(`${mod}+b`);
    await expect(bar(page).getByRole('button', { name: 'Bold' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await page.keyboard.type('service');
    await page.keyboard.press(`${mod}+b`);
    await page.keyboard.type(' two');
    // The last word, with the mouse: the text keeps the keyboard
    await page.keyboard.press(`${mod}+Shift+ArrowLeft`);
    await bar(page).getByRole('button', { name: 'Italic' }).click();
    await expect(editor(page)).toBeFocused();
    await finish(page);
    expect(await label(page)).toMatchObject({
      text: 'Orders service two',
      runs: [
        { text: 'Orders ' },
        { text: 'service', bold: true },
        { text: ' ' },
        { text: 'two', italic: true },
      ],
    });

    // Opened again, it's as it was; plain words have nothing kept beside them
    await page.keyboard.press('Enter');
    await expect(editor(page).locator('span[style*="font-weight"]')).toHaveText('service');
    await page.keyboard.press(`${mod}+a`);
    await page.keyboard.type('Plain');
    await finish(page);
    expect((await label(page))!.text).toBe('Plain');
  });

  test('a dash starts a list; Enter goes on with it, Tab nests, an empty item ends it', async ({
    page,
  }) => {
    await page.keyboard.type('- pay');
    await page.keyboard.press('Enter');
    await page.keyboard.type('ship');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await page.keyboard.type('by sea');
    await expect(bar(page).getByRole('button', { name: 'Bulleted list' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter'); // out to the first level…
    await page.keyboard.press('Enter'); // …and out of the list
    await page.keyboard.type('after');
    await finish(page);
    expect((await label(page))!.text).toBe('• pay\n• ship\n   • by sea\nafter');
  });

  test('a numbered list counts by itself, and Backspace at a marker takes it off', async ({
    page,
  }) => {
    await page.keyboard.type('1. one');
    await page.keyboard.press('Enter');
    await page.keyboard.type('two');
    await page.keyboard.press('Enter');
    await page.keyboard.type('three');
    // The second is no item any more
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Home');
    const text = () => editor(page).evaluate((el) => (el as HTMLElement).innerText);
    expect(await text()).toContain('3. three');
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Backspace');
    await finish(page);
    expect((await label(page))!.text).toMatch(/^1\. one\ntwo\n\d\. three$/);
  });

  test('undo and redo while writing cover formats and lists', async ({ page }) => {
    await page.keyboard.type('Orders');
    await page.keyboard.press(`${mod}+Shift+8`);
    await expect(editor(page)).toHaveText('• Orders');
    await page.keyboard.press(`${mod}+z`);
    await expect(editor(page)).toHaveText('Orders');
    await page.keyboard.press(`${mod}+Shift+z`);
    await expect(editor(page)).toHaveText('• Orders');
    await page.keyboard.press(`${mod}+z`);
    await page.keyboard.press(`${mod}+z`);
    await expect(editor(page)).toHaveText('');
    await page.keyboard.type('Again');
    await finish(page);
    expect(await label(page)).toMatchObject({ text: 'Again' });
  });

  test("words pasted from another page don't bring its look; copied here, they keep theirs", async ({
    page,
  }) => {
    await editor(page).evaluate((el) => {
      const data = new DataTransfer();
      data.setData('text/plain', 'Orders\r\nAPI');
      data.setData('text/html', '<h1 style="color:red">Orders</h1><b>API</b>');
      el.dispatchEvent(
        new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
      );
    });
    await expect(editor(page).locator('h1, b')).toHaveCount(0);
    await page.keyboard.press(`${mod}+a`);
    await page.keyboard.press(`${mod}+b`);
    // Copied and pasted at the end, through one clipboard
    await editor(page).evaluate((el) => {
      const data = new DataTransfer();
      const event = (type: string) =>
        new ClipboardEvent(type, { clipboardData: data, bubbles: true, cancelable: true });
      el.dispatchEvent(event('copy'));
      window.getSelection()!.collapseToEnd();
      el.dispatchEvent(event('paste'));
    });
    await finish(page);
    expect(await label(page)).toMatchObject({
      text: 'Orders\nAPIOrders\nAPI',
      runs: [{ text: 'Orders\nAPIOrders\nAPI', bold: true }],
    });
  });

  test('a list with nothing in it is no text', async ({ page }) => {
    await page.keyboard.type('- ');
    await expect(editor(page)).toHaveText('• ');
    await finish(page);
    expect(await label(page)).toBeUndefined();
  });
});

test('a selected shape’s words are formatted without opening them, one undo step each', async ({
  page,
}) => {
  await mockAuthAndOpenEditor(page);
  await draw(page, 'r', [300, 250], [560, 400]);
  await page.keyboard.type('Orders');
  await finish(page);
  await page.keyboard.press(`${mod}+b`);
  expect((await label(page))!.runs).toEqual([{ text: 'Orders', bold: true }]);

  const toolbar = page.getByRole('toolbar', { name: 'Selection' });
  await toolbar.getByRole('button', { name: 'Text format' }).click();
  const popover = page.getByTestId('text-format-popover');
  await expect(popover.getByRole('button', { name: 'Bold' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await popover.getByRole('button', { name: 'Numbered list' }).click();
  expect((await label(page))!.text).toBe('1. Orders');
  await expect(popover.getByRole('button', { name: 'Numbered list' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.keyboard.press(`${mod}+z`);
  expect((await label(page))!.text).toBe('Orders');
  await page.keyboard.press(`${mod}+z`);
  expect((await label(page))!.runs).toBeUndefined();
});

test('list lines are as wide and tall while written as when drawn', async ({ page }) => {
  await mockAuthAndOpenEditor(page);
  await page.keyboard.press('t');
  const b = (await page.locator('canvas').last().boundingBox())!;
  await page.mouse.click(b.x + 400, b.y + 250);
  await expect(editor(page)).toBeFocused();
  await page.keyboard.type('- takes payments\nemits events');
  const written = await editor(page).evaluate((el) =>
    Array.from(el.children, (line) => {
      const style = getComputedStyle(line);
      return {
        height: line.getBoundingClientRect().height,
        indent: parseFloat(style.paddingLeft),
        hang: -parseFloat(style.textIndent),
      };
    }),
  );
  // Its marker at the text's edge, the words after it
  for (const line of written) {
    expect(line.hang).toBeGreaterThan(8);
    expect(line.indent).toBeCloseTo(line.hang, 1);
  }
  await finish(page);
  const tall = written.reduce((sum, line) => sum + line.height, 0);
  expect((await label(page))!.height).toBeCloseTo(tall, 0);
});

test('a sticky note makes its next one with Tab, but nests a list item instead', async ({
  page,
}) => {
  await mockAuthAndOpenEditor(page);
  await draw(page, 'n', [300, 250], [480, 430]);
  await expect(editor(page)).toBeFocused();
  await page.keyboard.type('- one\ntwo');
  await page.keyboard.press('Tab');
  await finish(page);
  expect((await label(page))!.text).toBe('• one\n   • two');
  expect((await elements(page)).filter((el) => el.type === 'rectangle')).toHaveLength(1);
});

test('on a phone, the buttons stay on the screen', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await mockAuthAndOpenEditor(page);
  await draw(page, 'r', [220, 200], [350, 290]);
  await page.keyboard.type('Orders');
  await expect(bar(page)).toBeVisible();
  const inside = async (box: { x: number; width: number }) => {
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(375);
  };
  await inside((await bar(page).boundingBox())!);
  await finish(page);
  await page.getByRole('button', { name: 'Text format' }).click();
  await inside((await page.getByTestId('text-format-popover').boundingBox())!);
});
