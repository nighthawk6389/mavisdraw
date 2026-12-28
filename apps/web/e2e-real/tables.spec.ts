import { test, expect, type Page } from '@playwright/test';
import {
  apiCreateProject,
  interactiveCanvas,
  openProject,
  registerUser,
  twoPeople,
  waitForSaved,
} from './helpers';

type Table = {
  type: string;
  rows: Record<string, { at: number }>;
  columns: Record<string, { at: number }>;
  cells: Record<string, { text: string }>;
};

/** What the page's table says, row by row. */
const words = (page: Page) =>
  page.evaluate(() => {
    const table = (
      window as unknown as { __MAVISDRAW__: { getActiveElements: () => Table[] } }
    ).__MAVISDRAW__
      .getActiveElements()
      .find((el) => el.type === 'table');
    if (!table) return null;
    const inOrder = (tracks: Table['rows']) =>
      Object.keys(tracks).sort((a, b) => tracks[a].at - tracks[b].at);
    return inOrder(table.rows).map((r) =>
      inOrder(table.columns).map((c) => table.cells[`${r}:${c}`]?.text ?? ''),
    );
  });

async function drawTable(page: Page, cells: string[]) {
  await page.keyboard.press('Shift+T');
  const box = (await interactiveCanvas(page).boundingBox())!;
  await page.mouse.click(box.x + 500, box.y + 300);
  for (const [i, text] of cells.entries()) {
    await expect(page.getByRole('textbox', { name: 'Text', exact: true })).toBeFocused();
    if (i > 0) await page.keyboard.press('Tab');
    await page.keyboard.type(text);
  }
  await page.keyboard.press('Escape');
}

/** Tables are kept as they were drawn, and two people can fill one in at once. */
test('a table is saved as it was drawn', async ({ page, context }) => {
  const user = await registerUser(context, 'Tabler');
  await apiCreateProject(context.request, user, 'Table Shop');
  await openProject(page, 'Table Shop');
  await drawTable(page, ['Service', 'Owner', 'Notes', 'Checkout', 'Payments']);
  await waitForSaved(page);
  await page.reload();
  await openProject(page, 'Table Shop');
  await expect
    .poll(() => words(page))
    .toEqual([
      ['Service', 'Owner', 'Notes'],
      ['Checkout', 'Payments', ''],
      ['', '', ''],
    ]);
});

test('two people write in one table while a third thing moves: all of it is kept', async ({
  browser,
}) => {
  const { ctxA, ctxB, a, b } = await twoPeople(browser, 'editor');
  await drawTable(a, ['Service', 'Owner', 'Notes', 'Checkout']);
  const start = [
    ['Service', 'Owner', 'Notes'],
    ['Checkout', '', ''],
    ['', '', ''],
  ];
  await expect.poll(() => words(b)).toEqual(start);

  // B picks the table, goes into it and writes in the last row…
  const at = (await b.evaluate(() => {
    const m = (
      window as unknown as {
        __MAVISDRAW__: {
          getActiveElements: () => { type: string; x: number; y: number }[];
          getViewport: () => { scrollX: number; scrollY: number; zoom: number };
        };
      }
    ).__MAVISDRAW__;
    const t = m.getActiveElements().find((el) => el.type === 'table')!;
    const v = m.getViewport();
    return { x: t.x * v.zoom + v.scrollX, y: t.y * v.zoom + v.scrollY, zoom: v.zoom };
  }))!;
  const box = (await interactiveCanvas(b).boundingBox())!;
  await b.mouse.dblclick(box.x + at.x + 20 * at.zoom, box.y + at.y + 110 * at.zoom);
  await b.keyboard.type('Search');
  // …as A writes beside "Checkout", and adds a row above B's
  await a.keyboard.press('ArrowRight');
  await a.keyboard.type('Payments');
  await a.keyboard.press('Escape');
  await a.getByRole('button', { name: 'Add a row after row 2', exact: true }).hover();
  await a.getByRole('button', { name: 'Add a row after row 2', exact: true }).click();
  // B is still writing in the same cell, now one further down
  await b.keyboard.type(' index');
  await b.keyboard.press('Escape');
  const both = [
    ['Service', 'Owner', 'Notes'],
    ['Checkout', 'Payments', ''],
    ['', '', ''],
    ['Search index', '', ''],
  ];
  await expect.poll(() => words(a)).toEqual(both);
  await expect.poll(() => words(b)).toEqual(both);

  // A's undo takes back A's row, not B's words
  await a.keyboard.press('Control+z');
  const undone = both.filter((_, i) => i !== 2);
  await expect.poll(() => words(a)).toEqual(undone);
  await expect.poll(() => words(b)).toEqual(undone);
  await ctxA.close();
  await ctxB.close();
});

test('two people add a row above a note at the same moment: it stays in its cell', async ({
  browser,
}) => {
  const { ctxA, ctxB, a, b } = await twoPeople(browser, 'editor');
  // B's line to the server can be held up, so what each does is news to the other
  let held: (() => void)[] | null = null;
  await b.routeWebSocket(/.*/, (page) => {
    const server = page.connectToServer();
    const pass = (send: () => void) => (held ? held.push(send) : send());
    page.onMessage((message) => pass(() => server.send(message)));
    server.onMessage((message) => pass(() => page.send(message)));
  });
  await b.reload();
  await drawTable(a, ['Service', 'Owner', 'Notes', 'Checkout']);
  await a.keyboard.press('Escape');
  type Shape = { type: string; x: number; y: number; width: number; height: number };
  /** How many rows there are, and where the note is from the table's corner. */
  const note = (page: Page) =>
    page.evaluate(() => {
      const shapes = (
        window as unknown as { __MAVISDRAW__: { getActiveElements: () => (Shape & Table)[] } }
      ).__MAVISDRAW__.getActiveElements();
      const table = shapes.find((el) => el.type === 'table')!;
      const it = shapes.find((el) => el.type === 'rectangle');
      return it
        ? {
            rows: Object.keys(table.rows).length,
            x: Math.round(it.x - table.x),
            fromBottom: Math.round(table.y + table.height - it.y),
          }
        : null;
    });
  // A small shape, drawn in a cell of the last row
  /** Where this far from the table's bottom left corner is on the page. */
  const at = async (page: Page, dx: number, dy: number) => {
    const box = (await interactiveCanvas(page).boundingBox())!;
    const { x, y, zoom } = await page.evaluate(() => {
      const m = (
        window as unknown as {
          __MAVISDRAW__: {
            getActiveElements: () => Shape[];
            getViewport: () => { scrollX: number; scrollY: number; zoom: number };
          };
        }
      ).__MAVISDRAW__;
      const t = m.getActiveElements().find((el) => el.type === 'table')!;
      const v = m.getViewport();
      const place = { x: t.x * v.zoom + v.scrollX, y: (t.y + t.height) * v.zoom + v.scrollY };
      return { ...place, zoom: v.zoom };
    });
    return [box.x + x + dx * zoom, box.y + y + dy * zoom] as const;
  };
  await a.keyboard.press('r');
  await a.mouse.move(...(await at(a, 160, -36)));
  await a.mouse.down();
  await a.mouse.move(...(await at(a, 230, -10)), { steps: 4 });
  await a.mouse.up();
  await expect.poll(async () => (await note(b))?.rows).toBe(3);
  const before = (await note(a))!;
  await expect.poll(() => note(b)).toEqual(before);

  // Both add a row after the titles, at once, three times over
  const add = (page: Page) =>
    page.getByRole('button', { name: 'Add a row after row 1', exact: true });
  for (const page of [a, b]) {
    await page.keyboard.press('Escape');
    await page.mouse.click(...(await at(page, 20, -100)));
    await add(page).hover();
  }
  for (const rows of [5, 7, 9]) {
    held = [];
    for (const page of [a, b]) {
      await add(page).click();
      await expect.poll(async () => (await note(page))?.rows).toBe(rows - 1);
    }
    const waiting: (() => void)[] = held;
    held = null;
    for (const send of waiting) send();
    for (const page of [a, b]) await expect.poll(() => note(page)).toEqual({ ...before, rows });
  }
  await ctxA.close();
  await ctxB.close();
});

test('each sees which cells the other has picked, and is typing in', async ({ browser }) => {
  const { ctxA, ctxB, a, b } = await twoPeople(browser, 'editor');
  await drawTable(a, ['Service', 'Owner', 'Notes', 'Checkout']);
  await expect.poll(async () => (await words(b))?.[1]?.[0]).toBe('Checkout');
  /** The other person's cells, as this page has them: [row, column] of both ends. */
  const theirs = (page: Page) =>
    page.evaluate(() => {
      type Ref = { row: string; column: string };
      const m = (
        window as unknown as {
          __MAVISDRAW__: {
            getActiveElements: () => (Table & { id: string })[];
            getPeople: () => {
              pickedCells: { tableId: string; from: Ref; to: Ref } | null;
              editingElementId: string | null;
            }[];
          };
        }
      ).__MAVISDRAW__;
      const [person] = m.getPeople();
      const table = m.getActiveElements().find((el) => el.type === 'table')!;
      const at = ({ row, column }: Ref) => [table.rows[row].at, table.columns[column].at];
      const cells = person?.pickedCells;
      return {
        cells: cells && [at(cells.from), at(cells.to)],
        typing: person?.editingElementId === table.id,
      };
    });
  await expect
    .poll(() => theirs(b))
    .toEqual({
      cells: [
        [1, 0],
        [1, 0],
      ],
      typing: false,
    });
  await a.keyboard.press('ArrowRight');
  await a.keyboard.press('Shift+ArrowDown');
  await a.keyboard.press('Shift+ArrowRight');
  await expect
    .poll(async () => (await theirs(b)).cells)
    .toEqual([
      [1, 1],
      [2, 2],
    ]);
  await b.screenshot({ path: process.env.SHOT ? `${process.env.SHOT}/peer-range.png` : undefined });
  // Typing goes into the first of them: only that one, then
  await a.keyboard.type('Pay');
  await expect
    .poll(() => theirs(b))
    .toEqual({
      cells: [
        [1, 1],
        [1, 1],
      ],
      typing: true,
    });
  await b.screenshot({
    path: process.env.SHOT ? `${process.env.SHOT}/peer-typing.png` : undefined,
  });

  // Out of the cells, and out of the table: nothing's marked any more
  await a.keyboard.press('Escape');
  await a.keyboard.press('Escape');
  await expect.poll(() => theirs(b)).toEqual({ cells: null, typing: false });
  await ctxA.close();
  await ctxB.close();
});

test('someone who can only look can’t get into the cells', async ({ browser }) => {
  const { ctxA, ctxB, a, b } = await twoPeople(browser, 'viewer');
  await drawTable(a, ['Service', 'Owner']);
  await expect.poll(async () => (await words(b))?.[0]).toEqual(['Service', 'Owner', '']);
  const box = (await interactiveCanvas(b).boundingBox())!;
  await b.mouse.dblclick(box.x + 500, box.y + 300);
  await b.keyboard.type('x');
  await expect(b.getByRole('textbox', { name: 'Text', exact: true })).toHaveCount(0);
  await expect(b.getByTestId('table-controls')).toHaveCount(0);
  expect((await words(b))?.flat().join('')).toBe('ServiceOwner');
  await ctxA.close();
  await ctxB.close();
});
