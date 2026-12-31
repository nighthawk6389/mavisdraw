import { test, expect, type Page } from '@playwright/test';
import { mockAuthAndOpenEditor } from './helpers/auth';
import { hook, onPage, viewIsStill } from './helpers/canvas';

/** A diagram that has grown gets levels: parts of it go into nested diagrams, and come back out. */

type El = {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  label?: string;
  name?: string;
  text?: string;
  containerId?: string | null;
  startBinding?: { elementId: string } | null;
  endBinding?: { elementId: string } | null;
};
const elements = (page: Page) => hook<El[], El>(page, (h) => h.getActiveElements());

/** What's on the diagram, and what's joined to what, by name. */
async function drawn(page: Page): Promise<{ shapes: string[]; arrows: string[] }> {
  const all = await elements(page);
  const nameOf = (el: El | undefined) =>
    el?.type === 'frame'
      ? `[${el.name}]`
      : (el?.label ?? all.find((t) => t.type === 'text' && t.containerId === el?.id)?.text ?? '');
  const at = (binding: El['startBinding']) => nameOf(all.find((o) => o.id === binding?.elementId));
  return {
    shapes: all
      .filter((el) => el.type !== 'arrow' && el.type !== 'text')
      .map(nameOf)
      .sort(),
    arrows: all
      .filter((el) => el.type === 'arrow')
      .map((el) => `${at(el.startBinding)} > ${at(el.endBinding)}`)
      .sort(),
  };
}

async function drag(page: Page, from: [number, number], to: [number, number]) {
  await page.mouse.move(...(await onPage(page, ...from)));
  await page.mouse.down();
  await page.mouse.move(...(await onPage(page, (from[0] + to[0]) / 2, (from[1] + to[1]) / 2)));
  await page.mouse.move(...(await onPage(page, ...to)), { steps: 4 });
  await page.mouse.up();
}
/** A box of 120 × 70 with a name, its corner here. */
async function box(page: Page, name: string, x: number, y: number) {
  await page.keyboard.press('r');
  await drag(page, [x, y], [x + 120, y + 70]);
  await page.keyboard.type(name);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
}
async function arrow(page: Page, from: [number, number], to: [number, number]) {
  await page.keyboard.press('a');
  await drag(page, from, to);
  await page.keyboard.press('Escape');
}
async function pick(page: Page, item: string, at: [number, number]) {
  await page.mouse.click(...(await onPage(page, ...at)), { button: 'right' });
  await page.getByRole('menuitem', { name: item, exact: true }).click();
}
const path = (page: Page) => page.getByTestId('breadcrumb');
const middle = async (page: Page, name: string): Promise<[number, number]> => {
  const el = (await elements(page)).find((e) => e.label === name || e.name === name)!;
  return [el.x + el.width / 2, el.y + el.height / 2];
};

test.beforeEach(async ({ page }) => {
  await mockAuthAndOpenEditor(page);
});

test('a selection goes into a nested diagram, joined as it was, and comes back out', async ({
  page,
}) => {
  await box(page, 'Web', 100, 200);
  await box(page, 'API', 400, 200);
  await box(page, 'Orders', 640, 200);
  await arrow(page, [160, 235], [460, 235]);
  await arrow(page, [460, 235], [700, 235]);
  await page.mouse.click(...(await onPage(page, 460, 235)));
  await page.keyboard.down('Shift');
  await page.mouse.click(...(await onPage(page, 700, 235)));
  await page.keyboard.up('Shift');
  await pick(page, 'Put in a nested diagram', [460, 235]);

  // Its name is ready to type
  await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toBeFocused();
  await page.keyboard.type('Core');
  await page.keyboard.press('Enter');
  await expect.poll(() => drawn(page)).toEqual({ shapes: ['Core', 'Web'], arrows: ['Web > Core'] });

  // Inside: what went in, and what it works with
  await viewIsStill(page);
  await page.keyboard.press('Escape');
  await page.mouse.dblclick(...(await onPage(page, ...(await middle(page, 'Core')))));
  await expect(path(page)).toContainText('Core');
  await expect
    .poll(() => drawn(page))
    .toEqual({ shapes: ['API', 'Orders', 'Web'], arrows: ['API > Orders', 'Web > API'] });

  await page.keyboard.press('Control+ArrowUp');
  await expect.poll(async () => (await drawn(page)).shapes).toEqual(['Core', 'Web']);
  await viewIsStill(page);
  await pick(page, 'Replace with what’s inside', await middle(page, 'Core'));
  const back = {
    shapes: ['API', 'Orders', 'Web', '[Core]'],
    arrows: ['API > Orders', 'Web > API'],
  };
  await expect.poll(() => drawn(page)).toEqual(back);
  // Each is one step
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await drawn(page)).shapes).toEqual(['Core', 'Web']);
  await page.keyboard.press('Control+Shift+z');
  await expect.poll(() => drawn(page)).toEqual(back);
});

test('a box becomes one that opens, with its name and its arrows', async ({ page }) => {
  await box(page, 'Web', 100, 200);
  await box(page, 'API', 400, 200);
  await arrow(page, [160, 235], [460, 235]);
  await pick(page, 'Make it a nested diagram', [460, 235]);
  await expect.poll(() => drawn(page)).toEqual({ shapes: ['API', 'Web'], arrows: ['Web > API'] });
  expect((await elements(page)).find((el) => el.label === 'API')).toMatchObject({ type: 'portal' });
  // From the command palette too, for what's selected
  await page.keyboard.press('Escape');
  await page.mouse.click(...(await onPage(page, 160, 235)));
  await page.keyboard.press('Control+k');
  await page.keyboard.type('Put in a nested diagram');
  await page.keyboard.press('Enter');
  await expect
    .poll(async () => (await elements(page)).filter((el) => el.type === 'portal').length)
    .toBe(2);
});

test('an arrow to the edge of a frame joins the frame, for all that’s in it', async ({ page }) => {
  await page.keyboard.press('f');
  await drag(page, [400, 120], [760, 400]);
  await page.keyboard.type('Cluster');
  await page.keyboard.press('Enter');
  await box(page, 'Node', 460, 200);
  await box(page, 'Client', 80, 220);
  await arrow(page, [140, 255], [396, 300]);
  await arrow(page, [140, 255], [600, 380]);
  // (Its middle is as open as the canvas)
  await expect.poll(async () => (await drawn(page)).arrows).toEqual(['Client > ', 'Client > [Cluster]']); // prettier-ignore
  await page.keyboard.press('Control+z');

  // Tidied up, it's after what leads to it; put in a nested diagram, its arrow is the box's
  await page.keyboard.press('Control+k');
  await page.keyboard.type('Tidy up');
  await page.keyboard.press('Enter');
  const place = async () => {
    const all = await elements(page);
    const frame = all.find((el) => el.type === 'frame')!;
    const client = all.find((el) => el.type === 'text' && el.text === 'Client')!;
    return { gap: frame.x - client.x, width: frame.width };
  };
  await expect.poll(async () => (await place()).width).toBeLessThan(300);
  expect((await place()).gap).toBeGreaterThan(100);
  await viewIsStill(page);
  const frame = (await elements(page)).find((el) => el.type === 'frame')!;
  await pick(page, 'Put in a nested diagram', [frame.x + 20, frame.y - 14]);
  await expect
    .poll(() => drawn(page))
    .toEqual({ shapes: ['Client', 'Cluster'], arrows: ['Client > Cluster'] });
});
