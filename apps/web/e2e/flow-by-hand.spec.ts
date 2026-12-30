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

test.describe('A step put into a flow', () => {
  test.beforeEach(async ({ page }) => {
    await addNext(page, 'Created', 'right');
    await page.keyboard.type('Bound');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await viewIsStill(page);
  });
  /** The middle of the connector between the two. */
  const between = async (page: Page) => {
    const [a, b] = [await named(page, 'Created'), await named(page, 'Bound')];
    return onPage(page, (a.x + a.width + b.x) / 2, a.y + a.height / 2);
  };

  test('dropped on the connector: it goes through it, what follows moves along; one undo', async ({
    page,
  }) => {
    const box = await canvasBox(page);
    const was = await named(page, 'Bound');
    await page.keyboard.press('r');
    await page.mouse.move(box.x + 200, box.y + 420);
    await page.mouse.down();
    await page.mouse.move(box.x + 320, box.y + 480, { steps: 4 });
    await page.mouse.up();
    await page.keyboard.type('Scored');
    await page.keyboard.press('Escape');
    await page.mouse.move(box.x + 260, box.y + 455);
    await page.mouse.down();
    await page.mouse.move(...(await between(page)), { steps: 10 });
    // Nothing opens over where it's going, however long it takes
    await page.waitForTimeout(500);
    await expect(page.getByTestId('component-panel')).toHaveCount(0);
    await page.mouse.up();
    expect(await flow(page)).toEqual(['Created → Scored', 'Scored → Bound']);
    const [created, step, bound] = [
      await named(page, 'Created'),
      await named(page, 'Scored'),
      await named(page, 'Bound'),
    ];
    expect(step.x - (created.x + created.width)).toBe(bound.x - (step.x + step.width));
    expect(bound.x).toBeGreaterThan(was.x);
    expect(step.y + step.height / 2).toBeCloseTo(created.y + created.height / 2, 0);

    await page.keyboard.press('Control+z');
    expect(await flow(page)).toEqual(['Created → Bound']);
    expect((await named(page, 'Bound')).x).toBe(was.x);
  });

  test('drawn over the connector, or added from its menu', async ({ page }) => {
    const [x, y] = await between(page);
    await page.keyboard.press('r');
    await page.mouse.move(x - 50, y - 32);
    await page.mouse.down();
    await page.mouse.move(x + 50, y + 32, { steps: 4 });
    await page.mouse.up();
    await page.keyboard.type('Scored');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    expect(await flow(page)).toEqual(['Created → Scored', 'Scored → Bound']);

    await viewIsStill(page);
    const [a, b] = [await named(page, 'Created'), await named(page, 'Scored')];
    const middle = await onPage(page, (a.x + a.width + b.x) / 2, a.y + a.height / 2);
    await page.mouse.click(...middle, { button: 'right' });
    await page.getByRole('menuitem', { name: 'Add a step here' }).click();
    await page.keyboard.type('Filtered');
    await page.keyboard.press('Escape');
    expect(await flow(page)).toEqual(['Created → Filtered', 'Filtered → Scored', 'Scored → Bound']);
  });
});

test('a flow selected whole moves when one of its connectors is dragged', async ({ page }) => {
  await firstBox(page, 'Start');
  await addNext(page, 'Start', 'right');
  await page.keyboard.type('Finish');
  await page.keyboard.press('Escape');
  await viewIsStill(page);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+a');
  const before = [await named(page, 'Start'), await named(page, 'Finish')];

  // By the middle of the connector, where a bend is added when it's selected alone
  const [from, to] = before;
  const middle = { x: (from.x + from.width + to.x) / 2, y: from.y + from.height / 2 };
  await page.mouse.move(...(await onPage(page, middle.x, middle.y)));
  await page.mouse.down();
  await page.mouse.move(...(await onPage(page, middle.x + 40, middle.y + 100)), { steps: 5 });
  await page.mouse.up();

  const after = [await named(page, 'Start'), await named(page, 'Finish')];
  for (const [i, el] of after.entries()) {
    expect(el.y - before[i].y).toBeGreaterThan(80);
    expect(el.x - before[i].x).toBeGreaterThan(20);
  }
  const arrow = (await elements(page)).find((el) => el.type === 'arrow')!;
  expect(arrow.points).toHaveLength(2);
});
