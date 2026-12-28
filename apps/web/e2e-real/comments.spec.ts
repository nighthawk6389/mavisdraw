import { test, expect, type Page } from '@playwright/test';
import {
  apiGetDiagram,
  linkIn,
  waitForEmail,
  dragOnCanvas,
  dragPage,
  getActiveElements,
  screenCenterOf,
  twoPeople,
} from './helpers';

const pins = (page: Page) => page.getByTestId('comment-pin');

async function pinBox(page: Page) {
  const box = await pins(page).first().boundingBox();
  if (!box) throw new Error('no pin');
  return box;
}

test.describe('Comments', () => {
  test('a viewer comments on a shape, @mentions the owner, and they talk it through live', async ({
    browser,
  }) => {
    const { ctxA, ctxB, a, b, owner } = await twoPeople(browser, 'viewer', {
      owner: 'Olivia Owner',
      guest: 'Victor Viewer',
    });

    // Olivia draws the shape under discussion
    await a.keyboard.press('r');
    await dragOnCanvas(a, { x: 200, y: 180 }, { x: 360, y: 280 });
    await expect.poll(async () => (await getActiveElements(b)).length).toBe(1);

    // Victor can't edit, but he can comment: C, click the shape, type, @mention
    await expect(b.getByTestId('view-only-badge')).toBeVisible();
    await b.keyboard.press('c');
    const [shape] = await getActiveElements(b);
    const center = await screenCenterOf(b, shape);
    await b.mouse.click(center.x, center.y);
    const input = b.getByTestId('comment-input');
    await expect(input).toBeFocused();
    await input.pressSequentially('Should this call be async? @Oli');
    await expect(b.getByRole('option', { name: 'Olivia Owner' })).toBeVisible();
    await input.press('Enter'); // picks the suggestion
    await input.pressSequentially('what do you think?');
    await expect(input).toHaveValue('Should this call be async? @Olivia Owner what do you think?');
    await input.press('Enter'); // posts
    await expect(b.getByTestId('comment-thread')).toContainText('Victor Viewer');
    await expect(b.getByTestId('comment-thread').locator('[data-mention]')).toHaveText(
      '@Olivia Owner',
    );

    // The mention also reaches Olivia by email, linking straight to the thread
    const mail = await waitForEmail(ctxA.request, owner.email, /Victor Viewer mentioned you in /);
    expect(mail.text).toContain('Should this call be async?');
    const threadLink = linkIn(mail);
    expect(threadLink).toMatch(/\/p\/[^/]+\/d\/[^/]+\?thread=/);

    // Olivia sees the pin appear without reloading, and gets a mention notification
    await expect(pins(a)).toHaveCount(1);
    // On the shape's top-right corner, clear of its label (not where Victor clicked)
    const pin = await pinBox(b);
    expect(pin.y + pin.height).toBeLessThan(center.y - 20);
    expect(pin.x).toBeGreaterThan(center.x + 40);
    // Its number is white on the author's own colour in the dark theme too
    const pinText = () =>
      pins(a)
        .first()
        .evaluate((el) => getComputedStyle(el).color);
    await a.evaluate(() => document.documentElement.classList.add('dark'));
    expect(await pinText()).toBe('rgb(255, 255, 255)');
    await a.evaluate(() => document.documentElement.classList.remove('dark'));
    await expect(a.getByTestId('notification-count')).toHaveText('1');
    await a.getByTestId('notification-bell').click();
    await expect(a.getByTestId('notification-item')).toContainText('Victor Viewer mentioned you');
    await a.getByTestId('notification-item').click();
    await expect(a.getByTestId('notification-count')).toHaveCount(0);
    const thread = a.getByTestId('comment-thread');
    await expect(thread).toContainText('Should this call be async?');

    // She replies; Victor sees it in his open thread, and is notified of the reply
    const reply = a.getByTestId('comment-reply');
    await reply.fill('Yes, let’s make it a queue.');
    await reply.press('Enter');
    await expect(b.getByTestId('comment-thread')).toContainText('let’s make it a queue');
    await expect(b.getByTestId('notification-count')).toHaveText('1', { timeout: 35_000 });
    await expect(thread.getByTestId('comment')).toHaveCount(2);

    // The pin is attached to the shape: when Olivia moves it, the pin follows on Victor's screen
    await a.keyboard.press('Escape');
    const before = await pinBox(b);
    const [moved] = await getActiveElements(a);
    const c = await screenCenterOf(a, moved);
    await dragPage(a, { x: c.x - 30, y: c.y + 20 }, { x: c.x + 170, y: c.y + 20 });
    await expect.poll(async () => (await pinBox(b)).x).toBeGreaterThan(before.x + 150);

    // Resolving hides it for everyone; it's still there under "Resolved"
    await pins(a).first().click();
    await a.getByRole('button', { name: '✓ Resolve' }).click();
    await expect(pins(a)).toHaveCount(0);
    // Victor still has it open (he might be mid-reply): it shows as resolved,
    // and disappears once he closes it
    await expect(b.getByTestId('comment-thread')).toContainText('Resolved');
    await b.getByTestId('comment-thread').getByRole('button', { name: 'Close' }).click();
    await expect(pins(b)).toHaveCount(0);
    await b.reload();
    await b.getByRole('button', { name: /^Comments/ }).click();
    await expect(b.getByTestId('comments-panel-item')).toHaveCount(0);
    await b.getByTestId('comments-panel').getByLabel('Resolved').check();
    await expect(b.getByTestId('comments-panel-item')).toContainText('Should this call be async?');

    // Later, Olivia opens the link from the email: straight to the thread
    await a.goto(new URL(threadLink).pathname + new URL(threadLink).search);
    await expect(a.getByTestId('comment-thread')).toContainText('Should this call be async?');

    await ctxA.close();
    await ctxB.close();
  });

  test('a comment on a table is in its cell, and stays with it as rows come and go', async ({
    browser,
  }) => {
    const { ctxA, ctxB, a, b } = await twoPeople(browser, 'viewer', {
      owner: 'Tia Owner',
      guest: 'Ravi Viewer',
    });
    await a.getByRole('button', { name: 'Table', exact: true }).click();
    await dragOnCanvas(a, { x: 200, y: 180 }, { x: 620, y: 312 });
    await a.keyboard.insertText('Column');
    await a.keyboard.press('Escape');
    await expect.poll(async () => (await getActiveElements(b)).length).toBe(1);

    // On its middle cell, by someone who can only look
    const [table] = await getActiveElements(b);
    const middle = await screenCenterOf(b, table);
    await b.keyboard.press('c');
    await b.mouse.click(middle.x, middle.y);
    await b.getByTestId('comment-input').fill('Can this be empty?');
    await b.getByTestId('comment-input').press('Enter');
    await expect(b.getByTestId('comment-thread')).toContainText('Can this be empty?');
    await expect(pins(a)).toHaveCount(1);
    const cell = { width: table.width / 3, height: table.height / 3 };
    const inCell = async (page: Page, down = 0) => {
      const pin = await pinBox(page);
      const [x, y] = [pin.x + pin.width / 2 - middle.x, pin.y + pin.height / 2 - middle.y - down];
      return Math.abs(x) < cell.width / 2 && Math.abs(y) < cell.height / 2;
    };
    await expect.poll(() => inCell(b)).toBe(true);
    if (process.env.SHOT) await b.screenshot({ path: `${process.env.SHOT}/cell-comment.png` });

    // A row above it: the pin goes down with its cell, on both screens
    await a.mouse.click(middle.x, middle.y);
    await a.getByRole('button', { name: 'Row 2', exact: true }).click({ button: 'right' });
    await a.getByRole('menuitem', { name: 'Insert row above' }).click();
    await expect.poll(() => inCell(a, cell.height)).toBe(true);
    await expect.poll(() => inCell(b, cell.height)).toBe(true);

    // Its row deleted: still on the table, and still there to read
    await a.getByRole('button', { name: 'Row 3', exact: true }).click({ button: 'right' });
    await a.getByRole('menuitem', { name: 'Delete row' }).click();
    await expect.poll(() => inCell(b, cell.height)).toBe(false);
    await expect(pins(b)).toHaveCount(1);
    await ctxA.close();
    await ctxB.close();
  });

  test('the comments panel spans every nested level and drills to the thread', async ({
    browser,
  }) => {
    const { ctxA, ctxB, a, b, owner, project } = await twoPeople(browser, 'editor', {
      owner: 'Olivia Owner',
      guest: 'Eli Editor',
    });

    // Olivia comments inside a nested diagram
    await a.keyboard.press('o');
    await dragOnCanvas(a, { x: 200, y: 160 }, { x: 420, y: 300 });
    const [portal] = await getActiveElements(a);
    const pc = await screenCenterOf(a, portal);
    await a.mouse.dblclick(pc.x, pc.y);
    await expect(a).toHaveURL(new RegExp(`/d/${portal.targetDiagramId}$`));
    await a.keyboard.press('c');
    await a.mouse.click(pc.x, pc.y);
    await a.getByTestId('comment-input').fill('Is the auth service in here too?');
    await a.getByTestId('comment-input').press('Enter');
    await expect(pins(a)).toHaveCount(1);

    // Eli is on the top level: nothing pinned here, but the panel lists it with where it lives
    await expect(pins(b)).toHaveCount(0);
    await b.getByRole('button', { name: /^Comments/ }).click();
    const item = b.getByTestId('comments-panel-item');
    await expect(item).toContainText('Is the auth service in here too?', { timeout: 10_000 });
    const nested = await apiGetDiagram(ctxA.request, owner, String(portal.targetDiagramId));
    const title = String((nested.diagram as { title?: string }).title);
    expect(title.length).toBeGreaterThan(0);
    await expect(item).toContainText(`⧉ ${title}`);

    // Clicking drills into that level and opens the thread
    await item.click();
    await expect(b).toHaveURL(new RegExp(`/p/${project.id}/d/${portal.targetDiagramId}$`));
    await expect(b.getByTestId('comment-thread')).toContainText('Is the auth service in here too?');
    await expect(pins(b)).toHaveCount(1);

    await ctxA.close();
    await ctxB.close();
  });
});
