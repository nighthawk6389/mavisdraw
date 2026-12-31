import { readFile } from 'node:fs/promises';
import { test, expect, type Page } from '@playwright/test';
import { mockAuthAndOpenEditor } from './helpers/auth';
import { viewIsStill } from './helpers/canvas';
import { choose } from './helpers/select';

/** A database's tables: from Mermaid's `erDiagram` and back to one, and drawn by hand. */

type Track = { at: number; size: number };
type End = { elementId: string; anchor?: [number, number]; track?: { axis: string; id: string } };
type El = {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rows: Record<string, Track>;
  columns: Record<string, Track>;
  cells: Record<string, { text: string }>;
  points: [number, number][];
  startBinding: End;
  endBinding: End;
  startArrowhead: string;
  endArrowhead: string;
};
type Hooks = {
  getActiveElements: () => El[];
  getViewport: () => { scrollX: number; scrollY: number; zoom: number };
};

const all = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __MAVISDRAW__: Hooks }).__MAVISDRAW__.getActiveElements(),
  );
const inOrder = (tracks: Record<string, Track>) =>
  Object.entries(tracks)
    .sort(([, a], [, b]) => a.at - b.at)
    .map(([id]) => id);
const words = (t: El) =>
  inOrder(t.rows).map((r) => inOrder(t.columns).map((c) => t.cells[`${r}:${c}`]?.text ?? ''));
const tables = async (page: Page) =>
  new Map((await all(page)).filter((el) => el.type === 'table').map((t) => [words(t)[0][0], t]));

/** What the words of a connector's row are, and how high the connector is in it (0–1). */
function joined(t: El, end: End) {
  const ids = inOrder(t.rows);
  const at = ids.indexOf(end.track!.id);
  const top = ids.slice(0, at).reduce((sum, id) => sum + t.rows[id].size, 0);
  const within = (end.anchor![1] * t.height - top) / t.rows[ids[at]].size;
  return { row: words(t)[at], within: Math.round(within * 100) / 100 };
}

async function onPage(page: Page, x: number, y: number) {
  const box = (await page.locator('canvas').last().boundingBox())!;
  const view = await page.evaluate(() =>
    (window as unknown as { __MAVISDRAW__: Hooks }).__MAVISDRAW__.getViewport(),
  );
  return [box.x + x * view.zoom + view.scrollX, box.y + y * view.zoom + view.scrollY] as const;
}

async function pasteText(page: Page, text: string) {
  const box = (await page.locator('canvas').last().boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.evaluate((t) => {
    const data = new DataTransfer();
    data.setData('text/plain', t);
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }));
  }, text);
}

const MODEL = `erDiagram
  customers {
    uuid id PK
    text email UK
  }
  orders {
    uuid id PK
    uuid customer_id FK
    timestamp placed_at
  }
  customers ||--o{ orders : places
`;

test.describe('Data models', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuthAndOpenEditor(page);
  });

  test('an erDiagram pasted is tables joined at their rows, and exports as one', async ({
    page,
  }) => {
    await pasteText(page, MODEL);
    await expect(page.getByTestId('toast')).toContainText('Imported 2 tables from Mermaid');
    const [customers, orders] = await tables(page).then((t) => [
      t.get('customers')!,
      t.get('orders')!,
    ]);
    expect(words(orders)).toEqual([
      ['orders', '', ''],
      ['PK', 'id', 'uuid'],
      ['FK', 'customer_id', 'uuid'],
      ['', 'placed_at', 'timestamp'],
    ]);
    expect(customers.x + customers.width).toBeLessThan(orders.x);

    const arrow = async () => (await all(page)).find((el) => el.type === 'arrow')!;
    const drawn = await arrow();
    expect([drawn.startArrowhead, drawn.endArrowhead]).toEqual(['one', 'zero-or-many']);
    expect(joined(customers, drawn.startBinding)).toEqual({
      row: ['PK', 'id', 'uuid'],
      within: 0.5,
    });
    expect(joined(orders, drawn.endBinding)).toEqual({
      row: ['FK', 'customer_id', 'uuid'],
      within: 0.5,
    });

    // Its connector goes along with a table that's moved, still at the row
    await page.keyboard.press('Escape');
    const from = await onPage(page, orders.x + 30, orders.y + 8);
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move(from[0] + 40, from[1] + 70, { steps: 5 });
    await page.mouse.up();
    const moved = (await tables(page)).get('orders')!;
    expect(moved.y).toBeGreaterThan(orders.y + 40);
    const after = await arrow();
    const tip = after.points.at(-1)!;
    expect(joined(moved, after.endBinding).within).toBe(0.5);
    expect(after.y + tip[1]).toBeCloseTo(moved.y + after.endBinding.anchor![1] * moved.height, 0);

    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+Shift+E');
    await choose(page.getByTestId('export-format'), 'Mermaid (.mmd)');
    const downloading = page.waitForEvent('download');
    await page
      .getByRole('dialog', { name: 'Export' })
      .getByRole('button', { name: 'Export', exact: true })
      .click();
    const text = await readFile((await (await downloading).path())!, 'utf8');
    expect(text).toMatch(/^erDiagram\n/);
    expect(text).toContain('    uuid customer_id FK\n');
    expect(text).toContain('customers ||--o{ orders : "places"');
  });

  test('a database table from the library is in view and ready to fill in', async ({ page }) => {
    await page.getByTestId('library-button').click();
    const panel = page.getByTestId('library-panel');
    await panel.getByRole('searchbox', { name: 'Search the library' }).fill('schema');
    const tile = panel.getByRole('button', { name: 'Add Database table' });
    // Several in a row go beside each other
    await tile.click();
    await tile.click();
    const [first, second] = (await all(page)).filter((el) => el.type === 'table');
    expect(words(first)[0][0]).toBe('table_name');
    const apart =
      second.x >= first.x + first.width ||
      second.x + second.width <= first.x ||
      second.y >= first.y + first.height ||
      second.y + second.height <= first.y;
    expect(apart).toBe(true);
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);

    // The last one's picked: a click in its title writes there
    const title = await onPage(page, second.x + 40, second.y + second.height / 8);
    await page.mouse.click(...title);
    await page.keyboard.type('invoices');
    await page.keyboard.press('Escape');
    await expect.poll(async () => (await tables(page)).has('invoices')).toBe(true);
  });

  test('and from the command palette', async ({ page }) => {
    await page.keyboard.press('Control+k');
    const palette = page.getByRole('dialog', { name: 'Command palette' });
    await expect(palette).toBeVisible();
    await page.keyboard.type('database table');
    await palette.getByRole('option', { name: /Database table/ }).click();
    await expect.poll(async () => (await tables(page)).has('table_name')).toBe(true);
  });

  test('a big one is laid out to be seen whole, and there’s room to step back further', async ({
    page,
  }) => {
    // Everything in it belongs to an account: one column of them would be 9,000 px high
    const names = Array.from({ length: 60 }, (_, i) => `account_thing_${i}`);
    const fields = '{\n    bigint id PK\n    bigint account_id FK\n  }';
    const model = names.map((n) => `  ${n} ${fields}\n  accounts ||--o{ ${n} : has`).join('\n');
    await pasteText(page, `erDiagram\n  accounts ${fields}\n${model}\n`);
    await expect(page.getByTestId('toast')).toContainText('Imported 61 tables from Mermaid');
    await viewIsStill(page);

    const canvas = (await page.locator('canvas').last().boundingBox())!;
    const drawn = Array.from((await tables(page)).values());
    expect(drawn).toHaveLength(61);
    for (const t of drawn) {
      const [left, top] = await onPage(page, t.x, t.y);
      const [right, bottom] = await onPage(page, t.x + t.width, t.y + t.height);
      expect(left).toBeGreaterThanOrEqual(canvas.x);
      expect(top).toBeGreaterThanOrEqual(canvas.y);
      expect(right).toBeLessThanOrEqual(canvas.x + canvas.width);
      expect(bottom).toBeLessThanOrEqual(canvas.y + canvas.height);
    }
    const spread = (at: 'x' | 'y', size: 'width' | 'height') =>
      Math.max(...drawn.map((t) => t[at] + t[size])) - Math.min(...drawn.map((t) => t[at]));
    expect(spread('y', 'height') / spread('x', 'width')).toBeLessThan(2);

    const zoom = page.getByRole('button', { name: 'Zoom out' });
    const at = () =>
      page.evaluate(
        () => (window as unknown as { __MAVISDRAW__: Hooks }).__MAVISDRAW__.getViewport().zoom,
      );
    for (let i = 0; i < 40 && (await at()) > 0.05; i++) await zoom.click();
    expect(await at()).toBeLessThanOrEqual(0.05);
  });
});
