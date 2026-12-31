import { resolve } from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import {
  registerUser,
  apiCreateProject,
  apiGetDiagram,
  apiListDiagrams,
  openProject,
  dragOnCanvas,
  getActiveElements,
  interactiveCanvas,
  waitForSaved,
  screenCenterOf,
  twoPeople,
} from './helpers';
import { viewIsStill } from '../e2e/helpers/canvas';

async function activeDiagramId(page: Page): Promise<string> {
  return page.evaluate(() =>
    (
      window as unknown as { __MAVISDRAW__: { getActiveDiagramId: () => string } }
    ).__MAVISDRAW__.getActiveDiagramId(),
  );
}

test.describe('Nested diagrams persist', () => {
  test('content drawn inside a portal survives a reload', async ({ page, context }) => {
    const user = await registerUser(context, 'Architect');
    const project = await apiCreateProject(context.request, user, 'Checkout Platform');
    await openProject(page, 'Checkout Platform');
    const rootId = await activeDiagramId(page);
    expect(rootId).toBe(project.rootDiagramId);

    // Draw a portal: it creates a nested diagram
    await page.keyboard.press('o');
    await dragOnCanvas(page, { x: 200, y: 160 }, { x: 420, y: 300 });
    await expect
      .poll(async () => (await getActiveElements(page)).map((e) => e.type))
      .toEqual(['portal']);
    const [portal] = await getActiveElements(page);
    const childId = portal.targetDiagramId as string;
    expect(childId).toBeTruthy();

    // The child diagram exists on the server right away
    await expect
      .poll(async () => (await apiListDiagrams(context.request, user, project.id)).map((d) => d.id))
      .toContain(childId);

    // Drill in and draw a labelled shape
    const box = (await interactiveCanvas(page).boundingBox())!;
    await page.mouse.dblclick(box.x + 310, box.y + 230);
    await expect.poll(() => activeDiagramId(page)).toBe(childId);
    await page.keyboard.press('r');
    await dragOnCanvas(page, { x: 300, y: 250 }, { x: 460, y: 340 });
    await page.mouse.dblclick(box.x + 380, box.y + 295);
    await page.keyboard.type('Payments DB');
    await page.keyboard.press('Escape');
    await waitForSaved(page);

    // The server has the child's contents
    await expect
      .poll(async () => {
        const res = await apiGetDiagram(context.request, user, childId);
        return (res.diagram?.elements ?? []).map((e) => e.type).sort();
      })
      .toEqual(['rectangle', 'text']);

    // Reload and drill back in (the editor frames the content on open)
    await page.reload();
    await openProject(page, 'Checkout Platform');
    await expect.poll(async () => (await getActiveElements(page)).length).toBe(1);
    const [reloadedPortal] = await getActiveElements(page);
    const center = await screenCenterOf(page, reloadedPortal);
    await page.mouse.dblclick(center.x, center.y);
    await expect.poll(() => activeDiagramId(page)).toBe(childId);
    await expect
      .poll(async () =>
        (await getActiveElements(page)).filter((e) => e.type === 'text').map((e) => e.text),
      )
      .toEqual(['Payments DB']);
  });

  test('edits made just before navigating up are not lost', async ({ page, context }) => {
    const user = await registerUser(context, 'Fast Navigator');
    await apiCreateProject(context.request, user, 'Edge Cases');
    await openProject(page, 'Edge Cases');

    await page.keyboard.press('o');
    await dragOnCanvas(page, { x: 200, y: 160 }, { x: 420, y: 300 });
    const [portal] = await getActiveElements(page);
    const childId = portal.targetDiagramId as string;
    const box = (await interactiveCanvas(page).boundingBox())!;
    await page.mouse.dblclick(box.x + 310, box.y + 230);
    await expect.poll(() => activeDiagramId(page)).toBe(childId);

    // Draw and leave immediately, well inside the autosave debounce
    await page.keyboard.press('e');
    await dragOnCanvas(page, { x: 300, y: 250 }, { x: 400, y: 320 });
    await page.keyboard.press('Escape');
    await page.keyboard.press('Alt+ArrowUp'); // navigate up
    await expect.poll(() => activeDiagramId(page)).not.toBe(childId);

    await expect
      .poll(async () => {
        const res = await apiGetDiagram(context.request, user, childId);
        return (res.diagram?.elements ?? []).map((e) => e.type);
      })
      .toEqual(['ellipse']);
  });

  test('a pasted Mermaid map, with its nested levels, is saved to the server', async ({
    page,
    context,
  }) => {
    const user = await registerUser(context, 'Mermaid Fan');
    const project = await apiCreateProject(context.request, user, 'From README');
    await openProject(page, 'From README');

    const box = (await interactiveCanvas(page).boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.evaluate(() => {
      const data = new DataTransfer();
      data.setData(
        'text/plain',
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
      document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }));
    });
    await expect(page.getByTestId('toast')).toContainText('2 nested diagrams');
    await waitForSaved(page);

    // Server: root → Platform → Storage, each with its own contents
    const diagrams = await apiListDiagrams(context.request, user, project.id);
    const platform = diagrams.find((d) => d.title === 'Platform')!;
    const storage = diagrams.find((d) => d.title === 'Storage')!;
    expect(platform.parentDiagramId).toBe(project.rootDiagramId);
    expect(storage.parentDiagramId).toBe(platform.id);

    const texts = async (id: string) =>
      ((await apiGetDiagram(context.request, user, id)).diagram?.elements ?? [])
        .filter((e) => e.type === 'text')
        .map((e) => e.text as string)
        .sort();
    await expect.poll(() => texts(project.rootDiagramId)).toEqual(['HTTPS', 'Mobile App']);
    await expect.poll(() => texts(platform.id)).toEqual(['Gateway', 'Orders']);
    await expect.poll(() => texts(storage.id)).toEqual(['Postgres']);

    // Reopened later, the Platform card says what's inside without anyone
    // opening it: its level loads in the background (one level down only)
    await page.reload();
    const contents = (id: string) =>
      page.evaluate(
        async ([diagramId, source]) => {
          const [{ useElementsStore }, { portalContents }] = await Promise.all([
            import('/src/stores/elementsStore.ts'),
            import(source) as Promise<typeof import('@mavisdraw/export/portal-contents')>,
          ]);
          return portalContents(useElementsStore.getState().elements, diagramId).sort();
        },
        [id, `/@fs${resolve('../../packages/export/src/portalContents.ts')}`],
      );
    await expect
      .poll(() => contents(platform.id), { timeout: 10_000 })
      .toEqual(['Gateway', 'Orders', 'Storage']);
    expect(await contents(storage.id)).toEqual([]);
  });
});

test.describe('Levels are named, listed and deleted together, for everyone', () => {
  const tree = (page: Page) => page.getByTestId('diagram-tree-sidebar');
  const row = (page: Page, name: string) => tree(page).getByRole('treeitem', { name, exact: true });
  async function drawSystem(page: Page, name: string, at: { x: number; y: number }) {
    await page.keyboard.press('o');
    await dragOnCanvas(page, at, { x: at.x + 220, y: at.y + 140 });
    // Straight on, as people type: its level may not be on the server yet
    await page.keyboard.type(name);
    await page.keyboard.press('Enter');
  }

  test('a system is duplicated with all that’s in it, and goes where it’s pasted', async ({
    page,
    context,
  }) => {
    const user = await registerUser(context, 'Copier');
    const project = await apiCreateProject(context.request, user, 'Two of a kind');
    await openProject(page, 'Two of a kind');
    const rootId = await activeDiagramId(page);
    const map = [
      'flowchart LR',
      '  subgraph pay [Payments]',
      '    ledger[Ledger]',
      '    subgraph rules [Rules]',
      '      fraud[Fraud]',
      '    end',
      '  end',
      '  subgraph shop [Shop]',
      '    cart[Cart]',
      '  end',
    ].join('\n');
    await page.evaluate((text) => {
      const data = new DataTransfer();
      data.setData('text/plain', text);
      document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }));
    }, map);
    const systems = async () =>
      (await getActiveElements(page)).filter((el) => el.type === 'portal') as Array<
        Awaited<ReturnType<typeof getActiveElements>>[number] & { label: string }
      >;
    await expect.poll(async () => (await systems()).length).toBe(2);
    await page.keyboard.press('Escape');
    const named = async (label: string) => (await systems()).filter((el) => el.label === label);
    const inside = (el: { targetDiagramId?: unknown }) => el.targetDiagramId as string;

    // Duplicated: another, with its own copy of what's in it, two levels down
    const [payments] = await named('Payments');
    const at = await screenCenterOf(page, payments);
    await page.mouse.click(at.x, at.y);
    await page.keyboard.press('Control+d');
    await expect.poll(async () => (await named('Payments')).length).toBe(2);
    const copy = (await named('Payments')).find((el) => el.id !== payments.id)!;
    expect(inside(copy)).not.toBe(inside(payments));
    const levels = () => apiListDiagrams(context.request, user, project.id);
    const words = async (id: string) =>
      ((await apiGetDiagram(context.request, user, id)).diagram?.elements ?? []).flatMap((el) =>
        el.type === 'text' ? [el.text] : [],
      );
    await expect.poll(async () => (await levels()).length).toBe(6);
    await expect.poll(() => words(inside(copy))).toEqual(['Ledger']);
    const deeper = (await levels()).find((d) => d.parentDiagramId === inside(copy))!;
    expect(deeper.title).toBe('Rules');
    await expect.poll(() => words(deeper.id)).toEqual(['Fraud']);

    // Cut, and pasted in Shop: it's in there now, as the path to it says
    await page.keyboard.press('Control+x');
    await expect.poll(async () => (await named('Payments')).length).toBe(1);
    const [shop] = await named('Shop');
    const door = await screenCenterOf(page, shop);
    await page.mouse.dblclick(door.x, door.y);
    await expect.poll(() => activeDiagramId(page)).toBe(inside(shop));
    await page.keyboard.press('Control+v');
    await expect.poll(async () => (await named('Payments')).map(inside)).toEqual([inside(copy)]);
    await expect
      .poll(async () => (await levels()).find((d) => d.id === inside(copy))!.parentDiagramId)
      .toBe(inside(shop));
    const [moved] = await named('Payments');
    const card = await screenCenterOf(page, moved);
    await page.mouse.dblclick(card.x, card.y);
    await expect.poll(() => activeDiagramId(page)).toBe(inside(copy));
    await page.keyboard.press('Alt+ArrowUp');
    await expect.poll(() => activeDiagramId(page)).toBe(inside(shop));
    await page.keyboard.press('Alt+ArrowUp');
    await expect.poll(() => activeDiagramId(page)).toBe(rootId);
  });

  test('a name typed right after drawing is on the server, and there after a reload', async ({
    page,
    context,
  }) => {
    const user = await registerUser(context, 'Namer');
    const project = await apiCreateProject(context.request, user, 'Names Kept');
    await openProject(page, 'Names Kept');
    await drawSystem(page, 'Payments', { x: 200, y: 160 });
    const titles = async () =>
      (await apiListDiagrams(context.request, user, project.id)).map((d) => d.title).sort();
    await expect.poll(titles).toEqual(['Names Kept', 'Payments']);
    await waitForSaved(page);
    await page.reload();
    await openProject(page, 'Names Kept');
    if (!(await tree(page).isVisible())) await page.keyboard.press('Alt+1');
    await expect(row(page, 'Payments')).toBeVisible();

    // The top level's name is the project's, on the dashboard too
    await page.getByTestId('breadcrumb').getByRole('button', { name: 'Names Kept' }).click();
    await page.keyboard.type('Names Changed');
    await page.keyboard.press('Enter');
    await expect.poll(titles).toEqual(['Names Changed', 'Payments']);
    await page.goto('/');
    await expect(page.getByText('Names Changed', { exact: true })).toBeVisible();
    await expect(page.getByText('Names Kept', { exact: true })).toHaveCount(0);
  });

  test('a teammate’s list follows what’s added, renamed and deleted', async ({ browser }) => {
    const { a: maya, b: dev } = await twoPeople(browser, 'editor');
    await drawSystem(maya, 'Payments', { x: 200, y: 160 });
    if (!(await tree(dev).isVisible())) await dev.keyboard.press('Alt+1');
    await expect(row(dev, 'Payments')).toBeVisible();

    // Renamed by one from the list, on the other's canvas and list
    await row(dev, 'Payments').press('F2');
    await dev.keyboard.type('Billing');
    await dev.keyboard.press('Enter');
    if (!(await tree(maya).isVisible())) await maya.keyboard.press('Alt+1');
    await expect(row(maya, 'Billing')).toBeVisible();
    await expect
      .poll(async () => (await getActiveElements(maya)).map((e) => (e as { label?: string }).label))
      .toEqual(['Billing']);

    // A shape drawn by the first doesn't put the old name back
    await maya.keyboard.press('Escape');
    await maya.keyboard.press('r');
    await dragOnCanvas(maya, { x: 560, y: 180 }, { x: 700, y: 260 });
    await waitForSaved(maya);
    await dev.waitForTimeout(800);
    await expect(row(dev, 'Billing')).toBeVisible();

    // Deleted by one, gone from the other's list
    await row(maya, 'Billing').press('Delete');
    await expect(row(dev, 'Billing')).toHaveCount(0);
  });

  test('a card says what a teammate is drawing inside, and isn’t saved again by them', async ({
    browser,
  }) => {
    const { a: maya, b: dev, project } = await twoPeople(browser, 'editor');
    await maya.keyboard.press('o');
    await dragOnCanvas(maya, { x: 300, y: 200 }, { x: 560, y: 380 });
    await maya.keyboard.type('Billing');
    await maya.keyboard.press('Enter');
    await maya.keyboard.press('Escape');
    const card = async (page: Page) =>
      (await getActiveElements(page)).find((e) => e.type === 'portal')!;
    await expect.poll(async () => (await card(dev))?.label).toBe('Billing');

    // The teammate goes straight in: what they saw arrive isn't theirs to save
    const saves: string[] = [];
    dev.on('request', (r) => {
      if (r.method() === 'PUT' && r.url().includes(project.rootDiagramId)) saves.push(r.url());
    });
    const at = await screenCenterOf(dev, await card(dev));
    await dev.mouse.dblclick(at.x, at.y);
    await expect.poll(() => activeDiagramId(dev)).toBe((await card(maya)).targetDiagramId);

    await maya.mouse.move(5, 450);
    const { x, y } = await screenCenterOf(maya, await card(maya));
    const clip = { x: x - 120, y: y - 80, width: 240, height: 160 };
    const look = async () => (await maya.screenshot({ clip })).toString('base64');
    await viewIsStill(maya);
    await maya.waitForTimeout(500);
    const empty = await look();
    await dev.keyboard.press('r');
    await dragOnCanvas(dev, { x: 300, y: 300 }, { x: 460, y: 380 });
    await dev.keyboard.type('Invoices');
    await dev.keyboard.press('Enter');
    await expect.poll(look, { timeout: 15_000 }).not.toBe(empty);
    expect(saves).toEqual([]);
  });

  test('a selection goes into a level of its own, and out again, with a teammate in it', async ({
    browser,
  }) => {
    const { a: maya, b: dev, ctxA, owner, project } = await twoPeople(browser, 'editor');
    const shapes = async (page: Page) =>
      (await getActiveElements(page))
        .filter((e) => e.type !== 'arrow' && !e.containerId)
        .map((e) => e.type)
        .sort();
    const arrows = async (page: Page) =>
      (await getActiveElements(page)).filter((e) => e.type === 'arrow').length;
    const card = async (page: Page) =>
      (await getActiveElements(page)).find((e) => e.type === 'portal')!;
    const notice = dev.getByTestId('off-map-notice');
    const pick = async (item: string, at: { x: number; y: number }) => {
      await maya.mouse.click(at.x, at.y, { button: 'right' });
      await maya.getByRole('menuitem', { name: item, exact: true }).click();
    };

    // Web → API → Orders
    for (const x of [100, 400, 640]) {
      await maya.keyboard.press('r');
      await dragOnCanvas(maya, { x, y: 200 }, { x: x + 120, y: 270 });
      await maya.keyboard.press('Escape');
    }
    for (const x of [160, 460]) {
      await maya.keyboard.press('a');
      await dragOnCanvas(maya, { x, y: 235 }, { x: x + (x === 160 ? 300 : 240), y: 235 });
      await maya.keyboard.press('Escape');
    }
    await expect.poll(() => arrows(dev)).toBe(2);
    const box = (await interactiveCanvas(maya).boundingBox())!;
    await maya.mouse.click(box.x + 460, box.y + 235);
    await maya.keyboard.down('Shift');
    await maya.mouse.click(box.x + 700, box.y + 235);
    await maya.keyboard.up('Shift');
    await pick('Put in a nested diagram', { x: box.x + 460, y: box.y + 235 });
    await maya.keyboard.type('Core');
    await maya.keyboard.press('Enter');

    // The teammate has the box, and goes in: it's all there, and what they add stays
    await expect.poll(() => shapes(dev)).toEqual(['portal', 'rectangle']);
    const { targetDiagramId: level } = await card(dev);
    const at = await screenCenterOf(dev, await card(dev));
    await dev.mouse.dblclick(at.x, at.y);
    await expect.poll(() => activeDiagramId(dev)).toBe(level);
    await expect.poll(() => shapes(dev)).toEqual(['rectangle', 'rectangle', 'rectangle']);
    await expect.poll(() => arrows(dev)).toBe(2);
    await dev.keyboard.press('e');
    await dragOnCanvas(dev, { x: 300, y: 560 }, { x: 420, y: 640 });
    await dev.keyboard.press('Escape');
    const saved = async () => {
      const { diagram } = await apiGetDiagram(ctxA.request, owner, level as string);
      return (diagram?.elements ?? []).filter((e) => e.type === 'ellipse').length;
    };
    await expect.poll(saved, { timeout: 15_000 }).toBe(1);
    const levels = await apiListDiagrams(ctxA.request, owner, project.id);
    expect(levels.find((d) => d.id === level)).toMatchObject({
      ...{ title: 'Core', parentDiagramId: project.rootDiagramId },
    });
    await expect(notice).toHaveCount(0);

    // Out again, with what the teammate drew; they're told their diagram isn't on the map
    await maya.keyboard.press('Escape');
    await pick('Replace with what’s inside', await screenCenterOf(maya, await card(maya)));
    await expect
      .poll(() => shapes(maya))
      .toEqual(['ellipse', 'frame', 'rectangle', 'rectangle', 'rectangle']);
    await expect.poll(() => arrows(maya)).toBe(2);
    await expect(notice).toContainText('Core was taken off the map', { timeout: 15_000 });
    // Undone, it's back; and gone again when it's redone
    await maya.keyboard.press('Escape');
    await maya.keyboard.press('Control+z');
    await expect.poll(() => shapes(maya)).toEqual(['portal', 'rectangle']);
    await expect(notice).toHaveCount(0, { timeout: 15_000 });
    await maya.keyboard.press('Control+Shift+z');
    await expect(notice).toBeVisible({ timeout: 15_000 });
    await notice.getByRole('button', { name: /^Go to / }).click();
    await expect.poll(() => activeDiagramId(dev)).toBe(project.rootDiagramId);
    await expect(notice).toHaveCount(0);

    // And it's how it is after a reload
    await waitForSaved(maya);
    await maya.reload();
    await expect
      .poll(() => shapes(maya).catch(() => []))
      .toEqual(['ellipse', 'frame', 'rectangle', 'rectangle', 'rectangle']);
    await expect.poll(() => arrows(maya)).toBe(2);
  });
});
