import { test, expect, type Page } from '@playwright/test';
import { mockAuthAndOpenEditor } from './helpers/auth';
import { addNextArrow, canvasBox, hook, onPage, viewIsStill } from './helpers/canvas';

/** Building a flow with the mouse, a shape after the other, typing as you go. */

type El = {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  text?: string;
  containerId?: string;
  points: [number, number][];
  startBinding?: { elementId: string } | null;
  endBinding?: { elementId: string } | null;
};
const elements = (page: Page) => hook<El[], El>(page, (h) => h.getActiveElements());

async function named(page: Page, name: string): Promise<El> {
  const all = await elements(page);
  const words = all.find((e) => e.type === 'text' && e.text === name);
  return all.find((e) => e.id === words?.containerId)!;
}
/** Click the add-next arrow on a side of a shape. */
async function addNext(page: Page, name: string, side: string) {
  await viewIsStill(page);
  const from = await named(page, name);
  await page.mouse.move(...(await onPage(page, from.x + from.width / 2, from.y + from.height / 2)));
  await page.mouse.move(...(await addNextArrow(page, side)), { steps: 3 });
  await page.mouse.down();
  await page.mouse.up();
}
const flow = async (page: Page) => {
  const all = await elements(page);
  const nameOf = (id?: string) => all.find((e) => e.type === 'text' && e.containerId === id)?.text;
  return all
    .filter((e) => e.type === 'arrow')
    .map((a) => {
      const says = nameOf(a.id);
      const ends = [a.startBinding, a.endBinding].map((b) => (b ? nameOf(b.elementId) : 'nothing'));
      return `${ends.join(' → ')}${says ? `: ${says}` : ''}`;
    })
    .sort();
};
async function firstBox(page: Page, name: string) {
  const box = await canvasBox(page);
  await page.keyboard.press('r');
  await page.mouse.move(box.x + 200, box.y + 200);
  await page.mouse.down();
  await page.mouse.move(box.x + 360, box.y + 280, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.type(name);
  await page.keyboard.press('Escape');
}

test.beforeEach(async ({ page }) => {
  await mockAuthAndOpenEditor(page);
  await firstBox(page, 'Created');
});

test('click the arrow beside a shape, type, and again, to the edge of the canvas and on', async ({
  page,
}) => {
  const names = ['Queued', 'Filtered', 'Scored', 'Reserved', 'Permitted', 'Bound'];
  let last = 'Created';
  for (const name of names) {
    await addNext(page, last, 'right');
    await page.keyboard.type(name);
    await page.keyboard.press('Escape');
    last = name;
  }
  // Nothing came up over the next one being placed
  await expect(page.getByTestId('component-panel')).toHaveCount(0);
  expect(await flow(page)).toEqual(
    ['Created', ...names.slice(0, -1)].map((from, i) => `${from} → ${names[i]}`).sort(),
  );
});

test('the arrows beside a shape keep off its connectors, which can be labelled', async ({
  page,
}) => {
  await addNext(page, 'Created', 'right');
  await page.keyboard.type('Queued');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await viewIsStill(page);
  const arrow = (await elements(page)).find((e) => e.type === 'arrow')!;
  const end = arrow.points[arrow.points.length - 1];
  const middle = await onPage(page, arrow.x + end[0] / 2, arrow.y + end[1] / 2);
  // Over the shape first, for its arrows to show
  const from = await named(page, 'Created');
  await page.mouse.move(
    ...(await onPage(page, from.x + from.width - 10, from.y + from.height / 2)),
  );
  await page.mouse.move(...middle, { steps: 4 });
  await page.mouse.dblclick(...middle);
  await page.keyboard.type('a pod');
  await page.keyboard.press('Escape');
  expect(await flow(page)).toEqual(['Created → Queued: a pod']);

  // Another that way, all the same: the arrow is there, beside the line
  await addNext(page, 'Created', 'right');
  await page.keyboard.type('Rejected');
  await page.keyboard.press('Escape');
  expect(await flow(page)).toEqual(['Created → Queued: a pod', 'Created → Rejected']);
});

test('clicking the end of an arrow leaves it attached', async ({ page }) => {
  await addNext(page, 'Created', 'right');
  await page.keyboard.type('Queued');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await viewIsStill(page);
  const arrow = (await elements(page)).find((e) => e.type === 'arrow')!;
  const end = arrow.points[arrow.points.length - 1];
  await page.mouse.click(...(await onPage(page, arrow.x + end[0] / 2, arrow.y + end[1] / 2)));
  await page.mouse.click(...(await onPage(page, arrow.x + end[0], arrow.y + end[1])));
  expect(await flow(page)).toEqual(['Created → Queued']);
});

test('a nested system is followed by another, with a diagram of its own', async ({ page }) => {
  const box = await canvasBox(page);
  await page.keyboard.press('o');
  await page.mouse.move(box.x + 200, box.y + 400);
  await page.mouse.down();
  await page.mouse.move(box.x + 400, box.y + 530, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.type('Orders');
  await page.keyboard.press('Enter');
  await page.mouse.move(box.x + 300, box.y + 465, { steps: 3 });
  await page.mouse.click(...(await addNextArrow(page, 'right')));
  await page.keyboard.type('Billing');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Alt+1');
  const tree = page.getByTestId('diagram-tree-sidebar');
  await expect(tree.getByRole('treeitem', { name: 'Orders', exact: true })).toBeVisible();
  await expect(tree.getByRole('treeitem', { name: 'Billing', exact: true })).toBeVisible();
});
