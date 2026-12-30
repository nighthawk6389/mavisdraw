import { test, expect, type Page } from '@playwright/test';
import { mockAuthAndOpenEditor } from './helpers/auth';

/** Mermaid's state diagrams: pasted, they're shapes to go on with. */

interface El {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  text?: string;
  label?: string;
  containerId?: string | null;
}

const all = (page: Page) =>
  page.evaluate(() =>
    (
      window as unknown as { __MAVISDRAW__: { getActiveElements: () => El[] } }
    ).__MAVISDRAW__.getActiveElements(),
  );

async function pasteText(page: Page, text: string) {
  const box = (await page.locator('canvas').last().boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.evaluate((t) => {
    const data = new DataTransfer();
    data.setData('text/plain', t);
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }));
  }, text);
}

const ORDER = `---
title: An order
---
stateDiagram-v2
  [*] --> Placed
  Placed --> Packing : paid
  Packing --> Placed : something is missing
  state Packing {
    [*] --> Picking
    Picking --> Boxing
  }
  Packing --> [*] : handed over
  note right of Placed : Up to 14 days`;

const centre = (page: Page, el: El) =>
  page.evaluate(
    ({ x, y, width, height }) => {
      const { scrollX, scrollY, zoom } = (
        window as unknown as {
          __MAVISDRAW__: { getViewport: () => { scrollX: number; scrollY: number; zoom: number } };
        }
      ).__MAVISDRAW__.getViewport();
      const box = [...document.querySelectorAll('canvas')].at(-1)!.getBoundingClientRect();
      return [
        box.left + (x + width / 2) * zoom + scrollX,
        box.top + (y + height / 2) * zoom + scrollY,
      ] as [number, number];
    },
    { x: el.x, y: el.y, width: el.width, height: el.height },
  );

test.describe('State diagrams', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuthAndOpenEditor(page);
  });

  test('one pasted is states, notes and a title, and a state with more in it opens', async ({
    page,
  }) => {
    await pasteText(page, ORDER);
    await expect(page.getByTestId('toast')).toContainText('from Mermaid');
    const drawn = await all(page);
    const texts = drawn.filter((el) => el.type === 'text').map((el) => el.text);
    for (const said of ['An order', 'Placed', 'Up to 14 days', 'paid', 'something is missing']) {
      expect(texts).toContain(said);
    }
    const title = drawn.find((el) => el.text === 'An order')!;
    expect(title.y).toBe(Math.min(...drawn.map((el) => el.y)));

    // In and back out again
    await page.keyboard.press('Escape');
    const packing = drawn.find((el) => el.type === 'portal')!;
    expect(packing.label).toBe('Packing');
    await page.waitForTimeout(400);
    await page.mouse.dblclick(...(await centre(page, packing)));
    await expect
      .poll(async () => (await all(page)).flatMap((el) => (el.text ? [el.text] : [])).sort())
      .toEqual(['Boxing', 'Picking']);
  });

  test('undone in one go', async ({ page }) => {
    await pasteText(page, ORDER);
    await expect.poll(async () => (await all(page)).length).toBeGreaterThan(5);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+z');
    await expect.poll(async () => (await all(page)).length).toBe(0);
  });
});
