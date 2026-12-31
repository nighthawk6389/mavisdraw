import { test, expect, type Page } from '@playwright/test';
import {
  apiCreateProject,
  getActiveElements,
  interactiveCanvas,
  openProject,
  registerUser,
  screenCenterOf,
  twoPeople,
} from './helpers';

const activeDiagram = (page: Page) =>
  page.evaluate(() =>
    (
      window as unknown as { __MAVISDRAW__?: { getActiveDiagramId: () => string } }
    ).__MAVISDRAW__?.getActiveDiagramId(),
  );

async function pasteMermaid(page: Page, text: string) {
  const box = (await interactiveCanvas(page).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.evaluate((t) => {
    const data = new DataTransfer();
    data.setData('text/plain', t);
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }));
  }, text);
}

test('one click turns the map into a guided tour, and the audience follows across levels', async ({
  browser,
}) => {
  const { ctxA, ctxB, a, b } = await twoPeople(browser, 'viewer', {
    owner: 'Olivia Owner',
    guest: 'Victor Viewer',
  });

  await pasteMermaid(
    a,
    [
      'flowchart LR',
      '  client[Mobile App] -->|HTTPS| gw',
      '  subgraph platform [Platform]',
      '    gw[Gateway] --> svc[Orders]',
      '    subgraph storage [Storage]',
      '      db[(Postgres)]',
      '    end',
      '    svc --> db',
      '  end',
    ].join('\n'),
  );
  await expect(a.getByTestId('toast').filter({ hasText: '2 nested diagrams' })).toBeVisible();
  const root = await activeDiagram(a);

  // Olivia generates a tour: one stop per level, top-down, with what's on each
  await a.getByRole('button', { name: 'Present', exact: true }).click();
  await a.getByRole('button', { name: 'Generate from map' }).click();
  const stops = a.getByTestId('tour-stop');
  await expect(stops).toHaveCount(3);
  await expect(stops.nth(0).getByRole('textbox', { name: 'Stop 1 title' })).toHaveValue(/overview/);
  await expect(stops.nth(1).getByRole('textbox', { name: 'Stop 2 title' })).toHaveValue('Platform');
  await expect(stops.nth(2).getByRole('textbox', { name: 'Stop 3 title' })).toHaveValue('Storage');
  await expect(stops.nth(0).getByRole('textbox', { name: 'Stop 1 note' })).toHaveValue(
    /Mobile App.*— Zooms into: Platform/,
  );
  await stops
    .nth(1)
    .getByRole('textbox', { name: 'Stop 2 note' })
    .fill('Everything behind the gateway.');

  // She presents: the editor's chrome disappears, the card shows the stop
  await a.getByRole('button', { name: '▶ Present' }).click();
  await expect(a.getByTestId('presentation-title')).toContainText('overview');
  await expect(a.getByRole('button', { name: 'Share' })).toBeHidden();
  // The map alone: no zoom, undo or overview map on it
  for (const name of ['Zoom to fit', 'Undo', 'Overview map']) {
    await expect(a.getByRole('button', { name, exact: true })).toBeHidden();
  }
  // …and nothing to edit with: no arrows or dots on a shape under the pointer
  const over = await a.evaluate(() => {
    const h = (
      window as unknown as {
        __MAVISDRAW__: {
          getActiveElements: () => Array<Record<string, number> & { type: string }>;
          getViewport: () => { zoom: number; scrollX: number; scrollY: number };
        };
      }
    ).__MAVISDRAW__;
    const app = h.getActiveElements().find((e) => e.type === 'rectangle')!;
    const v = h.getViewport();
    return {
      x: (app.x + app.width / 2) * v.zoom + v.scrollX,
      y: (app.y + app.height / 2) * v.zoom + v.scrollY,
    };
  });
  const canvasBox = (await interactiveCanvas(a).boundingBox())!;
  await a.mouse.move(canvasBox.x + over.x - 5, canvasBox.y + over.y);
  await a.mouse.move(canvasBox.x + over.x, canvasBox.y + over.y);
  await expect
    .poll(() =>
      a.evaluate(() =>
        (
          window as unknown as { __MAVISDRAW__: { getConnectionDots: () => unknown } }
        ).__MAVISDRAW__.getConnectionDots(),
      ),
    )
    .toBeNull();
  // A message while presenting stays clear of the stop card
  await a.evaluate(async () => {
    const m = await import('/src/stores/toastStore.ts');
    m.useToastStore.getState().show('Saved a copy', 'info');
  });
  const toastBox = (await a
    .getByTestId('toast')
    .filter({ hasText: 'Saved a copy' })
    .boundingBox())!;
  const cardBox = (await a.getByTestId('presentation-title').boundingBox())!;
  expect(toastBox.y + toastBox.height).toBeLessThan(cardBox.y);

  // Victor is invited to follow, and does
  await expect(b.getByTestId('presenter-banner')).toContainText('Olivia Owner is presenting');
  await b.getByTestId('presenter-banner').getByRole('button', { name: 'Follow' }).click();
  await expect(b.getByTestId('presentation')).toContainText('Following Olivia Owner');
  await expect(b.getByRole('button', { name: 'Zoom to fit', exact: true })).toBeHidden();

  // → drills Olivia into Platform, and Victor with her
  await a.keyboard.press('ArrowRight');
  await expect(a.getByTestId('presentation-title')).toHaveText('Platform');
  await expect(a.getByTestId('presentation-note')).toHaveText('Everything behind the gateway.');
  await expect.poll(() => activeDiagram(a)).not.toBe(root);
  const platform = await activeDiagram(a);
  await expect.poll(() => activeDiagram(b), { timeout: 10_000 }).toBe(platform);
  await expect(b.getByTestId('presentation-title')).toHaveText('Platform');

  // …one level deeper, then back
  await a.keyboard.press('ArrowRight');
  await expect(a.getByTestId('presentation-title')).toHaveText('Storage');
  await expect(b.getByTestId('presentation-title')).toHaveText('Storage', { timeout: 10_000 });
  await a.keyboard.press('ArrowLeft');
  await expect.poll(() => activeDiagram(b), { timeout: 10_000 }).toBe(platform);

  // Keys don't edit the diagram while presenting
  await a.keyboard.press('r');
  await expect(a.getByTestId('presentation')).toBeVisible();

  // Escape ends it for everyone; the editor comes back
  await a.keyboard.press('Escape');
  await expect(a.getByRole('button', { name: 'Share' })).toBeVisible();
  await expect(a.getByRole('button', { name: 'Zoom to fit', exact: true })).toBeVisible();
  await expect(b.getByTestId('presentation')).toHaveCount(0, { timeout: 10_000 });
  await expect(b.getByTestId('presenter-banner')).toHaveCount(0);

  await ctxA.close();
  await ctxB.close();
});

test('a view saved as a stop shows the same part of the map on a smaller screen', async ({
  page,
  context,
}) => {
  const user = await registerUser(context, 'Tova Tour');
  await apiCreateProject(context.request, user, 'Tour views');
  await openProject(page, 'Tour views');
  await pasteMermaid(
    page,
    [
      'flowchart LR',
      ...Array.from({ length: 9 }, (_, i) => `  s${i}[Step ${i}] --> s${i + 1}[Step ${i + 1}]`),
      '  subgraph platform [Platform]',
      '    gw[Gateway] --> svc[Orders]',
      '  end',
      '  s9 --> platform',
    ].join('\n'),
  );
  await expect(page.getByTestId('toast').filter({ hasText: 'nested diagram' })).toBeVisible();
  const root = await activeDiagram(page);

  // The nested diagram is the first stop
  const card = (await getActiveElements(page)).find((e) => e.type === 'portal')!;
  await page.waitForTimeout(400); // the view settles round what was pasted
  const at = await screenCenterOf(page, card);
  await page.keyboard.press('Escape');
  await page.mouse.dblclick(at.x, at.y);
  await expect.poll(() => activeDiagram(page)).not.toBe(root);
  await page.getByRole('button', { name: 'Present', exact: true }).click();
  await page.getByRole('button', { name: '+ Add this view' }).click();
  await page.getByTestId('breadcrumb').getByRole('button', { name: 'Tour views' }).click();
  await expect.poll(() => activeDiagram(page)).toBe(root);

  // …and close up on part of the long map above it, the second
  await page.waitForTimeout(600); // zooming back out of it
  const step = (await getActiveElements(page)).find((e) => e.text === 'Step 5')!;
  const middle = await screenCenterOf(page, step);
  await page.mouse.move(middle.x, middle.y);
  await page.keyboard.down('Control');
  for (let i = 0; i < 6; i++) await page.mouse.wheel(0, -120);
  await page.keyboard.up('Control');
  await page.getByRole('button', { name: '+ Add this view' }).click();
  await expect(page.getByTestId('tour-stop')).toHaveCount(2);
  const seen = () =>
    page.evaluate(() => {
      const h = (
        window as unknown as {
          __MAVISDRAW__: {
            getActiveElements: () => Array<
              Record<string, number> & { type: string; text?: string }
            >;
            getViewport: () => { zoom: number; scrollX: number; scrollY: number };
          };
        }
      ).__MAVISDRAW__;
      const { zoom, scrollX } = h.getViewport();
      const { width } = document.querySelector('canvas')!.getBoundingClientRect();
      return h
        .getActiveElements()
        .filter((e) => e.type === 'text' && /^Step/.test(e.text ?? ''))
        .filter((e) => e.x * zoom + scrollX > 0 && (e.x + e.width) * zoom + scrollX < width)
        .map((e) => e.text)
        .sort();
    });
  const picked = await seen();
  expect(picked).toContain('Step 5');
  expect(picked).not.toContain('Step 0');

  await page.setViewportSize({ width: 700, height: 600 });
  await page.getByRole('button', { name: '▶ Present' }).click();
  await expect(page.getByTestId('presentation-title')).toHaveText('Platform');
  await expect.poll(() => activeDiagram(page)).not.toBe(root);
  // Up a level, whose own zoom out of the nested diagram gives way to the stop's view
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('presentation-title')).toHaveText('Tour views');
  await expect.poll(() => activeDiagram(page)).toBe(root);
  await expect.poll(seen).toEqual(picked);
  await page.waitForTimeout(700);
  expect(await seen()).toEqual(picked);
});
