import { test, expect, devices, type Locator, type Page } from '@playwright/test';
import { mockAuthAndOpenEditor, mockSignedIn, TEST_PROJECT } from './helpers/auth';

/** A device's screen and touch, in the browser the suite runs in. */
const held = (name: string) => {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } = devices[name];
  return { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch };
};

const tools = (page: Page) => page.getByTestId('toolbar');
const box = async (of: Locator) => (await of.boundingBox())!;
const elements = (page: Page) =>
  page.evaluate(() =>
    window.__MAVISDRAW__!.getActiveElements().map(({ type, x, y, width, height }) => ({
      type,
      x,
      y,
      width,
      height,
    })),
  );

/** One finger, from one point of the screen to another (after `hold` ms at the first). */
async function dragFinger(page: Page, from: [number, number], to: [number, number], hold = 0) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: [number, number]) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: at ? [{ x: at[0], y: at[1] }] : [],
    });
  await send('touchStart', from);
  if (hold) await page.waitForTimeout(hold);
  for (let i = 1; i <= 8; i++) {
    await send('touchMove', [
      from[0] + ((to[0] - from[0]) * i) / 8,
      from[1] + ((to[1] - from[1]) * i) / 8,
    ]);
  }
  await send('touchEnd');
}

/** A map pasted as Mermaid, with a nested system in it. */
async function pasteMap(page: Page) {
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData(
      'text/plain',
      'flowchart LR\n web[Web app] -->|HTTPS| api[API]\n subgraph billing [Billing]\n ledger[Ledger] --> db[(DB)]\n end\n api --> billing',
    );
    document.body.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
    );
  });
  await expect(page.getByTestId('toast')).toContainText('nested diagram');
}

/** Where a shape is on the screen, once the view has settled. */
async function middleOf(page: Page, type: string): Promise<[number, number]> {
  const now = () =>
    page.evaluate(async (wanted) => {
      // (A few frames after the last look: a view that's gliding has moved on by then)
      for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
      const api = window.__MAVISDRAW__!;
      const el = api.getActiveElements().find((e) => e.type === wanted)!;
      const { zoom, scrollX, scrollY } = api.getViewport();
      const canvas = document.querySelector('canvas')!.getBoundingClientRect();
      return [
        canvas.x + (el.x + el.width / 2) * zoom + scrollX,
        canvas.y + (el.y + el.height / 2) * zoom + scrollY,
      ] as [number, number];
    }, type);
  let last = await now();
  await expect
    .poll(async () => {
      const before = last;
      last = await now();
      return before[0] === last[0] && before[1] === last[1];
    })
    .toBe(true);
  return last;
}

const apart = (
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
) => a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;

test.describe('On a phone', () => {
  test.use(held('iPhone 14'));

  test('the tools are along the bottom, a finger’s size, clear of all else', async ({ page }) => {
    await mockAuthAndOpenEditor(page);
    const screen = page.viewportSize()!;
    // (Once it has popped in: it grows to its size)
    await tools(page).evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    const bar = await box(tools(page));
    expect(bar.y + bar.height).toBeGreaterThan(screen.height - 20);
    expect(bar.y + bar.height).toBeLessThanOrEqual(screen.height);
    const sizes = await tools(page)
      .getByRole('button')
      .evaluateAll((all) => all.map((b) => b.getBoundingClientRect().toJSON() as DOMRect));
    expect(sizes).toHaveLength(8);
    for (const { width, height } of sizes) {
      expect(height).toBeGreaterThanOrEqual(44);
      expect(width).toBeGreaterThanOrEqual(40);
    }
    // No keys to press here
    await expect(tools(page)).toHaveText('');

    const hint = page.getByTestId('empty-canvas-hint');
    await expect(hint).toBeInViewport({ ratio: 1 });
    const around = [
      bar,
      await box(hint),
      await box(page.getByTestId('undo-redo')),
      await box(page.getByTestId('zoom-controls')),
    ];
    around.forEach((a, i) =>
      around.slice(i + 1).forEach((b) => expect(apart(a, b), `${i} is over another`).toBe(true)),
    );
  });

  test('a shape is picked from the sheet and drawn with a finger', async ({ page }) => {
    await mockAuthAndOpenEditor(page);
    await page.getByTestId('shapes-button').tap();
    const sheet = page.getByTestId('shapes-menu');
    await expect(sheet).toBeInViewport({ ratio: 1 });
    await sheet.getByRole('button', { name: 'Cloud', exact: true }).tap();
    await expect(sheet).toHaveCount(0);
    await expect(page.getByTestId('shapes-button')).toHaveAccessibleName('Shapes: Cloud');
    await dragFinger(page, [100, 180], [260, 290]);
    // (A tap within a moment of a flick is the browser's, to stop scrolling)
    await expect(page.getByTestId('selection-toolbar')).toBeVisible();
    const [drawn] = await elements(page);
    expect(drawn.width).toBeCloseTo(160, -1);
    expect(drawn.height).toBeCloseTo(110, -1);

    // A tap elsewhere closes a sheet, and draws nothing
    await page.getByTestId('shapes-button').tap();
    await expect(sheet).toBeVisible();
    await page.touchscreen.tap(195, 90);
    await expect(sheet).toHaveCount(0);
  });

  test('the rest of the tools are a tap away, by name', async ({ page }) => {
    await mockAuthAndOpenEditor(page);
    const more = page.getByTestId('more-tools');
    const sheet = page.getByTestId('more-tools-sheet');
    await more.tap();
    await sheet.getByRole('button', { name: 'Table' }).tap();
    await expect(sheet).toHaveCount(0);
    // The one in use shows on the button it came from
    await expect(more).toHaveAccessibleName('More tools: Table');
    await tools(page).getByRole('button', { name: 'Select' }).tap();

    // The library: out of the way once something is picked from it
    await more.tap();
    await sheet.getByRole('button', { name: 'Library' }).tap();
    const library = page.getByTestId('library-panel');
    expect((await box(library)).width).toBeGreaterThan(360);
    await library.getByRole('button', { name: 'Database', exact: true }).first().tap();
    await expect(library).toHaveCount(0);
    await expect.poll(async () => (await elements(page)).map((e) => e.type)).toContain('cylinder');
    await expect(page.getByTestId('selection-toolbar')).toBeInViewport({ ratio: 1 });
  });

  test('a nested system: its toolbar, its style in a sheet, and the way in', async ({ page }) => {
    await mockAuthAndOpenEditor(page);
    await pasteMap(page);
    // All of it is on the screen, and not smaller than it has to be
    await expect
      .poll(() =>
        page.evaluate(() => {
          const api = window.__MAVISDRAW__!;
          const { zoom, scrollX } = api.getViewport();
          const all = api.getActiveElements();
          const left = Math.min(...all.map((e) => e.x)) * zoom + scrollX;
          const right = Math.max(...all.map((e) => e.x + e.width)) * zoom + scrollX;
          return left >= 0 && right <= window.innerWidth && right - left > 280;
        }),
      )
      .toBe(true);

    await page.touchscreen.tap(195, 460);
    await page.touchscreen.tap(...(await middleOf(page, 'portal')));
    const bar = page.getByTestId('selection-toolbar');
    const open = bar.getByRole('button', { name: 'Open', exact: true });
    await expect(open).toBeInViewport({ ratio: 1 });
    // Nothing covers what was just tapped
    const inspector = page.getByTestId('inspector');
    await expect(inspector).toBeHidden();
    await bar.getByRole('button', { name: 'All styles' }).tap();
    await expect(inspector).toBeVisible();
    const sheet = await box(inspector);
    expect(sheet.width).toBeGreaterThan(360);
    expect(apart(sheet, await box(tools(page)))).toBe(true);
    await bar.getByRole('button', { name: 'All styles' }).tap();
    await expect(inspector).toBeHidden();

    await open.tap();
    // Its name, all of it, and the way back up
    const path = page.getByTestId('breadcrumb');
    await expect(path).toHaveText('Billing');
    await path.getByRole('button', { name: 'Up to Root Diagram' }).tap();
    await expect(path).toHaveText('Root Diagram');
    await page.touchscreen.tap(195, 460);
    await page.touchscreen.tap(...(await middleOf(page, 'portal')));
    await open.tap();
    await expect(path).toHaveText('Billing');

    // The list of diagrams covers the screen, until one is picked
    await page.getByTestId('more-tools').tap();
    await page.getByRole('button', { name: 'Diagrams' }).tap();
    const tree = page.getByTestId('diagram-tree-sidebar');
    expect((await box(tree)).width).toBe(page.viewportSize()!.width);
    await tree.getByText('Root Diagram').tap();
    await expect(tree).toHaveCount(0);
    await expect.poll(async () => (await elements(page)).map((e) => e.type)).toContain('portal');
  });

  test('a finger moves about the map, not the shapes on it, until one is picked', async ({
    page,
  }) => {
    await mockAuthAndOpenEditor(page);
    await pasteMap(page);
    const api = page.getByTestId('selection-toolbar');
    await page.touchscreen.tap(195, 460);
    await expect(api).toHaveCount(0);
    const at = await middleOf(page, 'portal');
    const before = await elements(page);

    // Across a shape: the view goes with the finger
    await dragFinger(page, at, [at[0] - 40, at[1] + 90]);
    const now = await middleOf(page, 'portal');
    expect(now[0]).toBeCloseTo(at[0] - 40, 0);
    expect(now[1]).toBeCloseTo(at[1] + 90, 0);
    expect(await elements(page)).toEqual(before);
    await expect(api).toHaveCount(0);

    // Tapped, it's picked, and stays where it was on the screen; then a drag moves it
    await page.touchscreen.tap(...now);
    await expect(api).toBeVisible();
    expect(await middleOf(page, 'portal')).toEqual(now);
    await dragFinger(page, now, [now[0], now[1] - 70]);
    const moved = await middleOf(page, 'portal');
    expect(moved[1]).toBeLessThan(now[1] - 50);
    expect(await elements(page)).not.toEqual(before);
  });

  test('holding a shape opens its menu, and only that', async ({ page }) => {
    await mockAuthAndOpenEditor(page);
    await pasteMap(page);
    await page.touchscreen.tap(195, 460);
    const before = await elements(page);
    const at = await middleOf(page, 'portal');
    await dragFinger(page, at, at, 600);
    const menu = page.getByTestId('context-menu');
    await expect(menu).toBeVisible();
    // Nothing in it was pressed by the finger that opened it
    await page.waitForTimeout(400);
    await expect(menu).toBeVisible();
    expect(await elements(page)).toEqual(before);
    // Rows for a finger, without the keys a phone hasn't got
    const row = menu.getByRole('menuitem', { name: 'Duplicate' });
    expect((await box(row)).height).toBeGreaterThanOrEqual(44);
    await expect(menu.getByText('Ctrl+D')).toBeHidden();
    await row.tap();
    await expect.poll(async () => (await elements(page)).length).toBeGreaterThan(before.length);

    // Held and then dragged, it moves at once
    await page.touchscreen.tap(195, 500);
    const from = await middleOf(page, 'rectangle');
    await dragFinger(page, from, [from[0], from[1] + 60], 600);
    await expect(menu).toHaveCount(0);
    expect((await middleOf(page, 'rectangle'))[1]).toBeGreaterThan(from[1] + 40);
  });

  test('a picked shape offers the next one, for a finger to tap', async ({ page }) => {
    await mockAuthAndOpenEditor(page);
    await pasteMap(page);
    await page.touchscreen.tap(195, 460);
    await page.touchscreen.tap(...(await middleOf(page, 'portal')));
    const spot = await page.evaluate(() => {
      const api = (
        window as unknown as {
          __MAVISDRAW__: {
            getQuickAddSpots: () => { position: string; x: number; y: number }[];
            getViewport: () => { zoom: number; scrollX: number; scrollY: number };
          };
        }
      ).__MAVISDRAW__;
      const { x, y } = api.getQuickAddSpots().find((s) => s.position === 'bottom')!;
      const { zoom, scrollX, scrollY } = api.getViewport();
      const canvas = document.querySelector('canvas')!.getBoundingClientRect();
      return [canvas.x + x * zoom + scrollX, canvas.y + y * zoom + scrollY] as [number, number];
    });
    const count = async (type: string) =>
      (await elements(page)).filter((e) => e.type === type).length;
    const [cards, arrows] = [await count('portal'), await count('arrow')];
    // (Not quite on it, as fingers are)
    await page.touchscreen.tap(spot[0] + 9, spot[1] + 12);
    await expect.poll(() => count('arrow')).toBe(arrows + 1);
    expect(await count('portal')).toBe(cards + 1);
  });

  test('what is being styled stays in sight, and so it does when the phone is turned', async ({
    page,
  }) => {
    await mockAuthAndOpenEditor(page);
    await pasteMap(page);
    await page.touchscreen.tap(195, 460);
    // Low on the screen, where the sheet comes up
    const at = await middleOf(page, 'portal');
    await dragFinger(page, at, [195, 470]);
    await page.touchscreen.tap(...(await middleOf(page, 'portal')));
    await page.getByTestId('selection-toolbar').getByRole('button', { name: 'All styles' }).tap();
    const sheet = await box(page.getByTestId('inspector'));
    await expect.poll(async () => (await middleOf(page, 'portal'))[1]).toBeLessThan(sheet.y);

    await page.setViewportSize({ width: 750, height: 340 });
    const turned = await middleOf(page, 'portal');
    expect(turned[0]).toBeGreaterThan(0);
    expect(turned[0]).toBeLessThan(750);
    expect(turned[1]).toBeGreaterThan(48);
    expect(turned[1]).toBeLessThan(340);
  });

  test('a tap leaves no tooltip behind', async ({ page }) => {
    await mockAuthAndOpenEditor(page);
    const zoom = page.getByTestId('zoom-controls').getByRole('button').first();
    await zoom.tap();
    const shown = () => zoom.evaluate((el) => getComputedStyle(el, '::after').opacity);
    await page.waitForTimeout(800);
    expect(await shown()).toBe('0');
  });

  test('the dashboard fits, with a way to every space', async ({ page }) => {
    await mockSignedIn(page);
    await page.route('**/api/projects', (route) =>
      route.fulfill({
        json: {
          projects: [
            { ...TEST_PROJECT, role: 'owner' },
            { ...TEST_PROJECT, id: 'theirs', name: 'Their map', role: 'viewer' },
          ],
        },
      }),
    );
    await page.goto('/');
    await expect(page.getByTestId('project-card')).toHaveCount(2);
    const { width } = page.viewportSize()!;
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    const account = await box(page.getByRole('button', { name: /account/i }));
    expect(account.x + account.width).toBeLessThanOrEqual(width - 8);
    await expect(page.getByRole('button', { name: 'Connect a coding agent' })).toBeVisible();

    const space = page.getByRole('combobox', { name: 'Space' });
    await expect(space).toHaveText('Recent projects');
    await space.tap();
    await page.getByRole('option', { name: 'Shared with you' }).tap();
    await expect(page.getByTestId('project-card')).toHaveCount(1);
    await expect(page.getByTestId('project-card')).toContainText('Their map');
  });
});

test.describe('On a phone held sideways', () => {
  test.use(held('iPhone 14 landscape'));

  test('the tools, undo and zoom share the bottom; the rest fits above', async ({ page }) => {
    await mockAuthAndOpenEditor(page);
    const bar = await box(tools(page));
    const undo = await box(page.getByTestId('undo-redo'));
    const zoom = await box(page.getByTestId('zoom-controls'));
    expect(bar.x + bar.width).toBeLessThanOrEqual(undo.x);
    expect(undo.x + undo.width).toBeLessThanOrEqual(zoom.x);
    expect(apart(bar, await box(page.getByTestId('empty-canvas-hint')))).toBe(true);
    await page.getByTestId('shapes-button').tap();
    await expect(page.getByTestId('shapes-menu')).toBeInViewport({ ratio: 1 });
  });
});

test.describe('On a tablet', () => {
  test.use(held('iPad (gen 7) landscape'));

  test('every tool is on the screen, large enough, without its key', async ({ page }) => {
    await mockAuthAndOpenEditor(page);
    const bar = await box(tools(page));
    const all = tools(page).getByRole('button');
    for (const button of await all.all()) {
      await expect(button).toBeInViewport({ ratio: 1 });
      const size = await box(button);
      expect(size.width).toBeGreaterThanOrEqual(32);
    }
    expect(bar.height).toBeLessThanOrEqual(page.viewportSize()!.height - 60);
    // Their keys aren't shown
    await expect(tools(page).getByText('V', { exact: true })).toBeHidden();

    // The circle is among the shapes
    await page.getByTestId('shapes-button').tap();
    await page.getByTestId('shapes-menu').getByRole('button', { name: 'Ellipse' }).tap();
    await expect(page.getByTestId('shapes-button')).toHaveAccessibleName(/Ellipse|Circle/);
    await dragFinger(page, [400, 300], [520, 380]);
    await expect.poll(async () => (await elements(page)).map((e) => e.type)).toEqual(['ellipse']);
  });
});
