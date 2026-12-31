import { test, expect, type Page } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import {
  API_URL,
  apiCreateProject,
  apiGetDiagram,
  apiListDiagrams,
  getActiveElements,
  openProject,
  registerUser,
  waitForSaved,
} from './helpers';
import { choose } from '../e2e/helpers/select';
import { fromMore } from '../e2e/helpers/topBar';

const uniq = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const box = (id: string, diagramId: string, x: number) => ({
  id,
  type: 'rectangle',
  diagramId,
  x,
  y: 100,
  width: 120,
  height: 80,
  angle: 0,
  opacity: 100,
  strokeColor: '#1e1e1e',
  backgroundColor: 'transparent',
  fillStyle: 'solid',
  strokeWidth: 2,
  strokeStyle: 'solid',
  roughness: 0,
  seed: 1,
  renderMode: 'clean',
  layerId: 'default',
  groupIds: [],
  isLocked: false,
  isDeleted: false,
  boundElements: [],
  version: 1,
});

/** Export the open project as a .mavisdraw file and return its text. */
async function exportFile(page: Page): Promise<string> {
  await fromMore(page, /Export/);
  await choose(page.getByTestId('export-format'), 'MavisDraw (.mavisdraw)');
  const download = page.waitForEvent('download');
  await page
    .getByRole('dialog', { name: 'Export' })
    .getByRole('button', { name: 'Export', exact: true })
    .click();
  return readFile(await (await download).path(), 'utf8');
}

test.describe('Import and export', () => {
  test('a map exported from one project and imported into another lands there and stays', async ({
    page,
    context,
  }, testInfo) => {
    const user = await registerUser(context, 'Mover');
    const auth = { Authorization: `Bearer ${user.accessToken}` };
    const nameA = `Source ${uniq()}`;
    const nameB = `Target ${uniq()}`;
    const a = await apiCreateProject(context.request, user, nameA);
    const b = await apiCreateProject(context.request, user, nameB);
    for (const [project, boxes] of [
      [a, [box('a-web', a.rootDiagramId, 100), box('a-api', a.rootDiagramId, 400)]],
      [b, [box('b-own', b.rootDiagramId, 100)]],
    ] as const) {
      const res = await context.request.put(`${API_URL}/api/diagrams/${project.rootDiagramId}`, {
        headers: auth,
        data: { elements: boxes },
      });
      expect(res.ok(), await res.text()).toBe(true);
    }

    // Export A
    await openProject(page, nameA);
    await expect.poll(async () => (await getActiveElements(page)).length).toBe(2);
    const file = await exportFile(page);
    expect(
      JSON.parse(file)
        .scene.elements.map((e: { id: string }) => e.id)
        .sort(),
    ).toEqual(['a-api', 'a-web']);
    const path = testInfo.outputPath('source.mavisdraw');
    await writeFile(path, file);

    // Import it into B
    await openProject(page, nameB);
    await expect.poll(async () => (await getActiveElements(page)).length).toBe(1);
    page.once('dialog', (d) => void d.accept());
    await page.locator('#import-file-input').setInputFiles(path);
    await expect.poll(async () => (await getActiveElements(page)).length).toBe(3);
    await waitForSaved(page);

    // B has its own shape and the imported ones — on the server, after a reload
    const onServer = async (diagramId: string) =>
      ((await apiGetDiagram(context.request, user, diagramId)).diagram?.elements ?? [])
        .filter((e) => !e.isDeleted)
        .map((e) => e.x as number)
        .sort((x, y) => x - y);
    await expect.poll(() => onServer(b.rootDiagramId), { timeout: 15_000 }).toHaveLength(3);
    await page.reload();
    await expect(page.locator('canvas').first()).toBeVisible();
    await expect.poll(async () => (await getActiveElements(page)).length).toBe(3);
    // …and A, where the file came from, is untouched
    expect(await onServer(a.rootDiagramId)).toEqual([100, 400]);
  });

  test('an export has what’s in every nested diagram, opened or not', async ({ page, context }) => {
    const user = await registerUser(context, 'Exporter');
    const name = `Deep ${uniq()}`;
    const project = await apiCreateProject(context.request, user, name);
    await openProject(page, name);
    const flow = `flowchart LR
      subgraph shop [Shop]
        subgraph pay [Payments]
          subgraph rules [Rules]
            fraud[Fraud]
          end
          ledger[Ledger]
        end
        cart[Cart]
      end`;
    await page.evaluate((text) => {
      const data = new DataTransfer();
      data.setData('text/plain', text);
      document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }));
    }, flow);
    const words = (elements: Record<string, unknown>[]) =>
      elements.flatMap((el) => (el.type === 'text' ? [el.text as string] : []));
    await expect
      .poll(async () => {
        const levels = await apiListDiagrams(context.request, user, project.id);
        const all = await Promise.all(
          levels.map((d) => apiGetDiagram(context.request, user, d.id)),
        );
        return words(all.flatMap((d) => d.diagram?.elements ?? [])).sort();
      })
      .toEqual(['Cart', 'Fraud', 'Ledger']);

    // Back later: only the first of them has loaded, for its card
    await page.reload();
    await expect.poll(async () => (await getActiveElements(page).catch(() => [])).length).toBe(1);
    const file = JSON.parse(await exportFile(page));
    expect(words(file.scene.elements).sort()).toEqual(['Cart', 'Fraud', 'Ledger']);

    // One that doesn't load isn't left out without a word
    await page.reload();
    await expect.poll(async () => (await getActiveElements(page).catch(() => [])).length).toBe(1);
    const levels = await apiListDiagrams(context.request, user, project.id);
    const rules = levels.find((d) => d.title === 'Rules')!;
    await page.route(`**/api/diagrams/${rules.id}`, (route) => route.abort());
    await fromMore(page, /Export/);
    const dialog = page.getByRole('dialog', { name: 'Export' });
    await choose(page.getByTestId('export-format'), 'MavisDraw (.mavisdraw)');
    const done = dialog.getByRole('button', { name: 'Export', exact: true });
    await done.click();
    await expect(page.getByText(/Couldn’t export: some of the nested diagrams/)).toBeVisible();
    // …and once it does, it's there
    await page.unroute(`**/api/diagrams/${rules.id}`);
    const download = page.waitForEvent('download');
    await done.click();
    const again = JSON.parse(await readFile(await (await download).path(), 'utf8'));
    expect(words(again.scene.elements).sort()).toEqual(['Cart', 'Fraud', 'Ledger']);
  });

  test('a pasted flowchart is saved, down to a group nobody named', async ({ page, context }) => {
    const user = await registerUser(context, 'Mermaid Fan');
    const name = `Flow ${uniq()}`;
    await apiCreateProject(context.request, user, name);
    const refused: string[] = [];
    page.on('response', (res) => {
      if (res.url().includes('/api/diagrams') && res.status() >= 400) {
        refused.push(`${res.request().method()} ${res.status()}`);
      }
    });
    await openProject(page, name);
    // (As Kubernetes' documents have them: a group titled with a space)
    const flow = `flowchart LR
      client[Client] --> cluster
      subgraph cluster["&nbsp;"]
        ingress[Ingress] --> service[Service]
      end`;
    await page.evaluate((text) => {
      const data = new DataTransfer();
      data.setData('text/plain', text);
      document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }));
    }, flow);
    const card = async () =>
      (await getActiveElements(page)).find((el) => el.type === 'portal') as
        { targetDiagramId: string; label: string } | undefined;
    await expect.poll(async () => (await card())?.label).toBe('cluster');
    await waitForSaved(page);
    const inside = (await card())!.targetDiagramId;
    await expect
      .poll(async () => {
        const { diagram } = await apiGetDiagram(context.request, user, inside);
        return diagram?.elements.filter((el) => el.type === 'rectangle').length;
      })
      .toBe(2);
    expect(refused).toEqual([]);
  });
});
