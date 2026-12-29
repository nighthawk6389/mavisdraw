import { readFile } from 'node:fs/promises';
import { test, expect, type Page } from '@playwright/test';
import { mockAuthAndOpenEditor } from './helpers/auth';
import { choose } from './helpers/select';

/** Bold, italic and lists: while writing, and on what's selected. */

type Run = {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  color?: string;
  highlight?: string;
  link?: string;
};
type El = {
  id: string;
  type: string;
  text?: string;
  runs?: Run[];
  x: number;
  y: number;
  width: number;
  height: number;
  strokeColor: string;
  fontFamily?: string;
  fontSize?: number;
  autoResize?: boolean;
};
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

  /** Paste as another app would, with its words and its page's HTML on the clipboard. */
  const paste = (page: Page, text: string, html?: string) =>
    editor(page).evaluate(
      (el, [words, markup]) => {
        const data = new DataTransfer();
        data.setData('text/plain', words!);
        if (markup) data.setData('text/html', markup);
        el.dispatchEvent(
          new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
        );
      },
      [text, html],
    );

  test('words pasted from a page bring their bold, lists and links, not its colours', async ({
    page,
  }) => {
    await paste(
      page,
      'Plan\n\npay now\nship\ndocs',
      '<h2 style="color:red">Plan</h2><ul><li>pay <b>now</b></li><li><s>ship</s></li></ul><p><a href="https://acme.com/docs">docs</a></p>',
    );
    await expect(editor(page).locator('h2, b, a, ul')).toHaveCount(0);
    await finish(page);
    expect(await label(page)).toMatchObject({
      text: 'Plan\n• pay now\n• ship\ndocs',
      runs: [
        { text: 'Plan', bold: true },
        { text: '\n• pay ' },
        { text: 'now', bold: true },
        { text: '\n• ' },
        { text: 'ship', strike: true },
        { text: '\n' },
        { text: 'docs', link: 'https://acme.com/docs' },
      ],
    });
  });

  test('words copied here keep their look, and take it to other apps', async ({ page }) => {
    // Plain words with a page's own styles about them stay exactly as they were
    await paste(page, 'Orders\r\n  API', '<div style="color:red">Orders</div><div>API</div>');
    await expect(editor(page)).toHaveText('Orders  API');
    await page.keyboard.press(`${mod}+a`);
    await page.keyboard.press(`${mod}+b`);
    // Copied and pasted at the end, through one clipboard
    const html = await editor(page).evaluate((el) => {
      const data = new DataTransfer();
      const event = (type: string) =>
        new ClipboardEvent(type, { clipboardData: data, bubbles: true, cancelable: true });
      el.dispatchEvent(event('copy'));
      window.getSelection()!.collapseToEnd();
      el.dispatchEvent(event('paste'));
      return data.getData('text/html');
    });
    expect(html).toBe('<b>Orders<br>&nbsp;&nbsp;API</b>');
    await finish(page);
    expect(await label(page)).toMatchObject({
      text: 'Orders\n  APIOrders\n  API',
      runs: [{ text: 'Orders\n  APIOrders\n  API', bold: true }],
    });
  });

  test('strikethrough and code, by their keys; the next word is plain again', async ({ page }) => {
    await page.keyboard.press(`${mod}+Shift+x`);
    await page.keyboard.type('old');
    await page.keyboard.press(`${mod}+Shift+x`);
    await page.keyboard.type(' ');
    await page.keyboard.press(`${mod}+e`);
    await expect(bar(page).getByRole('button', { name: 'Code' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await page.keyboard.type('order_id');
    await page.keyboard.press(`${mod}+e`);
    await page.keyboard.type(' end');
    await finish(page);
    expect((await label(page))!.runs).toEqual([
      { text: 'old', strike: true },
      { text: ' ' },
      { text: 'order_id', code: true },
      { text: ' end' },
    ]);
  });

  test('words are given a link, which opens from the canvas', async ({ page, context }) => {
    await context.route('https://acme.com/**', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<title>Runbook</title>' }),
    );
    await page.keyboard.type('See the runbook');
    // The word at the caret
    await page.keyboard.press(`${mod}+k`);
    const box = bar(page).getByRole('combobox', { name: 'Link' });
    await expect(box).toBeFocused();
    await box.fill('acme.com/runbook');
    await page.keyboard.press('Enter');
    await expect(editor(page)).toBeFocused();
    // What's typed next isn't part of it
    await page.keyboard.type(' first');
    await finish(page);
    expect((await label(page))!.runs).toEqual([
      { text: 'See the ' },
      { text: 'runbook', link: 'https://acme.com/runbook' },
      { text: ' first' },
    ]);

    // Pointed at, the words say where they go; pressing them still picks up the shape
    const words = page.getByTestId('word-link');
    await expect(words).toHaveAttribute('aria-label', 'runbook: open acme.com/runbook');
    const at = (await words.boundingBox())!;
    const pill = page.getByTestId('word-link-pill');
    await expect(pill).toHaveCount(0);
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
    await expect(pill).toHaveText('acme.com/runbook');
    const opened = context.waitForEvent('page');
    await pill.click();
    await expect(await opened).toHaveURL('https://acme.com/runbook');

    // Taken off again, from anywhere in it
    await page.mouse.dblclick(at.x + at.width / 2, at.y + at.height / 2);
    await expect(editor(page)).toBeFocused();
    await page.keyboard.press('End');
    for (let i = 0; i < 9; i++) await page.keyboard.press('ArrowLeft');
    await bar(page).getByRole('button', { name: 'Link', exact: true }).click();
    await bar(page).getByRole('button', { name: 'Remove link' }).click();
    await finish(page);
    expect((await label(page))!.runs).toBeUndefined();
  });

  test('an address pasted on words links them, and one left in the box is kept', async ({
    page,
  }) => {
    await page.keyboard.type('docs status');
    await page.keyboard.press(`${mod}+Shift+ArrowLeft`);
    await paste(page, 'https://status.acme.com');
    await page.keyboard.press('Home');
    await bar(page).getByRole('button', { name: 'Link', exact: true }).click();
    await bar(page).getByRole('combobox', { name: 'Link' }).fill('https://acme.com/docs');
    // Done by pressing the canvas
    await page
      .locator('canvas')
      .last()
      .click({ position: { x: 200, y: 150 } });
    await expect(editor(page)).toHaveCount(0);
    expect((await label(page))!.runs).toEqual([
      { text: 'docs', link: 'https://acme.com/docs' },
      { text: ' ' },
      { text: 'status', link: 'https://status.acme.com/' },
    ]);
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

test('a page’s words pasted on the canvas come with their look', async ({ page }) => {
  await mockAuthAndOpenEditor(page);
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData('text/plain', 'Plan\npay');
    data.setData('text/html', '<b>Plan</b><ul><li>pay</li></ul>');
    document.body.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
    );
  });
  expect(await label(page)).toMatchObject({
    text: 'Plan\n• pay',
    runs: [{ text: 'Plan', bold: true }, { text: '\n• pay' }],
  });
});

test('a map in Markdown brings its names’ and labels’ formats, and is written with them', async ({
  page,
}) => {
  await mockAuthAndOpenEditor(page);
  const MAP = `### Elements

- [rectangle] "**Orders** API<br>*(Java 21)*"
  - text: • takes [payments](https://acme.com/pay)
- [cylinder] "\`orders\` DB"
- [portal] "Billing"

### Connections

- "Orders API (Java 21)" -->[**SQL**, \`read-only\`] "orders DB"
`;
  await page.locator('canvas').last().hover();
  await page.evaluate((text) => {
    const data = new DataTransfer();
    data.setData('text/plain', text);
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }));
  }, MAP);
  await expect(page.getByTestId('toast')).toContainText('Imported 3 shapes');
  const words = async (text: string) =>
    (await elements(page)).find((el) => el.type === 'text' && el.text === text)?.runs;
  expect(await words('Orders API\n(Java 21)\n• takes payments')).toEqual([
    { text: 'Orders', bold: true },
    { text: ' API\n' },
    { text: '(Java 21)', italic: true },
    { text: '\n• takes ' },
    { text: 'payments', link: 'https://acme.com/pay' },
  ]);
  expect(await words('SQL, read-only')).toEqual([
    { text: 'SQL', bold: true },
    { text: ', ' },
    { text: 'read-only', code: true },
  ]);

  await page.keyboard.press('Escape');
  await page.keyboard.press(`${mod}+Shift+E`);
  const dialog = page.getByRole('dialog');
  await choose(page.getByTestId('export-format'), 'LLM-Readable Text (.md)');
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: /^Export/ }).click();
  const written = await readFile(await (await download).path(), 'utf8');
  for (const line of MAP.split('\n').filter((l) => l.trim().startsWith('- '))) {
    expect(written).toContain(line.replace(/^(- \[portal\].*)$/, '- [portal] "Billing"'));
  }

  // What's in the system wasn't written: it opens, and there's nothing there yet
  await page.keyboard.press('Escape');
  const portal = (await elements(page)).find((el) => el.type === 'portal')!;
  const at = await page.evaluate(() =>
    (
      window as unknown as {
        __MAVISDRAW__: { getViewport: () => { scrollX: number; scrollY: number; zoom: number } };
      }
    ).__MAVISDRAW__.getViewport(),
  );
  const canvas = (await page.locator('canvas').last().boundingBox())!;
  await page.mouse.dblclick(
    canvas.x + (portal.x + portal.width / 2) * at.zoom + at.scrollX,
    canvas.y + (portal.y + portal.height / 2) * at.zoom + at.scrollY,
  );
  await expect.poll(async () => (await elements(page)).length).toBe(0);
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

test.describe('colours, marker pens and fonts', () => {
  test.beforeEach(({ page }) => mockAuthAndOpenEditor(page));

  test('some of the words, while writing them', async ({ page }) => {
    await draw(page, 'r', [300, 250], [560, 400]);
    await page.keyboard.press('Enter');
    await page.keyboard.type('pay and ship');
    await page.keyboard.press(`${mod}+Shift+ArrowLeft`);
    await bar(page).getByRole('button', { name: 'Text colour' }).click();
    // One after another, on the same words: they stay selected, and the text keeps the keyboard
    await bar(page).getByRole('button', { name: 'Words: Red' }).click();
    await bar(page).getByRole('button', { name: 'Highlight: Yellow' }).click();
    await expect(editor(page)).toBeFocused();
    await expect(bar(page).getByRole('button', { name: 'Words: Red' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await page.keyboard.press(`${mod}+u`);
    await finish(page);
    expect((await label(page))!.runs).toEqual([
      { text: 'pay and ' },
      { text: 'ship', underline: true, color: '#e03131', highlight: '#ffec99' },
    ]);

    // Opened again it looks the same, and can be taken off
    await page.keyboard.press('Enter');
    const ship = editor(page).locator('span', { hasText: 'ship' });
    await expect(ship).toHaveCSS('color', 'rgb(224, 49, 49)');
    await expect(ship).toHaveCSS('background-color', 'rgb(255, 236, 153)');
    await page.keyboard.press(`${mod}+a`);
    await bar(page).getByRole('button', { name: 'Text colour' }).click();
    await bar(page).getByRole('button', { name: 'Words: as the rest' }).click();
    await bar(page).getByRole('button', { name: 'Highlight: none' }).click();
    await page.keyboard.press(`${mod}+u`);
    await page.keyboard.press(`${mod}+u`);
    await finish(page);
    expect((await label(page))!.runs).toBeUndefined();
  });

  test('all of it, from the toolbar: a new colour is every word’s', async ({ page }) => {
    await draw(page, 'r', [300, 250], [560, 400]);
    await page.keyboard.press('Enter');
    await page.keyboard.type('pay now');
    await page.keyboard.press(`${mod}+Shift+ArrowLeft`);
    await bar(page).getByRole('button', { name: 'Text colour' }).click();
    await bar(page).getByRole('button', { name: 'Words: Red' }).click();
    await finish(page);

    await page.getByRole('button', { name: 'Text format' }).click();
    const popover = page.getByTestId('text-format-popover');
    await popover.getByRole('button', { name: 'Highlight: Green' }).click();
    expect((await label(page))!.runs).toEqual([
      { text: 'pay ', highlight: '#b2f2bb' },
      { text: 'now', color: '#e03131', highlight: '#b2f2bb' },
    ]);
    await popover.getByRole('button', { name: 'Text colour: Blue' }).click();
    expect(await label(page)).toMatchObject({
      strokeColor: '#1971c2',
      runs: [{ text: 'pay now', highlight: '#b2f2bb' }],
    });
  });

  test('a colour typed in is there to use again', async ({ page }) => {
    await draw(page, 'r', [300, 250], [460, 350]);
    const fill = page.getByRole('button', { name: 'Fill colour', exact: true });
    await fill.click();
    const hex = page.getByRole('textbox', { name: 'Fill colour (hex)' });
    await hex.fill('#123456');
    await hex.press('Enter');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');

    await draw(page, 'e', [600, 250], [760, 350]);
    await fill.click();
    await page.getByRole('button', { name: 'Fill colour: Light green' }).click();
    await page.getByRole('button', { name: 'Fill colour: #123456' }).click();
    const [, ellipse] = (await elements(page)) as (El & { backgroundColor: string })[];
    expect(ellipse.backgroundColor).toBe('#123456');
  });

  test('a serif font, measured in its own letters', async ({ page }) => {
    await page.keyboard.press('t');
    const b = (await page.locator('canvas').last().boundingBox())!;
    await page.mouse.click(b.x + 400, b.y + 300);
    await page.keyboard.type('Architecture overview');
    await finish(page);
    const before = (await label(page))!;
    // Level with where it was clicked
    expect(Math.abs(before.y + before.height / 2 - 300)).toBeLessThan(2);

    await page.getByRole('button', { name: 'Text format' }).click();
    await page.getByTestId('text-format-popover').getByRole('combobox', { name: 'Font' }).click();
    await page.getByRole('option', { name: 'Serif', exact: true }).click();
    await expect.poll(async () => (await label(page))!.fontFamily).toBe('serif');
    const drawn = await page.evaluate(() => {
      const ctx = document.createElement('canvas').getContext('2d')!;
      ctx.font = '20px Lora';
      return ctx.measureText('Architecture overview').width;
    });
    expect((await label(page))!.width).toBeCloseTo(drawn + 10, 0);
  });
});

test.describe('a text box drawn to a width', () => {
  test.beforeEach(({ page }) => mockAuthAndOpenEditor(page));

  test('wraps its words there, as they’re typed and after', async ({ page }) => {
    await draw(page, 't', [300, 200], [460, 260]);
    await expect(editor(page)).toBeFocused();
    await page.keyboard.type('Everything the checkout service talks to');
    expect((await editor(page).boundingBox())!.width).toBeCloseTo(160, 0);
    await finish(page);
    const text = (await label(page))!;
    expect(text).toMatchObject({ autoResize: false });
    expect(Math.round(text.width)).toBe(160);
    expect(text.height).toBeGreaterThan(text.fontSize! * 1.25 * 2);

    // As wide as its words, from the toolbar; and back
    await page.getByRole('button', { name: 'Text format' }).click();
    const popover = page.getByTestId('text-format-popover');
    await popover.getByRole('button', { name: 'As wide as its words' }).click();
    const wide = (await label(page))!;
    expect(wide.width).toBeGreaterThan(300);
    expect(wide.height).toBeCloseTo(wide.fontSize! * 1.25, 0);
    await page.keyboard.press(`${mod}+z`);
    expect(Math.round((await label(page))!.width)).toBe(160);
  });
});

test('a paragraph pasted wraps where it can be read, on the canvas or in a text just started', async ({
  page,
}) => {
  await mockAuthAndOpenEditor(page);
  const PARAGRAPH = 'Orders are written to the ledger once a payment has cleared, never before. '
    .repeat(3)
    .trim();
  const paste = (into: 'canvas' | 'editor') =>
    page.evaluate(
      ([text, where]) => {
        const data = new DataTransfer();
        data.setData('text/plain', text);
        (where === 'editor' ? document.activeElement! : document.body).dispatchEvent(
          new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
        );
      },
      [PARAGRAPH, into] as const,
    );

  await paste('canvas');
  const pasted = await label(page);
  expect(pasted).toMatchObject({ text: PARAGRAPH, autoResize: false, width: 600 });
  expect(pasted!.height).toBeGreaterThanOrEqual(75);
  await page.keyboard.press('Delete');

  // Started with a double-click, then pasted into
  const canvas = page.locator('canvas').last();
  await canvas.dblclick({ position: { x: 400, y: 300 } });
  await page.keyboard.type('Rule: ');
  await paste('editor');
  const editor = page.locator('[contenteditable="true"]');
  await expect.poll(async () => (await editor.boundingBox())!.width).toBeLessThanOrEqual(601);
  await page.keyboard.press('Escape');
  const typed = await label(page);
  expect(typed).toMatchObject({ text: `Rule: ${PARAGRAPH}`, autoResize: false, width: 600 });
  expect(typed!.height).toBeGreaterThanOrEqual(75);

  // One undo takes all of it away
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => label(page)).toBeUndefined();
});
