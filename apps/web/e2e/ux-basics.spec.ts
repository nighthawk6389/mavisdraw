import { test, expect, type Page } from '@playwright/test';
import { mockAuthAndOpenEditor } from './helpers/auth';
import { onPage, viewIsStill } from './helpers/canvas';
import { fromMore } from './helpers/topBar';

/** Small things that decide whether the editor feels finished. */

interface El {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  text?: string;
  containerId?: string | null;
  points?: [number, number][];
}
const elements = (page: Page) =>
  page.evaluate(() =>
    (
      window as unknown as { __MAVISDRAW__: { getActiveElements: () => El[] } }
    ).__MAVISDRAW__.getActiveElements(),
  );
const paste = (page: Page, text: string) =>
  page.evaluate((t) => {
    const data = new DataTransfer();
    data.setData('text/plain', t);
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }));
  }, text);
const canvas = (page: Page) => page.locator('canvas').nth(1);
const zoom = async (page: Page) => parseInt(await page.getByTestId('zoom-level').innerText(), 10);

const FLOW = `# Architecture: Shop

### Elements

- [rectangle] "Customer" (pattern: person)
- [rectangle] "Storefront" (pattern: web-client)
- [rectangle] "API Gateway" (pattern: gateway)
- [rectangle] "Orders"
- [rectangle] "Email"

### Connections

- "Customer" -->[browses, buys, uses] "Storefront"
- "Storefront" -->[JSON over HTTPS] "API Gateway"
- "API Gateway" -->[places orders] "Orders"
- "Orders" -->[sends receipts] "Email"`;

test.describe('Tidy up', () => {
  test('leaves room for the connectors’ labels: none on a shape', async ({ page }) => {
    await mockAuthAndOpenEditor(page);
    await paste(page, FLOW);
    await expect(page.getByTestId('toast')).toContainText('Imported 5 shapes');
    await page.keyboard.press('Escape');
    const before = await elements(page);
    await page.keyboard.press('Shift+Alt+T');
    await expect
      .poll(async () => JSON.stringify((await elements(page)).map((e) => [e.x, e.y])))
      .not.toBe(JSON.stringify(before.map((e) => [e.x, e.y])));

    const els = await elements(page);
    const connectors = new Set(els.filter((e) => e.type === 'arrow').map((e) => e.id));
    const labels = els.filter((e) => e.type === 'text' && connectors.has(e.containerId ?? ''));
    const shapes = els.filter((e) => e.type !== 'text' && e.type !== 'arrow');
    expect(labels).toHaveLength(4);
    const covered = labels.flatMap((l) =>
      shapes
        .filter(
          (s) =>
            l.x < s.x + s.width &&
            l.x + l.width > s.x &&
            l.y < s.y + s.height &&
            l.y + l.height > s.y,
        )
        .map(() => l.text),
    );
    expect(covered).toEqual([]);
  });
});

test.describe('Pasting from other tools', () => {
  test('shapes copied in Excalidraw arrive as shapes', async ({ page }) => {
    await mockAuthAndOpenEditor(page);
    const shape = {
      type: 'rectangle',
      width: 100,
      height: 60,
      angle: 0,
      strokeColor: '#1e1e1e',
      backgroundColor: 'transparent',
      fillStyle: 'solid',
      strokeWidth: 2,
      strokeStyle: 'solid',
      roughness: 1,
      opacity: 100,
      groupIds: [],
      seed: 1,
      version: 1,
      isDeleted: false,
      boundElements: null,
    };
    await paste(
      page,
      JSON.stringify({
        type: 'excalidraw/clipboard',
        elements: [
          { ...shape, id: 'a', x: 0, y: 0 },
          { ...shape, id: 'b', x: 200, y: 0 },
        ],
        files: {},
      }),
    );
    await expect
      .poll(async () => (await elements(page)).map((e) => e.type))
      .toEqual(['rectangle', 'rectangle']);
  });

  test('…with their arrows, which follow a shape that’s moved', async ({ page }) => {
    await mockAuthAndOpenEditor(page);
    const drawn = {
      ...{ width: 160, height: 80, angle: 0, strokeColor: '#1e1e1e', fillStyle: 'solid' },
      ...{ backgroundColor: '#ffec99', strokeWidth: 2, strokeStyle: 'solid', roughness: 1 },
      ...{ opacity: 100, groupIds: [], seed: 1, version: 1, isDeleted: false },
      ...{ boundElements: [{ id: 'go', type: 'arrow' }] },
    };
    // As its versions of 2026 say what an arrow joins: no gap, a point it aims at
    const joins = (elementId: string) => ({ elementId, fixedPoint: [0.5, 0.5], mode: 'orbit' });
    await paste(
      page,
      JSON.stringify({
        type: 'excalidraw/clipboard',
        elements: [
          { ...drawn, id: 'a', type: 'rectangle', x: 0, y: 0 },
          { ...drawn, id: 'b', type: 'rectangle', x: 400, y: 0 },
          {
            ...{ ...drawn, id: 'go', type: 'arrow', x: 165, y: 40, width: 230, height: 0 },
            points: [
              [0, 0],
              [230, 0],
            ],
            boundElements: null,
            startBinding: joins('a'),
            endBinding: joins('b'),
            endArrowhead: 'arrow',
          },
        ],
        files: {},
      }),
    );
    await expect.poll(async () => (await elements(page)).length).toBe(3);
    await viewIsStill(page);
    await page.keyboard.press('Escape');
    /** How far the arrow's end is from the left side of the box on the right. */
    const short = async () => {
      const all = await elements(page);
      const [box] = all.filter((e) => e.type === 'rectangle').sort((a, b) => b.x - a.x);
      const arrow = all.find((e) => e.type === 'arrow')!;
      const [x, y] = arrow.points!.at(-1)!;
      return { x: box.x - (arrow.x + x), y: arrow.y + y - (box.y + box.height / 2), box };
    };
    const { box, ...was } = await short();
    expect([Math.round(was.x), Math.round(was.y)]).toEqual([5, 0]);
    const [x, y] = await onPage(page, box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 60, y + 90, { steps: 6 });
    await page.mouse.up();
    await expect.poll(async () => (await short()).box.y).toBeGreaterThan(box.y + 40);
    // On its outline or a few pixels off it, wherever that is now
    const now = await short();
    expect(now.x).toBeGreaterThan(-now.box.width / 2);
    expect(now.x).toBeLessThanOrEqual(6);
    expect(Math.abs(now.y)).toBeLessThanOrEqual(now.box.height / 2 + 6);
  });

  test('…and in draw.io, beside what’s already there', async ({ page }) => {
    await mockAuthAndOpenEditor(page);
    const xml =
      '<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>' +
      '<mxCell id="2" value="Orders" style="rounded=0;" vertex="1" parent="1">' +
      '<mxGeometry x="10" y="10" width="120" height="60" as="geometry"/></mxCell></root></mxGraphModel>';
    const boxes = async () => (await elements(page)).filter((e) => e.type === 'rectangle');
    await paste(page, encodeURIComponent(xml));
    await expect.poll(async () => (await boxes()).length).toBe(1);
    await paste(page, encodeURIComponent(xml));
    await expect.poll(async () => (await boxes()).length).toBe(2);
    const [a, b] = await boxes();
    expect(Math.abs(a.x - b.x)).toBeGreaterThanOrEqual(120);
  });
});

test.describe('Labels', () => {
  test('stay exactly where they were typed', async ({ page }) => {
    await mockAuthAndOpenEditor(page);
    const b = (await canvas(page).boundingBox())!;
    await page.keyboard.press('r');
    await page.mouse.move(b.x + 400, b.y + 300);
    await page.mouse.down();
    await page.mouse.move(b.x + 560, b.y + 380, { steps: 4 });
    await page.mouse.up();
    await page.keyboard.type('HHHH');
    await expect(page.getByTestId('text-editor-frame')).toBeVisible();
    // Rows with ink in the middle of the shape, from the pixels on screen
    const ink = async () => {
      const png = await page.screenshot({
        clip: { x: b.x + 440, y: b.y + 306, width: 80, height: 68 },
      });
      return page.evaluate(
        async (src) => {
          const image = await createImageBitmap(await (await fetch(src)).blob());
          const c = document.createElement('canvas');
          c.width = image.width;
          c.height = image.height;
          const ctx = c.getContext('2d')!;
          ctx.drawImage(image, 0, 0);
          const { data } = ctx.getImageData(0, 0, c.width, c.height);
          const rows: number[] = [];
          for (let y = 0; y < c.height; y++) {
            let dark = 0;
            for (let x = 0; x < c.width; x++) if (data[(y * c.width + x) * 4] < 110) dark++;
            if (dark > 6) rows.push(y);
          }
          return { top: rows[0], bottom: rows[rows.length - 1] };
        },
        `data:image/png;base64,${png.toString('base64')}`,
      );
    };
    const typing = await ink();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('text-editor-frame')).toHaveCount(0);
    await page.mouse.move(b.x + 200, b.y + 200);
    await expect.poll(async () => (await ink()).top).toBeDefined();
    const done = await ink();
    expect(Math.abs(done.top - typing.top)).toBeLessThanOrEqual(1);
    expect(Math.abs(done.bottom - typing.bottom)).toBeLessThanOrEqual(1);
  });
});

test.describe('Side panels', () => {
  test('one at a time; the diagram is framed beside it, and as it was after', async ({ page }) => {
    await mockAuthAndOpenEditor(page);
    await paste(page, FLOW);
    await expect(page.getByTestId('toast')).toContainText('Imported');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Shift+1');
    const settled = async () => {
      // Still for three looks: the end of the move changes it slowly
      let last = -1;
      let still = 0;
      await expect
        .poll(
          async () => {
            const now = await zoom(page);
            still = now === last ? still + 1 : 0;
            last = now;
            return still;
          },
          { intervals: [100] },
        )
        .toBeGreaterThan(2);
      return last;
    };
    const wide = await settled();

    await page.getByRole('button', { name: 'AI chat', exact: true }).click();
    await expect.poll(() => zoom(page)).toBeLessThan(wide);
    await page
      .getByRole('textbox', { name: /ask/i })
      .or(page.getByPlaceholder(/Ask/))
      .first()
      .fill('hi');

    await fromMore(page, 'Version history');
    await expect(page.getByRole('complementary', { name: 'Version history' })).toBeVisible();
    await expect(page.getByRole('complementary', { name: 'AI chat' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Close version history' }).click();
    await expect.poll(() => zoom(page)).toBe(wide);

    // What was being typed to the AI is still there
    await page.getByRole('button', { name: 'AI chat', exact: true }).click();
    await expect(page.getByPlaceholder(/Ask/)).toHaveValue('hi');
  });
});

test.describe('Top bar', () => {
  test('search stays put while saving comes and goes', async ({ page }) => {
    await mockAuthAndOpenEditor(page);
    const search = page.getByRole('button', { name: 'Search', exact: true });
    const x = (await search.boundingBox())!.x;
    const b = (await canvas(page).boundingBox())!;
    await page.keyboard.press('r');
    await page.mouse.click(b.x + 500, b.y + 300);
    await expect(page.getByText('Saved', { exact: true })).toBeVisible();
    expect((await search.boundingBox())!.x).toBe(x);
  });

  test('on a phone: the project’s name, and nothing on top of anything', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockAuthAndOpenEditor(page);
    const b = (await canvas(page).boundingBox())!;
    await page.keyboard.press('r');
    // The style panel leaves the canvas free to draw on
    await expect(page.getByTestId('style-panel')).toHaveCount(0);
    // Below the empty map's hint
    await page.mouse.click(b.x + 200, b.y + 620);
    const saved = page.getByText('Saved', { exact: true });
    await expect(saved).toBeAttached();
    const name = (await page.getByTestId('breadcrumb').boundingBox())!;
    expect(name.width).toBeGreaterThan(80);
    // Everything in the bar, left to right, each clear of the next and on screen
    const boxes = await page
      .locator('header')
      .first()
      .evaluate((header) =>
        Array.from(header.querySelectorAll('button:not(nav button), nav'))
          .map((el) => el.getBoundingClientRect())
          .filter((r) => r.width > 0)
          .map((r) => [r.left, r.right])
          .sort((p, q) => p[0] - q[0]),
      );
    for (let i = 1; i < boxes.length; i++) {
      expect(boxes[i][0]).toBeGreaterThanOrEqual(boxes[i - 1][1] - 1);
    }
    expect(boxes[boxes.length - 1][1]).toBeLessThanOrEqual(390);
    const mark = (await saved.locator('..').boundingBox())!;
    expect(mark.x).toBeGreaterThanOrEqual(name.x + name.width - 1);
  });
});

test.describe('Dialogs from the keyboard', () => {
  test('open without a tooltip over them, and Tab goes round inside', async ({ page }) => {
    await mockAuthAndOpenEditor(page);
    await canvas(page).click({ position: { x: 600, y: 300 } });
    for (const [keys, name] of [
      ['Shift+?', 'Keyboard shortcuts'],
      ['Control+Shift+e', 'Export'],
    ]) {
      await page.keyboard.press(keys);
      const dialog = page.getByRole('dialog', { name });
      await expect(dialog).toBeVisible();
      const close = dialog.getByRole('button', { name: /Close/ }).first();
      const tip = () => close.evaluate((el) => getComputedStyle(el, '::after').opacity);
      // Focus is in the dialog, whose name is read out; no button has it yet
      await page.waitForTimeout(700);
      expect(await tip()).toBe('0');
      const inside = () => dialog.evaluate((el) => el.contains(document.activeElement));
      expect(await inside()).toBe(true);
      // A person who gets to Close with Tab does see its name
      await page.keyboard.press('Shift+Tab');
      expect(await inside()).toBe(true);
      await page.keyboard.press('Tab');
      await expect(close).toBeFocused();
      await expect.poll(tip).toBe('1');
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
    }
  });
});

test.describe('Moving the view', () => {
  /** Press Zoom in, and every level shown on the way from there. */
  const levelsShown = (page: Page, presses: number) =>
    page.evaluate(async (times) => {
      const level = () =>
        parseInt(document.querySelector('[data-testid="zoom-level"]')!.textContent!, 10);
      const button = document.querySelector<HTMLButtonElement>('[aria-label="Zoom in"]')!;
      const values = new Set<number>([level()]);
      for (let i = 0; i < times; i++) button.click();
      const end = performance.now() + 600;
      while (performance.now() < end) {
        values.add(level());
        await new Promise((r) => requestAnimationFrame(r));
      }
      return Array.from(values);
    }, presses);

  test('zooming glides, and presses add up', async ({ page }) => {
    await mockAuthAndOpenEditor(page);
    const seen = await levelsShown(page, 2);
    expect(seen.length).toBeGreaterThan(3);
    expect(seen[seen.length - 1]).toBe(144);
  });

  test('is immediate for people who ask for less motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await mockAuthAndOpenEditor(page);
    // Straight there, with nothing shown between
    expect(await levelsShown(page, 1)).toEqual([100, 120]);
  });
});

test.describe('Dark theme', () => {
  test('a connector’s label sits on the canvas’s own colour', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('mavisdraw:theme', 'dark'));
    await page.emulateMedia({ colorScheme: 'dark' });
    await mockAuthAndOpenEditor(page);
    await paste(page, FLOW);
    await expect(page.getByTestId('toast')).toContainText('Imported');
    await page.keyboard.press('Escape');
    // The stored drawing is opaque white between things: one colour, inverted as one
    const alpha = await page
      .locator('canvas')
      .first()
      .evaluate((c) => {
        const d = (c as HTMLCanvasElement).getContext('2d')!.getImageData(3, 3, 1, 1).data;
        return Array.from(d);
      });
    expect(alpha).toEqual([255, 255, 255, 255]);
  });
});
