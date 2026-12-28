import { test, expect, type Page } from '@playwright/test';
import { mockAuthAndOpenEditor, collectErrors } from './helpers/auth';

interface El {
  id: string;
  type: string;
  stencil?: string | null;
  x: number;
  y: number;
  width: number;
  height: number;
  strokeColor: string;
  backgroundColor: string;
  text?: string;
  containerId?: string | null;
  endBinding?: { elementId: string } | null;
}

const elements = (page: Page) =>
  page.evaluate(() =>
    (
      window as unknown as { __MAVISDRAW__: { getActiveElements: () => El[] } }
    ).__MAVISDRAW__.getActiveElements(),
  );
const shapes = async (page: Page) => (await elements(page)).filter((e) => e.type !== 'text');
const canvas = async (page: Page) => (await page.locator('canvas').last().boundingBox())!;

async function drag(page: Page, from: [number, number], to: [number, number]) {
  const b = await canvas(page);
  await page.mouse.move(b.x + from[0], b.y + from[1]);
  await page.mouse.down();
  await page.mouse.move(b.x + to[0], b.y + to[1], { steps: 6 });
  await page.mouse.up();
}

async function pick(page: Page, name: string) {
  await page.getByTestId('shapes-button').click();
  await page.getByTestId('shapes-menu').getByRole('button', { name, exact: true }).click();
  await expect(page.getByTestId('shapes-menu')).toHaveCount(0);
}

test.describe('The shapes tool', () => {
  test.beforeEach(({ page }) => mockAuthAndOpenEditor(page));

  test('a shape picked from the menu is drawn at any size, or clicked down at its own', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await pick(page, 'Hexagon');
    const button = page.getByTestId('shapes-button');
    await expect(button).toHaveAccessibleName('Shapes: Hexagon');
    await drag(page, [200, 120], [380, 230]);
    let drawn = await shapes(page);
    expect(drawn).toHaveLength(1);
    expect(drawn[0]).toMatchObject({
      type: 'rectangle',
      stencil: 'hexagon',
      width: 180,
      height: 110,
      // As any box: what it's for is up to you
      strokeColor: '#1e1e1e',
      backgroundColor: 'transparent',
    });
    // Typing labels it
    await page.keyboard.type('Prepare');
    await page.keyboard.press('Escape');
    expect((await elements(page)).find((e) => e.containerId === drawn[0].id)?.text).toBe('Prepare');
    await page.keyboard.press('Escape');

    // S: the same shape again, a click placing one of its usual size
    await page.keyboard.press('s');
    const b = await canvas(page);
    await page.mouse.click(b.x + 600, b.y + 200);
    drawn = await shapes(page);
    expect(drawn).toHaveLength(2);
    expect(drawn[1]).toMatchObject({ stencil: 'hexagon', width: 160, height: 96 });
    expect(errors).toEqual([]);
  });

  test('the menu works from the keyboard, and Escape closes it', async ({ page }) => {
    await page.getByTestId('shapes-button').click();
    const menu = page.getByTestId('shapes-menu');
    await expect(menu).toBeVisible();
    // Every shape fits on screen without scrolling
    const box = (await menu.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height);
    await menu.getByRole('button', { name: 'Box', exact: true }).focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(menu.getByRole('button', { name: 'Triangle' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(menu).toHaveCount(0);
    await drag(page, [300, 120], [420, 220]);
    expect((await shapes(page))[0].type).toBe('triangle');

    await page.getByTestId('shapes-button').click();
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    // The toolbar still fits, from its first tool
    const select = page.getByRole('button', { name: 'Select · Alt+drag to lasso' });
    await expect(select).toBeInViewport({ ratio: 1 });
  });

  test('a shape is dragged from the menu to where it goes', async ({ page }) => {
    await page.getByTestId('shapes-button').click();
    const b = await canvas(page);
    await page
      .getByTestId('shapes-menu')
      .getByRole('button', { name: 'Star' })
      .dragTo(page.locator('canvas').last(), { targetPosition: { x: 700, y: 300 } });
    await expect.poll(async () => (await shapes(page)).length).toBe(1);
    const [star] = await shapes(page);
    expect(star.stencil).toBe('star');
    expect(star.x + star.width / 2).toBeCloseTo(700, -1);
    expect(star.y + star.height / 2).toBeCloseTo(300, -1);
    expect(b.width).toBeGreaterThan(700);
  });

  test('an arrow lands on a shape’s outline, not on the corner of the box around it', async ({
    page,
  }) => {
    await pick(page, 'Hexagon');
    await drag(page, [500, 100], [700, 220]);
    await page.keyboard.press('Escape');
    await page.keyboard.press('a');
    await drag(page, [150, 160], [500, 160]);
    const arrow = (await elements(page)).find((e) => e.type === 'arrow') as El & {
      points: [number, number][];
    };
    const hexagon = (await shapes(page)).find((e) => e.stencil === 'hexagon')!;
    expect(arrow.endBinding?.elementId).toBe(hexagon.id);
    // Its left point is at the middle of the side
    const end = arrow.points[arrow.points.length - 1];
    expect(Math.abs(arrow.x + end[0] - 500)).toBeLessThan(6);
    expect(Math.abs(arrow.y + end[1] - 160)).toBeLessThan(6);
  });

  test('a dropped arrow offers the shapes flows use, and the library lists them all', async ({
    page,
  }) => {
    await page.keyboard.press('r');
    await drag(page, [150, 150], [270, 210]);
    await page.keyboard.press('Escape');
    await page.keyboard.press('a');
    await drag(page, [270, 180], [480, 180]);
    const offer = page.getByTestId('shape-offer');
    await offer.getByRole('menuitem', { name: 'Document' }).click();
    const document = (await shapes(page)).find((e) => e.stencil === 'document')!;
    expect(document).toBeTruthy();
    const arrow = (await elements(page)).find((e) => e.type === 'arrow')!;
    expect(arrow.endBinding?.elementId).toBe(document.id);

    await page.getByTestId('library-button').click();
    const panel = page.getByTestId('library-panel');
    await panel.getByRole('button', { name: 'Shapes', exact: true }).click();
    await panel.getByRole('button', { name: 'Add Cloud' }).click();
    const cloud = (await shapes(page)).find((e) => e.stencil === 'cloud')!;
    // Its name says nothing of what it's for: it comes without a label
    expect((await elements(page)).some((e) => e.containerId === cloud.id)).toBe(false);
  });

  test('words typed in a triangle stay between its sides', async ({ page }) => {
    await pick(page, 'Triangle');
    await drag(page, [400, 200], [600, 340]);
    await page.keyboard.type('Alert everyone');
    await page.keyboard.press('Escape');
    const drawn = await elements(page);
    const triangle = drawn.find((e) => e.type === 'triangle')!;
    const label = drawn.find((e) => e.containerId === triangle.id)!;
    expect(label.text).toBe('Alert everyone');
    // They start no higher than where the triangle is as wide as they are
    expect(label.y).toBeGreaterThanOrEqual(triangle.y + triangle.height / 2);
    expect(label.y + label.height).toBeLessThanOrEqual(triangle.y + triangle.height);
    expect(label.width).toBeLessThanOrEqual(triangle.width / 2);
    expect(label.x + label.width / 2).toBeCloseTo(triangle.x + triangle.width / 2, 0);
  });
});
