import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { mockAuthAndOpenEditor } from './helpers/auth';

/** Tables: rows and columns of words, written in and rearranged as in a spreadsheet. */

type Track = { at: number; size: number; header?: boolean };
type Table = {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  angle: number;
  rows: Record<string, Track>;
  columns: Record<string, Track>;
  cells: Record<string, { text: string; backgroundColor?: string; runs?: { bold?: boolean }[] }>;
};

const tables = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __MAVISDRAW__: { getActiveElements: () => Table[] } }).__MAVISDRAW__
      .getActiveElements()
      .filter((el) => el.type === 'table'),
  );
const table = async (page: Page) => (await tables(page))[0];
const inOrder = (tracks: Record<string, Track>) =>
  Object.entries(tracks)
    .sort(([, a], [, b]) => a.at - b.at)
    .map(([id, track]) => ({ id, ...track }));
/** What it says, row by row. */
const words = async (page: Page, of?: Table) => {
  const t = of ?? (await table(page));
  return inOrder(t.rows).map((r) =>
    inOrder(t.columns).map((c) => t.cells[`${r.id}:${c.id}`]?.text ?? ''),
  );
};
const widths = async (page: Page) =>
  inOrder((await table(page)).columns).map((c) => Math.round(c.size));

/** So long that the next click isn't the second of a double-click (500 ms in InteractionManager). */
const pause = (page: Page) => page.waitForTimeout(700);

async function at(page: Page, x: number, y: number) {
  const box = (await page.locator('canvas').last().boundingBox())!;
  return [box.x + x, box.y + y] as const;
}
/** Where a spot of the table (from its corner) is on the canvas, turned as it is. */
function onTable(t: Table, x: number, y: number) {
  const [cx, cy] = [t.width / 2, t.height / 2];
  const [cos, sin] = [Math.cos(t.angle), Math.sin(t.angle)];
  const [dx, dy] = [x - cx, y - cy];
  return [t.x + cx + dx * cos - dy * sin, t.y + cy + dx * sin + dy * cos] as const;
}
/** The middle of a cell, on the page (the view starts at the canvas's origin, at 100%). */
async function middle(page: Page, row: number, column: number) {
  const t = await table(page);
  const start = (tracks: Track[], i: number) =>
    tracks.slice(0, i).reduce((sum, track) => sum + track.size, 0) + tracks[i].size / 2;
  return at(page, ...onTable(t, start(inOrder(t.columns), column), start(inOrder(t.rows), row)));
}
async function drag(page: Page, from: readonly [number, number], to: readonly [number, number]) {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 4 });
  await page.mouse.move(...to, { steps: 4 });
  await page.mouse.up();
}
const editor = (page: Page) => page.getByRole('textbox', { name: 'Text', exact: true });
const grip = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const menuItem = (page: Page, name: string) => page.getByRole('menuitem', { name, exact: true });

/** Fill the table in from the cell being written in, with Tab between them. */
async function write(page: Page, cells: string[]) {
  for (const [i, text] of cells.entries()) {
    await expect(editor(page)).toBeFocused();
    if (i > 0) await page.keyboard.press('Tab');
    await page.keyboard.type(text);
  }
}

/** A click with the table tool, filled in with two rows, its first cell picked. */
async function filled(page: Page) {
  await page.keyboard.press('Shift+T');
  await page.mouse.click(...(await at(page, 520, 320)));
  await write(page, ['Name', 'Team', 'On call', 'Ada', 'Payments', 'Mon', 'Lin', 'Search', 'Tue']);
  await page.keyboard.press('Escape');
  await expect(editor(page)).toHaveCount(0);
}

test.describe('Tables', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuthAndOpenEditor(page);
  });

  test('it makes room as it’s written in: whole words, and nothing covered', async ({ page }) => {
    await filled(page);
    const before = await table(page);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    // A box close below it, and one on its right
    for (const [key, x, y] of [
      ['r', before.x + 20, before.y + before.height + 30],
      ['e', before.x + before.width + 30, before.y + 10],
    ] as const) {
      await page.keyboard.press(key);
      await drag(page, await at(page, x, y), await at(page, x + 80, y + 50));
      await page.keyboard.press('Escape');
    }
    const box = async (type: string) => {
      const all = await page.evaluate(() =>
        (
          window as unknown as { __MAVISDRAW__: { getActiveElements: () => Table[] } }
        ).__MAVISDRAW__.getActiveElements(),
      );
      return all.find((el) => el.type === type)!;
    };
    const [below, beside] = [await box('rectangle'), await box('ellipse')];

    // The last cell: a long name, then on from it with Tab, twice
    await page.mouse.dblclick(...(await middle(page, 2, 2)));
    await expect(editor(page)).toBeFocused();
    await page.keyboard.press('Control+a');
    await page.keyboard.type('in_reply_to_account_id');
    for (const text of ['Sam', 'Billing', 'Wed', 'Kim']) {
      await page.keyboard.press('Tab');
      await page.keyboard.type(text);
    }
    await page.keyboard.press('Escape');

    const after = await table(page);
    expect(inOrder(after.rows)).toHaveLength(5);
    // Its rows are one line high: no name was broken in two
    const [first, , third] = inOrder(after.rows);
    expect(third.size).toBe(first.size);
    const wider = after.width - before.width;
    expect(wider).toBeGreaterThan(20);
    expect((await box('ellipse')).x).toBeCloseTo(beside.x + wider, 0);
    const moved = await box('rectangle');
    expect(moved.x).toBe(below.x);
    expect(moved.y).toBeGreaterThanOrEqual(after.y + after.height + 10);
  });

  test('drawn with a click, filled in from the first cell with Tab', async ({ page }) => {
    await page.getByRole('button', { name: 'Table', exact: true }).click();
    await page.mouse.click(...(await at(page, 520, 320)));
    await expect(editor(page)).toBeFocused();
    expect(await words(page)).toEqual(Array(3).fill(['', '', '']));

    await write(page, [
      'Name',
      'Team',
      'On call',
      'Ada',
      'Payments',
      'Mon',
      'Lin',
      'Search',
      'Tue',
    ]);
    // On from the last cell: another row
    await page.keyboard.press('Tab');
    await page.keyboard.type('Sam');
    await page.keyboard.press('Escape');
    await expect
      .poll(() => words(page))
      .toEqual([
        ['Name', 'Team', 'On call'],
        ['Ada', 'Payments', 'Mon'],
        ['Lin', 'Search', 'Tue'],
        ['Sam', '', ''],
      ]);
    // Titles are bold, the rest isn't
    const t = await table(page);
    const cell = (text: string) => Object.values(t.cells).find((c) => c.text === text)!;
    expect(cell('Team').runs?.[0].bold).toBe(true);
    expect(cell('Payments').runs).toBeUndefined();
  });

  test('drawn as large as you drag, with cells to fill it', async ({ page }) => {
    await page.keyboard.press('Shift+T');
    await drag(page, await at(page, 250, 200), await at(page, 810, 420));
    await expect(editor(page)).toBeFocused();
    const t = await table(page);
    expect([Math.round(t.width), Math.round(t.height)]).toEqual([560, 220]);
    expect([Object.keys(t.columns).length, Object.keys(t.rows).length]).toEqual([4, 5]);
  });

  test('one click picks the table, the next a cell, and the next writes in it', async ({
    page,
  }) => {
    await filled(page);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('table-controls')).toHaveCount(0);

    const ada = await middle(page, 1, 0);
    await page.mouse.click(...ada);
    await expect(grip(page, 'Move the table')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Clear cell', exact: true })).toHaveCount(0);
    await pause(page);
    await page.mouse.click(...ada);
    await expect(page.getByRole('button', { name: 'Clear cell', exact: true })).toBeVisible();
    await expect(editor(page)).toHaveCount(0);
    await pause(page);
    await page.mouse.click(...ada);
    await expect(editor(page)).toHaveText('Ada');
    await page.keyboard.type(' L');
    // Enter: the cell below
    await page.keyboard.press('Enter');
    await expect(editor(page)).toHaveText('Lin');
    // What's there is picked, to type over; Shift+Enter: another line after it
    await page.keyboard.press('End');
    await page.keyboard.press('Shift+Enter');
    await page.keyboard.type('Lead');
    await page.keyboard.press('Escape');
    expect((await words(page)).map((row) => row[0])).toEqual(['Name', 'Ada L', 'Lin\nLead']);
  });

  test('a double-click writes in the cell under it', async ({ page }) => {
    await filled(page);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.mouse.dblclick(...(await middle(page, 2, 1)));
    await expect(editor(page)).toHaveText('Search');
    await page.keyboard.type('ers');
    await page.mouse.click(...(await at(page, 300, 560)));
    expect((await words(page))[2][1]).toBe('Searchers');
  });

  test('the keyboard: arrows, typing over, clearing, whole rows', async ({ page }) => {
    await filled(page);
    // (The last cell written in is picked)
    await page.keyboard.press('ArrowUp');
    // Letters write, whatever tool they'd pick elsewhere
    await page.keyboard.type('Wed');
    await expect(editor(page)).toHaveText('Wed');
    await page.keyboard.press('Escape');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Shift+ArrowLeft');
    await page.keyboard.press('Delete');
    expect(await words(page)).toEqual([
      ['Name', 'Team', 'On call'],
      ['', '', 'Wed'],
      ['Lin', 'Search', 'Tue'],
    ]);
    await page.keyboard.press('Shift+Space');
    await expect(page.getByRole('button', { name: 'Delete row', exact: true })).toBeVisible();
    await page.keyboard.press('Alt+ArrowDown');
    await page.keyboard.press('Delete');
    expect(await words(page)).toEqual([
      ['Name', 'Team', 'On call'],
      ['Lin', 'Search', 'Tue'],
    ]);
    // Undone one by one
    for (let i = 0; i < 3; i++) await page.keyboard.press('Control+z');
    expect((await words(page))[1]).toEqual(['Ada', 'Payments', 'Wed']);
    await expect(page.getByTestId('canvas-announcer')).toHaveText(/row/i);
  });

  test('columns are sized by the line between them, or to their words', async ({ page }) => {
    await filled(page);
    const t = await table(page);
    const line = await at(page, t.x + 140, t.y + 20);
    await page.mouse.move(...line);
    const cursor = () =>
      page
        .locator('canvas')
        .last()
        .evaluate((c) => c.style.cursor);
    await expect.poll(cursor).toBe('col-resize');
    await drag(page, line, [line[0] + 60, line[1] + 4]);
    expect(await widths(page)).toEqual([200, 140, 140]);
    expect(await words(page)).toHaveLength(3);
    // One drag, one undo step
    await page.keyboard.press('Control+z');
    expect(await widths(page)).toEqual([140, 140, 140]);
    await page.mouse.dblclick(...line);
    const [fitted, second] = await widths(page);
    expect(fitted).toBeLessThan(100);
    expect(second).toBe(140);
  });

  test('rows and columns are added at the end, between others, and carried', async ({ page }) => {
    await filled(page);
    await grip(page, 'Add a column at the end').click();
    await grip(page, 'Add a row after row 1').hover();
    await grip(page, 'Add a row after row 1').click();
    expect(await words(page)).toEqual([
      ['Name', 'Team', 'On call', ''],
      ['', '', '', ''],
      ['Ada', 'Payments', 'Mon', ''],
      ['Lin', 'Search', 'Tue', ''],
    ]);
    // The new row is ready to be typed in
    await page.keyboard.type('Sam');
    await page.keyboard.press('Escape');
    expect((await words(page))[1]).toContain('Sam');

    const from = (await grip(page, 'Column 1').boundingBox())!;
    const to = (await grip(page, 'Column 3').boundingBox())!;
    const y = from.y + from.height / 2;
    await page.mouse.move(from.x + from.width / 2, y);
    await page.mouse.down();
    await page.mouse.move(to.x + 20, y + 4, { steps: 5 });
    await expect(page.getByTestId('table-drop')).toBeVisible();
    await page.mouse.up();
    await expect(page.getByTestId('table-drop')).toHaveCount(0);
    expect((await words(page))[0]).toEqual(['Team', 'Name', 'On call', '']);
    await expect(grip(page, 'Column 2')).toHaveAttribute('aria-pressed', 'true');

    // Escape puts a carried one back
    await page.mouse.move(from.x + from.width / 2, y);
    await page.mouse.down();
    await page.mouse.move(to.x + 90, y, { steps: 5 });
    await page.keyboard.press('Escape');
    await page.mouse.up();
    expect((await words(page))[0]).toEqual(['Team', 'Name', 'On call', '']);
  });

  test('the menu on a cell adds and removes rows and columns, and sets titles', async ({
    page,
  }) => {
    await filled(page);
    const open = async (row: number, column: number) =>
      page.mouse.click(...(await middle(page, row, column)), { button: 'right' });
    await open(1, 1);
    await menuItem(page, 'Insert column left').click();
    expect((await words(page))[1]).toEqual(['Ada', '', 'Payments', 'Mon']);
    await open(1, 1);
    await menuItem(page, 'Delete column').click();
    await open(1, 1);
    await menuItem(page, 'Delete row').click();
    expect(await words(page)).toEqual([
      ['Name', 'Team', 'On call'],
      ['Lin', 'Search', 'Tue'],
    ]);
    await open(1, 0);
    const titles = page.getByRole('menuitemcheckbox', { name: 'First column is titles' });
    await expect(titles).toHaveAttribute('aria-checked', 'false');
    await titles.click();
    const t = await table(page);
    expect(inOrder(t.columns).map((c) => !!c.header)).toEqual([true, false, false]);
    await open(0, 0);
    await menuItem(page, 'Delete table').click();
    expect(await tables(page)).toEqual([]);
  });

  test('cells merge into one, are written in as one, and come apart', async ({ page }) => {
    await filled(page);
    // "Payments" to "Tue": two rows by two columns
    await drag(page, await middle(page, 1, 1), await middle(page, 2, 2));
    await page.getByRole('button', { name: 'Merge cells' }).click();
    expect(await words(page)).toEqual([
      ['Name', 'Team', 'On call'],
      ['Ada', 'Payments\nMon\nSearch\nTue', ''],
      ['Lin', '', ''],
    ]);
    // Its middle, where four cells met, is it: pressed again, it's written in
    const [x, y] = await middle(page, 1, 1);
    const [x2, y2] = await middle(page, 2, 2);
    await pause(page);
    await page.mouse.click((x + x2) / 2, (y + y2) / 2);
    await expect(editor(page)).toBeFocused();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('Everyone');
    // On to the next cell that isn't part of it
    await page.keyboard.press('Tab');
    await page.keyboard.type('Bo');
    await page.keyboard.press('Escape');
    expect((await words(page)).slice(1)).toEqual([
      ['Ada', 'Everyone', ''],
      ['Bo', '', ''],
    ]);
    // Arrows step over it, and it's picked whole
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('button', { name: 'Split merged cells' })).toBeVisible();
    // A column it's over is still that column
    await grip(page, 'Column 3').click();
    await page.keyboard.press('Delete');
    expect((await words(page))[1]).toEqual(['Ada', 'Everyone']);
    await page.mouse.click(...(await middle(page, 2, 1)), { button: 'right' });
    await menuItem(page, 'Split merged cells').click();
    await expect(page.getByRole('button', { name: 'Merge cells' })).toBeVisible();
    // Undone one by one: split, the column, "Bo", "Everyone"
    for (let i = 0; i < 4; i++) await page.keyboard.press('ControlOrMeta+z');
    expect((await words(page))[1]).toEqual(['Ada', 'Payments\nMon\nSearch\nTue', '']);
  });

  test('a connector joins a row, and stays at it as rows come and go', async ({ page }) => {
    await filled(page);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    const t = await table(page);
    const [, ada] = await middle(page, 1, 0);
    const [right] = await at(page, t.x + t.width, 0);
    // Out of the dot beside Ada's row, to nothing in particular
    await page.mouse.move(right - 20, ada + 5);
    await drag(page, [right + 14, ada], [right + 180, ada + 90]);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    const start = () =>
      page.evaluate(() => {
        type Arrow = {
          type: string;
          y: number;
          points: number[][];
          startBinding: { track?: object };
        };
        const arrow = (
          window as unknown as { __MAVISDRAW__: { getActiveElements: () => Arrow[] } }
        ).__MAVISDRAW__
          .getActiveElements()
          .find((el) => el.type === 'arrow')!;
        return { y: Math.round(arrow.y + arrow.points[0][1]), track: arrow.startBinding.track };
      });
    const adaRow = inOrder(t.rows)[1].id;
    expect(await start()).toEqual({
      y: Math.round(ada - (await at(page, 0, 0))[1]),
      track: { axis: 'row', id: adaRow, along: 0.5 },
    });
    // A row above it
    await page.mouse.click(...(await middle(page, 1, 0)), { button: 'right' });
    await menuItem(page, 'Insert row above').click();
    expect((await words(page))[2][0]).toBe('Ada');
    const now = (await middle(page, 2, 0))[1] - (await at(page, 0, 0))[1];
    expect((await start()).y).toBe(Math.round(now));
  });

  test('rows point to each other: tables above each other, and one to itself', async ({ page }) => {
    // Orders above customers, a column narrower
    await filled(page);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    const orders = await table(page);
    await page.keyboard.press('Shift+T');
    await page.mouse.click(...(await at(page, orders.x + 230, 560)));
    await write(page, ['Team', 'Lead', 'Room', 'Search', 'Ada', '4']);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    const teams = (await tables(page)).find((t) => t.id !== orders.id)!;
    const spot = (t: Table, row: number, x: number) => {
      const rows = inOrder(t.rows);
      const above = rows.slice(0, row).reduce((sum, r) => sum + r.size, 0);
      return at(page, t.x + x, t.y + above + rows[row].size / 2);
    };
    type End = { elementId: string; anchor: number[]; track: { id: string } };
    type Arrow = { type: string; startBinding: End; endBinding: End };
    const last = () =>
      page.evaluate(() => {
        const all = (
          window as unknown as { __MAVISDRAW__: { getActiveElements: () => Arrow[] } }
        ).__MAVISDRAW__.getActiveElements();
        const { startBinding: from, endBinding: to } = all.filter((el) => el.type === 'arrow').pop()!; // prettier-ignore
        return [from, to].map((end) => [end.elementId, end.track?.id, end.anchor?.[0]]);
      });
    const rowOf = (t: Table, i: number) => inOrder(t.rows)[i].id;

    // Lin's row, from its right side to anywhere in the row of Lin's team
    await page.keyboard.press('a');
    await drag(page, await spot(orders, 2, orders.width), await spot(teams, 1, 60));
    expect(await last()).toEqual([
      [orders.id, rowOf(orders, 2), 1],
      [teams.id, rowOf(teams, 1), 1],
    ]);
    await page.keyboard.press('Escape');

    // From Lin's row to Ada's: out of the table's left side, and back in
    await page.keyboard.press('a');
    await drag(page, await spot(orders, 2, 0), await spot(orders, 1, 40));
    expect(await last()).toEqual([
      [orders.id, rowOf(orders, 2), 0],
      [orders.id, rowOf(orders, 1), 0],
    ]);
    // …beside it, where it can be clicked
    await page.keyboard.press('Escape');
    const [, from] = await spot(orders, 2, 0);
    const [left, to] = await spot(orders, 1, 0);
    await page.mouse.click(left - 20, (from + to) / 2);
    await page.keyboard.press('Delete');
    expect(await last()).toEqual([
      [orders.id, rowOf(orders, 2), 1],
      [teams.id, rowOf(teams, 1), 1],
    ]);
    await page.keyboard.press('Control+z');
    expect((await last())[1][0]).toBe(orders.id);
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/rows-joined.png` });
  });

  test('a note dropped in a cell is in it: the cell makes room, and takes it along', async ({
    page,
  }) => {
    await filled(page);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    const t = await table(page);
    const note = () =>
      page.evaluate(() => {
        type El = { stencil?: string; x: number; y: number; width: number; height: number };
        const { getActiveElements } = (
          window as unknown as { __MAVISDRAW__: { getActiveElements: () => El[] } }
        ).__MAVISDRAW__;
        const el = getActiveElements().find((e) => e.stencil === 'sticky-note')!;
        return { x: el.x, y: el.y, width: el.width, height: el.height };
      });
    // Drawn beside the table, then dragged onto its second row
    await page.keyboard.press('n');
    await page.mouse.click(...(await at(page, t.x + t.width + 200, t.y + 100)));
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    const n = await note();
    const from = await at(page, n.x + n.width / 2, n.y + n.height / 2);
    await drag(page, from, await middle(page, 1, 1));
    const bounds = async (row: number, column: number) => {
      const { x, y, rows, columns } = await table(page);
      const along = (tracks: typeof rows, i: number) => {
        const sizes = inOrder(tracks).map((track) => track.size);
        const start = sizes.slice(0, i).reduce((sum, size) => sum + size, 0);
        return [start, start + sizes[i]];
      };
      const [top, bottom] = along(rows, row);
      const [left, right] = along(columns, column);
      return { left: x + left, right: x + right, top: y + top, bottom: y + bottom };
    };
    const inCell = async (row: number, column: number) => {
      const [box, el] = [await bounds(row, column), await note()];
      expect(el.x).toBeGreaterThan(box.left);
      expect(el.x + el.width).toBeLessThan(box.right);
      expect(el.y).toBeGreaterThan(box.top);
      expect(el.y + el.height).toBeLessThan(box.bottom);
    };
    await inCell(1, 1);
    // A row above it, then the table moved, then its row deleted
    await page.keyboard.press('Escape');
    await page.mouse.click(...(await middle(page, 1, 0)), { button: 'right' });
    await menuItem(page, 'Insert row above').click();
    await inCell(2, 1);
    await page.keyboard.press('Escape');
    await page.keyboard.press('ArrowRight');
    await inCell(2, 1);
    await page.mouse.click(...(await middle(page, 2, 0)), { button: 'right' });
    await menuItem(page, 'Delete row').click();
    await expect.poll(() => note().catch(() => null)).toBeNull();
    await page.keyboard.press('ControlOrMeta+z');
    await inCell(2, 1);
  });

  test('moves as one, and resizes with its cells', async ({ page }) => {
    await filled(page);
    const before = await table(page);
    // By its corner while cells are picked, by anywhere on it otherwise
    const corner = (await grip(page, 'Move the table').boundingBox())!;
    await drag(page, [corner.x + 8, corner.y + 8], [corner.x + 68, corner.y + 48]);
    let now = await table(page);
    expect([now.x - before.x, now.y - before.y].map(Math.round)).toEqual([60, 40]);
    const [cx, cy] = await middle(page, 1, 1);
    await drag(page, [cx, cy], [cx - 100, cy - 60]);
    now = await table(page);
    expect([now.x - before.x, now.y - before.y].map(Math.round)).toEqual([-40, -20]);

    const [x, y] = await at(page, now.x + now.width + 4, now.y + now.height + 4);
    await drag(page, [x, y], [x + 210, y + 66]);
    const larger = await table(page);
    expect(Math.round(larger.width)).toBe(Math.round(now.width + 210));
    expect(new Set(await widths(page)).size).toBe(1);
  });

  test('turns with what’s in its cells, and works the same turned', async ({ page }) => {
    await filled(page);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    const note = () =>
      page.evaluate(() =>
        (window as unknown as { __MAVISDRAW__: { getActiveElements: () => Table[] } }).__MAVISDRAW__
          .getActiveElements()
          .find((el) => el.type === 'rectangle')!,
      );
    // A note in "Search"
    await page.keyboard.press('n');
    await page.mouse.click(...(await at(page, 150, 560)));
    await page.keyboard.press('Escape');
    const [nx, ny] = await at(page, 150, 560);
    await drag(page, [nx, ny], await middle(page, 2, 1));
    await page.keyboard.press('Escape');
    await page.mouse.click(...(await middle(page, 0, 0)));
    const before = await table(page);

    // By the handle off its bottom left corner, in steps of 15°
    const about = async (t: Table, x: number, y: number) => at(page, ...onTable(t, x, y));
    const handle = await about(before, -22, before.height + 22);
    const to = await about({ ...before, angle: Math.PI / 6 }, -22, before.height + 22);
    await page.keyboard.down('Shift');
    await drag(page, handle, to);
    await page.keyboard.up('Shift');
    const turned = await table(page);
    expect(turned.angle).toBeCloseTo(Math.PI / 6, 5);
    expect([turned.x, turned.y].map(Math.round)).toEqual([before.x, before.y].map(Math.round));
    const held = await note();
    expect(held.angle).toBeCloseTo(Math.PI / 6, 5);
    const centre = await at(page, held.x + held.width / 2, held.y + held.height / 2);
    const cell = await middle(page, 2, 1);
    expect(Math.hypot(centre[0] - cell[0], centre[1] - cell[1])).toBeLessThan(3);

    // A cell is picked, and written in, where it's drawn
    const ada = await middle(page, 1, 0);
    await page.mouse.click(...ada);
    await pause(page);
    await page.mouse.click(...ada);
    await expect(editor(page)).toBeFocused();
    const box = (await editor(page).boundingBox())!;
    expect(Math.abs(box.x + box.width / 2 - ada[0])).toBeLessThan(6);
    expect(Math.abs(box.y + box.height / 2 - ada[1])).toBeLessThan(6);
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('Grace');
    await page.keyboard.press('Escape');
    expect((await words(page))[1]).toEqual(['Grace', 'Payments', 'Mon']);

    // Its lines, + buttons and handles go with it, and its top left corner stays put
    const corner = async () => onTable(await table(page), 0, 0).map(Math.round);
    const stays = await corner();
    const [first, ...others] = await widths(page);
    const now = await table(page);
    await drag(page, await about(now, first, 20), await about(now, first + 50, 20));
    expect(await widths(page)).toEqual([first + 50, ...others]);
    expect(await corner()).toEqual(stays);
    await grip(page, 'Add a row at the end').click();
    expect((await words(page)).length).toBe(4);
    expect(await corner()).toEqual(stays);

    // Carried by its handle, a row goes where it's let go on the turned page
    const row = (await grip(page, 'Row 2').boundingBox())!;
    const from = [row.x + row.width / 2, row.y + row.height / 2] as const;
    const t = await table(page);
    await drag(page, from, await about(t, -12, t.height - 4));
    expect((await words(page)).map((r) => r[0])).toEqual(['Name', 'Lin', '', 'Grace']);

    // Resized by its right side, its left one stays
    const whole = await table(page);
    await page.keyboard.press('Escape');
    const side = await about(whole, whole.width + 4, 90);
    await drag(page, side, await about(whole, whole.width + 104, 90));
    const larger = await table(page);
    expect([larger.width, larger.height].map(Math.round)).toEqual(
      [whole.width + 100, whole.height].map(Math.round),
    );
    expect(await corner()).toEqual(stays);
  });

  test('colours go on the picked cells, or on the table', async ({ page }) => {
    await filled(page);
    await page.getByRole('button', { name: 'Cell colour' }).click();
    await page
      .getByTestId('selection-palette')
      .getByRole('button', { name: 'Light green' })
      .click();
    const t = await table(page);
    const green = Object.values(t.cells).filter((c) => c.backgroundColor);
    expect(green.map((c) => [c.text, c.backgroundColor])).toEqual([['Tue', '#b2f2bb']]);
  });

  test('cells copied from a spreadsheet land in the table, or make one', async ({ page }) => {
    const paste = (text: string, html = '') =>
      page.evaluate(
        ([plain, rich]) => {
          const data = new DataTransfer();
          data.setData('text/plain', plain);
          if (rich) data.setData('text/html', rich);
          document.dispatchEvent(
            new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
          );
        },
        [text, html],
      );
    await page.mouse.move(...(await at(page, 520, 320)));
    await paste(
      'Part\tQty\nBolt\t12',
      '<table><tr><td><b>Part</b></td><td>Qty</td></tr><tr><td>Bolt</td><td>12</td></tr></table>',
    );
    expect(await words(page)).toEqual([
      ['Part', 'Qty'],
      ['Bolt', '12'],
    ]);
    // Into its last cell, growing it
    await page.keyboard.press('Enter');
    await page.keyboard.press('Control+ArrowDown');
    await page.keyboard.press('Control+ArrowRight');
    await paste('8\tin stock\n9\tordered');
    expect(await words(page)).toEqual([
      ['Part', 'Qty', ''],
      ['Bolt', '8', 'in stock'],
      ['', '9', 'ordered'],
    ]);
  });

  test('a CSV file dropped on the canvas is a table; sorted, striped, and saved again', async ({
    page,
  }) => {
    await page.evaluate(() => {
      const data = new DataTransfer();
      data.items.add(new File(['Part,Qty\nBolt,120\nNut,9\nCog,35\n'], 'parts.csv'));
      const canvas = document.querySelector('canvas')!;
      const { left, top } = canvas.getBoundingClientRect();
      const at = { clientX: left + 500, clientY: top + 300, bubbles: true, cancelable: true };
      canvas.dispatchEvent(new DragEvent('drop', { ...at, dataTransfer: data }));
    });
    await expect.poll(async () => (await tables(page)).length).toBe(1);
    const t = await table(page);
    const [x, y] = await at(page, t.x + t.width / 2, t.y + t.height / 2);
    const box = (await page.locator('canvas').first().boundingBox())!;
    expect([Math.round(x - box.x), Math.round(y - box.y)]).toEqual([500, 300]);

    // By its numbers, not their letters; the titles stay on top
    await page.getByRole('button', { name: 'Column 2', exact: true }).click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Sort smallest first' }).click();
    expect((await words(page)).map((row) => row[0])).toEqual(['Part', 'Nut', 'Cog', 'Bolt']);

    await page.getByRole('button', { name: 'Row 2', exact: true }).click();
    await page.keyboard.press('Control+d');
    expect((await words(page)).map((row) => row[0])).toEqual(['Part', 'Nut', 'Nut', 'Cog', 'Bolt']);

    await page.getByRole('toolbar').getByRole('button', { name: 'All styles' }).click();
    // (All of the panel's in its width: with words, their formats too)
    const sideways = await page
      .getByTestId('style-panel')
      .evaluate((panel) => panel.scrollWidth - panel.clientWidth);
    expect(sideways).toBe(0);
    await page.getByRole('button', { name: 'Shade every other row' }).click();
    await page.getByRole('button', { name: 'Lines between rows' }).click();
    expect(await table(page)).toMatchObject({ striped: true, lines: 'rows' });
    const { height } = await table(page);
    const compact = page.getByRole('button', { name: 'Less room around the words' });
    await compact.click();
    await expect(compact).toHaveAttribute('aria-pressed', 'true');
    expect((await table(page)).height).toBeLessThan(height * 0.75);
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/compact.png` });

    await page.getByRole('button', { name: 'Row 3', exact: true }).click({ button: 'right' });
    const saving = page.waitForEvent('download');
    await page.getByRole('menuitem', { name: 'Save as CSV' }).click();
    const file = await saving;
    expect(file.suggestedFilename()).toBe('Part-Qty.csv');
    const saved = await readFile(await file.path(), 'utf8');
    expect(saved.replace(/\r\n/g, '|')).toBe('\uFEFFPart,Qty|Nut,9|Nut,9|Cog,35|Bolt,120|');
  });

  test('entities from draw.io are tables, joined at their rows, and nothing is covered', async ({
    page,
  }) => {
    const entity = (id: string, name: string, keys: string[], y: number) => {
      const rows = keys.map(
        (key) => `<tr><td>${key === 'id' ? 'PK' : ''}</td><td>${key}</td></tr>`,
      );
      const label = `<div style="width:100%;background:#e4e4e4">${name}</div><table style="width:100%">${rows.join('')}</table>`;
      const value = label.replace(/"/g, '&quot;').replace(/</g, '&lt;');
      return (
        `<mxCell id="${id}" value="${value}" style="html=1;align=left;verticalAlign=top;overflow=fill;" vertex="1" parent="1">` +
        `<mxGeometry x="40" y="${y}" width="160" height="70" as="geometry"/></mxCell>`
      );
    };
    const file =
      '<mxfile><diagram name="P"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>' +
      entity('a', 'Order', ['id', 'customer_id', 'placed_at', 'total', 'currency'], 40) +
      entity('b', 'Customer', ['id', 'name'], 120) +
      '<mxCell id="e" style="exitX=1;exitY=0.4;entryX=1;entryY=0.4;edgeStyle=entityRelationEdgeStyle;" edge="1" parent="1" source="a" target="b"/>' +
      '</root></mxGraphModel></diagram></mxfile>';
    await page.locator('#import-file-input').setInputFiles({
      name: 'er.drawio',
      mimeType: 'application/xml',
      buffer: Buffer.from(file),
    });
    await expect(page.getByTestId('toast')).toContainText('Imported 2 shapes');
    const [order, customer] = await tables(page);
    expect(await words(page, order)).toEqual([
      ['Order', ''],
      ['PK', 'id'],
      ['', 'customer_id'],
      ['', 'placed_at'],
      ['', 'total'],
      ['', 'currency'],
    ]);
    expect(await words(page, customer)).toEqual([
      ['Customer', ''],
      ['PK', 'id'],
      ['', 'name'],
    ]);
    // More rows than its box had room for: what's below it went down
    expect(order.height).toBeGreaterThan(100);
    expect(customer.y).toBeGreaterThan(order.y + order.height);
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/entities.png` });
  });

  test('cells keep their colours from Excel, and between tables here', async ({ page }) => {
    // As Excel has it: by class, with a picture of the cells beside them
    await page.mouse.move(...(await at(page, 520, 320)));
    await page.evaluate(() => {
      const data = new DataTransfer();
      data.setData('text/plain', 'Part\tQty\nBolt\t12');
      data.setData(
        'text/html',
        '<html><head><style><!--td {color:black;} .xl65 {background:yellow;color:red;font-weight:700;}--></style></head>' +
          '<body><table><tr><td>Part</td><td>Qty</td></tr>' +
          '<tr><td class=xl65>Bolt</td><td align=right>12</td></tr></table></body></html>',
      );
      data.items.add(new File([new Uint8Array([1])], 'image.png', { type: 'image/png' }));
      document.dispatchEvent(
        new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
      );
    });
    const cell = async (text: string) =>
      Object.values((await table(page)).cells).filter((c) => c.text === text);
    await expect.poll(async () => (await tables(page)).length).toBe(1);
    expect(await cell('Bolt')).toEqual([
      expect.objectContaining({ backgroundColor: '#ffff00', strokeColor: '#ff0000' }),
    ]);
    expect(await cell('12')).toEqual([{ text: '12', textAlign: 'right' }]);

    // Through the clipboard, onto the cell beside it
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Control+c');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Control+v');
    await expect.poll(async () => (await cell('Bolt')).length).toBe(2);
    const [from, to] = await cell('Bolt');
    expect(to).toEqual(from);
  });

  test('a word in a table is found, and its cell picked', async ({ page }) => {
    await filled(page);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+k');
    await page.keyboard.type('paym');
    await page.getByRole('option', { name: /Payments.*Table in/ }).click();
    await expect(page.getByRole('button', { name: 'Clear cell', exact: true })).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(editor(page)).toHaveText('Payments');
  });

  test('arrows join its edge; locked, nothing in it changes', async ({ page }) => {
    await filled(page);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    const t = await table(page);
    await page.keyboard.press('a');
    const end = await at(page, t.x + t.width - 6, t.y + 100);
    await drag(page, [end[0] + 200, end[1] + 120], end);
    const arrow = await page.evaluate(() =>
      (
        window as unknown as {
          __MAVISDRAW__: {
            getActiveElements: () => { type: string; endBinding?: { elementId: string } }[];
          };
        }
      ).__MAVISDRAW__
        .getActiveElements()
        .find((el) => el.type === 'arrow'),
    );
    expect(arrow?.endBinding?.elementId).toBe(t.id);

    await page.keyboard.press('Escape');
    await page.mouse.click(...(await middle(page, 1, 1)));
    await page.keyboard.press('Control+Shift+l');
    await expect(page.getByRole('button', { name: 'Unlock', exact: true })).toBeVisible();
    await expect(page.getByTestId('table-controls')).toHaveCount(0);
    await pause(page);
    await page.mouse.dblclick(...(await middle(page, 1, 1)));
    await page.keyboard.type('x');
    await expect(editor(page)).toHaveCount(0);
    expect((await words(page))[1]).toEqual(['Ada', 'Payments', 'Mon']);
  });

  test('on a narrow screen, the view follows the cell being written in', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 780 });
    await page.keyboard.press('Shift+T');
    await page.mouse.click(...(await at(page, 200, 300)));
    const inView = async () => {
      const box = await editor(page).boundingBox();
      const tools = (await page.getByTestId('toolbar').boundingBox())!;
      return !!box && box.x >= 0 && box.x + box.width <= 390 && box.y + box.height < tools.y;
    };
    await expect.poll(inView).toBe(true);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect.poll(inView).toBe(true);
    await page.keyboard.press('Tab');
    await expect.poll(inView).toBe(true);
  });
});
