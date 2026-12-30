import { test, expect, type Page } from '@playwright/test';
import { mockAuthAndOpenEditor } from './helpers/auth';

/** Mermaid's sequence diagrams: pasted, they're lifelines and connectors to go on with. */

interface El {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  text?: string;
  stencil?: string;
  containerId?: string | null;
  groupIds: string[];
  points: [number, number][];
}

const all = (page: Page) =>
  page.evaluate(() =>
    (
      window as unknown as { __MAVISDRAW__: { getActiveElements: () => El[] } }
    ).__MAVISDRAW__.getActiveElements(),
  );
const labelled = (els: El[], text: string) => {
  const label = els.find((el) => el.type === 'text' && el.text === text)!;
  return els.find((el) => el.id === label.containerId)!;
};
const onPage = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([x, y]) => {
      const { scrollX, scrollY, zoom } = (
        window as unknown as {
          __MAVISDRAW__: { getViewport: () => { scrollX: number; scrollY: number; zoom: number } };
        }
      ).__MAVISDRAW__.getViewport();
      const box = [...document.querySelectorAll('canvas')].at(-1)!.getBoundingClientRect();
      return [box.left + x * zoom + scrollX, box.top + y * zoom + scrollY] as [number, number];
    },
    [x, y],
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

const SIGN_IN = `sequenceDiagram
  actor R as Reader
  participant W as Web app
  participant S as Sessions
  R->>+W: sign in
  W->>S: look up
  alt known
    S-->>W: session
  else not known
    W->>W: make one
  end
  W-->>-R: welcome`;

test.describe('Sequence diagrams', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuthAndOpenEditor(page);
  });

  test('one pasted is lifelines whose messages come along when one is moved', async ({ page }) => {
    await pasteText(page, SIGN_IN);
    await expect(page.getByTestId('toast')).toContainText(
      'Imported a sequence of 5 messages from Mermaid',
    );
    const drawn = await all(page);
    const lines = drawn.filter((el) => el.stencil === 'lifeline');
    expect(lines).toHaveLength(3);
    const tops = ['sign in', 'look up', 'session', 'make one', 'welcome'].map(
      (says) => labelled(drawn, says).y,
    );
    expect(tops).toEqual([...tops].sort((a, b) => a - b));

    // Sessions, dragged right by its name
    await page.keyboard.press('Escape');
    const sessions = labelled(drawn, 'Sessions');
    const from = await onPage(page, sessions.x + 12, sessions.y + 12);
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move(from[0] + 80, from[1], { steps: 6 });
    await page.mouse.up();
    const after = await all(page);
    const by = labelled(after, 'Sessions').x - sessions.x;
    expect(by).toBeGreaterThan(40);
    const tip = (els: El[], says: string, end: 0 | -1) => {
      const { x, y, points } = labelled(els, says);
      const [px, py] = points.at(end)!;
      return [Math.round(x + px), Math.round(y + py)];
    };
    const [x, y] = tip(drawn, 'look up', -1);
    expect(tip(after, 'look up', -1)[1]).toBe(y);
    expect(Math.abs(tip(after, 'look up', -1)[0] - x - by)).toBeLessThan(2);
    expect(tip(after, 'session', 0)[0]).toBeGreaterThan(tip(drawn, 'session', 0)[0] + 40);
    // What it has nothing to do with stays
    expect(tip(after, 'welcome', -1)).toEqual(tip(drawn, 'welcome', -1));

    // Both undone: nothing left
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+z');
    await expect.poll(async () => (await all(page)).length).toBe(0);
  });

  test('one with a mistake in it says where, and changes nothing', async ({ page }) => {
    await pasteText(page, 'sequenceDiagram\n  A->>B: hi\n  loop every minute\n  B->>A: ok');
    await expect(page.getByTestId('toast')).toContainText('"loop" isn\'t closed with "end"');
    expect(await all(page)).toHaveLength(0);
  });
});
