import { test, expect, type Page } from '@playwright/test';
import {
  API_URL,
  apiCreateProject,
  dragOnCanvas,
  getActiveElements,
  interactiveCanvas,
  openProject,
  registerUser,
  waitForSaved,
} from './helpers';

const zoomOf = (page: Page) =>
  page.evaluate(
    () =>
      (
        window as unknown as { __MAVISDRAW__: { getViewport: () => { zoom: number } } }
      ).__MAVISDRAW__.getViewport().zoom,
  );

/** Sticky notes and frames are kept, reach teammates, and are in what's published. */
test('a frame and a note in it are saved, and shown in the published picture', async ({
  page,
  context,
}) => {
  const user = await registerUser(context, 'Framer');
  const project = await apiCreateProject(context.request, user, 'Framed Shop');
  await openProject(page, 'Framed Shop');

  await page.keyboard.press('f');
  await dragOnCanvas(page, { x: 200, y: 150 }, { x: 600, y: 450 });
  await page.keyboard.type('Payments');
  await page.keyboard.press('Enter');
  await page.keyboard.press('n');
  const box = (await interactiveCanvas(page).boundingBox())!;
  await page.mouse.click(box.x + 320, box.y + 300);
  await page.keyboard.type('Who owns this?');
  await page.keyboard.press('Escape');
  await waitForSaved(page);

  await page.reload();
  await openProject(page, 'Framed Shop');
  // (By type, so a failure says which one is missing)
  await expect
    .poll(async () => (await getActiveElements(page)).map((e) => e.type).sort())
    .toEqual(['frame', 'rectangle', 'text']);
  const after = await getActiveElements(page);
  expect(after.find((e) => e.type === 'frame')).toMatchObject({ name: 'Payments', x: 200 });
  expect(after.find((e) => e.type === 'rectangle')).toMatchObject({ stencil: 'sticky-note' });
  expect(after.find((e) => e.type === 'text')).toMatchObject({ text: 'Who owns this?' });

  // Published: the picture has both
  const auth = { Authorization: `Bearer ${user.accessToken}` };
  const res = await context.request.post(`${API_URL}/api/projects/${project.id}/embed`, {
    headers: auth,
    data: {},
  });
  expect(res.ok()).toBe(true);
  const { embed } = (await res.json()) as { embed: { token: string } };
  const svg = await (await context.request.get(`${API_URL}/api/embed/${embed.token}/svg`)).text();
  expect(svg).toContain('Payments');
  expect(svg).toContain('#ffec99');
});

test('a generated tour stops at each frame', async ({ page, context }) => {
  const user = await registerUser(context, 'Guide');
  await apiCreateProject(context.request, user, 'Guided Shop');
  await openProject(page, 'Guided Shop');
  await page.keyboard.press('f');
  await dragOnCanvas(page, { x: 200, y: 150 }, { x: 400, y: 300 });
  await page.keyboard.type('Checkout');
  await page.keyboard.press('Enter');
  // Something far away, so the whole map is seen from afar
  await page.keyboard.press('r');
  await dragOnCanvas(page, { x: 900, y: 500 }, { x: 1000, y: 560 });
  await waitForSaved(page);

  await page.getByRole('button', { name: 'Present', exact: true }).click();
  const saved = page.waitForResponse(
    (r) => r.url().includes('/tour') && r.request().method() === 'PUT',
  );
  await page.getByRole('button', { name: 'Generate from map' }).click();
  const stops = page.getByTestId('tour-stop');
  await expect(stops).toHaveCount(2);
  await expect(stops.nth(1).getByRole('textbox', { name: 'Stop 2 title' })).toHaveValue('Checkout');
  await expect(stops.nth(1)).toContainText('frame');

  // Kept: the stop still goes to its frame after a reload
  await saved;
  await page.reload();
  await openProject(page, 'Guided Shop');
  await page.getByRole('button', { name: 'Present', exact: true }).click();
  await stops.nth(0).hover();
  await stops.nth(0).getByRole('button', { name: 'Present from here' }).click();
  await expect.poll(() => zoomOf(page)).toBeGreaterThan(0);
  await page.waitForTimeout(700);
  const whole = await zoomOf(page);
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => zoomOf(page)).toBeGreaterThan(whole);
});
