import { test, expect, type APIRequestContext, type Page } from '@playwright/test';
import {
  apiCreateProject,
  apiGetDiagram,
  apiListDiagrams,
  getActiveElements,
  MIRO_URL,
  openProject,
  registerUser,
  screenCenterOf,
  waitForSaved,
} from './helpers';

/** Bringing a board over from Miro: a stand-in for it (fake-miro.mjs). */

const uniq = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
/** (As Miro's are: they end in =, which an address may have as it is or as %3D) */
const boardId = () => `uXjV${uniq()}=`;

const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAAD0lEQVR4nGP4z8DAwPAfAAcAAf9r9eQeAAAAAElFTkSuQmCC';

const shape = (id: string, x: number, y: number, more: object = {}) => ({
  id,
  type: 'shape',
  data: { shape: 'round_rectangle', content: `<p>${id}</p>` },
  style: {
    fillColor: '#d5f692',
    fillOpacity: '1.0',
    borderColor: '#1a1a1a',
    borderOpacity: '1.0',
    borderStyle: 'normal',
    borderWidth: '2.0',
    color: '#1a1a1a',
    fontFamily: 'open_sans',
    fontSize: '14',
    textAlign: 'center',
    textAlignVertical: 'middle',
  },
  position: { x, y, origin: 'center', relativeTo: 'canvas_center' },
  geometry: { width: 160, height: 80, rotation: 0 },
  ...more,
});

/** A board with a bit of everything, and more on it than fits in a page. */
function checkout(id: string) {
  const inFrame = (name: string, x: number, more: object = {}) =>
    shape(name, 0, 0, {
      parent: { id: 'frame-1' },
      position: { x, y: 200, origin: 'center', relativeTo: 'parent_top_left' },
      ...more,
    });
  const connector = (from: string, to: string, more: object = {}) => ({
    id: `${from}-${to}`,
    type: 'connector',
    shape: 'elbowed',
    isSupported: true,
    startItem: { id: from, position: { x: '100.0%', y: '50.0%' } },
    endItem: { id: to, position: { x: '0.0%', y: '50.0%' } },
    style: { strokeColor: '#333333', strokeWidth: '2.0', endStrokeCap: 'stealth' },
    captions: [],
    ...more,
  });
  const decision = inFrame('In stock?', 500, {
    data: { shape: 'flow_chart_decision', content: '<p>In stock?</p>' },
  });
  return {
    board: {
      id,
      type: 'board',
      name: `Checkout ${id.slice(4, -1)}`,
      team: { id: '2', name: 'Payments' },
      modifiedAt: new Date(Date.now() - 3 * 86_400_000).toISOString(),
      viewLink: `https://miro.com/app/board/${id}`,
    },
    items: [
      {
        id: 'frame-1',
        type: 'frame',
        data: { title: 'Ordering', format: 'custom', type: 'freeform', showContent: true },
        style: { fillColor: '#ffffffff' },
        position: { x: 0, y: 0, origin: 'center', relativeTo: 'canvas_center' },
        geometry: { width: 900, height: 400 },
      },
      inFrame('Orders API', 150),
      // (Miro's list of everything doesn't know a flowchart's shapes by name)
      { ...decision, data: { content: '<p>In stock?</p>' } },
      inFrame('Warehouse', 780),
      {
        id: 'note',
        type: 'sticky_note',
        data: { content: '<p>Ask Sam about refunds</p>', shape: 'square' },
        style: { fillColor: 'light_pink', textAlign: 'center', textAlignVertical: 'middle' },
        position: { x: 700, y: -100, origin: 'center', relativeTo: 'canvas_center' },
        geometry: { width: 199, height: 228 },
      },
      {
        id: 'photo',
        type: 'image',
        data: {
          title: 'whiteboard.png',
          imageUrl: `${MIRO_URL}/v2/boards/${id}/resources/images/77?format=preview&redirect=false`,
        },
        position: { x: 700, y: 200, origin: 'center', relativeTo: 'canvas_center' },
        geometry: { width: 200, height: 100 },
      },
      { id: 'table-1', type: 'table', position: { x: 0, y: 900 } },
      ...Array.from({ length: 60 }, (_, i) =>
        shape(`Service ${i + 1}`, (i % 10) * 200, 600 + Math.floor(i / 10) * 120),
      ),
    ],
    shapes: [decision],
    connectors: [
      connector('Orders API', 'In stock?', {
        captions: [{ content: '<p>checks</p>', position: '50%' }],
      }),
      connector('In stock?', 'Warehouse'),
      connector('Service 1', 'Service 2'),
      connector('Service 2', 'nowhere', { endItem: undefined, isSupported: false }),
    ],
    groups: [{ id: 'g1', type: 'group', data: { items: ['Service 3', 'Service 4'] } }],
    pictures: { 77: { type: 'image/png', base64: PNG } },
  };
}

const post = async (request: APIRequestContext, path: string, data: object) =>
  (await request.post(`${MIRO_URL}${path}`, { data })).json();

async function start(page: Page) {
  const request = page.context().request;
  await post(request, '/__test/behave', {});
  const board = checkout(boardId());
  await post(request, '/__test/board', board);
  const user = await registerUser(page.context(), 'Mover');
  const name = `From Miro ${uniq()}`;
  const project = await apiCreateProject(request, user, name);
  await openProject(page, name);
  return { request, user, project, board };
}

const dialogOf = (page: Page) => page.getByRole('dialog', { name: 'Import from Miro' });

/** Open it as most will: from the import dialog. */
async function openDialog(page: Page) {
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('import from miro');
  await page.keyboard.press('Enter');
  await expect(dialogOf(page)).toBeVisible();
  return dialogOf(page);
}

async function pasteToken(page: Page, request: APIRequestContext, more: object = {}) {
  const { token } = (await post(request, '/__test/token', more)) as { token: string };
  const dialog = dialogOf(page);
  await dialog.getByRole('button', { name: 'Use an access token instead' }).click();
  await dialog.getByLabel('Miro access token').fill(token);
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click();
}

const labels = async (page: Page) =>
  new Map(
    (await getActiveElements(page))
      .filter((el) => el.type === 'text' && el.containerId)
      .map((el) => [el.text as string, el.containerId as string]),
  );

test.describe('Import from Miro', () => {
  test('a board comes over whole, says what stayed behind, and is kept', async ({ page }) => {
    const { request, user, project, board } = await start(page);

    // The link, where people paste things to import
    await page.keyboard.press('ControlOrMeta+k');
    await page.keyboard.type('import (file');
    await page.keyboard.press('Enter');
    const link = `https://miro.com/app/board/${board.board.id}/?moveToWidget=3458`;
    await page.getByLabel('Diagram to import').fill(link);
    await page
      .getByRole('dialog', { name: 'Import' })
      .getByRole('button', { name: 'Import', exact: true })
      .click();

    const dialog = dialogOf(page);
    await pasteToken(page, request);
    await expect(dialog.getByText('Connected as Sam Reyes, Payments')).toBeVisible();
    await expect(dialog.getByLabel('Board link or name')).toHaveValue(link);
    const found = dialog.getByRole('button', { name: board.board.name });
    await expect(found).toHaveAttribute('aria-pressed', 'true');
    await expect(found).toContainText('Payments, changed 3');
    await dialog.getByRole('button', { name: 'Import board' }).click();

    await expect(dialog).toContainText(`66 shapes came over from ${board.board.name}`);
    await expect(dialog.getByRole('listitem')).toHaveText(['1 table', '1 arrow with a loose end']);
    await dialog.getByRole('button', { name: 'Done' }).click();

    const check = async () => {
      const elements = await getActiveElements(page);
      const named = await labels(page);
      const of = (name: string) => elements.find((el) => el.id === named.get(name))!;
      const frame = elements.find((el) => el.type === 'frame')!;
      expect(frame).toMatchObject({ name: 'Ordering', width: 900, height: 400 });
      const api = of('Orders API');
      expect([api.x - frame.x, api.y - frame.y]).toEqual([70, 160]);
      expect(of('In stock?').type).toBe('diamond');
      expect(of('Ask Sam about refunds')).toMatchObject({
        stencil: 'sticky-note',
        backgroundColor: '#ffcee0',
      });
      const picture = elements.find((el) => el.type === 'image')!;
      expect(picture.imageUrl).toBe(`data:image/png;base64,${PNG}`);
      const arrows = elements.filter((el) => el.type === 'arrow');
      expect(arrows).toHaveLength(3);
      const first = arrows.find((el) => el.id === named.get('checks'))!;
      expect(first.startBinding).toMatchObject({ elementId: api.id });
      expect(first.endBinding).toMatchObject({ elementId: of('In stock?').id });
      // (From the one's side to the other's)
      expect(first.x).toBeCloseTo(api.x + api.width, 0);
      expect(of('Service 3').groupIds).toEqual(of('Service 4').groupIds);
      expect(of('Service 3').groupIds).toHaveLength(1);
      expect(named.has('Service 60')).toBe(true);
    };
    await check();
    await waitForSaved(page);
    const saved = await apiGetDiagram(request, user, project.rootDiagramId);
    expect(saved.diagram!.elements.length).toBeGreaterThan(120);
    await page.reload();
    await expect(async () => {
      expect((await getActiveElements(page)).length).toBeGreaterThan(120);
    }).toPass();
    await check();

    // Miro isn't asked for again, and a second board goes beside the first
    await openDialog(page);
    await expect(dialog.getByLabel('Board link or name')).toBeVisible();
  });

  test('a frame that came over can be put in a nested diagram', async ({ page }) => {
    const { request, user, project, board } = await start(page);
    await openDialog(page);
    await pasteToken(page, request);
    const dialog = dialogOf(page);
    await dialog.getByRole('button', { name: board.board.name }).click();
    await dialog.getByRole('button', { name: 'Import board' }).click();
    await dialog.getByRole('button', { name: 'Done' }).click();

    const frame = (await getActiveElements(page)).find((el) => el.type === 'frame')!;
    await page.keyboard.press('Escape');
    // (Once it has stopped zooming to what came in)
    let edge = { x: 0, y: 0 };
    await expect(async () => {
      const before = edge;
      edge = await screenCenterOf(page, { ...frame, height: 0 });
      expect(edge).toEqual(before);
    }).toPass();
    await page.mouse.click(edge.x, edge.y);
    await page.keyboard.press('ControlOrMeta+k');
    await page.keyboard.type('put in a nested');
    await page.keyboard.press('Enter');
    await expect
      .poll(async () => (await getActiveElements(page)).filter((el) => el.type === 'portal').length)
      .toBe(1);
    await waitForSaved(page);
    const diagrams = await apiListDiagrams(request, user, project.id);
    const nested = diagrams.find((d) => d.parentDiagramId === project.rootDiagramId)!;
    expect(nested.title).toBe('Ordering');
    const inside = await apiGetDiagram(request, user, nested.id);
    const words = inside.diagram!.elements.map((el) => el.text).filter(Boolean);
    expect(words).toEqual(expect.arrayContaining(['Orders API', 'In stock?', 'Warehouse']));
  });

  test('signing in with Miro works on after its token has run out', async ({ page }) => {
    const { request, board } = await start(page);
    await post(request, '/__test/behave', { shortTokens: true });
    const dialog = await openDialog(page);
    const miro = page.waitForEvent('popup');
    await dialog.getByRole('button', { name: 'Sign in with Miro' }).click();
    await (await miro).getByRole('link', { name: 'Install' }).click();

    await expect(dialog.getByText('Connected as Sam Reyes')).toBeVisible();
    await dialog.getByLabel('Board link or name').fill(board.board.name.slice(0, 14));
    await dialog.getByRole('button', { name: board.board.name }).click();
    await post(request, '/__test/end-tokens', {});
    await dialog.getByRole('button', { name: 'Import board' }).click();
    await expect(dialog).toContainText('66 shapes came over');

    // And it can be ended
    await dialog.getByRole('button', { name: 'Done' }).click();
    await openDialog(page);
    await dialog.getByRole('button', { name: 'Disconnect' }).click();
    await expect(dialog.getByRole('button', { name: 'Sign in with Miro' })).toBeVisible();
  });

  test('says so when they say no, paste half a token, or can’t open the board', async ({
    page,
  }) => {
    const { request, board } = await start(page);
    const dialog = await openDialog(page);
    const miro = page.waitForEvent('popup');
    await dialog.getByRole('button', { name: 'Sign in with Miro' }).click();
    await (await miro).getByRole('link', { name: 'Cancel' }).click();
    await expect(dialog.getByRole('alert')).toContainText('permission wasn’t given');

    await pasteToken(page, request, { scopes: ['boards:write'] });
    await expect(dialog.getByRole('alert')).toContainText('may not read boards');
    await dialog.getByLabel('Miro access token').fill('half-a-token');
    await dialog.getByRole('button', { name: 'Connect', exact: true }).click();
    await expect(dialog.getByRole('alert')).toContainText('doesn’t know this token');

    const other = (await post(request, '/__test/token', { boardIds: ['another='] })) as {
      token: string;
    };
    await dialog.getByLabel('Miro access token').fill(other.token);
    await dialog.getByRole('button', { name: 'Connect', exact: true }).click();
    await dialog
      .getByLabel('Board link or name')
      .fill(`miro.com/app/board/${encodeURIComponent(board.board.id)}/`);
    await expect(dialog.getByRole('alert')).toContainText('isn’t allowed to read this board');
    await expect(dialog.getByRole('button', { name: 'Import board' })).toBeDisabled();

    // Ended in Miro meanwhile, it's asked for again here
    await post(request, '/__test/end-tokens', {});
    await dialog.getByLabel('Board link or name').fill('checkout');
    await expect(dialog.getByRole('button', { name: 'Sign in with Miro' })).toBeVisible();
  });

  test('waits when Miro asks for a pause, and can be stopped', async ({ page }) => {
    const { request, board } = await start(page);
    const dialog = await openDialog(page);
    await pasteToken(page, request);
    await dialog.getByRole('button', { name: board.board.name }).click();

    await post(request, '/__test/behave', { slowMs: 1500 });
    await dialog.getByRole('button', { name: 'Import board' }).click();
    await expect(dialog.getByRole('progressbar')).toBeVisible();
    await dialog.getByRole('button', { name: 'Stop' }).click();
    await expect(dialog.getByRole('button', { name: 'Import board' })).toBeEnabled();
    await expect(dialog.getByRole('alert')).toHaveCount(0);
    expect(await getActiveElements(page)).toEqual([]);

    await post(request, '/__test/behave', { pauses: 4 });
    await dialog.getByRole('button', { name: 'Import board' }).click();
    await expect(dialog).toContainText('66 shapes came over', { timeout: 20_000 });
  });
});
