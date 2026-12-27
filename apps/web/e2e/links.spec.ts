import { test, expect, type Page } from '@playwright/test';
import { mockAuthAndOpenEditor } from './helpers/auth';

/** Links on shapes: to a web page or another diagram, opened by a badge. */

type El = { id: string; type: string; link?: string; x: number; label?: string };
const elements = (page: Page) =>
  page.evaluate(() =>
    (
      window as unknown as { __MAVISDRAW__: { getActiveElements: () => El[] } }
    ).__MAVISDRAW__.getActiveElements(),
  );
const box = async (page: Page) => (await elements(page)).find((el) => el.type === 'rectangle')!;
/** (Shapes on every level are listed, the open one's or not.) */
const linked = async (page: Page) => (await elements(page)).find((el) => el.link);
const mod = process.platform === 'darwin' ? 'Meta' : 'Control';

async function at(page: Page, x: number, y: number) {
  const b = (await page.locator('canvas').last().boundingBox())!;
  return [b.x + x, b.y + y] as const;
}
async function drag(page: Page, from: [number, number], to: [number, number]) {
  await page.mouse.move(...(await at(page, ...from)));
  await page.mouse.down();
  await page.mouse.move(...(await at(page, ...to)), { steps: 4 });
  await page.mouse.up();
}
const linkBox = (page: Page) => page.getByRole('combobox', { name: 'Link' });
const badge = (page: Page) => page.getByTestId('link-badge');

test.beforeEach(async ({ page, context }) => {
  // Where links go in these tests; nothing leaves the machine
  await context.route('https://runbooks.example/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>Runbook</title>' }),
  );
  await mockAuthAndOpenEditor(page);
  await page.keyboard.press('r');
  await drag(page, [300, 250], [500, 350]);
});

/** Back a level, once the view has stopped zooming out: what's clicked is where it will stay. */
async function backTo(page: Page, url: string, resting: string) {
  await page.goBack();
  await expect(page).toHaveURL(url);
  let still = 0;
  await expect
    .poll(async () => (still = (await view(page)) === resting ? still + 1 : 0), {
      intervals: [100],
    })
    .toBeGreaterThan(3);
}
const view = (page: Page) =>
  page.evaluate(() =>
    JSON.stringify(
      (
        window as unknown as { __MAVISDRAW__: { getViewport: () => unknown } }
      ).__MAVISDRAW__.getViewport(),
    ),
  );

async function linkTo(page: Page, text: string) {
  await page.getByRole('button', { name: /^(Add|Edit) link$/ }).click();
  await linkBox(page).fill(text);
  await page.keyboard.press('Enter');
  await expect(linkBox(page)).toHaveCount(0);
}

test('a shape is linked to a page from its toolbar, and its badge opens it in a new tab', async ({
  page,
}) => {
  await linkTo(page, 'runbooks.example/api');
  expect((await box(page)).link).toBe('https://runbooks.example/api');
  await expect(badge(page)).toHaveAccessibleName('Open runbooks.example/api');
  const popup = page.waitForEvent('popup');
  await badge(page).click();
  await expect(await popup).toHaveURL('https://runbooks.example/api');
  // Undone and redone like any change
  await page.keyboard.press(`${mod}+z`);
  await expect(badge(page)).toHaveCount(0);
  await page.keyboard.press(`${mod}+Shift+z`);
  await expect(badge(page)).toHaveCount(1);
});

test('the badge stays on its shape as it moves and the view changes', async ({ page }) => {
  await linkTo(page, 'https://runbooks.example/api');
  const middle = async () => {
    const b = (await badge(page).boundingBox())!;
    const [x0, y0] = await at(page, 0, 0);
    return { x: Math.round(b.x + b.width / 2 - x0), y: Math.round(b.y + b.height / 2 - y0) };
  };
  expect(await middle()).toEqual({ x: 482, y: 236 });
  await drag(page, [400, 300], [300, 400]);
  await expect.poll(middle).toEqual({ x: 382, y: 336 });
  // Scrolling with the pointer on the badge pans, as beside it
  const before = await middle();
  await page.mouse.move(...(await at(page, before.x, before.y)));
  await page.mouse.wheel(30, 0);
  await expect.poll(async () => (await middle()).x).not.toBe(before.x);
});

test('the shortcut opens the link box; Escape leaves the link, clearing it takes it away', async ({
  page,
}) => {
  await page.keyboard.press(`${mod}+Alt+k`);
  await expect(linkBox(page)).toBeFocused();
  await page.keyboard.type('not an address');
  await expect(page.getByText('Not a web address, and nothing here has that name.')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(linkBox(page)).toBeVisible();
  await linkBox(page).fill('https://runbooks.example/a');
  await page.keyboard.press('Enter');
  await expect(badge(page)).toHaveCount(1);

  await page.keyboard.press(`${mod}+Alt+k`);
  await expect(linkBox(page)).toHaveValue('https://runbooks.example/a');
  await linkBox(page).fill('https://runbooks.example/b');
  await page.keyboard.press('Escape');
  await expect(linkBox(page)).toHaveCount(0);
  expect((await box(page)).link).toBe('https://runbooks.example/a');

  await page.keyboard.press(`${mod}+Alt+k`);
  await linkBox(page).fill('');
  await page.keyboard.press('Enter');
  await expect(badge(page)).toHaveCount(0);
  expect((await box(page)).link).toBeUndefined();
});

test('an address pasted before clicking away is kept; words are not', async ({ page }) => {
  await page.keyboard.press(`${mod}+Alt+k`);
  await linkBox(page).fill('https://runbooks.example/kept');
  await page.mouse.click(...(await at(page, 700, 500)));
  await expect(badge(page)).toHaveAccessibleName('Open runbooks.example/kept');
  await page.mouse.click(...(await at(page, 400, 251)));
  await page.keyboard.press(`${mod}+Alt+k`);
  await linkBox(page).fill('something');
  await page.mouse.click(...(await at(page, 700, 500)));
  await expect(linkBox(page)).toHaveCount(0);
  expect((await box(page)).link).toBe('https://runbooks.example/kept');
});

test('a shape is linked to another diagram by name; the badge goes there, and Back returns', async ({
  page,
}) => {
  // A nested system: another diagram to go to
  await page.keyboard.press('o');
  await drag(page, [650, 250], [870, 380]);
  const portal = page.getByTestId('portal-properties');
  await portal.getByRole('textbox').first().fill('Payments');
  await portal.getByRole('textbox').first().press('Enter');
  await page.mouse.click(...(await at(page, 400, 251)));

  await page.keyboard.press(`${mod}+Alt+k`);
  const options = page.getByRole('listbox', { name: 'Link to' }).getByRole('option');
  await expect(options).toHaveCount(1);
  const name = (await options.first().locator('span').first().textContent())!;
  await options.first().click();
  expect((await box(page)).link).toMatch(/^diagram:/);
  await expect(badge(page)).toHaveAccessibleName(`Open ${name}`);

  const root = page.url();
  await badge(page).click();
  await expect(page).not.toHaveURL(root);
  await expect(badge(page)).toHaveCount(0);
  expect(await elements(page)).toEqual([]);
  await page.goBack();
  await expect(badge(page)).toHaveCount(1);
});

test('the menu opens and edits the link; a locked shape’s link still opens', async ({ page }) => {
  await linkTo(page, 'https://runbooks.example/api');
  await page.mouse.click(...(await at(page, 400, 300)), { button: 'right' });
  await page.getByRole('menuitem', { name: 'Edit link…' }).click();
  await expect(linkBox(page)).toBeFocused();
  await page.keyboard.press('Escape');

  await page.keyboard.press(`${mod}+Shift+l`);
  await expect(page.getByRole('button', { name: 'Edit link' })).toHaveCount(0);
  await page.mouse.click(...(await at(page, 400, 300)), { button: 'right' });
  await expect(page.getByRole('menuitem', { name: 'Edit link…' })).toHaveCount(0);
  const popup = page.waitForEvent('popup');
  await page.getByRole('menuitem', { name: 'Open runbooks.example/api' }).click();
  await expect(await popup).toHaveURL('https://runbooks.example/api');
});

test('on a phone, the link box stays on the screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 760 });
  await page.keyboard.press(`${mod}+a`);
  await page.keyboard.press('Shift+1');
  await page.keyboard.press('Delete');
  await page.keyboard.press('r');
  await drag(page, [200, 300], [340, 370]);
  await page.keyboard.press(`${mod}+Alt+k`);
  await expect(linkBox(page)).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Fill colour' }).click();
  await expect(page.getByTestId('selection-palette')).toBeInViewport({ ratio: 1 });
});

test('an arrow’s link has its badge by the middle, then by its label', async ({ page }) => {
  await page.keyboard.press('a');
  await drag(page, [600, 450], [800, 450]);
  await linkTo(page, 'https://runbooks.example/contract');
  expect((await linked(page))?.type).toBe('arrow');
  const [x0, y0] = await at(page, 0, 0);
  const middle = async () => {
    const b = (await badge(page).boundingBox())!;
    return { x: b.x + b.width / 2 - x0, y: b.y + b.height / 2 - y0 };
  };
  const bare = await middle();
  expect(Math.abs(bare.x - 700)).toBeLessThan(3);
  expect(Math.abs(bare.y - 434)).toBeLessThan(3);

  // Named, it makes room for the name
  await page.mouse.dblclick(...(await at(page, 660, 450)));
  await page.keyboard.type('places orders');
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await middle()).x).toBeGreaterThan(720);
  expect((await middle()).y).toBeLessThan(430);

  const opened = page.waitForEvent('popup');
  await badge(page).click();
  await expect(await opened).toHaveURL('https://runbooks.example/contract');
});

test('several shapes at once have no link to add', async ({ page }) => {
  await page.keyboard.press('a');
  await drag(page, [600, 450], [800, 500]);
  await expect(page.getByTestId('selection-toolbar')).toBeVisible();
  await page.keyboard.press(`${mod}+a`);
  await expect(page.getByRole('button', { name: 'Add link' })).toHaveCount(0);
  await page.keyboard.press(`${mod}+Alt+k`);
  await expect(linkBox(page)).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('a shape is linked to another shape by name, on whatever level, and opens on it', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  // A shape inside a nested system
  await page.keyboard.press('o');
  await drag(page, [650, 250], [870, 380]);
  const root = page.url();
  const resting = await view(page);
  await page.keyboard.press('Enter');
  await expect(page).not.toHaveURL(root);
  await page.keyboard.press('r');
  await drag(page, [500, 300], [700, 400]);
  await page.keyboard.type('Ledger');
  await page.keyboard.press('Escape');
  const inside = page.url();
  // Its own address, from its menu
  await page.mouse.click(...(await at(page, 600, 350)), { button: 'right' });
  await page.getByRole('menuitem', { name: 'Copy link to this' }).click();
  const address = await page.evaluate(() => navigator.clipboard.readText());
  expect(address).toMatch(/\/d\/[^/?]+\?shape=[^&]+$/);
  await page.keyboard.press('Escape');
  await backTo(page, root, resting);

  await page.mouse.click(...(await at(page, 400, 251)));
  await page.keyboard.press(`${mod}+Alt+k`);
  await linkBox(page).fill('ledg');
  const option = page.getByRole('option', { name: /^Ledger/ });
  await expect(option).toContainText('›');
  await option.click();
  expect((await linked(page))?.link).toMatch(/^diagram:[^#]+#.+$/);
  await expect(badge(page)).toHaveAccessibleName('Open Ledger');
  await expect(badge(page)).toHaveAttribute(
    'href',
    new URL(address).pathname + new URL(address).search,
  );

  await badge(page).click();
  await expect(page).toHaveURL(inside);
  await expect(page.getByRole('toolbar', { name: 'Selection' })).toBeVisible();

  // The address pasted as a link is the same link
  await backTo(page, root, resting);
  await expect(badge(page)).toHaveCount(1);
  await page.mouse.click(...(await at(page, 400, 251)));
  const link = (await linked(page))?.link;
  await page.keyboard.press(`${mod}+Alt+k`);
  await page.getByRole('button', { name: 'Remove link' }).click();
  await page.keyboard.press(`${mod}+Alt+k`);
  await linkBox(page).fill(address);
  await expect(page.getByRole('option').first()).toContainText('Ledger');
  await page.keyboard.press('Enter');
  expect((await linked(page))?.link).toBe(link);
});
