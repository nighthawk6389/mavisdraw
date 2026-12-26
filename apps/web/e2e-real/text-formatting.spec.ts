import { test, expect, type Page } from '@playwright/test';
import { dragOnCanvas, getActiveElements, twoPeople, waitForSaved } from './helpers';

/** Bold, italic and lists are kept, and reach teammates while they're written. */

const label = async (page: Page) =>
  (await getActiveElements(page)).find((el) => el.type === 'text') as unknown as
    { text: string; runs?: unknown } | undefined;
const editor = (page: Page) => page.getByRole('textbox', { name: 'Text', exact: true });

test('a teammate sees text as it is formatted, and it is kept', async ({ browser }) => {
  const { a, b, ctxA, ctxB } = await twoPeople(browser, 'editor');
  await a.keyboard.press('r');
  await dragOnCanvas(a, { x: 300, y: 250 }, { x: 560, y: 400 });
  await a.keyboard.press('Enter');
  await expect(editor(a)).toBeFocused();
  await a.keyboard.type('Orders ');
  await a.keyboard.press('Control+b');
  await a.keyboard.type('API\n');
  await a.keyboard.press('Control+b');
  await a.keyboard.type('- pay');
  const written = {
    text: 'Orders API\n• pay',
    runs: [{ text: 'Orders ' }, { text: 'API', bold: true }, { text: '\n• pay' }],
  };
  // Before it's finished
  await expect.poll(() => label(b)).toMatchObject(written);
  await a.keyboard.press('Escape');
  await expect(editor(a)).toHaveCount(0);
  await waitForSaved(a);

  await a.reload();
  await expect(a.locator('canvas').first()).toBeVisible();
  await expect.poll(() => label(a)).toMatchObject(written);

  // Made plain by the other: nothing is left of it for either
  await b.keyboard.press('Control+a');
  await b.keyboard.press('Control+b');
  await b.keyboard.press('Control+b');
  await expect.poll(async () => (await label(a))?.runs ?? null).toBeNull();
  await expect.poll(async () => (await label(b))?.text).toBe(written.text);
  await ctxA.close();
  await ctxB.close();
});
